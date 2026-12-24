using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VibeChat.BuildingBlocks;
using VibeChat.Files;
using VibeChat.Infrastructure;
using VibeChat.Realtime;
using VibeChat.SharedKernel;
using VibeChat.TestHost;

namespace VibeChat.IntegrationTests;

/// <summary>BUG-034 — whoever receives the message sees the thumbnail without reloading the page.</summary>
[Collection(IntegrationCollection.Name)]
public sealed class AttachmentThumbnailRealtimeTests(VibeChatApiFactory factory) : IAsyncLifetime
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly string Channel = $"/api/v1/channels/{SeedData.DemoChannelId.Value}";

    private static readonly byte[] OnePagePdf = Encoding.ASCII.GetBytes(
        """
        %PDF-1.4
        1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
        2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
        3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 100]>>endobj
        trailer<</Root 1 0 R>>
        """);

    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(10);

    private RecordingPublisher _heard = null!;
    private Func<string, Task> _beforeStoring = _ => Task.CompletedTask;
    private WebApplicationFactory<Program> _host = null!;
    private HttpClient _alice = null!;
    private IAsyncDisposable _collectionHold = null!;

    // Only the tests take from the queue: the collection host, which shares this database, is
    // held, and the recording host has no dispatcher.
    public async Task InitializeAsync()
    {
        _heard = new RecordingPublisher(async id =>
            (await _alice.GetAsync($"{Channel}/attachments/{id}/thumbnail")).StatusCode);
        _host = factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
        {
            services.Remove(services.Single(x => x.ImplementationType == typeof(OutboxDispatcher)));
            services.AddScoped<IChatPublisher>(_ => _heard);
            services.AddScoped<IObjectStorage>(provider => new WatchedStorage(
                ActivatorUtilities.CreateInstance<MinioObjectStorage>(provider),
                key => _beforeStoring(key)));
        }));
        _alice = _host.CreateClient();
        _alice.DefaultRequestHeaders.Add("X-Dev-User", "alice");
        // Last here and first to go: a hold that leaks stops the whole collection.
        _collectionHold = await factory.Services.GetRequiredService<OutboxProcessor>()
            .HoldBatchAsync(CancellationToken.None);
    }

    public async Task DisposeAsync()
    {
        await _collectionHold.DisposeAsync();
        _alice.Dispose();
        await _host.DisposeAsync();
    }

    /// <summary>When the thumbnail gets ready, seen from the message that carries the file.</summary>
    public enum Ready
    {
        BeforeSend,
        BeforeEvent,
        AfterEvent
    }

    [Theory]
    [InlineData(false, Ready.BeforeSend)]
    [InlineData(false, Ready.BeforeEvent)]
    [InlineData(false, Ready.AfterEvent)]
    [InlineData(true, Ready.BeforeSend)]
    [InlineData(true, Ready.BeforeEvent)]
    [InlineData(true, Ready.AfterEvent)]
    public async Task Whoever_receives_the_message_ends_with_the_thumbnail(bool inThread, Ready ready)
    {
        var path = inThread ? await OpenThreadAsync() : Channel;
        var attachmentId = await UploadPdfAsync();
        if (ready == Ready.BeforeSend)
        {
            await DrainAsync();
        }

        await SendAsync(path, attachmentId);
        if (ready == Ready.AfterEvent)
        {
            await SetAttemptsAsync(attachmentId, 20);
            await DrainAsync();
            _heard.About(attachmentId).Single().State.ThumbnailStatus.Should().Be("Pending");
            await SetAttemptsAsync(attachmentId, 0);
        }

        await DrainAsync();

        ShouldEndReady(attachmentId);
        _heard.About(attachmentId)[^1].Event.Should()
            .Be(ready == Ready.AfterEvent ? "AttachmentThumbnailReady" : "MessageCreated");
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Forwarded_pdf_ends_with_the_thumbnail_of_the_original(bool readyBeforeForward)
    {
        var attachmentId = await UploadPdfAsync();
        var source = await SendAsync(Channel, attachmentId);
        if (readyBeforeForward)
        {
            await DrainAsync();
        }

        var forwarded = await PostAsync<ForwardDto>(
            $"/api/v1/workspaces/{SeedData.DemoWorkspaceId.Value}/messages/{source.Id}/forward",
            new ForwardMessageRequest([SeedData.DemoChannelId.Value], "encaminhado", $"idem-{Guid.NewGuid():N}"));
        await DrainAsync();

        var copyId = forwarded.Messages.Single().Attachments!.Single().Id;
        ShouldEndReady(copyId);

        await using var db = factory.CreateMigratorDbContext();
        var rows = await db.Attachments.IgnoreQueryFilters()
            .Where(x => x.Id == attachmentId || x.Id == copyId)
            .ToListAsync();
        rows.Should().HaveCount(2).And.OnlyContain(x => x.ThumbnailStatus == ThumbnailStatus.Ready);
        // One object for both rows: the purge (B-047) deletes it with the last of them.
        rows.Select(x => x.ThumbnailKey).Distinct().Should().ContainSingle();
    }

    [Fact]
    public async Task Message_with_more_files_than_a_thumbnail_batch_ends_with_every_thumbnail()
    {
        var ids = new List<Guid>();
        for (var i = 0; i < 7; i++)
        {
            ids.Add(await UploadPdfAsync());
        }

        await SendAsync(Channel, [.. ids]);
        await DrainAsync();

        ids.ForEach(ShouldEndReady);
    }

    [Fact]
    public async Task Thumbnail_is_kept_when_the_batch_ends_in_another_tenant()
    {
        var attachmentId = await UploadPdfAsync();
        await EnqueueForAnotherTenantAsync();

        await DrainAsync();

        ShouldEndReady(attachmentId);
    }

    [Fact]
    public async Task Sending_a_file_does_not_wait_for_the_thumbnail_of_another()
    {
        var first = await UploadPdfAsync();
        var second = await UploadPdfAsync();
        var atSecond = new TaskCompletionSource();
        var goOn = new TaskCompletionSource();
        BeforeStoring(second, () =>
        {
            atSecond.TrySetResult();
            return goOn.Task;
        });

        var drain = DrainAsync();
        await atSecond.Task.WaitAsync(Patience);
        try
        {
            await SendAsync(Channel, first, second).WaitAsync(Patience);
        }
        finally
        {
            goOn.SetResult();
            await drain;
        }

        ShouldEndReady(first);
        ShouldEndReady(second);
    }

    [Fact]
    public async Task Message_goes_out_when_the_storage_refuses_its_thumbnail()
    {
        await DrainAsync();
        var refused = await UploadPdfAsync();
        await EnqueueForAnotherTenantAsync();
        await SendAsync(Channel, refused);
        BeforeStoring(refused, () => Task.FromException(new IOException("No space left on device")));

        await ProcessBatchAsync();

        _heard.About(refused).Should().ContainSingle().Which.State.ThumbnailStatus.Should().Be("Pending");
        await using var db = factory.CreateMigratorDbContext();
        (await ThumbnailJob(db, refused).SingleAsync()).Attempts.Should().Be(1);
    }

    [Fact]
    public async Task File_removed_before_its_thumbnail_is_saved_holds_nothing_else()
    {
        await DrainAsync();
        var removed = await UploadPdfAsync();
        var kept = await UploadPdfAsync();
        await SendAsync(Channel, removed, kept);
        BeforeStoring(removed, async () =>
        {
            await using var db = factory.CreateMigratorDbContext();
            await db.Attachments.IgnoreQueryFilters().Where(x => x.Id == removed).ExecuteDeleteAsync();
        });

        await ProcessBatchAsync();

        ShouldEndReady(kept);
        _heard.About(removed).Should().ContainSingle().Which.Event.Should().Be("MessageCreated");
    }

    [Fact]
    public async Task File_with_the_longest_name_the_storage_takes_gets_its_thumbnail()
    {
        // 253 bytes. A storage on disk takes up to 255 in each part of the key.
        var attachmentId = await UploadPdfAsync(new string('漢', 83) + ".pdf");

        await DrainAsync();

        ShouldEndReady(attachmentId);
    }

    private void ShouldEndReady(Guid attachmentId)
    {
        var heard = _heard.About(attachmentId);
        var last = heard[^1].State;
        last.ThumbnailStatus.Should().Be("Ready");
        last.PageCount.Should().Be(1);
        last.Width.Should().BePositive();
        last.Height.Should().BePositive();
        heard.Where(x => x.State.ThumbnailStatus == "Ready").Should()
            .OnlyContain(x => x.Thumbnail == HttpStatusCode.OK, "the client asks for it as soon as it hears");
    }

    private async Task<Guid> UploadPdfAsync(string fileName = "contrato.pdf")
    {
        var upload = await PostAsync<UploadDto>(
            $"{Channel}/attachments",
            new { fileName, contentType = "application/pdf", sizeBytes = OnePagePdf.Length });
        using var storage = new HttpClient();
        (await storage.PutAsync(upload.UploadUrl, new ByteArrayContent(OnePagePdf))).EnsureSuccessStatusCode();
        await PostAsync<IdDto>($"{Channel}/attachments/{upload.AttachmentId}/complete", new { });
        return upload.AttachmentId;
    }

    private Task<MessageDto> SendAsync(string path, params Guid[] attachmentIds)
    {
        var id = Guid.NewGuid();
        return PostAsync<MessageDto>(
            $"{path}/messages",
            new SendMessageRequest(id, $"idem-{id:N}", "segue o contrato", null, null, attachmentIds));
    }

    private async Task<string> OpenThreadAsync()
    {
        var parent = await SendAsync(Channel);
        var thread = await PostAsync<IdDto>($"{Channel}/messages/{parent.Id}/threads", new { });
        return $"/api/v1/threads/{thread.Id}";
    }

    private async Task<T> PostAsync<T>(string path, object body)
    {
        var response = await _alice.PostAsJsonAsync(path, body);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<T>(Json))!;
    }

    private Task<int> ProcessBatchAsync() =>
        _host.Services.GetRequiredService<OutboxProcessor>().ProcessBatchAsync(CancellationToken.None);

    private async Task DrainAsync()
    {
        for (var i = 0; i < 80 && await ProcessBatchAsync() > 0; i++)
        {
        }
    }

    /// <summary>Runs when the server is about to store the thumbnail of this file.</summary>
    private void BeforeStoring(Guid attachmentId, Func<Task> action) =>
        _beforeStoring = key => key.Contains($"{attachmentId:N}", StringComparison.Ordinal)
            ? action()
            : Task.CompletedTask;

    /// <summary>A row with no attempts left stays in the queue: the message goes out ahead of it.</summary>
    private async Task SetAttemptsAsync(Guid attachmentId, int attempts)
    {
        await using var db = factory.CreateMigratorDbContext();
        var rows = await ThumbnailJob(db, attachmentId)
            .ExecuteUpdateAsync(x => x.SetProperty(row => row.Attempts, attempts));
        rows.Should().Be(1);
    }

    private static IQueryable<OutboxMessage> ThumbnailJob(VibeChatDbContext db, Guid attachmentId) =>
        db.OutboxMessages.IgnoreQueryFilters()
            .Where(x => x.Type == "files.attachment.ready" && x.Payload.Contains(attachmentId.ToString()));

    /// <summary>The last thumbnail job in the queue, of a tenant that owns nothing here.</summary>
    private async Task EnqueueForAnotherTenantAsync()
    {
        var other = new TenantId(Guid.NewGuid());
        await using var db = factory.CreateMigratorDbContext();
        db.OutboxMessages.Add(new OutboxMessage
        {
            TenantId = other,
            Type = "files.attachment.ready",
            OccurredAt = DateTimeOffset.UtcNow.AddMinutes(1),
            Payload = JsonSerializer.Serialize(new
            {
                tenantId = other.Value,
                channelId = Guid.NewGuid(),
                attachmentId = Guid.NewGuid()
            })
        });
        await db.SaveChangesAsync();
    }

    /// <summary>
    /// What a client in the channel hears about each attachment, and what the API answers if the
    /// client asks for the thumbnail at that moment.
    /// </summary>
    private sealed class RecordingPublisher(Func<Guid, Task<HttpStatusCode>> askForThumbnail) : IChatPublisher
    {
        private readonly ConcurrentQueue<Heard> _all = new();

        public Heard[] About(Guid attachmentId) => [.. _all.Where(x => x.AttachmentId == attachmentId)];

        public async Task PublishAsync(RealtimeMessage message, CancellationToken cancellationToken)
        {
            var payload = JsonSerializer.SerializeToNode(message.Payload)!;
            if (message.EventName == "AttachmentThumbnailReady")
            {
                await KeepAsync(payload["attachmentId"], payload);
            }
            else if (message.EventName == "MessageCreated" && payload["attachments"] is JsonArray attachments)
            {
                foreach (var attachment in attachments)
                {
                    await KeepAsync(attachment!["id"], attachment);
                }
            }

            async Task KeepAsync(JsonNode? id, JsonNode state)
            {
                var attachmentId = id!.GetValue<Guid>();
                _all.Enqueue(new Heard(
                    attachmentId,
                    message.EventName,
                    state.Deserialize<StateDto>(Json)!,
                    await askForThumbnail(attachmentId)));
            }
        }
    }

    /// <summary>The real storage, with a stop before it keeps what the server generates.</summary>
    private sealed class WatchedStorage(IObjectStorage real, Func<string, Task> beforeStoring) : IObjectStorage
    {
        public async Task PutObjectAsync(string storageKey, Stream content, string contentType, CancellationToken cancellationToken)
        {
            await beforeStoring(storageKey);
            await real.PutObjectAsync(storageKey, content, contentType, cancellationToken);
        }

        public Task<bool> IsHealthyAsync(CancellationToken cancellationToken) => real.IsHealthyAsync(cancellationToken);

        public Task<PresignedUpload> CreateUploadUrlAsync(string storageKey, string contentType, TimeSpan ttl, CancellationToken cancellationToken) =>
            real.CreateUploadUrlAsync(storageKey, contentType, ttl, cancellationToken);

        public Task<PresignedDownload> CreateDownloadUrlAsync(string storageKey, string fileName, TimeSpan ttl, CancellationToken cancellationToken) =>
            real.CreateDownloadUrlAsync(storageKey, fileName, ttl, cancellationToken);

        public Task<ObjectStat?> StatObjectAsync(string storageKey, CancellationToken cancellationToken) =>
            real.StatObjectAsync(storageKey, cancellationToken);

        public Task DeleteObjectAsync(string storageKey, CancellationToken cancellationToken) =>
            real.DeleteObjectAsync(storageKey, cancellationToken);

        public Task<Stream?> GetObjectAsync(string storageKey, CancellationToken cancellationToken) =>
            real.GetObjectAsync(storageKey, cancellationToken);
    }

    private sealed record Heard(Guid AttachmentId, string Event, StateDto State, HttpStatusCode Thumbnail);
    private sealed record StateDto(string? ThumbnailStatus, int? Width, int? Height, int? PageCount);
    private sealed record UploadDto(Guid AttachmentId, string UploadUrl);
    private sealed record IdDto(Guid Id);
    private sealed record MessageDto(Guid Id, IdDto[]? Attachments);
    private sealed record ForwardDto(MessageDto[] Messages);
}
