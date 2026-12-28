using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VibeChat.Administration;
using VibeChat.BuildingBlocks;
using VibeChat.Conversations;
using VibeChat.Files;
using VibeChat.Identity;
using VibeChat.Infrastructure;
using VibeChat.Messaging;
using VibeChat.SharedKernel;
using VibeChat.Tenancy;
using VibeChat.TestHost;

namespace VibeChat.IntegrationTests;

/// <summary>
/// BUG-037 — messages that reach the same conversation at the same time are all accepted, and <c>seq</c> has no
/// gap and no repetition. Each request comes from a different person: every request updates the profile of its
/// author, so the ones from a single person already run one at a time.
/// </summary>
[Collection(IntegrationCollection.Name)]
public sealed class ConversationSequenceIntegrationTests(VibeChatApiFactory factory) : IAsyncLifetime
{
    private static readonly string Workspace = $"/api/v1/workspaces/{SeedData.DemoWorkspaceId.Value}";
    private readonly List<UserId> _people = [];

    public Task InitializeAsync() => Task.CompletedTask;

    /// <summary>
    /// The demo workspace belongs to every test, and one of them expects Bob on the first page of its members.
    /// </summary>
    public async Task DisposeAsync()
    {
        var people = _people.ToArray();
        await using var db = factory.CreateMigratorDbContext();
        await db.WorkspaceMembers.IgnoreQueryFilters()
            .Where(x => people.Contains(x.UserId))
            .ExecuteDeleteAsync();
    }

    [Theory]
    [InlineData("send")]
    [InlineData("poll")]
    [InlineData("forward")]
    [InlineData("move")]
    [InlineData("pin")]
    [InlineData("import")]
    [InlineData("backup")]
    public async Task Writer_waits_for_the_message_in_flight_and_takes_the_next_number(string writer)
    {
        var admin = (await PeopleAsync(1, Role.Admin)).Single();
        var name = $"seq-{Guid.NewGuid():N}"[..16];
        var channel = await CreateChannelAsync(admin, name: name);
        var first = await IdAsync(await SendAsync(admin, channel));
        var write = await PrepareAsync(writer, admin, channel, name, first);

        await using var other = factory.CreateMigratorDbContext();
        await using var inFlight = await other.Database.BeginTransactionAsync();
        var counter = await other.ConversationSequences.IgnoreQueryFilters()
            .SingleAsync(x => x.ConversationId == new ChannelId(channel));
        other.Messages.Add(new Message
        {
            Id = MessageId.New(),
            TenantId = SeedData.DemoTenantId,
            ConversationId = counter.ConversationId,
            Sequence = ++counter.LastSequence,
            AuthorId = SeedData.BobUserId,
            Body = "ainda sem commit",
            CreatedAt = DateTimeOffset.UtcNow
        });
        await other.SaveChangesAsync();

        var written = write();
        (await StopsSomeoneAsync(other, written)).Should().BeTrue("the next number is only known when the message in flight is committed");
        await inFlight.CommitAsync();

        await JsonAsync(await written);
        await ShouldBeContiguousAsync(channel, 3);
    }

    [Theory]
    [InlineData("channel")]
    [InlineData("dm")]
    [InlineData("thread")]
    [InlineData("topic")]
    public async Task First_messages_of_a_conversation_can_arrive_together(string kind)
    {
        var people = await PeopleAsync(kind == "dm" ? 2 : 10);
        var (conversation, path) = await OpenAsync(kind, people);

        var sent = await TogetherAsync(10, i => PostMessageAsync(people[i % people.Length], path));

        var sequences = await Task.WhenAll(sent.Select(SequenceAsync));
        sequences.Order().Should().Equal(Enumerable.Range(1, 10).Select(x => (long)x));
        await ShouldBeContiguousAsync(conversation, 10);
    }

    [Fact]
    public async Task Replies_that_arrive_together_follow_the_thread_once_per_person()
    {
        var people = await PeopleAsync(5);
        var mentioned = await PersonAsync();
        var (thread, path) = await OpenAsync("thread", people);

        var replies = await TogetherAsync(10, i => PostMessageAsync(
            people[i % people.Length],
            path,
            $"olha isso {MentionTokens.UserBodyToken(mentioned.Id)}"));

        var sequences = await Task.WhenAll(replies.Select(SequenceAsync));
        await ShouldBeContiguousAsync(thread, 10);
        await using var db = factory.CreateMigratorDbContext();
        var follows = await db.ThreadSubscriptions.IgnoreQueryFilters().Where(x => x.ThreadId == thread).ToListAsync();
        follows.Select(x => x.UserId).Should().BeEquivalentTo(people.Append(mentioned).Select(x => x.Id));
        follows.Single(x => x.UserId == mentioned.Id).LastReadSeq.Should().Be(0, "being mentioned is not reading");
        for (var i = 0; i < people.Length; i++)
        {
            follows.Single(x => x.UserId == people[i].Id).LastReadSeq
                .Should().Be(Math.Max(sequences[i], sequences[i + people.Length]), "who replies has read up to the reply");
        }
    }

    [Fact]
    public async Task Topic_remembers_everyone_who_wrote_at_the_same_time()
    {
        var people = await PeopleAsync(8);
        var (topic, path) = await OpenAsync("topic", people);

        var sent = await TogetherAsync(people.Length, i => PostMessageAsync(people[i], path));

        await Task.WhenAll(sent.Select(SequenceAsync));
        await ShouldBeContiguousAsync(topic, people.Length);
        await using var db = factory.CreateMigratorDbContext();
        (await db.ChannelTopics.IgnoreQueryFilters().SingleAsync(x => x.Id == topic)).ParticipantIds
            .Split(',').Should().BeEquivalentTo(people.Select(x => x.Id.Value.ToString()));
    }

    [Fact]
    public async Task Forwards_to_the_same_channels_in_opposite_orders_all_succeed()
    {
        var people = await PeopleAsync(12);
        var source = await CreateChannelAsync(people[0]);
        var message = await IdAsync(await SendAsync(people[0], source));
        var targets = new[]
        {
            await CreateChannelAsync(people[0]),
            await CreateChannelAsync(people[0]),
            await CreateChannelAsync(people[0])
        };
        Guid[] opposite = [.. targets.Reverse()];

        var responses = await TogetherAsync(people.Length, i => ForwardAsync(people[i], message, i % 2 == 0 ? targets : opposite));

        for (var i = 0; i < responses.Length; i++)
        {
            (await JsonAsync(responses[i])).GetProperty("messages").EnumerateArray()
                .Select(x => x.GetProperty("channelId").GetGuid())
                .Should().Equal(i % 2 == 0 ? targets : opposite, "the answer keeps the order of the request");
        }

        foreach (var target in targets)
        {
            await ShouldBeContiguousAsync(target, people.Length);
        }
    }

    /// <summary>Bots, plugins and automations reach the writers without going through a profile.</summary>
    [Theory]
    [InlineData("send")]
    [InlineData("forward")]
    [InlineData("poll")]
    public async Task Same_idempotency_key_at_the_same_time_gives_the_same_message(string command)
    {
        var ana = await PersonAsync();
        var channel = await CreateChannelAsync(ana);
        var original = new MessageId(await IdAsync(await SendAsync(ana, await CreateChannelAsync(ana))));
        var (tenant, target, id) = (SeedData.DemoTenantId, new ChannelId(channel), MessageId.New());
        var key = $"mesma-{id.Value:N}";

        var ids = await Task.WhenAll(Enumerable.Range(0, 6).Select(async _ =>
        {
            await using var scope = await OpenScopeAsync();
            var messages = scope.ServiceProvider.GetRequiredService<IMessageWriter>();
            var written = command switch
            {
                "send" => (await messages.SendAsync(
                    new SendMessageCommand(tenant, ana.Id, target, id, key, "oi", null, null), default)).MessageId,
                "forward" => (await messages.ForwardAsync(
                    new ForwardMessageCommand(tenant, ana.Id, SeedData.DemoWorkspaceId, original, key, [target], null), default))
                    .Messages.Single().MessageId,
                _ => (await scope.ServiceProvider.GetRequiredService<IPollWriter>().CreateAsync(
                    new CreatePollCommand(tenant, ana.Id, target, id, key, "Quando?", ["Hoje", "Outro dia"], false, false, null),
                    default)).MessageId
            };
            await RlsSession.CommitAsync(scope.ServiceProvider.GetRequiredService<VibeChatDbContext>());
            return written;
        }));

        ids.Distinct().Should().ContainSingle();
        await ShouldBeContiguousAsync(channel, 1);
    }

    [Fact]
    public async Task Message_moved_by_several_people_at_the_same_time_goes_to_one_place()
    {
        var admins = await PeopleAsync(4, Role.Admin);
        var source = await CreateChannelAsync(admins[0]);
        var targets = new[] { await CreateChannelAsync(admins[0]), await CreateChannelAsync(admins[0]) };
        var message = await IdAsync(await SendAsync(admins[0], source));

        var moves = await TogetherAsync(admins.Length, i => MoveAsync(admins[i], source, message, targets[i % 2]));

        moves.Select(x => x.StatusCode).Should().BeEquivalentTo(
            [HttpStatusCode.OK, HttpStatusCode.Conflict, HttpStatusCode.Conflict, HttpStatusCode.Conflict]);
        await using var db = factory.CreateMigratorDbContext();
        (await db.Messages.IgnoreQueryFilters().CountAsync(x => x.MovedFromMessageId == new MessageId(message))).Should().Be(1);
    }

    [Fact]
    public async Task Everything_that_writes_to_a_channel_shares_the_same_count()
    {
        var admins = await PeopleAsync(10, Role.Admin);
        var others = await PeopleAsync(3);
        var channel = await CreateChannelAsync(admins[0], "Private");
        await JoinAsync(channel, [.. admins.Skip(1), others[0]]);
        var pinned = await IdAsync(await SendAsync(admins[0], channel));
        var source = await CreateChannelAsync(admins[0]);
        var moved = new[] { await IdAsync(await SendAsync(admins[0], source)), await IdAsync(await SendAsync(admins[0], source)) };
        var members = $"{Workspace}/channels/{channel}/members";
        Func<Person, Task<HttpResponseMessage>>[] writes =
        [
            x => SendAsync(x, channel),
            x => CreatePollAsync(x, channel),
            x => PinAsync(x, channel, pinned),
            x => x.Client.DeleteAsync($"{members}/{others[0].Id.Value}"),
            x => MoveAsync(x, source, moved[0], channel),
            x => x.Client.PostAsJsonAsync(members, new { userId = others[1].Id.Value }),
            x => MoveAsync(x, source, moved[1], channel),
            x => x.Client.PostAsJsonAsync(members, new { userId = others[2].Id.Value }),
            x => CreatePollAsync(x, channel),
            x => SendAsync(x, channel)
        ];

        var responses = await TogetherAsync(writes.Length, i => writes[i](admins[i]));

        responses.Should().OnlyContain(x => x.IsSuccessStatusCode);
        await ShouldBeContiguousAsync(channel, 1 + writes.Length);
    }

    [Fact]
    public async Task Group_accepts_someone_joining_someone_leaving_and_messages_together()
    {
        for (var round = 0; round < 3; round++)
        {
            var people = await PeopleAsync(5);
            var newcomer = await PersonAsync();
            var group = await IdAsync(await people[0].Client.PostAsJsonAsync(
                $"{Workspace}/group-dms",
                new { userIds = people.Skip(1).Select(x => x.Id.Value).ToArray() }));

            var responses = await TogetherAsync(people.Length, i => i switch
            {
                0 => people[0].Client.PostAsJsonAsync(
                    $"/api/v1/channels/{group}/participants",
                    new { userIds = new[] { newcomer.Id.Value } }),
                1 => people[1].Client.DeleteAsync($"/api/v1/channels/{group}/participants/me"),
                _ => SendAsync(people[i], group)
            });

            responses.Should().OnlyContain(x => x.IsSuccessStatusCode);
            await ShouldBeContiguousAsync(group, people.Length);
            await using var db = factory.CreateMigratorDbContext();
            var farewell = await db.Messages.IgnoreQueryFilters()
                .SingleAsync(x => x.ConversationId == new ChannelId(group) && x.AuthorId == people[1].Id);
            (await db.ChannelMembers.IgnoreQueryFilters()
                .SingleAsync(x => x.ChannelId == new ChannelId(group) && x.UserId == people[1].Id))
                .LeftSeq.Should().Be(farewell.Sequence, "the history of who left ends at the farewell");
        }
    }

    /// <summary>The outbox holds an attachment while it saves the scan or the thumbnail.</summary>
    [Fact]
    public async Task Message_that_waits_for_its_attachment_does_not_hold_the_others()
    {
        var people = await PeopleAsync(2);
        var channel = await CreateChannelAsync(people[0]);
        await using var outbox = factory.CreateMigratorDbContext();
        var file = await UploadedAsync(outbox, people[0], channel);
        await using var batch = await outbox.Database.BeginTransactionAsync();
        file.ScanAttempts++;
        await outbox.SaveChangesAsync();

        var withFile = SendFileAsync(people[0], channel, file);
        (await StopsSomeoneAsync(outbox, withFile)).Should().BeTrue("the outbox has the attachment");
        await JsonAsync(await SendAsync(people[1], channel).WaitAsync(TimeSpan.FromSeconds(10)));
        await batch.CommitAsync();

        await JsonAsync(await withFile);
        await ShouldBeContiguousAsync(channel, 2);
    }

    /// <summary>The move reads the pins before it waits for the destination (BUG-054).</summary>
    [Fact]
    public async Task Message_unpinned_while_its_move_waits_is_still_moved()
    {
        var people = await PeopleAsync(2, Role.Admin);
        var origin = await CreateChannelAsync(people[0]);
        var destination = await CreateChannelAsync(people[0]);
        var message = await IdAsync(await SendAsync(people[0], origin));
        await JsonAsync(await SendAsync(people[0], destination));
        (await PinAsync(people[0], origin, message)).EnsureSuccessStatusCode();
        await using var other = factory.CreateMigratorDbContext();
        await using var inFlight = await other.Database.BeginTransactionAsync();
        await other.ConversationSequences.IgnoreQueryFilters()
            .Where(x => x.ConversationId == new ChannelId(destination))
            .ExecuteUpdateAsync(x => x.SetProperty(y => y.LastSequence, y => y.LastSequence));

        var move = MoveAsync(people[0], origin, message, destination);
        (await StopsSomeoneAsync(other, move)).Should().BeTrue("someone else is writing in the destination");
        (await people[1].Client.DeleteAsync($"/api/v1/channels/{origin}/messages/{message}/pin")).EnsureSuccessStatusCode();
        await inFlight.CommitAsync();

        await JsonAsync(await move);
        await ShouldBeContiguousAsync(destination, 2);
    }

    [Fact]
    public async Task Attachment_sent_twice_at_the_same_time_stays_in_one_message()
    {
        var ana = await PersonAsync();
        var channel = await CreateChannelAsync(ana);
        await using var db = factory.CreateMigratorDbContext();
        var file = await UploadedAsync(db, ana, channel);

        var results = await Task.WhenAll(Enumerable.Range(0, 4).Select(async _ =>
        {
            await using var scope = await OpenScopeAsync();
            var id = MessageId.New();
            try
            {
                await scope.ServiceProvider.GetRequiredService<IMessageWriter>().SendAsync(
                    new SendMessageCommand(
                        SeedData.DemoTenantId, ana.Id, new ChannelId(channel), id, $"seq-{id}", "", null, null, [file.Id]),
                    default);
                await RlsSession.CommitAsync(scope.ServiceProvider.GetRequiredService<VibeChatDbContext>());
                return true;
            }
            catch (InvalidOperationException)
            {
                return false;
            }
        }));

        results.Count(x => x).Should().Be(1);
        await ShouldBeContiguousAsync(channel, 1);
    }

    /// <summary>A number spent without a message is an unread that never clears.</summary>
    [Fact]
    public async Task Number_is_only_spent_when_the_message_is_saved()
    {
        var conversation = new ChannelId(Guid.NewGuid());

        (await NextAsync(conversation, save: false)).Should().Be(1);
        (await NextAsync(conversation, save: true)).Should().Be(1);
        (await NextAsync(conversation, save: true)).Should().Be(2);
    }

    /// <summary>An automation commits between two posts, and other people write in the meantime.</summary>
    [Fact]
    public async Task Same_scope_sees_what_others_wrote_between_its_transactions()
    {
        var conversation = new ChannelId(Guid.NewGuid());
        await using var scope = await OpenScopeAsync();
        var db = scope.ServiceProvider.GetRequiredService<VibeChatDbContext>();
        var sequences = scope.ServiceProvider.GetRequiredService<IConversationSequenceStore>();

        (await sequences.NextAsync(SeedData.DemoTenantId, conversation, default)).Should().Be(1);
        await db.SaveChangesAsync();
        await RlsSession.CommitAsync(db);
        (await NextAsync(conversation, save: true)).Should().Be(2);
        await RlsSession.EnsureAppliedAsync(db, scope.ServiceProvider.GetRequiredService<ITenantContext>(), default);

        (await sequences.NextAsync(SeedData.DemoTenantId, conversation, default)).Should().Be(3);
    }

    private async Task<long> NextAsync(ChannelId conversation, bool save)
    {
        await using var scope = await OpenScopeAsync();
        var db = scope.ServiceProvider.GetRequiredService<VibeChatDbContext>();
        var sequence = await scope.ServiceProvider.GetRequiredService<IConversationSequenceStore>()
            .NextAsync(SeedData.DemoTenantId, conversation, default);
        if (save)
        {
            await db.SaveChangesAsync();
        }

        await RlsSession.CommitAsync(db);
        return sequence;
    }

    private async Task<AsyncServiceScope> OpenScopeAsync()
    {
        var scope = factory.Services.CreateAsyncScope();
        var tenant = scope.ServiceProvider.GetRequiredService<ITenantContext>();
        tenant.SetTenant(SeedData.DemoTenantId);
        await RlsSession.EnsureAppliedAsync(scope.ServiceProvider.GetRequiredService<VibeChatDbContext>(), tenant, default);
        return scope;
    }

    /// <summary>Postgres knows whether somebody is waiting for the transaction open in <paramref name="inFlight"/>.</summary>
    private static async Task<bool> StopsSomeoneAsync(VibeChatDbContext inFlight, Task request)
    {
        for (var attempt = 0; attempt < 200 && !request.IsCompleted; attempt++)
        {
            await Task.Delay(50);
            if (await inFlight.Database.SqlQuery<bool>(
                $"""
                SELECT EXISTS (
                    SELECT 1 FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY (pg_blocking_pids(pid))
                ) AS "Value"
                """).SingleAsync())
            {
                return true;
            }
        }

        return false;
    }

    /// <summary>Leaves everything ready for the one request that adds a message to the channel.</summary>
    private static async Task<Func<Task<HttpResponseMessage>>> PrepareAsync(
        string writer,
        Person admin,
        Guid channel,
        string channelName,
        Guid pinned)
    {
        switch (writer)
        {
            case "forward":
                var original = await IdAsync(await SendAsync(admin, await CreateChannelAsync(admin)));
                return () => ForwardAsync(admin, original, [channel]);
            case "move":
                var source = await CreateChannelAsync(admin);
                var moved = await IdAsync(await SendAsync(admin, source));
                return () => MoveAsync(admin, source, moved, channel);
            case "import":
                var import = $"{Workspace}/imports/{await IdAsync(await PostWithKeyAsync(admin, $"{Workspace}/imports", JsonContent.Create(ImportOf(channelName))))}";
                await JsonAsync(await admin.Client.PostAsync($"{import}/plan", null));
                await JsonAsync(await admin.Client.PostAsync($"{import}/execute", null));
                return () => admin.Client.PostAsync($"{import}/publish", null);
            case "backup":
                var zip = new ByteArrayContent(BackupOf(channel, admin.Id));
                zip.Headers.ContentType = new MediaTypeHeaderValue("application/zip");
                return () => PostWithKeyAsync(admin, $"{Workspace}/chat-backup/import/execute?confirm=true", zip);
            case "poll":
                return () => CreatePollAsync(admin, channel);
            case "pin":
                return () => PinAsync(admin, channel, pinned);
            default:
                return () => SendAsync(admin, channel);
        }
    }

    private static object ImportOf(string channelName) => new
    {
        adapter = "vibechat",
        document = new
        {
            format = "vibechat.import.v1",
            principals = new[] { new { externalId = "U1", displayName = "Ada Import", role = "Member" } },
            channels = new[] { new { externalId = "C1", name = channelName, kind = "public" } },
            messages = new[]
            {
                new { externalId = "M1", channelExternalId = "C1", authorExternalId = "U1", body = "importada", createdAt = "2020-01-02T03:04:05Z" }
            }
        }
    };

    private static byte[] BackupOf(Guid channel, UserId author)
    {
        var now = DateTimeOffset.UtcNow;
        ChatBackupMessageEntry[] messages = [new(Guid.NewGuid(), channel, 1, author.Value, "restaurada", false, null, null, now, null, null, null)];
        return ChatBackupPackage.Compose(Guid.NewGuid(), SeedData.DemoWorkspaceId.Value, now, false, false, new Dictionary<string, byte[]>
        {
            [ChatBackupPackage.MessagesEntry] = JsonSerializer.SerializeToUtf8Bytes(messages, ChatBackupPackage.Json)
        });
    }

    private static Task<HttpResponseMessage> PostWithKeyAsync(Person person, string path, HttpContent content)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, path) { Content = content };
        request.Headers.Add("Idempotency-Key", $"seq-{Guid.NewGuid():N}");
        return person.Client.SendAsync(request);
    }

    private static Task<HttpResponseMessage[]> TogetherAsync(int count, Func<int, Task<HttpResponseMessage>> request) =>
        Task.WhenAll(Enumerable.Range(0, count).Select(request));

    private async Task<(Guid Conversation, string Path)> OpenAsync(string kind, Person[] people)
    {
        switch (kind)
        {
            case "dm":
                var direct = await IdAsync(await people[0].Client.PostAsJsonAsync(
                    $"{Workspace}/dms",
                    new { userId = people[1].Id.Value }));
                return (direct, $"/api/v1/channels/{direct}/messages");
            case "thread":
                var parent = await CreateChannelAsync(people[0]);
                var root = await IdAsync(await SendAsync(people[0], parent));
                var thread = await IdAsync(await people[0].Client.PostAsJsonAsync(
                    $"/api/v1/channels/{parent}/messages/{root}/threads",
                    new { }));
                return (thread, $"/api/v1/threads/{thread}/messages");
            case "topic":
                var topic = await IdAsync(await people[0].Client.PostAsJsonAsync(
                    $"/api/v1/channels/{await CreateChannelAsync(people[0], layout: "Topics")}/topics",
                    new { title = "Juntos", idempotencyKey = $"topico-{Guid.NewGuid():N}" }));
                return (topic, $"/api/v1/topics/{topic}/messages");
            default:
                var channel = await CreateChannelAsync(people[0]);
                return (channel, $"/api/v1/channels/{channel}/messages");
        }
    }

    private static async Task<Guid> CreateChannelAsync(Person person, string type = "Public", string? layout = null, string? name = null) =>
        await IdAsync(await person.Client.PostAsJsonAsync(
            $"{Workspace}/channels",
            new { name = name ?? $"seq-{Guid.NewGuid():N}"[..16], type, spaceId = SeedData.DemoSpaceGeralId, layout }));

    private static Task<HttpResponseMessage> SendAsync(Person person, Guid channel) =>
        PostMessageAsync(person, $"/api/v1/channels/{channel}/messages");

    private static Task<HttpResponseMessage> SendFileAsync(Person person, Guid channel, Attachment file)
    {
        var messageId = Guid.NewGuid();
        return person.Client.PostAsJsonAsync(
            $"/api/v1/channels/{channel}/messages",
            new { messageId, idempotencyKey = $"seq-{messageId:N}", body = "", attachmentIds = new[] { file.Id } });
    }

    private static async Task<Attachment> UploadedAsync(VibeChatDbContext db, Person person, Guid channel)
    {
        var file = new Attachment
        {
            Id = Guid.NewGuid(),
            TenantId = SeedData.DemoTenantId,
            ChannelId = new ChannelId(channel),
            UploadedBy = person.Id,
            FileName = "ata.txt",
            ContentType = "text/plain",
            SizeBytes = 2,
            StorageKey = $"seq/{Guid.NewGuid():N}",
            Status = AttachmentStatus.Ready,
            CreatedAt = DateTimeOffset.UtcNow,
            ReadyAt = DateTimeOffset.UtcNow
        };
        db.Attachments.Add(file);
        await db.SaveChangesAsync();
        return file;
    }

    private static Task<HttpResponseMessage> PostMessageAsync(Person person, string path, string body = "oi")
    {
        var messageId = Guid.NewGuid();
        return person.Client.PostAsJsonAsync(path, new { messageId, idempotencyKey = $"seq-{messageId:N}", body });
    }

    private static Task<HttpResponseMessage> CreatePollAsync(Person person, Guid channel)
    {
        var messageId = Guid.NewGuid();
        return person.Client.PostAsJsonAsync(
            $"/api/v1/channels/{channel}/polls",
            new { messageId, idempotencyKey = $"seq-{messageId:N}", question = "Quando?", options = new[] { "Hoje", "Outro dia" } });
    }

    private static Task<HttpResponseMessage> ForwardAsync(Person person, Guid message, Guid[] targetChannelIds) =>
        person.Client.PostAsJsonAsync(
            $"{Workspace}/messages/{message}/forward",
            new { targetChannelIds, idempotencyKey = $"seq-{Guid.NewGuid():N}" });

    private static Task<HttpResponseMessage> MoveAsync(Person person, Guid source, Guid message, Guid targetChannelId) =>
        person.Client.PostAsJsonAsync(
            $"/api/v1/channels/{source}/messages/{message}/move",
            new { idempotencyKey = $"seq-{Guid.NewGuid():N}", targetChannelId });

    private static Task<HttpResponseMessage> PinAsync(Person person, Guid channel, Guid message) =>
        person.Client.PostAsync($"/api/v1/channels/{channel}/messages/{message}/pin", null);

    private static async Task<JsonElement> JsonAsync(HttpResponseMessage response)
    {
        response.IsSuccessStatusCode.Should().BeTrue($"{response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static async Task<Guid> IdAsync(HttpResponseMessage response) =>
        (await JsonAsync(response)).GetProperty("id").GetGuid();

    private static async Task<long> SequenceAsync(HttpResponseMessage response) =>
        (await JsonAsync(response)).GetProperty("sequence").GetInt64();

    /// <summary>The answer leaves just before the commit, so the last rows can take a moment to show up.</summary>
    private async Task ShouldBeContiguousAsync(Guid conversation, int count)
    {
        await using var db = factory.CreateMigratorDbContext();
        var id = new ChannelId(conversation);
        long[] sequences = [];
        for (var attempt = 0; attempt < 50 && sequences.Length < count; attempt++)
        {
            await Task.Delay(attempt == 0 ? 0 : 50);
            sequences = await db.Messages.IgnoreQueryFilters().AsNoTracking()
                .Where(x => x.ConversationId == id)
                .Select(x => x.Sequence)
                .Order()
                .ToArrayAsync();
        }

        sequences.Should().Equal(Enumerable.Range(1, count).Select(x => (long)x));
        (await db.ConversationSequences.IgnoreQueryFilters().AsNoTracking().SingleAsync(x => x.ConversationId == id))
            .LastSequence.Should().Be(count);
    }

    private async Task JoinAsync(Guid channel, IEnumerable<Person> people)
    {
        await using var db = factory.CreateMigratorDbContext();
        db.ChannelMembers.AddRange(people.Select(x => new ChannelMember
        {
            Id = Guid.NewGuid(),
            TenantId = SeedData.DemoTenantId,
            ChannelId = new ChannelId(channel),
            UserId = x.Id,
            JoinedAt = DateTimeOffset.UtcNow
        }));
        await db.SaveChangesAsync();
    }

    private async Task<Person> PersonAsync() => (await PeopleAsync(1)).Single();

    private async Task<Person[]> PeopleAsync(int count, Role role = Role.Member)
    {
        await using var db = factory.CreateMigratorDbContext();
        var now = DateTimeOffset.UtcNow;
        var people = Enumerable.Range(0, count).Select(_ =>
        {
            var id = UserId.New();
            var name = $"{id.Value:N}";
            var email = $"{name}@vibechat.local";
            db.UserProfiles.Add(new UserProfile
            {
                Id = id,
                Subject = $"dev:{name}",
                Email = email,
                DisplayName = "Pessoa de teste",
                CreatedAt = now,
                UpdatedAt = now
            });
            db.WorkspaceMembers.Add(new WorkspaceMember
            {
                Id = Guid.NewGuid(),
                TenantId = SeedData.DemoTenantId,
                WorkspaceId = SeedData.DemoWorkspaceId,
                UserId = id,
                Role = role,
                JoinedAt = now
            });
            var client = factory.CreateClient();
            client.DefaultRequestHeaders.Add("X-Dev-User", name);
            client.DefaultRequestHeaders.Add("X-Dev-Email", email);
            return new Person(id, client);
        }).ToArray();
        await db.SaveChangesAsync();
        _people.AddRange(people.Select(x => x.Id));
        return people;
    }

    private sealed record Person(UserId Id, HttpClient Client);
}
