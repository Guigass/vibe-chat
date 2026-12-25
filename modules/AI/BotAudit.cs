using System.Text.Json;
using System.Text.RegularExpressions;
using VibeChat.SharedKernel;

namespace VibeChat.AI;

public sealed class BotAuditOptions
{
    public const string SectionName = "Features:BotAudit";

    public bool Enabled { get; set; }

    public int MaxRunsPerWorkspace { get; set; } = 5000;

    public int TranscriptTtlHours { get; set; } = 24;

    public int MetricsWindow { get; set; } = 1000;
}

public sealed class BotTranscriptOptions
{
    public const string SectionName = "Features:BotTranscript";

    public bool Enabled { get; set; }
}

public static class BotAuditErrors
{
    public const string Disabled = "BotAuditDisabled";
    public const string NotFound = "BotAuditNotFound";
    public const string Invalid = "BotAuditInvalid";
    public const string CorrelationRequired = "BotAuditCorrelationRequired";
    public const string IdempotencyRequired = "BotAuditIdempotencyRequired";
    public const string IdempotencyConflict = "BotAuditIdempotencyConflict";
    public const string QuotaExceeded = "BotAuditQuotaExceeded";
    public const string SecretRejected = "BotAuditSecretRejected";
    public const string ReportInvalid = "BotAuditReportInvalid";
    public const string CursorInvalid = "BotAuditCursorInvalid";
}

public static class BotAuditStatuses
{
    public const string Started = "started";
    public const string Completed = "completed";
    public const string Failed = "failed";
    public const string Cancelled = "cancelled";

    public static readonly string[] All = [Started, Completed, Failed, Cancelled];
}

public static class BotAuditStopReasons
{
    public const string Started = "started";
    public const string Completed = "completed";
    public const string Cancelled = "cancelled";
    public const string Timeout = "timeout";
    public const string Budget = "budget";
    public const string PolicyDenied = "policy_denied";
    public const string ToolError = "tool_error";
    public const string Fallback = "fallback";
    public const string Error = "error";

    public static readonly string[] All =
        [Started, Completed, Cancelled, Timeout, Budget, PolicyDenied, ToolError, Fallback, Error];
}

public sealed class BotRun
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public WorkspaceId WorkspaceId { get; set; }
    public Guid BotId { get; set; }
    public int BotVersionNumber { get; set; }
    public string PromptSha256 { get; set; } = string.Empty;
    public string Provider { get; set; } = string.Empty;
    public string ModelId { get; set; } = string.Empty;
    public string ParametersHash { get; set; } = string.Empty;
    public Guid[] SkillVersionIds { get; set; } = [];
    public Guid[] KnowledgeGrantIds { get; set; } = [];
    public Guid[] McpToolGrantIds { get; set; } = [];
    public string? PolicyVersion { get; set; }
    public UserId ActorUserId { get; set; }
    public UserId? DelegatorUserId { get; set; }
    public Guid? ConversationId { get; set; }
    public Guid CorrelationId { get; set; }
    public Guid? CausationId { get; set; }
    public string Status { get; set; } = string.Empty;
    public string StopReason { get; set; } = string.Empty;
    public int PromptTokens { get; set; }
    public int CompletionTokens { get; set; }
    public decimal EstimatedCostUsd { get; set; }
    public int LatencyMs { get; set; }
    public int RetryCount { get; set; }
    public bool CacheHit { get; set; }
    public bool FallbackUsed { get; set; }
    public int CitationCount { get; set; }
    public int RetrievalDeniedCount { get; set; }
    public int ToolDenyCount { get; set; }
    public int ApprovalCount { get; set; }
    public int PolicyDenyCount { get; set; }
    public int IndexLagSeconds { get; set; }
    public int StaleVectorCount { get; set; }
    public int DeletePropagationCount { get; set; }
    public string[] Omitted { get; set; } = [];
    public string IdempotencyKey { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? CompletedAt { get; set; }
}

public sealed class BotRunStep
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public WorkspaceId WorkspaceId { get; set; }
    public Guid RunId { get; set; }
    public int Ordinal { get; set; }
    public string Kind { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public int LatencyMs { get; set; }
    public string Summary { get; set; } = string.Empty;
}

public sealed class BotToolCall
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public WorkspaceId WorkspaceId { get; set; }
    public Guid RunId { get; set; }
    public string ToolName { get; set; } = string.Empty;
    public string SchemaHash { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public string Effect { get; set; } = string.Empty;
    public Guid CorrelationId { get; set; }
    public Guid CausationId { get; set; }
    public string ArgumentsJson { get; set; } = "{}";
    public string ResultJson { get; set; } = "{}";
    public int LatencyMs { get; set; }
}

public sealed class BotApproval
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public WorkspaceId WorkspaceId { get; set; }
    public Guid RunId { get; set; }
    public Guid? ToolCallId { get; set; }
    public Guid CorrelationId { get; set; }
    public Guid CausationId { get; set; }
    public UserId ActorUserId { get; set; }
    public string Decision { get; set; } = string.Empty;
    public string ReasonCode { get; set; } = string.Empty;
}

public sealed class BotPolicyDecision
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public WorkspaceId WorkspaceId { get; set; }
    public Guid RunId { get; set; }
    public string? PolicyVersion { get; set; }
    public string ReasonCode { get; set; } = string.Empty;
    public string Outcome { get; set; } = string.Empty;
    public Guid CorrelationId { get; set; }
}

public sealed class BotRunTranscript
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public WorkspaceId WorkspaceId { get; set; }
    public Guid RunId { get; set; }
    public string Body { get; set; } = string.Empty;
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class BotRunReport
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public WorkspaceId WorkspaceId { get; set; }
    public Guid RunId { get; set; }
    public UserId ReporterUserId { get; set; }
    public string ReasonCode { get; set; } = string.Empty;
    public string IdempotencyKey { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; }
}

public readonly record struct BotAuditMetricSample(
    string Status,
    int LatencyMs,
    decimal EstimatedCostUsd,
    int PromptTokens,
    int CompletionTokens,
    int ToolDenyCount,
    int ApprovalCount,
    int CitationCount,
    int RetrievalDeniedCount,
    int IndexLagSeconds,
    int StaleVectorCount,
    int DeletePropagationCount,
    int PolicyDenyCount);

public readonly record struct BotAuditMetrics(
    int Runs,
    int Success,
    int Errors,
    int P95LatencyMs,
    decimal EstimatedCostUsd,
    int PromptTokens,
    int CompletionTokens,
    int ToolDenies,
    int Approvals,
    int Citations,
    int RetrievalDenied,
    int IndexLagSeconds,
    int StaleVectors,
    int DeletePropagations,
    int PolicyDenies);

public sealed record BotAuditStepDraft(string Kind, string Status, int LatencyMs, string Summary);

public sealed record BotAuditToolDraft(
    string ToolName,
    string SchemaHash,
    string Status,
    string Effect,
    Guid CorrelationId,
    Guid CausationId,
    string ArgumentsJson,
    string ResultJson,
    int LatencyMs);

public sealed record BotAuditApprovalDraft(
    Guid CorrelationId,
    Guid CausationId,
    string Decision,
    string ReasonCode);

public sealed record BotAuditDecisionDraft(Guid CorrelationId, string Outcome, string ReasonCode);

public sealed class BotAuditDraft
{
    public Guid BotId { get; init; }
    public int BotVersion { get; init; }
    public string PromptSha256 { get; init; } = string.Empty;
    public string Provider { get; init; } = string.Empty;
    public string ModelId { get; init; } = string.Empty;
    public string ParametersHash { get; init; } = string.Empty;
    public Guid[] SkillVersionIds { get; init; } = [];
    public Guid[] KnowledgeGrantIds { get; init; } = [];
    public Guid[] McpToolGrantIds { get; init; } = [];
    public string? PolicyVersion { get; init; }
    public Guid? DelegatorUserId { get; init; }
    public Guid? ConversationId { get; init; }
    public Guid CorrelationId { get; init; }
    public Guid? CausationId { get; init; }
    public string Status { get; init; } = string.Empty;
    public string StopReason { get; init; } = string.Empty;
    public int PromptTokens { get; init; }
    public int CompletionTokens { get; init; }
    public decimal EstimatedCostUsd { get; init; }
    public int LatencyMs { get; init; }
    public int RetryCount { get; init; }
    public bool CacheHit { get; init; }
    public bool FallbackUsed { get; init; }
    public int CitationCount { get; init; }
    public int RetrievalDeniedCount { get; init; }
    public int IndexLagSeconds { get; init; }
    public int StaleVectorCount { get; init; }
    public int DeletePropagationCount { get; init; }
    public string[] Omitted { get; init; } = [];
    public string? Transcript { get; init; }
    public IReadOnlyList<BotAuditStepDraft> Steps { get; init; } = [];
    public IReadOnlyList<BotAuditToolDraft> Tools { get; init; } = [];
    public IReadOnlyList<BotAuditApprovalDraft> Approvals { get; init; } = [];
    public IReadOnlyList<BotAuditDecisionDraft> Decisions { get; init; } = [];
}

public static partial class BotAuditPolicies
{
    public const int MaxHashLength = 64;
    public const int MaxProviderLength = 40;
    public const int MaxModelLength = 120;
    public const int MaxPolicyLength = 64;
    public const int MaxToolNameLength = 80;
    public const int MaxSummaryLength = 180;
    public const int MaxJsonLength = 2000;
    public const int MaxTranscriptLength = 8000;
    public const int MaxReasonLength = 64;
    public const int MaxSteps = 32;
    public const int MaxTools = 16;
    public const int MaxReferences = 32;
    public const int MaxPage = 50;

    public static readonly string[] ReportReasons = ["incorrect", "unsafe", "uncited", "other"];
    private static readonly string[] StepKinds = ["input", "context", "tool", "output", "policy"];
    private static readonly string[] ToolStatuses = ["requested", "completed", "denied", "error"];
    private static readonly string[] Effects = ["none", "requested", "completed"];
    private static readonly string[] Outcomes = ["allow", "deny"];
    private static readonly string[] Decisions = ["approved", "denied"];
    private static readonly string[] SecretNames =
        ["apikey", "api_key", "secret", "token", "authorization", "password", "bearer", "credential"];

    private static readonly Regex SecretPattern = SecretValuePattern();
    private static readonly Regex ReasonPattern = ReasonCodePattern();
    private static readonly Regex HashPattern = Sha256Pattern();

    public static bool ContainsSecret(string? value) =>
        !string.IsNullOrEmpty(value) && SecretPattern.IsMatch(value);

    public static string RedactText(string? value)
    {
        if (string.IsNullOrEmpty(value))
        {
            return string.Empty;
        }

        return SecretPattern.Replace(value, "[redacted]");
    }

    /// <summary>
    /// Same redaction as the audit trail, without its size cap: an approver has to see everything
    /// that will be sent. The MCP argument limit already bounds it.
    /// </summary>
    public static string RedactArguments(string json)
    {
        using var document = JsonDocument.Parse(json);
        return RedactNode(document.RootElement).GetRawText();
    }

    public static bool MayPurgeTranscript(DateTimeOffset expiresAt, DateTimeOffset now, bool legalHold) =>
        !legalHold && expiresAt <= now;

    public static bool StopMatches(string status, string stopReason) => (status, stopReason) switch
    {
        (BotAuditStatuses.Started, BotAuditStopReasons.Started) => true,
        (BotAuditStatuses.Completed, BotAuditStopReasons.Completed or BotAuditStopReasons.Fallback) => true,
        (BotAuditStatuses.Cancelled, BotAuditStopReasons.Cancelled) => true,
        (BotAuditStatuses.Failed, BotAuditStopReasons.Timeout or BotAuditStopReasons.Budget or BotAuditStopReasons.PolicyDenied or BotAuditStopReasons.ToolError or BotAuditStopReasons.Error) => true,
        _ => false
    };

    public static int Percentile95(IReadOnlyList<int> values)
    {
        if (values.Count == 0)
        {
            return 0;
        }

        var ordered = values.OrderBy(value => value).ToArray();
        var index = (int)Math.Ceiling(ordered.Length * 0.95) - 1;
        if (index < 0)
        {
            index = 0;
        }

        if (index >= ordered.Length)
        {
            index = ordered.Length - 1;
        }

        return ordered[index];
    }

    public static BotAuditMetrics Aggregate(IReadOnlyList<BotAuditMetricSample> samples)
    {
        var latencies = new int[samples.Count];
        var cost = 0m;
        var prompt = 0;
        var completion = 0;
        var toolDenies = 0;
        var approvals = 0;
        var citations = 0;
        var retrieval = 0;
        var lag = 0;
        var stale = 0;
        var deletes = 0;
        var policy = 0;
        var success = 0;
        var errors = 0;
        for (var i = 0; i < samples.Count; i++)
        {
            var sample = samples[i];
            latencies[i] = sample.LatencyMs;
            cost += sample.EstimatedCostUsd;
            prompt += sample.PromptTokens;
            completion += sample.CompletionTokens;
            toolDenies += sample.ToolDenyCount;
            approvals += sample.ApprovalCount;
            citations += sample.CitationCount;
            retrieval += sample.RetrievalDeniedCount;
            lag += sample.IndexLagSeconds;
            stale += sample.StaleVectorCount;
            deletes += sample.DeletePropagationCount;
            policy += sample.PolicyDenyCount;
            if (sample.Status == BotAuditStatuses.Completed)
            {
                success++;
            }
            else if (sample.Status == BotAuditStatuses.Failed)
            {
                errors++;
            }
        }

        return new BotAuditMetrics(
            samples.Count,
            success,
            errors,
            Percentile95(latencies),
            cost,
            prompt,
            completion,
            toolDenies,
            approvals,
            citations,
            retrieval,
            lag,
            stale,
            deletes,
            policy);
    }

    public static bool TryReportReason(string? reason, out string normalized, out string? error)
    {
        normalized = (reason ?? string.Empty).Trim().ToLowerInvariant();
        if (!ReportReasons.Contains(normalized))
        {
            error = BotAuditErrors.ReportInvalid;
            return false;
        }

        error = null;
        return true;
    }

    public static bool TryNormalize(JsonElement body, out BotAuditDraft? draft, out string? error)
    {
        draft = null;
        error = null;
        if (body.ValueKind != JsonValueKind.Object)
        {
            error = BotAuditErrors.Invalid;
            return false;
        }

        var omitted = new List<string>();
        NoteForbidden(body, omitted);
        if (!TryHash(Text(body, "promptSha256"), out var promptHash)
            || !TryHash(Text(body, "parametersHash"), out var parametersHash)
            || !TryGuid(Text(body, "botId"), out var botId)
            || !TryGuid(Text(body, "correlationId"), out var correlationId))
        {
            error = BotAuditErrors.Invalid;
            return false;
        }

        var version = Int(body, "botVersion");
        var status = Text(body, "status").Trim().ToLowerInvariant();
        var stop = Text(body, "stopReason").Trim().ToLowerInvariant();
        var provider = Text(body, "provider").Trim();
        var model = Text(body, "modelId").Trim();
        var policy = Optional(body, "policyVersion");
        if (version < 1
            || !BotAuditStatuses.All.Contains(status)
            || !StopMatches(status, stop)
            || provider.Length is < 1 or > MaxProviderLength
            || model.Length is < 1 or > MaxModelLength
            || (policy is not null && policy.Length > MaxPolicyLength))
        {
            error = BotAuditErrors.Invalid;
            return false;
        }

        if (ContainsSecret(provider) || ContainsSecret(model) || ContainsSecret(policy))
        {
            error = BotAuditErrors.SecretRejected;
            return false;
        }

        if (!TryGuids(body, "skillVersionIds", out var skills)
            || !TryGuids(body, "knowledgeGrantIds", out var knowledge)
            || !TryGuids(body, "mcpToolGrantIds", out var toolsIds)
            || !TryOptionalGuid(body, "delegatorUserId", out var delegator)
            || !TryOptionalGuid(body, "conversationId", out var conversation)
            || !TryOptionalGuid(body, "causationId", out var causation))
        {
            error = BotAuditErrors.Invalid;
            return false;
        }

        var promptTokens = Int(body, "promptTokens");
        var completionTokens = Int(body, "completionTokens");
        var latency = Int(body, "latencyMs");
        var retries = Int(body, "retryCount");
        var citations = Int(body, "citationCount");
        var retrievalDenied = Int(body, "retrievalDeniedCount");
        var indexLag = Int(body, "indexLagSeconds");
        var stale = Int(body, "staleVectorCount");
        var deletes = Int(body, "deletePropagationCount");
        if (!body.TryGetProperty("estimatedCostUsd", out var costNode) || !costNode.TryGetDecimal(out var cost))
        {
            cost = 0m;
        }

        if (promptTokens < 0 || completionTokens < 0 || latency < 0 || retries is < 0 or > 20
            || citations < 0 || retrievalDenied < 0 || indexLag < 0 || stale < 0 || deletes < 0
            || cost < 0m || cost > 100_000m)
        {
            error = BotAuditErrors.Invalid;
            return false;
        }

        if (!TrySteps(body, out var steps, out error)
            || !TryTools(body, correlationId, out var tools, out error)
            || !TryApprovals(body, correlationId, tools, out var approvals, out error)
            || !TryDecisions(body, correlationId, policy, out var decisions, out error))
        {
            return false;
        }

        string? transcript = null;
        if (body.TryGetProperty("transcript", out var transcriptNode) && transcriptNode.ValueKind == JsonValueKind.String)
        {
            var text = RedactText(transcriptNode.GetString());
            if (text.Length > MaxTranscriptLength || ContainsSecret(text))
            {
                omitted.Add("transcript");
            }
            else
            {
                transcript = text;
            }
        }

        draft = new BotAuditDraft
        {
            BotId = botId,
            BotVersion = version,
            PromptSha256 = promptHash,
            Provider = provider,
            ModelId = model,
            ParametersHash = parametersHash,
            SkillVersionIds = skills,
            KnowledgeGrantIds = knowledge,
            McpToolGrantIds = toolsIds,
            PolicyVersion = policy,
            DelegatorUserId = delegator,
            ConversationId = conversation,
            CorrelationId = correlationId,
            CausationId = causation,
            Status = status,
            StopReason = stop,
            PromptTokens = promptTokens,
            CompletionTokens = completionTokens,
            EstimatedCostUsd = cost,
            LatencyMs = latency,
            RetryCount = retries,
            CacheHit = Bool(body, "cacheHit"),
            FallbackUsed = Bool(body, "fallbackUsed"),
            CitationCount = citations,
            RetrievalDeniedCount = retrievalDenied,
            IndexLagSeconds = indexLag,
            StaleVectorCount = stale,
            DeletePropagationCount = deletes,
            Omitted = omitted.Distinct(StringComparer.Ordinal).ToArray(),
            Transcript = transcript,
            Steps = steps,
            Tools = tools,
            Approvals = approvals,
            Decisions = decisions
        };
        return true;
    }

    public static string MinimizedExport(BotRun run) => JsonSerializer.Serialize(new
    {
        runId = run.Id,
        botId = run.BotId,
        version = run.BotVersionNumber,
        status = run.Status,
        stopReason = run.StopReason,
        correlationId = run.CorrelationId,
        promptTokens = run.PromptTokens,
        completionTokens = run.CompletionTokens,
        estimatedCostUsd = run.EstimatedCostUsd,
        latencyMs = run.LatencyMs,
        toolDenies = run.ToolDenyCount,
        approvals = run.ApprovalCount,
        citations = run.CitationCount,
        retrievalDenied = run.RetrievalDeniedCount
    }, JsonOptions);

    public static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private static bool TrySteps(JsonElement body, out List<BotAuditStepDraft> steps, out string? error)
    {
        steps = [];
        error = null;
        if (!body.TryGetProperty("steps", out var node))
        {
            return true;
        }

        if (node.ValueKind != JsonValueKind.Array || node.GetArrayLength() > MaxSteps)
        {
            error = BotAuditErrors.Invalid;
            return false;
        }

        foreach (var item in node.EnumerateArray())
        {
            var kind = Text(item, "kind").Trim().ToLowerInvariant();
            var status = Text(item, "status").Trim().ToLowerInvariant();
            var latency = Int(item, "latencyMs");
            if (!StepKinds.Contains(kind) || status.Length is < 1 or > 32 || latency < 0)
            {
                error = BotAuditErrors.Invalid;
                return false;
            }

            var summary = RedactText(Text(item, "summary"));
            if (summary.Length > MaxSummaryLength)
            {
                summary = summary[..MaxSummaryLength];
            }

            if (ContainsSecret(summary))
            {
                error = BotAuditErrors.SecretRejected;
                return false;
            }

            steps.Add(new BotAuditStepDraft(kind, status, latency, summary));
        }

        return true;
    }

    private static bool TryTools(
        JsonElement body,
        Guid correlationId,
        out List<BotAuditToolDraft> tools,
        out string? error)
    {
        tools = [];
        error = null;
        if (!body.TryGetProperty("tools", out var node))
        {
            return true;
        }

        if (node.ValueKind != JsonValueKind.Array || node.GetArrayLength() > MaxTools)
        {
            error = BotAuditErrors.Invalid;
            return false;
        }

        foreach (var item in node.EnumerateArray())
        {
            var name = Text(item, "toolName").Trim();
            var status = Text(item, "status").Trim().ToLowerInvariant();
            var effect = Text(item, "effect").Trim().ToLowerInvariant();
            if (effect.Length == 0)
            {
                effect = "none";
            }

            var hasCorrelation = TryGuid(Text(item, "correlationId"), out var correlation);
            var hasCausation = TryGuid(Text(item, "causationId"), out var causation);
            if (!hasCorrelation || !hasCausation || correlation != correlationId)
            {
                error = BotAuditErrors.CorrelationRequired;
                return false;
            }

            if (name.Length is < 1 or > MaxToolNameLength
                || !TryHash(Text(item, "schemaHash"), out var schemaHash)
                || !ToolStatuses.Contains(status)
                || !Effects.Contains(effect)
                || Int(item, "latencyMs") < 0
                || ContainsSecret(name))
            {
                error = ContainsSecret(name) ? BotAuditErrors.SecretRejected : BotAuditErrors.Invalid;
                return false;
            }

            var arguments = RedactJson(item, "arguments");
            var result = RedactJson(item, "result");
            if (ContainsSecret(arguments) || ContainsSecret(result))
            {
                error = BotAuditErrors.SecretRejected;
                return false;
            }

            tools.Add(new BotAuditToolDraft(name, schemaHash, status, effect, correlation, causation, arguments, result, Int(item, "latencyMs")));
        }

        return true;
    }

    private static bool TryApprovals(
        JsonElement body,
        Guid correlationId,
        List<BotAuditToolDraft> tools,
        out List<BotAuditApprovalDraft> approvals,
        out string? error)
    {
        approvals = [];
        error = null;
        if (!body.TryGetProperty("approvals", out var node))
        {
            return true;
        }

        if (node.ValueKind != JsonValueKind.Array || node.GetArrayLength() > MaxTools)
        {
            error = BotAuditErrors.Invalid;
            return false;
        }

        var causations = tools.Select(tool => tool.CausationId).ToHashSet();
        foreach (var item in node.EnumerateArray())
        {
            var decision = Text(item, "decision").Trim().ToLowerInvariant();
            var reason = Text(item, "reasonCode").Trim().ToLowerInvariant();
            if (!Decisions.Contains(decision)
                || !ReasonPattern.IsMatch(reason)
                || !TryGuid(Text(item, "correlationId"), out var correlation)
                || !TryGuid(Text(item, "causationId"), out var causation)
                || correlation != correlationId
                || !causations.Contains(causation))
            {
                error = BotAuditErrors.CorrelationRequired;
                return false;
            }

            approvals.Add(new BotAuditApprovalDraft(correlation, causation, decision, reason));
        }

        return true;
    }

    private static bool TryDecisions(
        JsonElement body,
        Guid correlationId,
        string? policy,
        out List<BotAuditDecisionDraft> decisions,
        out string? error)
    {
        decisions = [];
        error = null;
        if (!body.TryGetProperty("decisions", out var node))
        {
            return true;
        }

        if (node.ValueKind != JsonValueKind.Array || node.GetArrayLength() > MaxTools)
        {
            error = BotAuditErrors.Invalid;
            return false;
        }

        foreach (var item in node.EnumerateArray())
        {
            var outcome = Text(item, "outcome").Trim().ToLowerInvariant();
            var reason = Text(item, "reasonCode").Trim().ToLowerInvariant();
            if (!TryGuid(Text(item, "correlationId"), out var correlation) || correlation != correlationId)
            {
                error = BotAuditErrors.CorrelationRequired;
                return false;
            }

            if (!Outcomes.Contains(outcome) || !ReasonPattern.IsMatch(reason) || ContainsSecret(policy))
            {
                error = BotAuditErrors.Invalid;
                return false;
            }

            decisions.Add(new BotAuditDecisionDraft(correlation, outcome, reason));
        }

        return true;
    }

    private static void NoteForbidden(JsonElement body, List<string> omitted)
    {
        foreach (var property in body.EnumerateObject())
        {
            var name = property.Name.Replace("_", "", StringComparison.Ordinal).ToLowerInvariant();
            if (name is "chainofthought" or "reasoning" or "cot")
            {
                omitted.Add("chain_of_thought");
            }
            else if (name is "prompt" or "systemprompt" or "output" or "completion" or "body")
            {
                omitted.Add("prompt");
            }
        }
    }

    private static string RedactJson(JsonElement parent, string name)
    {
        if (!parent.TryGetProperty(name, out var node) || node.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
        {
            return "{}";
        }

        var redacted = RedactNode(node);
        var json = redacted.GetRawText();
        return json.Length > MaxJsonLength ? """{"omitted":"size"}""" : json;
    }

    private static JsonElement RedactNode(JsonElement node)
    {
        switch (node.ValueKind)
        {
            case JsonValueKind.Object:
                var obj = new Dictionary<string, object?>();
                foreach (var property in node.EnumerateObject())
                {
                    obj[property.Name] = IsSecretName(property.Name)
                        ? "[redacted]"
                        : JsonSerializer.Deserialize<object>(RedactNode(property.Value).GetRawText());
                }

                return JsonSerializer.SerializeToElement(obj);
            case JsonValueKind.Array:
                var items = node.EnumerateArray().Select(item => JsonSerializer.Deserialize<object>(RedactNode(item).GetRawText())).ToArray();
                return JsonSerializer.SerializeToElement(items);
            case JsonValueKind.String:
                return JsonSerializer.SerializeToElement(RedactText(node.GetString()));
            default:
                return node.Clone();
        }
    }

    private static bool IsSecretName(string name)
    {
        var normalized = name.Replace("_", "", StringComparison.Ordinal).Replace("-", "", StringComparison.Ordinal).ToLowerInvariant();
        return SecretNames.Any(secret => normalized.Contains(secret.Replace("_", "", StringComparison.Ordinal), StringComparison.Ordinal));
    }

    private static bool TryGuids(JsonElement body, string name, out Guid[] ids)
    {
        ids = [];
        if (!body.TryGetProperty(name, out var node))
        {
            return true;
        }

        if (node.ValueKind != JsonValueKind.Array || node.GetArrayLength() > MaxReferences)
        {
            return false;
        }

        var list = new List<Guid>();
        foreach (var item in node.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.String || !Guid.TryParse(item.GetString(), out var id))
            {
                return false;
            }

            list.Add(id);
        }

        ids = list.ToArray();
        return true;
    }

    private static bool TryOptionalGuid(JsonElement body, string name, out Guid? id)
    {
        id = null;
        if (!body.TryGetProperty(name, out var node) || node.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
        {
            return true;
        }

        if (node.ValueKind != JsonValueKind.String || !Guid.TryParse(node.GetString(), out var parsed) || parsed == Guid.Empty)
        {
            return false;
        }

        id = parsed;
        return true;
    }

    private static bool TryGuid(string text, out Guid id) => Guid.TryParse(text, out id) && id != Guid.Empty;

    private static bool TryHash(string text, out string hash)
    {
        hash = text.Trim().ToLowerInvariant();
        if (!HashPattern.IsMatch(hash))
        {
            hash = string.Empty;
            return false;
        }

        return true;
    }

    private static string Text(JsonElement body, string name) =>
        body.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString() ?? string.Empty
            : string.Empty;

    private static string? Optional(JsonElement body, string name)
    {
        var text = Text(body, name).Trim();
        return text.Length == 0 ? null : text;
    }

    private static int Int(JsonElement body, string name) =>
        body.TryGetProperty(name, out var value) && value.TryGetInt32(out var number) ? number : 0;

    private static bool Bool(JsonElement body, string name) =>
        body.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.True;

    // "sk-" starts a word: "helpdesk-policy" and "task-manager" are names of tools, not keys. The end of an escape right before
    // it ("%22", "\n", "\u0022") is not part of that word.
    [GeneratedRegex("""(?:(?<![A-Za-z0-9])|(?<=%[0-9A-F]{2}|\\[bfnrt]|\\u[0-9A-F]{4}))sk-[A-Za-z0-9_-]{6,}|vc_(?:int|auto)_[A-Za-z0-9]+|bearer\s+[A-Za-z0-9._-]{8,}""", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex SecretValuePattern();

    [GeneratedRegex("^[a-z0-9._-]{1,64}$", RegexOptions.CultureInvariant)]
    private static partial Regex ReasonCodePattern();

    [GeneratedRegex("^[0-9a-f]{64}$", RegexOptions.CultureInvariant)]
    private static partial Regex Sha256Pattern();
}
