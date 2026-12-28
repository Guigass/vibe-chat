using Microsoft.Extensions.Options;
using VibeChat.AI;
using VibeChat.Administration;
using VibeChat.Conversations;
using VibeChat.Infrastructure.Compliance;
using VibeChat.Tenancy;

namespace VibeChat.Infrastructure.Ai;

/// <summary>
/// "May this go through?" for everything a run sends or publishes. The workspace policy (B-160) decides when it is on;
/// the policy pack and DLP hold with it on or off.
/// </summary>
public sealed class BotRuntimeGates(
    IOptions<BotGuardrailOptions> guardrails,
    IBotPolicyEvaluator policy,
    PolicyPackService packs,
    DlpService dlp)
{
    private static readonly BotGateDecision Allowed = new(BotGuardrailOutcomes.Allow, BotGuardrailReasons.Allowed, 0, null);

    private static readonly BotGateDecision Blocked = new(BotGuardrailOutcomes.Deny, BotGuardrailReasons.DlpBlocked, 0, null);

    public bool PolicyEnabled => guardrails.Value.Enabled;

    /// <summary>Anything but <c>allow</c> is closed: a gate of a run has nobody to ask for an approval.</summary>
    public static bool Passes(BotGateDecision decision) =>
        string.Equals(decision.Outcome, BotGuardrailOutcomes.Allow, StringComparison.Ordinal);

    /// <param name="channel">Null when there is no conversation, as in an evaluation (B-162): what holds for a whole workspace holds there too.</param>
    /// <exception cref="InvalidOperationException">Nobody could read the policy. That is no decision, so the pass is tried again.</exception>
    public async Task<BotGateDecision> EvaluateAsync(Workspace workspace, Channel? channel, BotGateRequest request, CancellationToken ct)
    {
        if (PolicyEnabled)
        {
            var decision = await policy.EvaluateAsync(workspace.TenantId, workspace.Id, request, ct);
            return decision.ReasonCode == BotGuardrailReasons.EvaluatorUnavailable
                ? throw new InvalidOperationException("The policy evaluator is unavailable.")
                : decision;
        }

        if (request.Gate == BotGates.Input && await packs.BlocksAiAsync(workspace, ct))
        {
            return Allowed with { Outcome = BotGuardrailOutcomes.Deny, ReasonCode = BotGuardrailReasons.AiDisabledByPolicyPack };
        }

        return await AllowsTextAsync(workspace, channel, request.Text, ct) ? Allowed : Blocked;
    }

    /// <summary>DLP alone, for text no policy gate describes: a conversation line or a tool result.</summary>
    public async Task<bool> AllowsTextAsync(Workspace workspace, Channel? channel, string? text, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(text) || !dlp.Enabled)
        {
            return true;
        }

        var outcome = await dlp.EvaluateAsync(
            workspace.TenantId, workspace.Id, channel?.SpaceId, channel?.Id.Value, channel?.Type.ToString(),
            DlpActions.Ai, text, null, false, ct);
        return outcome.Proceed;
    }
}
