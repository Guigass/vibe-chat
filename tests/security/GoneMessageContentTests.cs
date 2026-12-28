using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using FluentAssertions.Execution;
using Microsoft.EntityFrameworkCore;
using VibeChat.Files;
using VibeChat.Infrastructure;
using VibeChat.Messaging;
using VibeChat.SharedKernel;
using VibeChat.TestHost;

namespace VibeChat.SecurityTests;

/// <summary>BUG-054 — what left a channel, moved or deleted, is out of reach of who only reads that channel.</summary>
[Collection(SecurityCollection.Name)]
public sealed class GoneMessageContentTests(VibeChatApiFactory factory) : IDisposable
{
    private const string MovedWithNotice = "moved with a notice";
    private const string MovedWithoutNotice = "moved without a notice";
    private const string Deleted = "deleted";

    private static readonly string Workspace = $"/api/v1/workspaces/{SeedData.DemoWorkspaceId.Value}";
    private static readonly string Origin = Channel(SeedData.DemoChannelId.Value);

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
    [InlineData(MovedWithNotice)]
    [InlineData(MovedWithoutNotice)]
    [InlineData(Deleted)]
    public async Task Member_of_the_origin_loses_every_way_to_the_content(string how)
    {
        var sent = await SendAsync(Origin);
        (await _demo.PostAsync($"{Origin}/messages/{sent.Id}/pin", null)).EnsureSuccessStatusCode();
        var timeline = $"{Origin}/messages?after={sent.Sequence - 1}&limit=1";
        var search = $"/api/v1/search/messages?workspaceId={SeedData.DemoWorkspaceId.Value}";
        (string Path, string Shows, HttpStatusCode After)[] doors =
        [
            (timeline, sent.FileName, HttpStatusCode.OK),
            (timeline, sent.PreviewTitle, HttpStatusCode.OK),
            ($"{Origin}/pins", sent.Id.ToString(), HttpStatusCode.OK),
            ($"{search}&q={sent.Word}", sent.FileName, HttpStatusCode.OK),
            ($"{search}&channelId={SeedData.DemoChannelId.Value}&hasAttachment=true", sent.Id.ToString(), HttpStatusCode.OK),
            ($"{search}&channelId={SeedData.DemoChannelId.Value}&attachmentKind=document", sent.Id.ToString(), HttpStatusCode.OK),
            ($"{search}&channelId={SeedData.DemoChannelId.Value}&hasLink=true", sent.Id.ToString(), HttpStatusCode.OK),
            ($"{Origin}/attachments/{sent.File}/download", sent.FileName, HttpStatusCode.NotFound),
            ($"{Origin}/attachments/{sent.File}/thumbnail", sent.File.ToString(), HttpStatusCode.NotFound),
            ($"{Origin}/messages/{sent.Id}/link-preview/image", "downloadUrl", HttpStatusCode.NotFound),
            ($"{Origin}/messages/{sent.Id}/history", sent.FirstText, HttpStatusCode.Forbidden)
        ];
        foreach (var (path, shows, _) in doors)
        {
            var (status, body) = await GetAsync(_bob, path);
            status.Should().Be(HttpStatusCode.OK, path);
            body.Should().Contain(shows, path);
        }

        if (how == Deleted)
        {
            (await _alice.DeleteAsync($"{Origin}/messages/{sent.Id}")).StatusCode.Should().Be(HttpStatusCode.NoContent);
        }
        else
        {
            await MoveAsync(Origin, sent.Id, await CreatePrivateAsync(), notice: how == MovedWithNotice);
        }

        using var all = new AssertionScope();
        foreach (var (path, shows, after) in doors)
        {
            var (status, body) = await GetAsync(_bob, path);
            status.Should().Be(after, path);
            body.Should().NotContain(shows, path);
        }

        (await ForwardAsync(_bob, sent.Id, SeedData.DemoChannelId.Value, $"fwd-{Guid.NewGuid():N}")).Status
            .Should().Be(HttpStatusCode.Forbidden, "forwarding would hand the content over");

        // Who wrote it is no exception, and the row stays for retention, legal hold and export.
        (await GetAsync(_alice, $"{Origin}/attachments/{sent.File}/download")).Status.Should().Be(HttpStatusCode.NotFound);
        (await GetAsync(_alice, $"{Origin}/messages/{sent.Id}/history")).Status.Should().Be(HttpStatusCode.Forbidden);
        await using var db = factory.CreateMigratorDbContext();
        var file = await db.Attachments.IgnoreQueryFilters().SingleAsync(x => x.Id == sent.File);
        file.MessageId.Should().Be(new MessageId(sent.Id));
        file.Status.Should().Be(AttachmentStatus.Ready);
    }

    [Fact]
    public async Task Whoever_reads_the_message_where_it_is_now_keeps_the_content()
    {
        var sent = await SendAsync(Origin);
        var history = $"{Origin}/messages/{sent.Id}/history";
        var first = await CreatePrivateAsync();
        await AddBobAsync(first);
        var copy = await MoveAsync(Origin, sent.Id, first, notice: true);
        var copied = await FileOfAsync(copy);

        await ShouldReadAsync(_bob, $"{Channel(first)}/messages", sent.FileName);
        await ShouldReadAsync(_bob, $"{Channel(first)}/attachments/{copied}/download", sent.FileName);
        await ShouldReadAsync(_bob, $"{Channel(first)}/attachments/{copied}/thumbnail", copied.ToString());
        await ShouldReadAsync(_bob, $"{Channel(first)}/messages/{copy}/history", sent.FirstText);
        await ShouldReadAsync(_bob, history, sent.FirstText);

        (await _demo.DeleteAsync($"{Workspace}/channels/{first}/members/{SeedData.BobUserId.Value}")).EnsureSuccessStatusCode();
        await ShouldNotReadAsync(_bob, history, sent.FirstText);

        await AddBobAsync(first);
        await ShouldReadAsync(_bob, history, sent.FirstText);

        // Moved on: what counts is the last channel, not the one next to the origin.
        var last = await CreatePrivateAsync();
        var lastCopy = await MoveAsync(Channel(first), copy, last, notice: true);
        await ShouldNotReadAsync(_bob, history, sent.FirstText);
        await ShouldNotReadAsync(_bob, $"{Channel(first)}/messages/{copy}/history", sent.FirstText);
        (await GetAsync(_bob, $"{Channel(first)}/attachments/{copied}/download")).Status.Should().Be(HttpStatusCode.NotFound);
        await ShouldReadAsync(_demo, history, sent.FirstText);

        await AddBobAsync(last);
        await ShouldReadAsync(_bob, history, sent.FirstText);

        (await _demo.DeleteAsync($"{Channel(last)}/messages/{lastCopy}")).EnsureSuccessStatusCode();
        await ShouldNotReadAsync(_bob, history, sent.FirstText);
        await ShouldReadAsync(_demo, history, sent.FirstText);
    }

    [Fact]
    public async Task Moved_thread_leaves_no_file_in_the_thread_of_the_origin()
    {
        var parent = await SendAsync(Origin);
        var opened = await _alice.PostAsJsonAsync($"{Origin}/messages/{parent.Id}/threads", new { });
        opened.EnsureSuccessStatusCode();
        var thread = $"/api/v1/threads/{(await JsonAsync(opened)).GetProperty("id").GetGuid()}";
        var reply = await SendAsync(thread);
        await ShouldReadAsync(_bob, thread, parent.FileName);
        await ShouldReadAsync(_bob, $"{thread}/messages", reply.FileName);
        await ShouldReadAsync(_bob, $"{thread}/messages", reply.PreviewTitle);

        await MoveAsync(Origin, parent.Id, await CreatePrivateAsync(), notice: true, scope: "thread");

        using var all = new AssertionScope();
        var (threadStatus, threadBody) = await GetAsync(_bob, thread);
        threadStatus.Should().Be(HttpStatusCode.OK);
        threadBody.Should().NotContain(parent.FileName);
        var (repliesStatus, replies) = await GetAsync(_bob, $"{thread}/messages");
        repliesStatus.Should().Be(HttpStatusCode.OK);
        replies.Should().NotContain(reply.FileName).And.NotContain(reply.PreviewTitle);
        foreach (var file in new[] { parent.File, reply.File })
        {
            (await GetAsync(_bob, $"{Origin}/attachments/{file}/download")).Status.Should().Be(HttpStatusCode.NotFound);
        }
    }

    /// <summary>
    /// Before BUG-054 the author could edit the notice, and it stayed pinned. Such rows are still there: the rule reads
    /// the link of the move, not the text.
    /// </summary>
    [Fact]
    public async Task Notice_takes_no_edit_and_no_pin_and_shows_nothing_when_it_had_them_before()
    {
        var sent = await SendAsync(Origin);
        await MoveAsync(Origin, sent.Id, await CreatePrivateAsync(), notice: true);
        var notice = $"{Origin}/messages/{sent.Id}";

        (await _alice.PutAsJsonAsync(notice, new { body = "outro texto" })).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await _demo.PostAsync($"{notice}/pin", null)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        await using (var db = factory.CreateMigratorDbContext())
        {
            (await db.Messages.IgnoreQueryFilters()
                .Where(x => x.Id == new MessageId(sent.Id))
                .ExecuteUpdateAsync(x => x.SetProperty(row => row.Body, "outro texto"))).Should().Be(1);
            db.PinnedMessages.Add(new PinnedMessage
            {
                Id = Guid.NewGuid(),
                TenantId = SeedData.DemoTenantId,
                ChannelId = SeedData.DemoChannelId,
                MessageId = new MessageId(sent.Id),
                PinnedByUserId = SeedData.AliceUserId,
                PinnedAt = DateTimeOffset.UtcNow
            });
            await db.SaveChangesAsync();
        }

        using var all = new AssertionScope();
        var (_, timeline) = await GetAsync(_bob, $"{Origin}/messages?after={sent.Sequence - 1}&limit=1");
        timeline.Should().Contain(sent.Id.ToString()).And.NotContain("\"isPinned\":true")
            .And.NotContain(sent.FileName).And.NotContain(sent.PreviewTitle);
        (await GetAsync(_bob, $"{Origin}/pins")).Body.Should().NotContain(sent.Id.ToString());
        (await GetAsync(_bob, $"{Origin}/attachments/{sent.File}/download")).Status.Should().Be(HttpStatusCode.NotFound);
        await ShouldNotReadAsync(_bob, $"{Origin}/messages/{sent.Id}/history", sent.FirstText);
    }

    /// <summary>The answer to a forward asked again carries what was forwarded: it belongs to who asked the first time.</summary>
    [Fact]
    public async Task Key_of_a_forward_opens_nothing_to_someone_else()
    {
        var sent = await SendAsync(Origin);
        var target = await CreatePrivateAsync();
        var key = $"fwd-{sent.Id}-{target}";
        var (status, copy) = await ForwardAsync(_demo, sent.Id, target, key);
        status.Should().Be(HttpStatusCode.Accepted);
        copy.Should().Contain(sent.FileName).And.Contain(target.ToString());
        (await _alice.DeleteAsync($"{Origin}/messages/{sent.Id}")).EnsureSuccessStatusCode();

        using var all = new AssertionScope();
        foreach (var channel in new[] { target, SeedData.DemoChannelId.Value })
        {
            var (refused, body) = await ForwardAsync(_bob, sent.Id, channel, key);
            refused.Should().Be(HttpStatusCode.Forbidden);
            body.Should().NotContain(sent.FileName);
        }

        (await ForwardAsync(_demo, sent.Id, target, key)).Should().Be((HttpStatusCode.Accepted, copy), "for who sent it nothing changed");
    }

    private static string Channel(Guid id) => $"/api/v1/channels/{id}";

    private static HttpClient Client(VibeChatApiFactory factory, string user)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Dev-User", user);
        return client;
    }

    /// <summary>Alice sends a file with a thumbnail and a link preview, and edits the text once.</summary>
    private async Task<Sent> SendAsync(string conversation)
    {
        var word = $"contrato{Guid.NewGuid():N}";
        var sent = new Sent(Guid.NewGuid(), await UploadAsync($"{word}.txt"), word);
        var response = await _alice.PostAsJsonAsync(
            $"{conversation}/messages",
            new { messageId = sent.Id, idempotencyKey = $"idem-{sent.Id:N}", body = sent.FirstText, attachmentIds = new[] { sent.File } });
        response.EnsureSuccessStatusCode();
        var sequence = (await JsonAsync(response)).GetProperty("sequence").GetInt64();
        (await _alice.PutAsJsonAsync($"{Origin}/messages/{sent.Id}", new { body = "segue" })).EnsureSuccessStatusCode();

        await using var db = factory.CreateMigratorDbContext();
        var now = DateTimeOffset.UtcNow;
        var file = await db.Attachments.IgnoreQueryFilters().SingleAsync(x => x.Id == sent.File);
        file.ThumbnailStatus = ThumbnailStatus.Ready;
        file.ThumbnailKey = $"{file.StorageKey}.webp";
        var preview = new LinkPreview
        {
            Id = Guid.NewGuid(),
            TenantId = SeedData.DemoTenantId,
            UrlHash = LinkPreviewPolicies.ComputeUrlHash($"https://example.com/{word}"),
            Url = $"https://example.com/{word}",
            Title = sent.PreviewTitle,
            ImageKey = $"link-previews/{word}",
            ImageContentType = "image/webp",
            FetchedAt = now,
            ExpiresAt = now.AddDays(1),
            Status = LinkPreviewStatus.Ready
        };
        db.LinkPreviews.Add(preview);
        db.MessageLinkPreviews.Add(new MessageLinkPreview
        {
            Id = Guid.NewGuid(),
            TenantId = SeedData.DemoTenantId,
            MessageId = new MessageId(sent.Id),
            ChannelId = SeedData.DemoChannelId,
            LinkPreviewId = preview.Id,
            CreatedAt = now
        });
        await db.SaveChangesAsync();
        return sent with { Sequence = sequence };
    }

    private async Task<Guid> UploadAsync(string fileName)
    {
        var content = "segue o contrato"u8.ToArray();
        var started = await _alice.PostAsJsonAsync(
            $"{Origin}/attachments",
            new { fileName, contentType = "text/plain", sizeBytes = content.Length });
        started.EnsureSuccessStatusCode();
        var upload = await JsonAsync(started);
        using var storage = new HttpClient();
        (await storage.PutAsync(upload.GetProperty("uploadUrl").GetString(), new ByteArrayContent(content))).EnsureSuccessStatusCode();
        var id = upload.GetProperty("attachmentId").GetGuid();
        (await _alice.PostAsJsonAsync($"{Origin}/attachments/{id}/complete", new { })).EnsureSuccessStatusCode();
        return id;
    }

    private async Task<Guid> CreatePrivateAsync()
    {
        var created = await _demo.PostAsJsonAsync($"{Workspace}/channels", new { name = $"gone-{Guid.NewGuid():N}"[..28], type = "Private" });
        created.EnsureSuccessStatusCode();
        return (await JsonAsync(created)).GetProperty("id").GetGuid();
    }

    private async Task AddBobAsync(Guid channel) =>
        (await _demo.PostAsJsonAsync($"{Workspace}/channels/{channel}/members", new { userId = SeedData.BobUserId.Value }))
            .EnsureSuccessStatusCode();

    private async Task<Guid> MoveAsync(string from, Guid message, Guid to, bool notice, string scope = "message")
    {
        var moved = await _demo.PostAsJsonAsync(
            $"{from}/messages/{message}/move",
            new { idempotencyKey = $"move-{Guid.NewGuid():N}", targetChannelId = to, leaveTombstone = notice, scope });
        moved.StatusCode.Should().Be(HttpStatusCode.OK, await moved.Content.ReadAsStringAsync());
        return (await JsonAsync(moved)).GetProperty("destinationMessageId").GetGuid();
    }

    private static async Task<(HttpStatusCode Status, string Body)> ForwardAsync(HttpClient client, Guid message, Guid to, string key)
    {
        using var response = await client.PostAsJsonAsync(
            $"{Workspace}/messages/{message}/forward", new { targetChannelIds = new[] { to }, idempotencyKey = key });
        return (response.StatusCode, await response.Content.ReadAsStringAsync());
    }

    private async Task<Guid> FileOfAsync(Guid message)
    {
        await using var db = factory.CreateMigratorDbContext();
        return await db.Attachments.IgnoreQueryFilters()
            .Where(x => x.MessageId == new MessageId(message))
            .Select(x => x.Id)
            .SingleAsync();
    }

    private static async Task ShouldReadAsync(HttpClient client, string path, string text)
    {
        var (status, body) = await GetAsync(client, path);
        status.Should().Be(HttpStatusCode.OK, path);
        body.Should().Contain(text, path);
    }

    private static async Task ShouldNotReadAsync(HttpClient client, string path, string text)
    {
        var (status, body) = await GetAsync(client, path);
        status.Should().Be(HttpStatusCode.Forbidden, path);
        body.Should().NotContain(text, path);
    }

    private static async Task<(HttpStatusCode Status, string Body)> GetAsync(HttpClient client, string path)
    {
        using var response = await client.GetAsync(path);
        return (response.StatusCode, await response.Content.ReadAsStringAsync());
    }

    private static async Task<JsonElement> JsonAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>()).Clone();

    private sealed record Sent(Guid Id, Guid File, string Word, long Sequence = 0)
    {
        public string FileName => $"{Word}.txt";
        public string FirstText => $"texto-{Word}";
        public string PreviewTitle => $"titulo-{Word}";
    }
}
