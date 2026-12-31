using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using VibeChat.Infrastructure;
using VibeChat.SharedKernel;
using VibeChat.TestHost;

namespace VibeChat.IntegrationTests;

/// <summary>BUG-053: the same idempotency key with another content is a 409 and writes nothing.</summary>
[Collection(IntegrationCollection.Name)]
public sealed class MessageIdempotencyConflictIntegrationTests(VibeChatApiFactory factory)
{
    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNameCaseInsensitive = true };
    private static readonly Guid DemoChannelId = SeedData.DemoChannelId.Value;

    private sealed record IdDto(Guid Id);

    private static object Send(Guid id, string key, string body) =>
        new { messageId = id, idempotencyKey = key, body };

    private HttpClient AliceClient()
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Dev-User", "alice");
        return client;
    }

    [Fact]
    public async Task Send_with_same_key_and_other_body_answers_409_and_keeps_the_first_message()
    {
        using var client = AliceClient();
        var id = Guid.NewGuid();
        var key = $"idem-conflict-{id:N}";
        var url = $"/api/v1/channels/{DemoChannelId}/messages";

        (await client.PostAsJsonAsync(url, Send(id, key, "primeiro")))
            .StatusCode.Should().Be(HttpStatusCode.Accepted);

        var otherId = Guid.NewGuid();
        var conflict = await client.PostAsJsonAsync(url, Send(otherId, key, "segundo"));
        conflict.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await conflict.Content.ReadAsStringAsync()).Should().Contain("IdempotencyConflict");

        await using var db = factory.CreateMigratorDbContext();
        (await db.Messages.IgnoreQueryFilters().CountAsync(x => x.Id == new MessageId(otherId))).Should().Be(0);
        (await db.Messages.IgnoreQueryFilters().SingleAsync(x => x.Id == new MessageId(id))).Body.Should().Be("primeiro");
    }

    [Fact]
    public async Task Send_repeated_with_same_content_and_a_new_message_id_still_returns_the_first_message()
    {
        using var client = AliceClient();
        var id = Guid.NewGuid();
        var key = $"idem-repeat-{id:N}";
        var url = $"/api/v1/channels/{DemoChannelId}/messages";

        var first = await client.PostAsJsonAsync(url, Send(id, key, "mesmo texto"));
        first.StatusCode.Should().Be(HttpStatusCode.Accepted);

        var otherId = Guid.NewGuid();
        var again = await client.PostAsJsonAsync(url, Send(otherId, key, "mesmo texto"));
        again.StatusCode.Should().Be(HttpStatusCode.Accepted);
        (await again.Content.ReadFromJsonAsync<IdDto>(JsonOptions))!.Id.Should().Be(id);

        await using var db = factory.CreateMigratorDbContext();
        (await db.Messages.IgnoreQueryFilters().CountAsync(x => x.Id == new MessageId(otherId))).Should().Be(0);
    }

    [Fact]
    public async Task Forward_with_same_key_and_other_comment_answers_409_and_sends_nothing_new()
    {
        using var client = AliceClient();
        var sourceId = Guid.NewGuid();
        (await client.PostAsJsonAsync(
                $"/api/v1/channels/{DemoChannelId}/messages",
                Send(sourceId, $"idem-fsrc-{sourceId:N}", "origem")))
            .StatusCode.Should().Be(HttpStatusCode.Accepted);

        var workspaceId = SeedData.DemoWorkspaceId.Value;
        var url = $"/api/v1/workspaces/{workspaceId}/messages/{sourceId}/forward";
        var key = $"idem-fwd-conflict-{sourceId:N}";

        (await client.PostAsJsonAsync(url, new { targetChannelIds = new[] { DemoChannelId }, comment = "um", idempotencyKey = key }))
            .StatusCode.Should().Be(HttpStatusCode.Accepted);
        var conflict = await client.PostAsJsonAsync(url, new { targetChannelIds = new[] { DemoChannelId }, comment = "dois", idempotencyKey = key });
        conflict.StatusCode.Should().Be(HttpStatusCode.Conflict);

        await using var db = factory.CreateMigratorDbContext();
        (await db.Messages.IgnoreQueryFilters().CountAsync(x => x.Body == "dois")).Should().Be(0);
    }

    [Fact]
    public async Task Poll_with_same_key_and_other_question_answers_409()
    {
        using var client = AliceClient();
        var id = Guid.NewGuid();
        var key = $"idem-poll-conflict-{id:N}";
        var url = $"/api/v1/channels/{DemoChannelId}/polls";

        (await client.PostAsJsonAsync(url, new { messageId = id, idempotencyKey = key, question = "Pergunta um?", options = new[] { "A", "B" } }))
            .StatusCode.Should().Be(HttpStatusCode.Accepted);

        var otherId = Guid.NewGuid();
        var conflict = await client.PostAsJsonAsync(url, new { messageId = otherId, idempotencyKey = key, question = "Pergunta dois?", options = new[] { "A", "B" } });
        conflict.StatusCode.Should().Be(HttpStatusCode.Conflict);

        var replay = await client.PostAsJsonAsync(url, new { messageId = Guid.NewGuid(), idempotencyKey = key, question = "Pergunta um?", options = new[] { "A", "B" } });
        replay.StatusCode.Should().Be(HttpStatusCode.Accepted);
        (await replay.Content.ReadFromJsonAsync<IdDto>(JsonOptions))!.Id.Should().Be(id);
    }
}
