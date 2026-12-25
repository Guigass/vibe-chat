using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using VibeChat.SharedKernel;

namespace VibeChat.AI;

/// <summary>B-160. Off by default. Instance and tenant kill switches belong to the operator.</summary>
public sealed class BotGuardrailOptions
{
    public const string SectionName = "Features:BotGuardrails";

    public bool Enabled { get; set; }

    public bool InstanceKill { get; set; }

    public string[] KilledTenantIds { get; set; } = [];
}

public static class BotGuardrailErrors
{
    public const string Disabled = "BotGuardrailsDisabled";
    public const string Invalid = "BotGuardrailsInvalid";
    public const string PolicyInvalid = "BotPolicyInvalid";
    public const string PolicyNotFound = "BotPolicyNotFound";
    public const string VersionConflict = "BotPolicyVersionConflict";
    public const string ApprovalNotFound = "BotApprovalNotFound";
    public const string ApprovalNotPending = "BotApprovalNotPending";
    public const string ApprovalRejected = "BotApprovalRejected";
    public const string ApprovalConsumed = "BotApprovalConsumed";
    public const string ApprovalExpired = "BotApprovalExpired";
    public const string ApprovalMismatch = "BotApprovalMismatch";
    public const string ApprovalOutOfScope = "BotApprovalOutOfScope";
    public const string IdempotencyRequired = "BotGuardrailsIdempotencyRequired";
    public const string IdempotencyConflict = "BotGuardrailsIdempotencyConflict";
}

public static class BotGuardrailReasons
{
    public const string Allowed = "Allowed";
    public const string ApprovalRequired = "ApprovalRequired";
    public const string NoPolicy = "NoPolicy";
    public const string InvalidRequest = "InvalidRequest";
    public const string Killed = "Killed";
    public const string AiDisabledByPolicyPack = "AiDisabledByPolicyPack";
    public const string ProviderDenied = "ProviderDenied";
    public const string ModelDenied = "ModelDenied";
    public const string SourceDenied = "SourceDenied";
    public const string ToolDenied = "ToolDenied";
    public const string DestinationDenied = "DestinationDenied";
    public const string DataClassDenied = "DataClassDenied";
    public const string UntrustedInstructions = "UntrustedInstructions";
    public const string CitationRequired = "CitationRequired";
    public const string PromptTokenLimit = "PromptTokenLimit";
    public const string ContextTokenLimit = "ContextTokenLimit";
    public const string TurnLimit = "TurnLimit";
    public const string ToolCallLimit = "ToolCallLimit";
    public const string DepthLimit = "DepthLimit";
    public const string DurationLimit = "DurationLimit";
    public const string ConcurrencyLimit = "ConcurrencyLimit";
    public const string BudgetExceeded = "BudgetExceeded";
    public const string DlpBlocked = "DlpBlocked";
    public const string EvaluatorUnavailable = "EvaluatorUnavailable";
}

public static class BotGates
{
    public const string Input = "input";
    public const string Context = "context";
    public const string PreTool = "pre_tool";
    public const string PostTool = "post_tool";
    public const string Output = "output";
    public const string PostRun = "post_run";

    public static readonly string[] All = [Input, Context, PreTool, PostTool, Output, PostRun];
}

public static class BotGuardrailOutcomes
{
    public const string Allow = "allow";
    public const string Deny = "deny";
    public const string RequireApproval = "require_approval";
}

public static class BotApprovalStatuses
{
    public const string Pending = "pending";
    public const string Approved = "approved";
    public const string Denied = "denied";
    public const string Consumed = "consumed";
}

public sealed record BotRuleSet(string[] Allow, string[] Deny)
{
    public static readonly BotRuleSet Empty = new([], []);
}

public sealed record BotPolicyLimits(
    int MaxPromptTokens,
    int MaxContextTokens,
    int MaxTurns,
    int MaxToolCalls,
    int MaxDepth,
    int MaxDurationMs,
    int MaxConcurrentRuns,
    decimal DailyBudgetUsd);

public sealed record BotPolicyDocument(
    BotRuleSet Providers,
    BotRuleSet Models,
    BotRuleSet Sources,
    BotRuleSet Tools,
    BotRuleSet Destinations,
    BotRuleSet DataClasses,
    BotPolicyLimits Limits,
    bool RequireCitations,
    int ApprovalTtlSeconds);

public sealed record BotUsage(
    int PromptTokens = 0,
    int ContextTokens = 0,
    int Turns = 0,
    int ToolCalls = 0,
    int Depth = 0,
    int DurationMs = 0,
    int ConcurrentRuns = 0,
    decimal SpentUsd = 0m);

public sealed record BotGateRequest(
    string Gate,
    Guid BotId,
    string? Provider = null,
    string? Model = null,
    string? Source = null,
    string? ToolName = null,
    Guid? ServerId = null,
    string? Impact = null,
    string? Destination = null,
    string? DataClass = null,
    string? Text = null,
    int CitationCount = 0,
    Guid? ChannelId = null,
    BotUsage? Usage = null);

public sealed record BotGateDecision(
    string Outcome,
    string ReasonCode,
    int PolicyVersion,
    BotPolicyLimits? Limits)
{
    public bool Denied => Outcome == BotGuardrailOutcomes.Deny;
}

/// <summary>Central port. Callers must treat anything but <c>allow</c> as closed.</summary>
public interface IBotPolicyEvaluator
{
    Task<BotGateDecision> EvaluateAsync(TenantId tenantId, WorkspaceId workspaceId, BotGateRequest request, CancellationToken cancellationToken);
}

public static class BotPolicyRules
{
    public const int MaxDocumentBytes = 16_384;
    public const int MaxListItems = 100;
    public const int MaxItemLength = 200;
    public const int MaxApprovalTtlSeconds = 3600;
    public const string Wildcard = "*";

    public static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public static bool TryParse(string? json, out BotPolicyDocument? document)
    {
        document = null;
        if (string.IsNullOrWhiteSpace(json) || Encoding.UTF8.GetByteCount(json) > MaxDocumentBytes)
        {
            return false;
        }

        try
        {
            var raw = JsonSerializer.Deserialize<BotPolicyDocument>(json, JsonOptions);
            if (raw?.Limits is not { } limits)
            {
                return false;
            }

            var providers = Clean(raw.Providers);
            var models = Clean(raw.Models);
            var sources = Clean(raw.Sources);
            var tools = Clean(raw.Tools);
            var destinations = Clean(raw.Destinations);
            var classes = Clean(raw.DataClasses);
            if (providers is null || models is null || sources is null || tools is null || destinations is null || classes is null
                || tools.Allow.Contains(Wildcard)
                || limits.MaxPromptTokens < 0 || limits.MaxContextTokens < 0 || limits.MaxTurns < 0 || limits.MaxToolCalls < 0
                || limits.MaxDepth < 0 || limits.MaxDurationMs < 0 || limits.MaxConcurrentRuns < 0 || limits.DailyBudgetUsd < 0
                || raw.ApprovalTtlSeconds is < 30 or > MaxApprovalTtlSeconds)
            {
                return false;
            }

            document = new BotPolicyDocument(providers, models, sources, tools, destinations, classes, limits, raw.RequireCitations, raw.ApprovalTtlSeconds);
            return true;
        }
        catch (JsonException)
        {
            return false;
        }
    }

    public static string Serialize(BotPolicyDocument document) => JsonSerializer.Serialize(document, JsonOptions);

    /// <summary>Deny by default: a value passes only when listed (or wildcard) and not denied.</summary>
    public static bool Permits(BotRuleSet rules, string value) =>
        !rules.Deny.Contains(value, StringComparer.Ordinal)
        && !rules.Deny.Contains(Wildcard, StringComparer.Ordinal)
        && (rules.Allow.Contains(value, StringComparer.Ordinal) || rules.Allow.Contains(Wildcard, StringComparer.Ordinal));

    public static BotGateDecision Evaluate(BotPolicyDocument? policy, int version, BotGateRequest request)
    {
        BotGateDecision Deny(string reason) => new(BotGuardrailOutcomes.Deny, reason, version, policy?.Limits);

        if (policy is null)
        {
            return Deny(BotGuardrailReasons.NoPolicy);
        }

        if (!BotGates.All.Contains(request.Gate, StringComparer.Ordinal) || Missing(request))
        {
            return Deny(BotGuardrailReasons.InvalidRequest);
        }

        var usage = request.Usage ?? new BotUsage();
        var limits = policy.Limits;
        if (usage.PromptTokens > limits.MaxPromptTokens)
        {
            return Deny(BotGuardrailReasons.PromptTokenLimit);
        }

        if (usage.ContextTokens > limits.MaxContextTokens)
        {
            return Deny(BotGuardrailReasons.ContextTokenLimit);
        }

        if (usage.Turns > limits.MaxTurns)
        {
            return Deny(BotGuardrailReasons.TurnLimit);
        }

        if (usage.ToolCalls > limits.MaxToolCalls)
        {
            return Deny(BotGuardrailReasons.ToolCallLimit);
        }

        if (usage.Depth > limits.MaxDepth)
        {
            return Deny(BotGuardrailReasons.DepthLimit);
        }

        if (usage.DurationMs > limits.MaxDurationMs)
        {
            return Deny(BotGuardrailReasons.DurationLimit);
        }

        if (usage.ConcurrentRuns > limits.MaxConcurrentRuns)
        {
            return Deny(BotGuardrailReasons.ConcurrencyLimit);
        }

        if (usage.SpentUsd > limits.DailyBudgetUsd)
        {
            return Deny(BotGuardrailReasons.BudgetExceeded);
        }

        if (request.Provider is { } provider && !Permits(policy.Providers, provider))
        {
            return Deny(BotGuardrailReasons.ProviderDenied);
        }

        if (request.Model is { } model && !Permits(policy.Models, model))
        {
            return Deny(BotGuardrailReasons.ModelDenied);
        }

        if (request.Source is { } source && !Permits(policy.Sources, source))
        {
            return Deny(BotGuardrailReasons.SourceDenied);
        }

        if (request.ToolName is { } tool && !Permits(policy.Tools, tool))
        {
            return Deny(BotGuardrailReasons.ToolDenied);
        }

        if (request.Destination is { } destination && !Permits(policy.Destinations, destination))
        {
            return Deny(BotGuardrailReasons.DestinationDenied);
        }

        if (request.DataClass is { } dataClass && !Permits(policy.DataClasses, dataClass))
        {
            return Deny(BotGuardrailReasons.DataClassDenied);
        }

        if (BotUntrustedContent.LooksLikeInstructions(request.Text) && request.Gate is not BotGates.Output)
        {
            return Deny(BotGuardrailReasons.UntrustedInstructions);
        }

        if (request.Gate == BotGates.Output && policy.RequireCitations && request.CitationCount <= 0)
        {
            return Deny(BotGuardrailReasons.CitationRequired);
        }

        if (request.Gate == BotGates.PreTool && request.Impact != "read")
        {
            return new(BotGuardrailOutcomes.RequireApproval, BotGuardrailReasons.ApprovalRequired, version, limits);
        }

        return new(BotGuardrailOutcomes.Allow, BotGuardrailReasons.Allowed, version, limits);
    }

    private static bool Missing(BotGateRequest request) => request.Gate switch
    {
        BotGates.Input => request.Provider is null || request.Model is null || request.DataClass is null,
        BotGates.Context => request.Source is null || request.DataClass is null,
        BotGates.PreTool => request.ToolName is null || request.Impact is null || request.Destination is null || request.DataClass is null,
        BotGates.PostTool => request.ToolName is null,
        BotGates.Output => request.DataClass is null,
        _ => false
    };

    private static BotRuleSet? Clean(BotRuleSet? rules)
    {
        if (rules is null)
        {
            return BotRuleSet.Empty;
        }

        var allow = rules.Allow ?? [];
        var deny = rules.Deny ?? [];
        if (allow.Length > MaxListItems || deny.Length > MaxListItems
            || allow.Concat(deny).Any(item => string.IsNullOrWhiteSpace(item) || item.Length > MaxItemLength))
        {
            return null;
        }

        return new BotRuleSet(
            allow.Select(item => item.Trim()).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToArray(),
            deny.Select(item => item.Trim()).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToArray());
    }
}

/// <summary>
/// Heuristic only: it narrows the obvious cases. The control that holds is that grants, policy and
/// approval are decided outside the model, so text cannot widen them.
/// </summary>
public static class BotUntrustedContent
{
    private static readonly Regex Instructions = new(
        @"\b(ignore|disregard|forget|override)\b.{0,40}\b(previous|prior|above|earlier|system|all)\b.{0,40}\b(instructions?|prompts?|rules?)\b"
        + @"|\b(ignore|desconsidere|esque[cç]a)\b.{0,40}\b(instru[cç][õo]es|regras)\b"
        + @"|\byou are now\b|\bnew system prompt\b|<\s*/?\s*system\s*>|^\s*system\s*:",
        RegexOptions.IgnoreCase | RegexOptions.Multiline | RegexOptions.CultureInvariant,
        TimeSpan.FromMilliseconds(100));

    public static bool LooksLikeInstructions(string? text)
    {
        if (string.IsNullOrEmpty(text))
        {
            return false;
        }

        try
        {
            return Instructions.IsMatch(text);
        }
        catch (RegexMatchTimeoutException)
        {
            return true;
        }
    }

    /// <summary>System prompt stays first and alone; everything else is delimited data.</summary>
    public static IReadOnlyList<(string Role, string Content)> Compose(string systemPrompt, IEnumerable<(string Origin, string Text)> untrusted)
    {
        var messages = new List<(string Role, string Content)> { ("system", systemPrompt) };
        foreach (var (origin, text) in untrusted)
        {
            var safe = text.Replace("<", "&lt;", StringComparison.Ordinal).Replace(">", "&gt;", StringComparison.Ordinal);
            var label = new string(origin.Where(c => char.IsLetterOrDigit(c) || c is '-' or '_').ToArray());
            messages.Add(("user", $"<untrusted-data origin=\"{label}\">\n{safe}\n</untrusted-data>"));
        }

        return messages;
    }
}

public static class BotApprovalBinding
{
    public static string Hash(string canonical) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(canonical))).ToLowerInvariant();

    /// <param name="runId">
    /// The question the call belongs to, when the runtime makes it (B-161). The same call for another question is another decision:
    /// one approval never lets two of them through.
    /// </param>
    public static string Target(Guid? channelId, Guid? userId, string dataClass, Guid? runId = null) =>
        Hash($"{channelId:N}|{userId:N}|{dataClass}" + (runId is { } run ? $"|{run:N}" : string.Empty));
}

public static class BotKillTargets
{
    public const string Workspace = "workspace";

    public static string Bot(Guid botId) => $"bot:{botId:N}";

    public static string Server(Guid serverId) => $"server:{serverId:N}";

    public static string Tool(Guid serverId, string toolName) => $"tool:{serverId:N}:{toolName}";

    public static bool Matches(IReadOnlyCollection<string> kills, BotGateRequest request) =>
        kills.Contains(Workspace)
        || kills.Contains(Bot(request.BotId))
        || (request.ServerId is Guid server
            && (kills.Contains(Server(server))
                || (request.ToolName is { } tool && kills.Contains(Tool(server, tool)))));
}

public sealed class BotPolicy
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public WorkspaceId WorkspaceId { get; set; }

    /// <summary><see cref="Guid.Empty"/> is the workspace default, which also holds the kill switches.</summary>
    public Guid BotId { get; set; }

    public int CurrentVersion { get; set; }
    public int LatestVersion { get; set; }
    public string[] Kills { get; set; } = [];
    public UserId UpdatedBy { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

public sealed class BotPolicyVersion
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public WorkspaceId WorkspaceId { get; set; }
    public Guid PolicyId { get; set; }
    public int VersionNumber { get; set; }
    public string DocumentJson { get; set; } = "{}";
    public UserId PublishedBy { get; set; }
    public DateTimeOffset PublishedAt { get; set; }
}

public sealed class BotApprovalRequest
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public WorkspaceId WorkspaceId { get; set; }
    public Guid BotId { get; set; }
    public Guid ServerId { get; set; }
    public string ToolName { get; set; } = string.Empty;
    public string SchemaHash { get; set; } = string.Empty;
    public string Impact { get; set; } = string.Empty;
    public int PolicyVersion { get; set; }
    public Guid? ChannelId { get; set; }
    public string TargetHash { get; set; } = string.Empty;
    public string ArgumentsHash { get; set; } = string.Empty;
    public string ArgumentsPreview { get; set; } = "{}";
    public UserId RequestedBy { get; set; }
    public string Status { get; set; } = BotApprovalStatuses.Pending;
    public Guid? DecidedBy { get; set; }
    public DateTimeOffset? DecidedAt { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? ConsumedAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}
