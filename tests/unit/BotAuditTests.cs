using System.Text.Json;
using FluentAssertions;
using VibeChat.AI;
using VibeChat.BuildingBlocks;
using VibeChat.Integrations;
using VibeChat.SharedKernel;

namespace VibeChat.UnitTests;

public sealed class BotAuditTests
{
    private const string Canary = "sk-live-CANARY";
    private const string Thought = "raciocinio CANARY-COT";

    [Fact]
    public void Redaction_drops_secrets_chain_of_thought_and_full_prompt()
    {
        using var body = JsonDocument.Parse(Sample(includeCorrelation: true));
        BotAuditPolicies.TryNormalize(body.RootElement, out var draft, out var error).Should().BeTrue(error);
        draft!.Omitted.Should().Contain("chain_of_thought").And.Contain("prompt");
        var stored = JsonSerializer.Serialize(draft, BotAuditPolicies.JsonOptions);
        stored.Should().NotContain(Canary).And.NotContain(Thought).And.NotContain("CANARY-PROMPT");
        draft.Tools.Single().ArgumentsJson.Should().Contain("[redacted]").And.NotContain(Canary);
        draft.Transcript.Should().NotContain(Canary);
        BotAuditPolicies.ContainsSecret(draft.Transcript).Should().BeFalse();
    }

    [Theory]
    [InlineData("sk-live-CANARY", true)]
    [InlineData("chave=sk-live-CANARY", true)]
    [InlineData("q=%22sk-live-CANARY", true)]
    [InlineData(@"{\u0022key\u0022:\u0022sk-live-CANARY\u0022}", true)]
    [InlineData(@"linha\nsk-live-CANARY", true)]
    [InlineData("vc_int_abc123", true)]
    [InlineData("chavevc_int_abc123", true)]
    [InlineData("Bearer abc.def-123", true)]
    [InlineData("helpdesk-policy", false)]
    [InlineData("task-manager", false)]
    [InlineData("risk-assessment", false)]
    public void The_name_of_a_tool_is_not_taken_for_a_key(string text, bool secret)
    {
        BotAuditPolicies.ContainsSecret(text).Should().Be(secret);
    }

    [Fact]
    public void Tool_effect_without_causation_fails_closed()
    {
        using var body = JsonDocument.Parse(Sample(includeCorrelation: false));
        BotAuditPolicies.TryNormalize(body.RootElement, out var draft, out var error).Should().BeFalse();
        draft.Should().BeNull();
        error.Should().Be(BotAuditErrors.CorrelationRequired);
    }

    [Fact]
    public void Metrics_aggregate_counts_without_identity_fields()
    {
        var metrics = BotAuditPolicies.Aggregate(
        [
            new BotAuditMetricSample("completed", 10, 0.25m, 4, 2, 0, 1, 2, 0, 1, 0, 0, 0),
            new BotAuditMetricSample("failed", 30, 0.75m, 6, 1, 1, 0, 0, 1, 0, 2, 3, 1),
            new BotAuditMetricSample("completed", 20, 0m, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0)
        ]);
        metrics.Runs.Should().Be(3);
        metrics.Success.Should().Be(2);
        metrics.Errors.Should().Be(1);
        metrics.P95LatencyMs.Should().Be(30);
        metrics.EstimatedCostUsd.Should().Be(1.00m);
        metrics.ToolDenies.Should().Be(1);
        metrics.PolicyDenies.Should().Be(1);
        metrics.RetrievalDenied.Should().Be(1);
        JsonSerializer.Serialize(metrics).Should().NotContain("user").And.NotContain("prompt");
    }

    [Fact]
    public void Purge_keeps_the_audit_row_when_only_the_transcript_expires()
    {
        var now = DateTimeOffset.Parse("2026-12-07T12:00:00Z");
        BotAuditPolicies.MayPurgeTranscript(now.AddHours(-1), now, legalHold: false).Should().BeTrue();
        BotAuditPolicies.MayPurgeTranscript(now.AddHours(1), now, legalHold: false).Should().BeFalse();
        BotAuditPolicies.MayPurgeTranscript(now.AddHours(-1), now, legalHold: true).Should().BeFalse();
    }

    [Fact]
    public void Audit_read_is_not_implied_by_bot_management()
    {
        RolePermissionCatalog.For(Role.Auditor).Should().Contain(Permissions.Ai.AuditRead);
        RolePermissionCatalog.For(Role.Auditor).Should().NotContain(Permissions.Ai.ManageBots);
        RolePermissionCatalog.For(Role.Admin).Should().Contain(Permissions.Ai.AuditRead).And.Contain(Permissions.Ai.ManageBots);
        RolePermissionCatalog.For(Role.Member).Should().NotContain(Permissions.Ai.AuditRead);
        RolePermissionCatalog.For(Role.Bot).Should().NotContain(Permissions.Ai.AuditRead);
        PublicEventCatalog.Versions.Select(version => version.EventType).Should().Contain(
        [
            PublicEventCatalog.BotRunStarted,
            PublicEventCatalog.BotRunCompleted,
            PublicEventCatalog.BotToolRequested,
            PublicEventCatalog.BotToolCompleted,
            PublicEventCatalog.BotApprovalDecided,
            PublicEventCatalog.BotPolicyDenied
        ]);
    }

    private static string Sample(bool includeCorrelation)
    {
        var correlation = "00000000-0000-0000-0000-000000000011";
        var causation = includeCorrelation ? "00000000-0000-0000-0000-000000000013" : "";
        return $$"""
        {
          "botId": "00000000-0000-0000-0000-000000000008",
          "botVersion": 1,
          "promptSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          "parametersHash": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
          "provider": "mock",
          "modelId": "mock",
          "correlationId": "{{correlation}}",
          "status": "completed",
          "stopReason": "completed",
          "promptTokens": 12,
          "completionTokens": 4,
          "estimatedCostUsd": 0.02,
          "latencyMs": 40,
          "citationCount": 1,
          "retrievalDeniedCount": 1,
          "chainOfThought": "{{Thought}}",
          "prompt": "prompt integral CANARY-PROMPT",
          "transcript": "fala {{Canary}}",
          "tools": [{
            "toolName": "stock",
            "schemaHash": "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
            "status": "completed",
            "effect": "completed",
            "correlationId": "{{correlation}}",
            "causationId": "{{causation}}",
            "arguments": { "sku": "1", "apiKey": "{{Canary}}" },
            "result": { "qty": 2 },
            "latencyMs": 5
          }],
          "approvals": [{
            "correlationId": "{{correlation}}",
            "causationId": "{{causation}}",
            "decision": "approved",
            "reasonCode": "approval.granted"
          }],
          "decisions": [{
            "correlationId": "{{correlation}}",
            "outcome": "deny",
            "reasonCode": "policy.deny"
          }]
        }
        """;
    }
}
