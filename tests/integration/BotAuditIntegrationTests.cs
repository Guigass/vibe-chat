using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using VibeChat.Administration;
using VibeChat.AI;
using VibeChat.Infrastructure;
using VibeChat.Integrations;
using VibeChat.SharedKernel;
using VibeChat.TestHost;

namespace VibeChat.IntegrationTests;

[Collection(IntegrationCollection.Name)]
public sealed class BotAuditIntegrationTests(VibeChatApiFactory factory)
{
    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNameCaseInsensitive = true };
    private static readonly Guid WorkspaceId = SeedData.DemoWorkspaceId.Value;
    private const string Canary = "sk-live-CANARY";
    private const string Thought = "raciocinio CANARY-COT";
    private const string Prompt = "prompt integral CANARY-PROMPT";

    [Fact]
    public async Task Disabled_flag_does_not_store_a_run()
    {
        using var host = AuditHost(false, false);
        using var admin = Client(host, "demo");
        await using var db = factory.CreateMigratorDbContext();
        var before = await db.BotRuns.IgnoreQueryFilters().CountAsync();
        var response = await SendAsync(admin, RunsUrl(WorkspaceId), Sample(true), "audit-off-1");
        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await response.Content.ReadAsStringAsync()).Should().Contain(BotAuditErrors.Disabled);
        (await db.BotRuns.IgnoreQueryFilters().CountAsync()).Should().Be(before);
    }

    [Fact]
    public async Task Record_explains_the_run_without_secret_prompt_or_thought()
    {
        using var host = AuditHost(true, true);
        using var admin = Client(host, "demo");
        using var member = Client(host, "alice");
        var missing = await SendAsync(admin, RunsUrl(WorkspaceId), Sample(false), "audit-miss-corr");
        missing.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await missing.Content.ReadAsStringAsync()).Should().Contain(BotAuditErrors.CorrelationRequired);

        var created = await SendAsync(admin, RunsUrl(WorkspaceId), Sample(true), "audit-record-1");
        created.StatusCode.Should().Be(HttpStatusCode.Created, await created.Content.ReadAsStringAsync());
        var run = (await created.Content.ReadFromJsonAsync<RunDto>(JsonOptions))!;
        var replay = await SendAsync(admin, RunsUrl(WorkspaceId), Sample(true), "audit-record-1");
        (await replay.Content.ReadFromJsonAsync<RunDto>(JsonOptions))!.Id.Should().Be(run.Id);

        var body = await created.Content.ReadAsStringAsync();
        body.Should().NotContain(Canary).And.NotContain(Thought).And.NotContain(Prompt);
        body.Should().Contain("transcriptStored");
        run.Omitted.Should().Contain("chain_of_thought").And.Contain("prompt");

        var denied = await member.GetAsync(RunsUrl(WorkspaceId));
        denied.StatusCode.Should().Be(HttpStatusCode.Forbidden);

        var metrics = await admin.GetStringAsync($"{Root(WorkspaceId)}/metrics");
        metrics.Should().Contain("\"runs\":");
        metrics.Should().NotContain(Canary).And.NotContain(Prompt);
        var exported = await admin.GetStringAsync($"{Root(WorkspaceId)}/export");
        exported.Should().Contain(run.Id.ToString()).And.NotContain(Canary).And.NotContain(Thought).And.NotContain(Prompt);

        await using var db = factory.CreateMigratorDbContext();
        var stored = await db.BotToolCalls.IgnoreQueryFilters().Where(x => x.RunId == run.Id).ToListAsync();
        stored.Should().ContainSingle();
        stored[0].ArgumentsJson.Should().NotContain(Canary);
        var approval = await db.BotApprovals.IgnoreQueryFilters().SingleAsync(x => x.RunId == run.Id);
        approval.CausationId.Should().Be(stored[0].CausationId);
        approval.CorrelationId.Should().Be(stored[0].CorrelationId);
        var events = await db.OutboxMessages.IgnoreQueryFilters().Where(x => x.Payload.Contains(run.Id.ToString())).ToListAsync();
        events.Should().Contain(x => x.Type == PublicEventCatalog.BotRunStarted);
        events.Should().Contain(x => x.Type == PublicEventCatalog.BotRunCompleted);
        events.Should().Contain(x => x.Type == PublicEventCatalog.BotToolCompleted);
        events.Should().Contain(x => x.Type == PublicEventCatalog.BotApprovalDecided);
        events.Should().Contain(x => x.Type == PublicEventCatalog.BotPolicyDenied);
        events.Should().OnlyContain(x => !x.Payload.Contains(Canary) && !x.Payload.Contains(Thought) && !x.Payload.Contains(Prompt));
        var audits = await db.AuditEvents.IgnoreQueryFilters().Where(x => x.MetadataJson.Contains(run.Id.ToString())).ToListAsync();
        audits.Should().NotBeEmpty();
        audits.Should().OnlyContain(x => !x.MetadataJson.Contains(Canary) && !x.MetadataJson.Contains(Prompt) && !x.MetadataJson.Contains(Thought));
        (await db.BotRuns.IgnoreQueryFilters().CountAsync(x => x.Id == run.Id)).Should().Be(1);
    }

    [Fact]
    public async Task Purge_removes_expired_transcript_and_keeps_the_run_under_hold()
    {
        using var host = AuditHost(true, true);
        using var admin = Client(host, "demo");
        var created = await SendAsync(admin, RunsUrl(WorkspaceId), Sample(true), "audit-purge-1");
        created.StatusCode.Should().Be(HttpStatusCode.Created, await created.Content.ReadAsStringAsync());
        var run = (await created.Content.ReadFromJsonAsync<RunDto>(JsonOptions))!;

        await using var db = factory.CreateMigratorDbContext();
        var transcript = await db.BotRunTranscripts.IgnoreQueryFilters().SingleAsync(x => x.RunId == run.Id);
        transcript.Body.Should().NotContain(Canary);
        transcript.ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(-5);
        var hold = new LegalHold
        {
            Id = Guid.NewGuid(),
            TenantId = SeedData.DemoTenantId,
            WorkspaceId = SeedData.DemoWorkspaceId,
            ScopeKind = LegalHoldScope.Workspace,
            Reason = "audit-hold",
            Status = LegalHoldStatus.Active,
            RequestedBy = SeedData.DemoUserId,
            CreatedAt = DateTimeOffset.UtcNow,
            ActivatedAt = DateTimeOffset.UtcNow,
            IdempotencyKey = $"hold-{transcript.Id:N}"
        };
        db.LegalHolds.Add(hold);
        await db.SaveChangesAsync();

        var held = await SendAsync(admin, $"{Root(WorkspaceId)}/purge", new { }, "audit-purge-held");
        held.StatusCode.Should().Be(HttpStatusCode.OK, await held.Content.ReadAsStringAsync());
        (await held.Content.ReadAsStringAsync()).Should().Contain("legal_hold");
        (await db.BotRunTranscripts.IgnoreQueryFilters().AnyAsync(x => x.RunId == run.Id)).Should().BeTrue();

        hold.Status = LegalHoldStatus.Released;
        await db.SaveChangesAsync();
        var purged = await SendAsync(admin, $"{Root(WorkspaceId)}/purge", new { }, "audit-purge-go");
        purged.StatusCode.Should().Be(HttpStatusCode.OK, await purged.Content.ReadAsStringAsync());
        (await db.BotRunTranscripts.IgnoreQueryFilters().AnyAsync(x => x.RunId == run.Id)).Should().BeFalse();
        (await db.BotRuns.IgnoreQueryFilters().AnyAsync(x => x.Id == run.Id)).Should().BeTrue();
        (await db.AuditEvents.IgnoreQueryFilters().AnyAsync(x => x.Action == "ai.bot.run" && x.MetadataJson.Contains(run.Id.ToString()))).Should().BeTrue();
    }

    private WebApplicationFactory<Program> AuditHost(bool enabled, bool transcript) =>
        factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Features:BotAudit:Enabled", enabled ? "true" : "false");
            builder.UseSetting("Features:BotTranscript:Enabled", transcript ? "true" : "false");
        });

    private static HttpClient Client(WebApplicationFactory<Program> host, string user)
    {
        var client = host.CreateClient();
        client.DefaultRequestHeaders.Add("X-Dev-User", user);
        return client;
    }

    private static async Task<HttpResponseMessage> SendAsync(HttpClient client, string url, object body, string key)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, url) { Content = JsonContent.Create(body) };
        request.Headers.Add("Idempotency-Key", key);
        return await client.SendAsync(request);
    }

    private static string Root(Guid workspaceId) => $"/api/v1/admin/ai/audit/workspaces/{workspaceId}";

    private static string RunsUrl(Guid workspaceId) => $"{Root(workspaceId)}/runs";

    private static object Sample(bool includeCorrelation)
    {
        var correlation = Guid.Parse("00000000-0000-0000-0000-000000000011");
        var causation = includeCorrelation ? Guid.Parse("00000000-0000-0000-0000-000000000013") : Guid.Empty;
        return new
        {
            botId = Guid.Parse("00000000-0000-0000-0000-000000000008"),
            botVersion = 1,
            promptSha256 = new string('a', 64),
            parametersHash = new string('b', 64),
            provider = "mock",
            modelId = "mock",
            correlationId = correlation,
            status = "completed",
            stopReason = "completed",
            promptTokens = 12,
            completionTokens = 4,
            estimatedCostUsd = 0.02m,
            latencyMs = 40,
            citationCount = 1,
            retrievalDeniedCount = 1,
            indexLagSeconds = 2,
            staleVectorCount = 1,
            deletePropagationCount = 1,
            chainOfThought = Thought,
            prompt = Prompt,
            transcript = $"fala {Canary}",
            tools = new[]
            {
                new
                {
                    toolName = "stock",
                    schemaHash = new string('c', 64),
                    status = "completed",
                    effect = "completed",
                    correlationId = correlation,
                    causationId = causation,
                    arguments = new Dictionary<string, string> { ["sku"] = "1", ["apiKey"] = Canary },
                    result = new { qty = 2 },
                    latencyMs = 5
                }
            },
            approvals = new[]
            {
                new { correlationId = correlation, causationId = causation, decision = "approved", reasonCode = "approval.granted" }
            },
            decisions = new[]
            {
                new { correlationId = correlation, outcome = "deny", reasonCode = "policy.deny" }
            }
        };
    }

    private sealed record RunDto(Guid Id, string[] Omitted, bool TranscriptStored);
}
