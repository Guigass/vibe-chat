using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using FluentAssertions.Execution;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VibeChat.Infrastructure;
using VibeChat.Messaging;
using VibeChat.SharedKernel;
using VibeChat.TestHost;

namespace VibeChat.IntegrationTests;

/// <summary>BUG-054 — features that open files follow the channel: what left it, they do not open either.</summary>
[Collection(IntegrationCollection.Name)]
public sealed class GoneMessageContentIntegrationTests(VibeChatApiFactory factory) : IDisposable
{
    private const string FileName = "contrato.txt";

    private static readonly string Workspace = $"/api/v1/workspaces/{SeedData.DemoWorkspaceId.Value}";
    private static readonly string Origin = $"/api/v1/channels/{SeedData.DemoChannelId.Value}";

    private readonly HttpClient _alice = Client(factory, "alice");
    private readonly HttpClient _bob = Client(factory, "bob");
    private readonly HttpClient _demo = Client(factory, "demo");

    public void Dispose()
    {
        _alice.Dispose();
        _bob.Dispose();
        _demo.Dispose();
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Form_and_page_let_go_of_the_file_of_a_message_moved_or_deleted(bool moved)
    {
        var (message, file) = await SendFileAsync();
        var form = await PublishFormAsync();
        var page = await CreatePageAsync($"ver [[attachment:{file}]]");
        (await AnswerAsync(form, file)).Should().Be(HttpStatusCode.OK);
        (await _bob.GetStringAsync(page)).Should().Contain(FileName);

        await TakeAwayAsync(message, moved);

        using var all = new AssertionScope();
        (await AnswerAsync(form, file)).Should().Be(HttpStatusCode.BadRequest);
        (await _bob.GetStringAsync(page)).Should().NotContain(FileName).And.Contain(KnowledgePolicies.RefRedacted);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Audio_of_a_message_moved_or_deleted_is_not_transcribed_at_the_origin(bool moved)
    {
        var (message, file) = await SendFileAsync(
            "voz.webm", "audio/webm", [0x1a, 0x45, 0xdf, 0xa3, 0x02, 0x00, 0x00, 0x00], "Audio", 5_000);
        var transcribe = $"{Workspace}/channels/{SeedData.DemoChannelId.Value}/messages/{message}/attachments/{file}/transcribe";
        (await _bob.PostAsync(transcribe, null)).StatusCode.Should().Be(HttpStatusCode.OK);

        await TakeAwayAsync(message, moved);

        (await _bob.PostAsync(transcribe, null)).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    /// <summary>The purge erases the bytes and leaves a row with no message, like a file not sent yet.</summary>
    [Fact]
    public async Task Purged_file_stays_closed_to_the_channel()
    {
        var (message, file) = await SendFileAsync();
        (await _alice.DeleteAsync($"{Origin}/messages/{message}")).EnsureSuccessStatusCode();
        await using var db = factory.CreateMigratorDbContext();
        var row = await db.Messages.IgnoreQueryFilters().SingleAsync(x => x.Id == new MessageId(message));
        row.DeletedAt = DateTimeOffset.UtcNow.AddDays(-40);
        await db.SaveChangesAsync();

        await SetRetentionAsync(enabled: true);
        try
        {
            await factory.Services.GetRequiredService<MessageRetentionPurgeProcessor>().ProcessBatchAsync(CancellationToken.None);
        }
        finally
        {
            await SetRetentionAsync(enabled: false);
        }

        var detached = await db.Attachments.IgnoreQueryFilters().AsNoTracking().SingleAsync(x => x.Id == file);
        detached.MessageId.Should().BeNull();
        (await DownloadAsync(file)).Should().Be(HttpStatusCode.NotFound);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Message_restored_from_a_backup_stays_gone(bool moved)
    {
        var (kept, _) = await SendFileAsync();
        var (message, file) = await SendFileAsync();
        await TakeAwayAsync(message, moved);
        var package = await _demo.GetByteArrayAsync($"{Workspace}/chat-backup/export?includeAttachments=true");
        MessageId[] lost = [new(kept), new(message)];
        await using (var db = factory.CreateMigratorDbContext())
        {
            await db.Messages.IgnoreQueryFilters().Where(x => lost.Contains(x.Id)).ExecuteDeleteAsync();
        }

        using var import = new HttpRequestMessage(HttpMethod.Post, $"{Workspace}/chat-backup/import/execute?confirm=true")
        {
            Content = new ByteArrayContent(package)
        };
        import.Content.Headers.ContentType = new MediaTypeHeaderValue("application/zip");
        import.Headers.Add("Idempotency-Key", $"imp-{Guid.NewGuid():N}");
        (await _demo.SendAsync(import)).EnsureSuccessStatusCode();

        (await _bob.GetStringAsync($"{Origin}/messages?limit=100")).Should().Contain(message.ToString()).And.NotContain(file.ToString());
        (await DownloadAsync(file)).Should().Be(HttpStatusCode.NotFound);
        // Once when it was sent. The event carries the text, and open screens would show it again.
        (await ToldAsync(nameof(MessageCreatedEvent), kept)).Should().Be(2);
        (await ToldAsync(nameof(MessageCreatedEvent), message)).Should().Be(1);
    }

    /// <summary>Every change of a poll sends the question and the options to the channel again.</summary>
    [Fact]
    public async Task Poll_of_a_deleted_message_takes_no_vote_and_is_told_to_nobody()
    {
        var id = Guid.NewGuid();
        var created = await PostAsync(_alice, $"{Origin}/polls", new
        {
            messageId = id,
            idempotencyKey = $"poll-{id:N}",
            question = "Fechamos o contrato?",
            options = new[] { "sim", "não" },
            closesAt = DateTimeOffset.UtcNow.AddHours(1)
        });
        var poll = $"/api/v1/polls/{id}";
        var vote = new { optionIds = new[] { created.GetProperty("poll").GetProperty("options")[0].GetProperty("id").GetGuid() } };
        await PostAsync(_bob, $"{poll}/votes", vote);
        (await _alice.DeleteAsync($"{Origin}/messages/{id}")).EnsureSuccessStatusCode();
        var told = await ToldAsync(nameof(PollChangedEvent), id);
        told.Should().BeGreaterThan(0);

        (await _bob.PostAsJsonAsync($"{poll}/votes", vote)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await _bob.DeleteAsync($"{poll}/votes")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await _alice.PostAsync($"{poll}/close", null)).StatusCode.Should().Be(HttpStatusCode.NotFound);

        await using var db = factory.CreateMigratorDbContext();
        var row = db.Polls.IgnoreQueryFilters().Where(x => x.MessageId == new MessageId(id));
        await row.ExecuteUpdateAsync(x => x.SetProperty(p => p.ClosesAt, DateTimeOffset.UtcNow.AddMinutes(-1)));
        using var scope = factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<PollCloseProcessor>().ProcessBatchAsync(CancellationToken.None);
        (await row.AsNoTracking().SingleAsync()).ClosedAt.Should().NotBeNull();
        (await ToldAsync(nameof(PollChangedEvent), id)).Should().Be(told);
    }

    [Fact]
    public async Task Forward_asked_again_answers_only_with_the_copies_still_open_to_who_sent_it()
    {
        var (message, _) = await SendFileAsync();
        var channels = new List<Guid>();
        while (channels.Count < MessageForwardPolicies.MaxTargets)
        {
            channels.Add(await CreatePrivateAsync(SeedData.AliceUserId.Value));
        }

        var request = new { targetChannelIds = channels, idempotencyKey = $"fwd-{Guid.NewGuid():N}" };
        var copies = await ForwardAsync();
        copies.Keys.Should().BeEquivalentTo(channels);

        (await _alice.DeleteAsync($"/api/v1/channels/{channels[0]}/messages/{copies[channels[0]]}")).EnsureSuccessStatusCode();
        await MoveAsync(copies[channels[1]], channels[1]);
        await using (var db = factory.CreateMigratorDbContext())
        {
            await db.Messages.IgnoreQueryFilters().Where(x => x.Id == new MessageId(copies[channels[2]])).ExecuteDeleteAsync();
        }

        (await _demo.DeleteAsync($"{Workspace}/channels/{channels[3]}/members/{SeedData.AliceUserId.Value}")).EnsureSuccessStatusCode();

        (await ForwardAsync()).Should().Equal(copies.Where(x => x.Key == channels[4]));

        async Task<Dictionary<Guid, Guid>> ForwardAsync() =>
            (await PostAsync(_alice, $"{Workspace}/messages/{message}/forward", request)).GetProperty("messages").EnumerateArray()
                .ToDictionary(x => x.GetProperty("channelId").GetGuid(), x => x.GetProperty("id").GetGuid());
    }

    /// <summary>The list of pinned messages repeats the text.</summary>
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Pin_leaves_with_the_message_that_is_moved(bool notice)
    {
        var (message, _) = await SendFileAsync();
        var before = await PinsAsync();
        await PostAsync(_demo, $"{Origin}/messages/{message}/pin", new { });
        (await PinsAsync()).Should().Be(before + 1);

        await MoveAsync(message, notice: notice);

        (await PinsAsync()).Should().Be(before);
        (await ToldAsync(nameof(PinChangedEvent), message)).Should().Be(2, "open lists read it again when it is pinned and when it leaves");

        async Task<int> PinsAsync() =>
            JsonDocument.Parse(await _bob.GetStringAsync($"{Origin}/pins")).RootElement.GetProperty("count").GetInt32();
    }

    /// <summary>Before BUG-054 the author could edit the notice. The thread would take it along as if it were a reply.</summary>
    [Fact]
    public async Task Thread_with_an_edited_notice_in_it_stays_where_it_is()
    {
        var (parent, _) = await SendFileAsync();
        var thread = (await PostAsync(_alice, $"{Origin}/messages/{parent}/threads", new { })).GetProperty("id").GetGuid();
        var reply = Guid.NewGuid();
        await PostAsync(
            _alice, $"/api/v1/threads/{thread}/messages", new { messageId = reply, idempotencyKey = $"idem-{reply:N}", body = "segue" });
        await MoveAsync(reply);
        await using (var db = factory.CreateMigratorDbContext())
        {
            (await db.Messages.IgnoreQueryFilters()
                .Where(x => x.Id == new MessageId(reply))
                .ExecuteUpdateAsync(x => x.SetProperty(row => row.Body, "outro texto"))).Should().Be(1);
        }

        var target = await CreatePrivateAsync();
        using var refused = await _demo.PostAsJsonAsync($"{Origin}/messages/{parent}/move", MoveTo(target, notice: true, scope: "thread"));

        refused.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await refused.Content.ReadAsStringAsync()).Should().Contain(MessageHistoryPolicies.NotMovable);
    }

    private static HttpClient Client(VibeChatApiFactory factory, string user)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Dev-User", user);
        return client;
    }

    private Task<(Guid Message, Guid File)> SendFileAsync() =>
        SendFileAsync(FileName, "text/plain", "segue o contrato"u8.ToArray());

    private async Task<(Guid Message, Guid File)> SendFileAsync(
        string fileName, string contentType, byte[] content, string kind = "File", int? durationMs = null)
    {
        var upload = await PostAsync(_alice, $"{Origin}/attachments", new { fileName, contentType, sizeBytes = content.Length, kind, durationMs });
        using var storage = new HttpClient();
        (await storage.PutAsync(upload.GetProperty("uploadUrl").GetString(), new ByteArrayContent(content))).EnsureSuccessStatusCode();
        var file = upload.GetProperty("attachmentId").GetGuid();
        await PostAsync(_alice, $"{Origin}/attachments/{file}/complete", new { });
        var message = Guid.NewGuid();
        await PostAsync(
            _alice,
            $"{Origin}/messages",
            new { messageId = message, idempotencyKey = $"idem-{message:N}", body = "segue", attachmentIds = new[] { file } });
        return (message, file);
    }

    private async Task TakeAwayAsync(Guid message, bool moved)
    {
        if (moved)
        {
            await MoveAsync(message);
            return;
        }

        (await _alice.DeleteAsync($"{Origin}/messages/{message}")).EnsureSuccessStatusCode();
    }

    /// <summary>To a private channel only demo is in.</summary>
    private async Task MoveAsync(Guid message, Guid? from = null, bool notice = true) =>
        await PostAsync(
            _demo,
            $"/api/v1/channels/{from ?? SeedData.DemoChannelId.Value}/messages/{message}/move",
            MoveTo(await CreatePrivateAsync(), notice, "message"));

    private static object MoveTo(Guid channel, bool notice, string scope) =>
        new { idempotencyKey = $"move-{Guid.NewGuid():N}", targetChannelId = channel, leaveTombstone = notice, scope };

    /// <summary>Of demo, with this person in it too.</summary>
    private async Task<Guid> CreatePrivateAsync(Guid? member = null)
    {
        var created = await PostAsync(_demo, $"{Workspace}/channels", new { name = $"gone-{Guid.NewGuid():N}"[..28], type = "Private" });
        var id = created.GetProperty("id").GetGuid();
        if (member is { } userId)
        {
            await PostAsync(_demo, $"{Workspace}/channels/{id}/members", new { userId });
        }

        return id;
    }

    /// <summary>How many events of this kind the queue was given about a message, told already or not.</summary>
    private async Task<int> ToldAsync(string type, Guid message)
    {
        await using var db = factory.CreateMigratorDbContext();
        return await db.OutboxMessages.IgnoreQueryFilters().CountAsync(x => x.Type == type && x.Payload.Contains(message.ToString()));
    }

    private async Task<string> PublishFormAsync()
    {
        var form = await PostAsync(_alice, $"{Workspace}/forms", new
        {
            idempotencyKey = $"form-{Guid.NewGuid():N}",
            channelId = SeedData.DemoChannelId.Value,
            title = "Contrato",
            schema = new
            {
                contractVersion = "form.schema.v1",
                fields = new[] { new { key = "file", type = "attachment", label = "Arquivo", required = true, hidden = false, options = Array.Empty<string>() } },
                approval = new { mode = "single", required = 1, reviewerUserIds = new[] { SeedData.AliceUserId.Value } },
                onApproved = "none"
            }
        });
        var path = $"{Workspace}/forms/{form.GetProperty("id").GetGuid()}";
        await PostAsync(_alice, $"{path}/publish", new { });
        return path;
    }

    private async Task<HttpStatusCode> AnswerAsync(string form, Guid file)
    {
        using var response = await _bob.PostAsJsonAsync(
            $"{form}/submissions", new { idempotencyKey = $"sub-{Guid.NewGuid():N}", answers = new { file } });
        return response.StatusCode;
    }

    private async Task<string> CreatePageAsync(string body)
    {
        var collection = await PostAsync(
            _alice,
            $"{Workspace}/knowledge/collections",
            new { idempotencyKey = $"col-{Guid.NewGuid():N}", title = $"gone-{Guid.NewGuid():N}"[..20], scope = "workspace" });
        var page = await PostAsync(
            _alice,
            $"{Workspace}/knowledge/pages",
            new { idempotencyKey = $"page-{Guid.NewGuid():N}", collectionId = collection.GetProperty("id").GetGuid(), title = "Contratos", body });
        return $"{Workspace}/knowledge/pages/{page.GetProperty("id").GetGuid()}";
    }

    private async Task SetRetentionAsync(bool enabled) =>
        (await _demo.PutAsJsonAsync(
            "/api/v1/admin/settings",
            new { workspaceId = SeedData.DemoWorkspaceId.Value, retention = new { enabled, retentionDays = 30 } }))
            .EnsureSuccessStatusCode();

    private async Task<HttpStatusCode> DownloadAsync(Guid file)
    {
        using var response = await _bob.GetAsync($"{Origin}/attachments/{file}/download");
        return response.StatusCode;
    }

    private static async Task<JsonElement> PostAsync(HttpClient client, string path, object body)
    {
        using var response = await client.PostAsJsonAsync(path, body);
        var content = await response.Content.ReadAsStringAsync();
        response.IsSuccessStatusCode.Should().BeTrue($"{path} answered {(int)response.StatusCode}: {content}");
        return string.IsNullOrWhiteSpace(content) ? default : JsonDocument.Parse(content).RootElement.Clone();
    }
}
