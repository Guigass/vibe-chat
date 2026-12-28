using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using VibeChat.SharedKernel;

namespace VibeChat.AI;

public sealed class BotRuntimeOptions
{
    public const string SectionName = "Features:BotRuntime";

    public bool Enabled { get; set; }

    public int MaxQuestionChars { get; set; } = 2000;

    public int MaxContextMessages { get; set; } = 20;

    public int MaxActiveRunsPerUser { get; set; } = 3;

    public int MaxActiveRunsPerBot { get; set; } = 20;

    public int MaxActiveRunsPerWorkspace { get; set; } = 100;

    /// <summary>How long a run may stay queued or running. Waiting for a person follows the approval's own deadline.</summary>
    public int RunTtlMinutes { get; set; } = 30;

    /// <summary>Consecutive attempts without progress before the run fails.</summary>
    public int MaxAttempts { get; set; } = 3;

    public int MaxDepth { get; set; } = 1;

    /// <summary>Runs one worker advances at the same time; a slow model never holds the others.</summary>
    public int MaxParallelRuns { get; set; } = 4;

    public int LeaseSeconds { get; set; } = 120;

    /// <summary>Finished runs, and the question they carry, are deleted after this many days (legal hold excepted).</summary>
    public int RetentionDays { get; set; } = 30;
}

public static class BotRuntimeErrors
{
    public const string Disabled = "BotRuntimeDisabled";
    public const string Invalid = "BotRuntimeInvalid";
    public const string NotFound = "BotRuntimeNotFound";
    public const string NotInvocable = "BotRuntimeNotInvocable";
    public const string ChannelDenied = "BotRuntimeChannelDenied";
    public const string TopicRequired = "BotRuntimeTopicRequired";
    public const string IdempotencyRequired = "BotRuntimeIdempotencyRequired";
    public const string IdempotencyConflict = "BotRuntimeIdempotencyConflict";
    public const string Concurrency = "BotRuntimeConcurrency";
    public const string Loop = "BotRuntimeLoop";
    public const string AlreadyFinished = "BotRuntimeAlreadyFinished";
    public const string Confidential = "BotRuntimeConfidentialChannel";
    public const string ProviderUnavailable = "BotRuntimeProviderUnavailable";
    public const string PolicyDenied = "BotRuntimePolicyDenied";
    public const string AccessRevoked = "BotRuntimeAccessRevoked";
    public const string Timeout = "BotRuntimeTimeout";

    /// <summary>The run went over the bot's own limits (turns, tool calls, prompt size).</summary>
    public const string Budget = "BotRuntimeBudget";

    /// <summary>The bot, or the workspace, has no money left to spend today.</summary>
    public const string DailyBudget = "BotRuntimeDailyBudget";
    public const string ReplyDenied = "BotRuntimeReplyDenied";
    public const string ApprovalExpired = "BotRuntimeApprovalExpired";
    public const string ApprovalDenied = "BotRuntimeApprovalDenied";

    /// <summary>A write was sent and its outcome is unknown: it is never repeated, a person has to check.</summary>
    public const string ActionUnconfirmed = "BotRuntimeActionUnconfirmed";
    public const string Crashed = "BotRuntimeCrashed";
}

public static class BotRunStates
{
    public const string Queued = "queued";
    public const string Running = "running";
    public const string WaitingApproval = "waiting_approval";
    public const string Completed = "completed";
    public const string Failed = "failed";
    public const string Cancelled = "cancelled";
    public const string Expired = "expired";

    public static readonly string[] All = [Queued, Running, WaitingApproval, Completed, Failed, Cancelled, Expired];

    public static readonly string[] Active = [Queued, Running, WaitingApproval];

    public static readonly string[] Finished = [Completed, Failed, Cancelled, Expired];
}

public static class BotRuntimeTriggers
{
    public const string Dm = "dm";
    public const string Mention = "mention";
    public const string Ask = "ask";

    public static readonly string[] All = [Dm, Mention, Ask];
}

/// <summary>One conversational run: durable state machine, never an in-memory job (B-161).</summary>
public sealed class BotConversationRun
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public WorkspaceId WorkspaceId { get; set; }
    public Guid BotId { get; set; }

    /// <summary>Immutable snapshot: the version published when the run was accepted.</summary>
    public int BotVersionNumber { get; set; }
    public UserId ActorUserId { get; set; }
    public ChannelId ChannelId { get; set; }

    /// <summary>The answer goes where the question came from: a topic, a thread, or the channel itself.</summary>
    public Guid? TopicId { get; set; }
    public Guid? ThreadId { get; set; }
    public string Trigger { get; set; } = BotRuntimeTriggers.Ask;
    public Guid? TriggerMessageId { get; set; }
    public string Question { get; set; } = string.Empty;
    public int ContextMessages { get; set; }

    /// <summary>Last message the bot may read: what is written after the question never reaches the model.</summary>
    public long ContextUntilSeq { get; set; }
    public string Status { get; set; } = BotRunStates.Queued;
    public string? StopReason { get; set; }
    public string? ErrorCode { get; set; }
    public bool Retryable { get; set; }
    public bool CancelRequested { get; set; }
    public int Depth { get; set; }
    public Guid CorrelationId { get; set; }
    public Guid? CausationId { get; set; }
    public string IdempotencyKey { get; set; } = string.Empty;
    public string RequestHash { get; set; } = string.Empty;
    public Guid? ResultMessageId { get; set; }
    public string CitationsJson { get; set; } = "[]";
    public string[] ToolsUsed { get; set; } = [];

    /// <summary>A write already left, confirmed or not. Whatever happens next, asking again could do it a second time.</summary>
    public bool Acted { get; set; }

    /// <summary>The call about to run, saved before it leaves, so a crash or an approval resumes the same call.</summary>
    public string? PendingToolJson { get; set; }
    public Guid? PendingApprovalId { get; set; }

    /// <summary>Tool results and the paid answer, kept only while the run is active.</summary>
    public string? ProgressJson { get; set; }
    public int Turns { get; set; }
    public int ToolCalls { get; set; }
    public int PromptTokens { get; set; }
    public int CompletionTokens { get; set; }
    public decimal CostUsd { get; set; }

    /// <summary>Time spent working. Queueing and waiting for a person do not count.</summary>
    public int ActiveMs { get; set; }
    public int Attempts { get; set; }

    /// <summary>Who holds the run now. A worker that lost it can no longer write to it.</summary>
    public Guid? ClaimId { get; set; }

    /// <summary>When it was last put to work. Of the runs a bot has at work, the last one to arrive gives way.</summary>
    public DateTimeOffset? ClaimedAt { get; set; }
    public DateTimeOffset? LeaseUntil { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? CompletedAt { get; set; }
}

public sealed record BotRunRequest(
    Guid ChannelId,
    string? Question,
    int ContextMessages,
    string? Trigger,
    Guid? TriggerMessageId,
    Guid? TopicId = null,
    Guid? ThreadId = null);

/// <summary>What one run may use: the bot's own limits, lowered by the workspace policy when there is one.</summary>
public sealed record BotRunLimits(int MaxInputTokens, int MaxTurns, int MaxToolCalls, int MaxActiveMs, decimal DailyBudgetUsd)
{
    public static BotRunLimits Of(AiBotVersion version, int modelTimeoutMs, BotPolicyLimits? policy) =>
        Of(version.MaxInputTokens, version.MaxTurns, version.DailyBudgetUsd, modelTimeoutMs, policy);

    /// <summary>The same limits for a version that is only being evaluated (B-162), a draft included.</summary>
    public static BotRunLimits Of(AiBotSnapshot version, BotPolicyLimits? policy) =>
        Of(version.MaxInputTokens, version.MaxTurns, version.DailyBudgetUsd, version.TimeoutMs, policy);

    private static BotRunLimits Of(int maxInputTokens, int maxTurns, decimal dailyBudgetUsd, int modelTimeoutMs, BotPolicyLimits? policy)
    {
        // One model time limit per turn; queueing and waiting for a person do not count.
        var turns = Math.Max(1, maxTurns);
        var active = (int)Math.Min(int.MaxValue, (long)Math.Max(1000, modelTimeoutMs) * turns);
        return policy is null
            ? new(maxInputTokens, turns, BotRuntimePolicies.MaxToolCalls, active, dailyBudgetUsd)
            : new(
                Math.Min(maxInputTokens, policy.MaxPromptTokens),
                Math.Min(turns, policy.MaxTurns),
                Math.Min(BotRuntimePolicies.MaxToolCalls, policy.MaxToolCalls),
                Math.Min(active, policy.MaxDurationMs),
                Math.Min(dailyBudgetUsd, policy.DailyBudgetUsd));
    }

    public bool OutOfTime(int activeMs) => activeMs >= MaxActiveMs;

    /// <summary>The last turn has to be an answer, so a tool is offered only while another turn remains to use its result.</summary>
    public bool MayUseTools(int turns, int toolCalls) => turns + 1 < MaxTurns && toolCalls < MaxToolCalls;

    /// <summary>
    /// Only a provider that charges is held by the daily budget. A budget of zero means the bot may not spend:
    /// it still works with a free provider.
    /// </summary>
    public bool OutOfMoney(bool paidProvider, decimal spentUsd) => paidProvider && spentUsd >= DailyBudgetUsd;
}

/// <summary>Which passage an answer cites. Never its words: a source that is deleted must not live on in the run.</summary>
/// <param name="Number">Position the model saw; the answer cites it as [n].</param>
public sealed record BotCitation(Guid SourceId, int Version, Guid ChunkId, string Title, int Number);

/// <summary>What survives between passes: tool results already obtained and, once there is one, the paid answer.</summary>
public sealed record BotRunProgress(IReadOnlyList<BotExchange> Exchanges, string? Answer = null)
{
    public static readonly BotRunProgress Empty = new([]);

    public static BotRunProgress Parse(string? json)
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            return Empty;
        }

        try
        {
            var parsed = JsonSerializer.Deserialize<BotRunProgress>(json, BotRuntimePolicies.JsonOptions);
            return parsed?.Exchanges is null ? Empty : parsed;
        }
        catch (JsonException)
        {
            return Empty;
        }
    }

    public string ToJson() => JsonSerializer.Serialize(this, BotRuntimePolicies.JsonOptions);
}

public static class BotRuntimePolicies
{
    public const int IdempotencyKeyLength = 40;
    public const int MaxErrorLength = 64;

    /// <summary>Tool calls of one run; the workspace policy can only lower it.</summary>
    public const int MaxToolCalls = 5;

    /// <summary>The daily budget looks back 24 h, so finished runs always outlive that window.</summary>
    public const int MinRetentionDays = 2;

    private static readonly Dictionary<string, string[]> Transitions = new()
    {
        [BotRunStates.Queued] = [BotRunStates.Running, BotRunStates.Cancelled, BotRunStates.Expired, BotRunStates.Failed],
        [BotRunStates.Running] =
        [
            BotRunStates.WaitingApproval, BotRunStates.Completed, BotRunStates.Failed, BotRunStates.Cancelled,
            BotRunStates.Expired, BotRunStates.Queued
        ],

        // An approved run goes back to the queue: only a claim can put it to work.
        [BotRunStates.WaitingApproval] =
            [BotRunStates.Queued, BotRunStates.Failed, BotRunStates.Cancelled, BotRunStates.Expired],
        [BotRunStates.Completed] = [],
        [BotRunStates.Failed] = [],
        [BotRunStates.Cancelled] = [],
        [BotRunStates.Expired] = []
    };

    public static bool IsTerminal(string status) => Transitions.TryGetValue(status, out var next) && next.Length == 0;

    public static bool CanTransition(string from, string to) =>
        Transitions.TryGetValue(from, out var next) && next.Contains(to, StringComparer.Ordinal);

    public static string? RequestError(BotRunRequest request, BotRuntimeOptions options, out string trigger)
    {
        trigger = (request.Trigger ?? BotRuntimeTriggers.Ask).Trim().ToLowerInvariant();
        var question = (request.Question ?? string.Empty).Trim();
        if (request.ChannelId == Guid.Empty
            || question.Length == 0
            || question.Length > options.MaxQuestionChars
            || question.Contains('\0')
            || request.ContextMessages < 0
            || request.ContextMessages > options.MaxContextMessages
            || !BotRuntimeTriggers.All.Contains(trigger, StringComparer.Ordinal)
            || (request.TopicId is not null && request.ThreadId is not null)
            || (trigger == BotRuntimeTriggers.Mention && request.TriggerMessageId is null))
        {
            return BotRuntimeErrors.Invalid;
        }

        return null;
    }

    /// <summary>Same invocation + same bot version yields the same key; a new version never collides.</summary>
    public static string DeriveKey(Guid botId, int versionNumber, string invocationKey)
    {
        var raw = $"{botId:N}:{versionNumber}:{invocationKey}";
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(raw)))[..IdempotencyKeyLength].ToLowerInvariant();
    }

    public static string RequestHashOf(Guid botId, BotRunRequest request, string trigger) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(
            $"{botId:N}|{request.ChannelId:N}|{(request.Question ?? string.Empty).Trim()}|{request.ContextMessages}|{trigger}"
            + $"|{request.TriggerMessageId:N}|{request.TopicId:N}|{request.ThreadId:N}")))
            .ToLowerInvariant();

    /// <summary>A bot answering a bot answer deeper than the allowed depth is a loop and is refused.</summary>
    public static bool LoopBlocked(int depth, int maxDepth) => depth > maxDepth;

    public static string? ConcurrencyBlock(int perUser, int perBot, int perWorkspace, BotRuntimeOptions options) =>
        perUser >= options.MaxActiveRunsPerUser || perBot >= options.MaxActiveRunsPerBot || perWorkspace >= options.MaxActiveRunsPerWorkspace
            ? BotRuntimeErrors.Concurrency
            : null;

    public static bool Expired(DateTimeOffset now, DateTimeOffset expiresAt) => now >= expiresAt;

    /// <summary>Retry is classified: provider/transient errors retry, authority and policy errors never do.</summary>
    public static bool IsRetryable(string error) => error is BotRuntimeErrors.ProviderUnavailable or BotRuntimeErrors.Crashed;

    /// <summary>Why a finished run stopped, in the vocabulary of the B-159 trail. Null while it is still active.</summary>
    public static string? StopReasonOf(string status, string? error) => status switch
    {
        BotRunStates.Completed => BotAuditStopReasons.Completed,
        BotRunStates.Cancelled => BotAuditStopReasons.Cancelled,
        BotRunStates.Expired => BotAuditStopReasons.Timeout,
        BotRunStates.Failed => error switch
        {
            BotRuntimeErrors.Timeout or BotRuntimeErrors.ApprovalExpired => BotAuditStopReasons.Timeout,
            BotRuntimeErrors.Budget or BotRuntimeErrors.DailyBudget or BotRuntimeErrors.Concurrency => BotAuditStopReasons.Budget,
            BotRuntimeErrors.PolicyDenied or BotRuntimeErrors.ApprovalDenied or BotRuntimeErrors.ReplyDenied
                or BotRuntimeErrors.Confidential or BotRuntimeErrors.TopicRequired or BotRuntimeErrors.Invalid => BotAuditStopReasons.PolicyDenied,
            BotRuntimeErrors.ActionUnconfirmed => BotAuditStopReasons.ToolError,
            _ => BotAuditStopReasons.Error
        },
        _ => null
    };

    public static TimeSpan RetryDelay(int attempts) => TimeSpan.FromSeconds(15 * Math.Clamp(attempts, 1, 8));

    public static string Clip(string? text, int max)
    {
        var value = (text ?? string.Empty).Trim();
        if (value.Length <= max)
        {
            return value;
        }

        // Never cut an emoji in half: the leftover half is not valid text.
        var end = max > 0 && char.IsHighSurrogate(value[max - 1]) ? max - 1 : Math.Max(0, max);
        return value[..end];
    }

    /// <summary>Text from a model or a tool, without the one character the database cannot store.</summary>
    public static string Storable(string? text) => (text ?? string.Empty).Replace("\0", string.Empty, StringComparison.Ordinal);

    /// <summary>Keys only the runtime writes. The trail refuses them from anyone else.</summary>
    public const string RunKeyPrefix = "botrun:";

    public static string StepKey(Guid runId, int ordinal) => $"{runId:N}:{ordinal}";

    public static string MessageKey(Guid runId) => $"{RunKeyPrefix}{runId:N}";

    /// <summary>Stable id and key per notice, so a repeated pass never posts the same notice twice.</summary>
    public static (Guid MessageId, string Key) NoticeKey(Guid runId, string kind)
    {
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes($"botrun-notice:{runId:N}:{kind}"));
        return (new Guid(hash.AsSpan(0, 16)), $"{RunKeyPrefix}{runId:N}:{kind}");
    }

    public static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
}
