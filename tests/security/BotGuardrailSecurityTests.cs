using System.Net;
using System.Net.Http.Json;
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
public sealed class BotGuardrailSecurityTests(VibeChatApiFactory factory)
{
    [Fact]
    public async Task Member_is_refused_and_another_tenant_cannot_see_or_decide_an_approval()
    {
        using var host = factory.WithWebHostBuilder(builder => builder.UseSetting("Features:BotGuardrails:Enabled", "true"));
        using var admin = Client(host, "demo");
        using var member = Client(host, "alice");
        var demo = SeedData.DemoWorkspaceId.Value;
        var foreign = await SeedForeignWorkspaceAsync();
        var approvalId = Guid.NewGuid();
        await using var db = factory.CreateMigratorDbContext();
        db.BotApprovalRequests.Add(new BotApprovalRequest
        {
            Id = approvalId,
            TenantId = SeedData.DemoTenantId,
            WorkspaceId = SeedData.DemoWorkspaceId,
            BotId = Guid.NewGuid(),
            ServerId = Guid.NewGuid(),
            ToolName = "stock",
            Impact = "write_reversible",
            RequestedBy = SeedData.DemoUserId,
            ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(5),
            CreatedAt = DateTimeOffset.UtcNow
        });
        await db.SaveChangesAsync();

        (await member.GetAsync($"{Root(demo)}/approvals")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await member.GetAsync($"{Root(demo)}/policy")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await DecideAsync(member, demo, approvalId)).StatusCode.Should().Be(HttpStatusCode.Forbidden);

        (await admin.GetStringAsync($"{Root(foreign)}/approvals")).Should().NotContain(approvalId.ToString());
        var cross = await DecideAsync(admin, foreign, approvalId);
        cross.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await cross.Content.ReadAsStringAsync()).Should().Contain(BotGuardrailErrors.ApprovalNotFound);
        (await db.BotApprovalRequests.IgnoreQueryFilters().AsNoTracking().SingleAsync(x => x.Id == approvalId))
            .Status.Should().Be(BotApprovalStatuses.Pending);
    }

    private static async Task<HttpResponseMessage> DecideAsync(HttpClient client, Guid workspace, Guid approvalId)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, $"{Root(workspace)}/approvals/{approvalId}/decision")
        {
            Content = JsonContent.Create(new { approve = true })
        };
        request.Headers.Add("Idempotency-Key", $"guard-sec-{Guid.NewGuid():N}");
        return await client.SendAsync(request);
    }

    private static string Root(Guid workspaceId) => $"/api/v1/admin/ai/guardrails/workspaces/{workspaceId}";

    private static HttpClient Client(WebApplicationFactory<Program> host, string user)
    {
        var client = host.CreateClient();
        client.DefaultRequestHeaders.Add("X-Dev-User", user);
        return client;
    }

    private async Task<Guid> SeedForeignWorkspaceAsync()
    {
        await using var db = factory.CreateMigratorDbContext();
        var now = DateTimeOffset.UtcNow;
        var workspaceId = VibeChat.SharedKernel.WorkspaceId.New();
        db.Workspaces.Add(new Workspace
        {
            Id = workspaceId,
            TenantId = new TenantId(workspaceId.Value),
            Name = "Foreign guardrails",
            Slug = $"foreign-guard-{workspaceId.Value:N}",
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
}
