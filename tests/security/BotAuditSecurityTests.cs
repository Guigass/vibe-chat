using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using VibeChat.AI;
using VibeChat.Infrastructure;
using VibeChat.SharedKernel;
using VibeChat.Tenancy;
using VibeChat.TestHost;

namespace VibeChat.SecurityTests;

[Collection(SecurityCollection.Name)]
public sealed class BotAuditSecurityTests(VibeChatApiFactory factory)
{
    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNameCaseInsensitive = true };
    private static readonly Guid WorkspaceId = SeedData.DemoWorkspaceId.Value;
    private const string Canary = "sk-live-CANARY";

    [Fact]
    public async Task Auditor_reads_metadata_member_cannot_and_other_tenant_is_hidden()
    {
        using var host = AuditHost();
        using var admin = Client(host, "demo");
        var created = await SendAsync(admin, RunsUrl(WorkspaceId), Sample(), "sec-audit-1");
        created.StatusCode.Should().Be(HttpStatusCode.Created, await created.Content.ReadAsStringAsync());
        var run = (await created.Content.ReadFromJsonAsync<IdDto>(JsonOptions))!;
        var createdBody = await created.Content.ReadAsStringAsync();
        createdBody.Should().NotContain(Canary).And.NotContain("CANARY-PROMPT");

        using var member = Client(host, "alice");
        (await member.GetAsync(RunsUrl(WorkspaceId))).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        var reported = await SendAsync(member, $"/api/v1/workspaces/{WorkspaceId}/ai/audit/runs/{run.Id}/reports", new { reasonCode = "unsafe", note = Canary }, "sec-report-1");
        reported.StatusCode.Should().Be(HttpStatusCode.Created, await reported.Content.ReadAsStringAsync());
        (await reported.Content.ReadAsStringAsync()).Should().NotContain(Canary);

        await using var db = factory.CreateMigratorDbContext();
        var bob = await db.WorkspaceMembers.SingleAsync(x => x.WorkspaceId == SeedData.DemoWorkspaceId && x.UserId == SeedData.BobUserId);
        var previous = bob.Role;
        bob.Role = Role.Auditor;
        await db.SaveChangesAsync();
        try
        {
            using var auditor = Client(host, "bob");
            var detail = await auditor.GetAsync($"{RunsUrl(WorkspaceId)}/{run.Id}");
            detail.StatusCode.Should().Be(HttpStatusCode.OK, await detail.Content.ReadAsStringAsync());
            var text = await detail.Content.ReadAsStringAsync();
            text.Should().NotContain(Canary).And.NotContain("CANARY-PROMPT").And.NotContain("fala");
            (await auditor.SendAsync(new HttpRequestMessage(HttpMethod.Post, RunsUrl(WorkspaceId))
            {
                Content = JsonContent.Create(Sample()),
                Headers = { { "Idempotency-Key", "sec-auditor-write" } }
            })).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }
        finally
        {
            bob.Role = previous;
            await db.SaveChangesAsync();
        }

        var foreign = await SeedForeignWorkspaceAsync();
        var hidden = await admin.GetAsync($"{RunsUrl(WorkspaceId)}/{run.Id}");
        hidden.StatusCode.Should().Be(HttpStatusCode.OK);
        var cross = await admin.GetAsync(RunsUrl(foreign));
        cross.StatusCode.Should().Be(HttpStatusCode.OK);
        (await cross.Content.ReadAsStringAsync()).Should().NotContain(run.Id.ToString()).And.NotContain(Canary);
        (await db.BotRunReports.IgnoreQueryFilters().Where(x => x.RunId == run.Id).Select(x => x.ReasonCode).ToListAsync())
            .Should().Equal("unsafe");
    }

    private WebApplicationFactory<Program> AuditHost() =>
        factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Features:BotAudit:Enabled", "true");
            builder.UseSetting("Features:BotTranscript:Enabled", "true");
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

    private static string RunsUrl(Guid workspaceId) => $"/api/v1/admin/ai/audit/workspaces/{workspaceId}/runs";

    private async Task<Guid> SeedForeignWorkspaceAsync()
    {
        await using var db = factory.CreateMigratorDbContext();
        var now = DateTimeOffset.UtcNow;
        var workspaceId = VibeChat.SharedKernel.WorkspaceId.New();
        db.Workspaces.Add(new Workspace
        {
            Id = workspaceId,
            TenantId = new TenantId(workspaceId.Value),
            Name = "Foreign bot audit",
            Slug = $"foreign-audit-{workspaceId.Value:N}",
            AiEnabled = false,
            CreatedAt = now
        });
        db.WorkspaceMembers.Add(new WorkspaceMember
        {
            Id = Guid.NewGuid(),
            TenantId = new TenantId(workspaceId.Value),
            WorkspaceId = workspaceId,
            UserId = SeedData.DemoUserId,
            Role = Role.WorkspaceOwner,
            JoinedAt = now
        });
        await db.SaveChangesAsync();
        return workspaceId.Value;
    }

    private static object Sample()
    {
        var correlation = Guid.Parse("10000000-0000-0000-0000-000000000011");
        var causation = Guid.Parse("10000000-0000-0000-0000-000000000013");
        return new
        {
            botId = Guid.Parse("10000000-0000-0000-0000-000000000008"),
            botVersion = 2,
            promptSha256 = new string('d', 64),
            parametersHash = new string('e', 64),
            provider = "mock",
            modelId = "mock",
            correlationId = correlation,
            status = "completed",
            stopReason = "completed",
            promptTokens = 3,
            completionTokens = 1,
            estimatedCostUsd = 0.01m,
            latencyMs = 15,
            prompt = "CANARY-PROMPT",
            transcript = $"fala {Canary}",
            tools = new[]
            {
                new
                {
                    toolName = "stock",
                    schemaHash = new string('f', 64),
                    status = "completed",
                    effect = "completed",
                    correlationId = correlation,
                    causationId = causation,
                    arguments = new Dictionary<string, string> { ["apiKey"] = Canary },
                    result = new { ok = true },
                    latencyMs = 1
                }
            },
            approvals = new[]
            {
                new { correlationId = correlation, causationId = causation, decision = "approved", reasonCode = "approval.granted" }
            }
        };
    }

    private sealed record IdDto(Guid Id);
}
