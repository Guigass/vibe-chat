using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Headers;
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
using VibeChat.Integrations;
using VibeChat.Realtime;
using VibeChat.SharedKernel;
using VibeChat.TestHost;

namespace VibeChat.IntegrationTests;

/// <summary>
/// BUG-040 — what an outbox row changes is saved whatever tenant comes next in the queue, and
/// clients hear of it only after that.
/// </summary>
[Collection(IntegrationCollection.Name)]
public sealed class OutboxSavesThenTellsTests(VibeChatApiFactory factory) : IAsyncLifetime
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly string Channel = $"/api/v1/channels/{SeedData.DemoChannelId.Value}";
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(10);

    private readonly ConcurrentQueue<(Uri Url, string Body)> _posts = new();
    private readonly ConcurrentQueue<Uri> _visits = new();
    private Func<string, JsonNode, Task> _beforeTelling = (_, _) => Task.CompletedTask;
    private Func<Task> _beforeScanning = () => Task.CompletedTask;
    private RecordingPublisher _heard = null!;
    private WebApplicationFactory<Program> _host = null!;
    private HttpClient _alice = null!;
    private HttpClient _demo = null!;
    private IAsyncDisposable _collectionHold = null!;

    // Only the tests take from the queue: the collection host, which shares this database, is
    // held, and this host has no dispatcher.
    public async Task InitializeAsync()
    {
        _heard = new RecordingPublisher(async (name, payload) =>
        {
            await _beforeTelling(name, payload);
            var asked = name switch
            {
                "AttachmentScanCompleted" => $"{Channel}/attachments/{payload["attachmentId"]}/download",
                "LinkPreviewReady" => $"/api/v1/channels/{payload["channelId"]}/messages/{payload["messageId"]}/link-preview/image",
                _ => null
            };
            return asked is null ? null : (await _alice.GetAsync(asked)).StatusCode;
        });
        _host = factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Files:MalwareScan:Enabled", "true");
            builder.ConfigureTestServices(services =>
            {
                services.Remove(services.Single(x => x.ImplementationType == typeof(OutboxDispatcher)));
                services.AddScoped<IChatPublisher>(_ => _heard);
                services.AddScoped<IMalwareScanner>(_ => new WatchedScanner(() => _beforeScanning()));
                services.AddHttpClient(LinkPreviewFetcher.HttpClientName)
                    .ConfigurePrimaryHttpMessageHandler(() => new FakeWeb(LinkedSite));
                services.AddHttpClient(OutboundWebhookDispatcher.HttpClientName)
                    .ConfigurePrimaryHttpMessageHandler(() => new FakeWeb(WebhookListener));
            });
        });
        _alice = _host.CreateClient();
        _alice.DefaultRequestHeaders.Add("X-Dev-User", "alice");
        _demo = _host.CreateClient();
        _demo.DefaultRequestHeaders.Add("X-Dev-User", "demo");
        // Last here and first to go: a hold that leaks stops the whole collection.
        _collectionHold = await factory.Services.GetRequiredService<OutboxProcessor>()
            .HoldBatchAsync(CancellationToken.None);
    }

    public async Task DisposeAsync()
    {
        await _collectionHold.DisposeAsync();
        _alice.Dispose();
        _demo.Dispose();
        await _host.DisposeAsync();
    }

    [Fact]
    public async Task Scan_result_is_saved_when_the_queue_ends_in_another_tenant()
    {
        await DrainAsync();
        var file = await UploadAsync();
        await EnqueueForAnotherTenantAsync();

        await DispatchAsync(cycles: 3);

        await using var db = factory.CreateMigratorDbContext();
        (await db.Attachments.IgnoreQueryFilters().SingleAsync(x => x.Id == file))
            .ScanStatus.Should().Be(AttachmentScanStatus.Clean);
        (await ScanJobs(db, file).SingleAsync()).ProcessedAt.Should().NotBeNull();
    }

    [Fact]
    public async Task Webhook_gets_a_message_once_when_the_queue_ends_in_another_tenant()
    {
        await DrainAsync();
        var webhook = await CreateWebhookAsync();
        var message = await SendAsync(Channel, "uma vez só");
        await EnqueueForAnotherTenantAsync();

        await DispatchAsync(cycles: 3);

        _posts.Where(x => x.Url == webhook.Url && x.Body.Contains(message.ToString(), StringComparison.Ordinal))
            .Should().ContainSingle();
        await using var db = factory.CreateMigratorDbContext();
        (await db.OutboundWebhookEndpoints.IgnoreQueryFilters().SingleAsync(x => x.Id == webhook.Id))
            .LastStatusCode.Should().Be(200);
        await DeleteWebhookAsync(webhook.Id);
    }

    [Fact]
    public async Task Tenant_that_cannot_be_saved_holds_no_other()
    {
        await DrainAsync();
        var webhook = await CreateWebhookAsync();
        await SendAsync(Channel, "usa o webhook");
        var second = await SendAsync(Channel, "sai depois dele");
        var other = await EnqueueForAnotherTenantAsync();
        // Gone after the first message used it and before that use is saved.
        _beforeTelling = (name, payload) => name == "MessageCreated" && payload["messageId"]!.GetValue<Guid>() == second
            ? DeleteWebhookAsync(webhook.Id)
            : Task.CompletedTask;

        await DispatchAsync(cycles: 1);

        await using var db = factory.CreateMigratorDbContext();
        (await db.OutboxMessages.IgnoreQueryFilters().SingleAsync(x => x.Id == other))
            .ProcessedAt.Should().NotBeNull();
    }

    [Fact]
    public async Task Scan_result_does_not_wait_for_the_scan_of_another_file()
    {
        await DrainAsync();
        var first = await UploadAsync();
        var second = await UploadAsync();
        var scans = 0;
        var atSecond = new TaskCompletionSource();
        var goOn = new TaskCompletionSource();
        _beforeScanning = () =>
        {
            if (++scans == 1)
            {
                return Task.CompletedTask;
            }

            atSecond.TrySetResult();
            return goOn.Task;
        };

        var dispatch = DispatchAsync(cycles: 1);
        await atSecond.Task.WaitAsync(Patience);
        try
        {
            (await _alice.GetAsync($"{Channel}/attachments/{first}/download"))
                .StatusCode.Should().Be(HttpStatusCode.OK);
            await SendAsync(Channel, "seguem os dois", first, second).WaitAsync(Patience);
        }
        finally
        {
            goOn.SetResult();
            await dispatch;
        }

        await DrainAsync();
        StatesOf(first)[^1].Should().Be(Clean);
        StatesOf(second)[^1].Should().Be(Clean);
    }

    [Fact]
    public async Task Scan_result_is_told_when_the_file_can_be_opened()
    {
        var file = await UploadAsync();

        await DrainAsync();

        var told = _heard.All.Should().ContainSingle(x => x.Name == "AttachmentScanCompleted" && x.Speaks("attachmentId", file)).Which;
        told.Answer.Should().Be(HttpStatusCode.OK, "the client asks for it as soon as it hears");
        StatesOf(file).Should().Equal(Clean);
    }

    [Fact]
    public async Task Link_preview_is_told_when_its_image_can_be_opened()
    {
        // An address kept for documentation: public to the SSRF guard, and nobody's.
        var link = $"https://203.0.113.7/{Guid.NewGuid():N}";
        var fetched = await SendAsync(Channel, $"olha {link}");
        await DrainAsync();
        var fromCache = await SendAsync(Channel, $"de novo {link}");
        await DrainAsync();

        foreach (var message in new[] { fetched, fromCache })
        {
            var told = _heard.All.Should().ContainSingle(x => x.Name == "LinkPreviewReady" && x.Speaks("messageId", message)).Which;
            told.Payload["title"]!.GetValue<string>().Should().Be("Contrato");
            told.Payload["hasImage"]!.GetValue<bool>().Should().BeTrue();
            told.Answer.Should().Be(HttpStatusCode.OK, "the client asks for it as soon as it hears");
        }
    }

    /// <summary>BUG-054 — the generator runs only for a message that was sent, so the move takes the card along.</summary>
    [Fact]
    public async Task Moved_message_takes_its_link_preview_along()
    {
        var message = await SendAsync(Channel, $"olha https://1.1.1.1/{Guid.NewGuid():N}");
        await DrainAsync();
        var (channel, copy) = await MoveAsync(message);

        await DrainAsync();

        var names = _heard.All.Where(x => x.Payload["messageId"]?.GetValue<Guid>() == copy).ToArray();
        names.Select(x => x.Name).Should().Equal("MessageMoved", "LinkPreviewReady");
        names[1].Payload["title"]!.GetValue<string>().Should().Be("Contrato");
        names[1].Answer.Should().Be(HttpStatusCode.OK, "the client asks for it as soon as it hears");
        (await _alice.GetStringAsync($"/api/v1/channels/{channel}/messages")).Should().Contain("\"title\":\"Contrato\"");
        (await _alice.GetStringAsync($"{Channel}/messages?limit=100")).Should().Contain(message.ToString());
    }

    /// <summary>
    /// BUG-054 — title, text and image of the link say what the message was about. Once its turn comes nobody deletes or
    /// moves the message before the card is saved: the queue holds the row.
    /// </summary>
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Message_that_left_before_its_turn_gets_no_link_preview(bool moved)
    {
        await DrainAsync();
        var link = new Uri($"https://1.1.1.1/{Guid.NewGuid():N}");
        var message = await SendAsync(Channel, $"olha {link}");
        await (moved ? MoveAsync(message) : DeleteAsync(message));

        await DrainAsync();

        _visits.Should().NotContain(link);
        _heard.All.Should().NotContain(x => x.Name == "LinkPreviewReady" && x.Speaks("messageId", message));
    }

    /// <summary>BUG-054 — the event of a file that is ready says its name.</summary>
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task File_that_becomes_ready_late_is_not_told_where_the_message_was(bool moved)
    {
        await DrainAsync();
        var (gone, kept) = (await UploadAsync(), await UploadAsync());
        var message = await SendAsync(Channel, "segue", gone);
        await SendAsync(Channel, "segue", kept);
        // The scan is what makes the file ready, and it ends after the message left.
        await (moved ? MoveAsync(message) : DeleteAsync(message));

        await DrainAsync();

        var told = _heard.All.Where(x => x.Name == "files.attachment.ready").Select(x => x.Payload["attachmentId"]!.GetValue<Guid>());
        told.Should().Contain(kept).And.NotContain(gone);
    }

    /// <summary>When the scan ends, seen from the message that carries the file.</summary>
    public enum Scanned
    {
        BeforeSend,
        BeforeEvent,
        AfterEvent
    }

    [Theory]
    [InlineData(false, Scanned.BeforeSend)]
    [InlineData(false, Scanned.BeforeEvent)]
    [InlineData(false, Scanned.AfterEvent)]
    [InlineData(true, Scanned.BeforeSend)]
    [InlineData(true, Scanned.BeforeEvent)]
    [InlineData(true, Scanned.AfterEvent)]
    public async Task Whoever_receives_the_message_ends_with_the_scan_result(bool inThread, Scanned scanned)
    {
        var path = inThread ? await OpenThreadAsync() : Channel;
        var clean = await UploadAsync();
        var infected = await UploadAsync(MalwareScanPolicies.Eicar);
        if (scanned == Scanned.BeforeSend)
        {
            await DrainAsync();
        }

        await SendAsync(path, "seguem os dois", clean, infected);
        if (scanned == Scanned.AfterEvent)
        {
            await SetAttemptsAsync(20, clean, infected);
            await DrainAsync();
            StatesOf(clean).Should().ContainSingle().Which.ScanStatus.Should().Be("PendingScan");
            await SetAttemptsAsync(0, clean, infected);
        }

        await DrainAsync();

        StatesOf(clean)[^1].Should().Be(Clean);
        StatesOf(infected)[^1].Should().Be(new ScanDto("PendingUpload", "Quarantined"));
    }

    private static readonly ScanDto Clean = new("Ready", "Clean");

    /// <summary>What a client in the channel hears about the scan of this file, in order.</summary>
    private ScanDto[] StatesOf(Guid file) =>
        [.. from heard in _heard.All
            from state in heard.Name switch
            {
                "AttachmentScanCompleted" => [heard.Payload],
                "MessageCreated" => heard.Payload["attachments"]!.AsArray(),
                _ => Enumerable.Empty<JsonNode?>()
            }
            where (state!["attachmentId"] ?? state["id"])!.GetValue<Guid>() == file
            select state.Deserialize<ScanDto>(Json)];

    private async Task<Guid> UploadAsync(byte[]? content = null)
    {
        content ??= "segue o contrato"u8.ToArray();
        var upload = await PostAsync<UploadDto>(
            _alice,
            $"{Channel}/attachments",
            new { fileName = "contrato.txt", contentType = "text/plain", sizeBytes = content.Length });
        using var storage = new HttpClient();
        (await storage.PutAsync(upload.UploadUrl, new ByteArrayContent(content))).EnsureSuccessStatusCode();
        await PostAsync<IdDto>(_alice, $"{Channel}/attachments/{upload.AttachmentId}/complete", new { });
        return upload.AttachmentId;
    }

    private async Task<Guid> SendAsync(string path, string body, params Guid[] files)
    {
        var id = Guid.NewGuid();
        await PostAsync<IdDto>(_alice, $"{path}/messages", new SendMessageRequest(id, $"idem-{id:N}", body, null, null, files));
        return id;
    }

    private async Task DeleteAsync(Guid message) =>
        (await _alice.DeleteAsync($"{Channel}/messages/{message}")).EnsureSuccessStatusCode();

    /// <summary>To a new public channel, with the notice left behind.</summary>
    private async Task<(Guid Channel, Guid Copy)> MoveAsync(Guid message)
    {
        var channel = await PostAsync<IdDto>(
            _demo,
            $"/api/v1/workspaces/{SeedData.DemoWorkspaceId.Value}/channels",
            new { name = $"moved-{Guid.NewGuid():N}"[..28], type = "Public" });
        var moved = await PostAsync<MovedDto>(
            _demo,
            $"{Channel}/messages/{message}/move",
            new { idempotencyKey = $"move-{Guid.NewGuid():N}", targetChannelId = channel.Id, leaveTombstone = true, scope = "message" });
        return (channel.Id, moved.DestinationMessageId);
    }

    private async Task<string> OpenThreadAsync()
    {
        var parent = await SendAsync(Channel, "assunto");
        var thread = await PostAsync<IdDto>(_alice, $"{Channel}/messages/{parent}/threads", new { });
        return $"/api/v1/threads/{thread.Id}";
    }

    private async Task<(Guid Id, Uri Url)> CreateWebhookAsync()
    {
        var url = new Uri($"https://hooks.example.test/{Guid.NewGuid():N}");
        var webhook = await PostAsync<IdDto>(_demo, "/api/v1/admin/webhooks", new
        {
            workspaceId = SeedData.DemoWorkspaceId.Value,
            name = "uma vez",
            url,
            enabled = true,
            subscribedEvents = new[] { WebhookEventTypes.MessageCreated },
            secret = "only-for-this-test"
        });
        return (webhook.Id, url);
    }

    private async Task DeleteWebhookAsync(Guid id)
    {
        await using var db = factory.CreateMigratorDbContext();
        await db.OutboundWebhookEndpoints.IgnoreQueryFilters().Where(x => x.Id == id).ExecuteDeleteAsync();
    }

    private static async Task<T> PostAsync<T>(HttpClient client, string path, object body)
    {
        var response = await client.PostAsJsonAsync(path, body);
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

    /// <summary>What the dispatcher does: a cycle that fails is left behind, and the next one comes.</summary>
    private async Task DispatchAsync(int cycles)
    {
        for (var i = 0; i < cycles; i++)
        {
            try
            {
                await ProcessBatchAsync();
            }
            catch (DbUpdateException)
            {
            }
        }
    }

    /// <summary>A row with no attempts left stays in the queue: the message goes out ahead of it.</summary>
    private async Task SetAttemptsAsync(int attempts, params Guid[] files)
    {
        await using var db = factory.CreateMigratorDbContext();
        foreach (var file in files)
        {
            (await ScanJobs(db, file).ExecuteUpdateAsync(x => x.SetProperty(row => row.Attempts, attempts))).Should().Be(1);
        }
    }

    private static IQueryable<OutboxMessage> ScanJobs(VibeChatDbContext db, Guid file) =>
        db.OutboxMessages.IgnoreQueryFilters()
            .Where(x => x.Type == AttachmentScanRunner.RequestedEvent && x.Payload.Contains(file.ToString()));

    /// <summary>The last row in the queue, of a tenant that owns nothing here.</summary>
    private async Task<Guid> EnqueueForAnotherTenantAsync()
    {
        var row = new OutboxMessage
        {
            Id = Guid.NewGuid(),
            TenantId = new TenantId(Guid.NewGuid()),
            Type = "other.tenant.event",
            OccurredAt = DateTimeOffset.UtcNow.AddMinutes(1),
            Payload = "{}"
        };
        await using var db = factory.CreateMigratorDbContext();
        db.OutboxMessages.Add(row);
        await db.SaveChangesAsync();
        return row.Id;
    }

    private async Task<HttpResponseMessage> WebhookListener(HttpRequestMessage request)
    {
        _posts.Enqueue((request.RequestUri!, await request.Content!.ReadAsStringAsync()));
        return new HttpResponseMessage(HttpStatusCode.OK);
    }

    private Task<HttpResponseMessage> LinkedSite(HttpRequestMessage request)
    {
        _visits.Enqueue(request.RequestUri!);
        HttpContent content = new StringContent(
            """<html><head><meta property="og:title" content="Contrato"><meta property="og:image" content="/capa.png"></head></html>""",
            Encoding.UTF8,
            "text/html");
        if (request.RequestUri!.AbsolutePath == "/capa.png")
        {
            content = new ByteArrayContent([0x89, 0x50, 0x4E, 0x47]);
            content.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        }

        return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = content });
    }

    /// <summary>
    /// What a client in the channel hears, and what the API answers if the client asks at that
    /// moment for what it heard about.
    /// </summary>
    private sealed class RecordingPublisher(Func<string, JsonNode, Task<HttpStatusCode?>> ask) : IChatPublisher
    {
        private readonly ConcurrentQueue<Heard> _all = new();

        public IReadOnlyCollection<Heard> All => _all;

        public async Task PublishAsync(RealtimeMessage message, CancellationToken cancellationToken)
        {
            var payload = JsonSerializer.SerializeToNode(message.Payload)!;
            _all.Enqueue(new Heard(message.EventName, payload, await ask(message.EventName, payload)));
        }
    }

    /// <summary>The real scanner, with a stop before each file.</summary>
    private sealed class WatchedScanner(Func<Task> beforeScanning) : IMalwareScanner
    {
        private readonly PolicyMalwareScanner _real = new(TimeSpan.FromSeconds(5));

        public string Engine => _real.Engine;

        public string SignatureVersion => _real.SignatureVersion;

        public async Task<MalwareScanResult> ScanAsync(Stream content, string declaredContentType, CancellationToken cancellationToken)
        {
            await beforeScanning();
            return await _real.ScanAsync(content, declaredContentType, cancellationToken);
        }
    }

    private sealed class FakeWeb(Func<HttpRequestMessage, Task<HttpResponseMessage>> answer) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            answer(request);
    }

    private sealed record Heard(string Name, JsonNode Payload, HttpStatusCode? Answer)
    {
        public bool Speaks(string of, Guid id) => Payload[of]!.GetValue<Guid>() == id;
    }

    private sealed record ScanDto(string Status, string? ScanStatus);
    private sealed record UploadDto(Guid AttachmentId, string UploadUrl);
    private sealed record IdDto(Guid Id);
    private sealed record MovedDto(Guid DestinationMessageId);
}
