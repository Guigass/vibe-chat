using System.Diagnostics.Metrics;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using VibeChat.Administration;
using VibeChat.AI;
using VibeChat.Audit;
using VibeChat.BuildingBlocks;
using VibeChat.Conversations;
using VibeChat.Infrastructure.Compliance;
using VibeChat.SharedKernel;
using VibeChat.Tenancy;

namespace VibeChat.Infrastructure.Ai;

public sealed record BotGuardrailResult(int Status, string? Error, object? Body)
{
    public static BotGuardrailResult Ok(object body) => new(200, null, body);

    public static BotGuardrailResult Fail(int status, string error) => new(status, error, null);
}

/// <summary>What one approval is bound to. Any difference at execution time invalidates it.</summary>
public sealed record BotApprovalScope(
    Guid BotId,
    Guid ServerId,
    string ToolName,
    string SchemaHash,
    string Impact,
    int PolicyVersion,
    Guid? ChannelId,
    string TargetHash,
    string ArgumentsHash,
    UserId RequestedBy);

public sealed class BotGuardrailService(
    VibeChatDbContext db,
    ITenantContext tenant,
    IAuditWriter audit,
    IIdempotencyStore idempotency,
    IClock clock,
    IOptions<BotGuardrailOptions> options,
    DlpService dlp,
    PolicyPackService packs,
    ILogger<BotGuardrailService> logger) : IBotPolicyEvaluator
{
    private static readonly Meter Meter = new("VibeChat.BotGuardrails", "1.0.0");
    private static readonly Counter<long> Decisions = Meter.CreateCounter<long>("vibechat.bot_guardrails.decisions");

    public bool Enabled => options.Value.Enabled;

    public async Task<BotGateDecision> EvaluateAsync(
        TenantId tenantId,
        WorkspaceId workspaceId,
        BotGateRequest request,
        CancellationToken cancellationToken)
    {
        BotGateDecision decision;
        try
        {
            decision = await DecideGateAsync(tenantId, workspaceId, request, cancellationToken);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "Bot guardrail evaluation failed closed at gate {Gate}", request.Gate);
            return new BotGateDecision(BotGuardrailOutcomes.Deny, BotGuardrailReasons.EvaluatorUnavailable, 0, null);
        }

        Decisions.Add(1,
            new KeyValuePair<string, object?>("gate", request.Gate),
            new KeyValuePair<string, object?>("outcome", decision.Outcome),
            new KeyValuePair<string, object?>("reason", decision.ReasonCode));
        if (decision.Denied)
        {
            Record(tenantId, null, AuditActions.BotGuardrailDeny, request.BotId, new
            {
                workspaceId = workspaceId.Value,
                botId = request.BotId,
                gate = request.Gate,
                reasonCode = decision.ReasonCode,
                policyVersion = decision.PolicyVersion,
                toolName = request.ToolName
            });
            await db.SaveChangesAsync(cancellationToken);
        }

        return decision;
    }

    private async Task<BotGateDecision> DecideGateAsync(
        TenantId tenantId,
        WorkspaceId workspaceId,
        BotGateRequest request,
        CancellationToken ct,
        BotPolicyDocument? draft = null,
        int draftVersion = 0)
    {
        BotGateDecision Deny(string reason) => new(BotGuardrailOutcomes.Deny, reason, 0, null);

        if (!Enabled)
        {
            return Deny(BotGuardrailReasons.EvaluatorUnavailable);
        }

        if (OperatorStopped(tenantId))
        {
            return Deny(BotGuardrailReasons.Killed);
        }

        tenant.SetTenant(tenantId);
        await RlsSession.EnsureAppliedAsync(db, tenant, ct);
        var rows = await db.BotPolicies.AsNoTracking()
            .Where(x => x.WorkspaceId == workspaceId && (x.BotId == request.BotId || x.BotId == Guid.Empty))
            .ToListAsync(ct);
        var fallback = rows.FirstOrDefault(x => x.BotId == Guid.Empty);
        if (fallback is not null && BotKillTargets.Matches(fallback.Kills, request))
        {
            return Deny(BotGuardrailReasons.Killed);
        }

        var workspace = await db.Workspaces.AsNoTracking().FirstOrDefaultAsync(x => x.Id == workspaceId, ct);
        if (workspace is null)
        {
            return Deny(BotGuardrailReasons.InvalidRequest);
        }

        if (await packs.BlocksAiAsync(workspace, ct))
        {
            return Deny(BotGuardrailReasons.AiDisabledByPolicyPack);
        }

        var document = draft;
        var number = draftVersion;
        if (draft is null)
        {
            var row = EffectiveRow(rows, request.BotId);
            var version = row is null ? null : await VersionAsync(row.Id, row.CurrentVersion, ct);
            if (version is not null && !BotPolicyRules.TryParse(version.DocumentJson, out document))
            {
                return Deny(BotGuardrailReasons.EvaluatorUnavailable);
            }

            number = version?.VersionNumber ?? 0;
        }

        var decision = BotPolicyRules.Evaluate(document, number, await WithServerUsageAsync(workspaceId, request, ct));
        if (!decision.Denied && !string.IsNullOrEmpty(request.Text) && dlp.Enabled)
        {
            var channel = request.ChannelId is Guid id ? await ChannelAsync(workspaceId, id, ct) : null;
            var outcome = await dlp.EvaluateAsync(
                tenantId, workspaceId, channel?.SpaceId, request.ChannelId, channel?.Type.ToString(),
                DlpActions.Ai, request.Text, null, false, ct);
            if (!outcome.Proceed)
            {
                return new BotGateDecision(BotGuardrailOutcomes.Deny, BotGuardrailReasons.DlpBlocked, decision.PolicyVersion, decision.Limits);
            }
        }

        return decision;
    }

    private bool OperatorStopped(TenantId tenantId) =>
        options.Value.InstanceKill
        || options.Value.KilledTenantIds.Any(id => Guid.TryParse(id, out var parsed) && parsed == tenantId.Value);

    /// <summary>The bot's own policy wins; without one the workspace default applies.</summary>
    private static BotPolicy? EffectiveRow(IReadOnlyCollection<BotPolicy> rows, Guid botId) =>
        rows.FirstOrDefault(x => x.BotId == botId && x.CurrentVersion > 0)
        ?? rows.FirstOrDefault(x => x.BotId == Guid.Empty && x.CurrentVersion > 0);

    /// <summary>Concurrency and spend come from the B-159 trail; a caller can only report more, never less.</summary>
    private async Task<BotGateRequest> WithServerUsageAsync(WorkspaceId workspaceId, BotGateRequest request, CancellationToken ct)
    {
        var usage = request.Usage ?? new BotUsage();
        var since = clock.UtcNow.AddHours(-24);
        var runs = db.BotRuns.AsNoTracking().Where(x => x.WorkspaceId == workspaceId && x.BotId == request.BotId && x.CreatedAt >= since);
        var running = await runs.CountAsync(x => x.Status == BotAuditStatuses.Started, ct);
        var spent = await runs.SumAsync(x => (decimal?)x.EstimatedCostUsd, ct) ?? 0m;
        return request with
        {
            Usage = usage with
            {
                ConcurrentRuns = Math.Max(usage.ConcurrentRuns, running),
                SpentUsd = Math.Max(usage.SpentUsd, spent)
            }
        };
    }

    public async Task<BotApprovalRequest> RequestApprovalAsync(
        Workspace workspace,
        BotApprovalScope scope,
        int ttlSeconds,
        string argumentsJson,
        CancellationToken ct)
    {
        var now = clock.UtcNow;
        var open = await OpenApprovalAsync(workspace, scope, now, ct);
        if (open is not null)
        {
            return open;
        }

        var request = new BotApprovalRequest
        {
            Id = Guid.NewGuid(),
            TenantId = workspace.TenantId,
            WorkspaceId = workspace.Id,
            BotId = scope.BotId,
            ServerId = scope.ServerId,
            ToolName = scope.ToolName,
            SchemaHash = scope.SchemaHash,
            Impact = scope.Impact,
            PolicyVersion = scope.PolicyVersion,
            ChannelId = scope.ChannelId,
            TargetHash = scope.TargetHash,
            ArgumentsHash = scope.ArgumentsHash,
            ArgumentsPreview = BotAuditPolicies.RedactArguments(argumentsJson),
            RequestedBy = scope.RequestedBy,
            ExpiresAt = now.AddSeconds(ttlSeconds),
            CreatedAt = now
        };
        db.BotApprovalRequests.Add(request);
        Record(workspace.TenantId, scope.RequestedBy, AuditActions.BotApprovalRequest, scope.BotId, ApprovalMetadata(request));
        await db.SaveChangesAsync(ct);
        return request;
    }

    /// <summary>
    /// The same call finds its own request again: approved and not used yet, or still pending. Only the id comes back;
    /// running it still takes the call with that id. An approval that would be refused at execution is skipped,
    /// otherwise the caller would be sent back to it until it expires.
    /// </summary>
    private async Task<BotApprovalRequest?> OpenApprovalAsync(
        Workspace workspace, BotApprovalScope scope, DateTimeOffset now, CancellationToken ct)
    {
        var rows = await db.BotApprovalRequests.AsNoTracking()
            .Where(x => x.WorkspaceId == workspace.Id && x.BotId == scope.BotId && x.ServerId == scope.ServerId
                && x.ToolName == scope.ToolName && x.SchemaHash == scope.SchemaHash && x.Impact == scope.Impact
                && x.PolicyVersion == scope.PolicyVersion && x.TargetHash == scope.TargetHash
                && x.ArgumentsHash == scope.ArgumentsHash && x.RequestedBy == scope.RequestedBy && x.ExpiresAt > now
                && (x.Status == BotApprovalStatuses.Pending || x.Status == BotApprovalStatuses.Approved))
            .OrderByDescending(x => x.CreatedAt)
            .ToListAsync(ct);
        foreach (var row in rows.Where(x => x.Status == BotApprovalStatuses.Approved))
        {
            if (await ApproverStillHoldsAsync(workspace, row, ct))
            {
                return row;
            }
        }

        return rows.FirstOrDefault(x => x.Status == BotApprovalStatuses.Pending);
    }

    /// <summary>The approver must still hold the capability and the scope when the call runs.</summary>
    private async Task<bool> ApproverStillHoldsAsync(Workspace workspace, BotApprovalRequest row, CancellationToken ct) =>
        row.DecidedBy is Guid approver
        && await MayApproveAsync(workspace, new UserId(approver), ct)
        && await InScopeAsync(workspace.Id, row.ChannelId, new UserId(approver), ct);

    public async Task<int> ApprovalTtlAsync(Workspace workspace, Guid botId, int policyVersion, CancellationToken ct)
    {
        var json = await (
            from policy in db.BotPolicies.AsNoTracking()
            join version in db.BotPolicyVersions.AsNoTracking() on policy.Id equals version.PolicyId
            where policy.WorkspaceId == workspace.Id && (policy.BotId == botId || policy.BotId == Guid.Empty)
                && version.VersionNumber == policyVersion && policy.CurrentVersion == policyVersion
            orderby policy.BotId == botId descending
            select version.DocumentJson).FirstOrDefaultAsync(ct);
        return BotPolicyRules.TryParse(json, out var document) && document is not null ? document.ApprovalTtlSeconds : 30;
    }

    /// <summary>Single use. Returns null on success, otherwise the reason code.</summary>
    public async Task<string?> ConsumeApprovalAsync(Workspace workspace, Guid approvalId, BotApprovalScope scope, CancellationToken ct)
    {
        var row = await db.BotApprovalRequests.AsNoTracking()
            .FirstOrDefaultAsync(x => x.WorkspaceId == workspace.Id && x.Id == approvalId, ct);
        if (row is null)
        {
            return BotGuardrailErrors.ApprovalNotFound;
        }

        var now = clock.UtcNow;
        if (row.Status != BotApprovalStatuses.Approved)
        {
            // Nobody decided in time: "not pending yet" would keep the caller waiting for an answer that cannot come.
            return row.Status switch
            {
                BotApprovalStatuses.Denied => BotGuardrailErrors.ApprovalRejected,
                BotApprovalStatuses.Consumed => BotGuardrailErrors.ApprovalConsumed,
                _ when row.ExpiresAt <= now => BotGuardrailErrors.ApprovalExpired,
                _ => BotGuardrailErrors.ApprovalNotPending
            };
        }

        if (row.ExpiresAt <= now)
        {
            return BotGuardrailErrors.ApprovalExpired;
        }

        if (row.BotId != scope.BotId || row.ServerId != scope.ServerId || row.ToolName != scope.ToolName
            || row.SchemaHash != scope.SchemaHash || row.Impact != scope.Impact || row.PolicyVersion != scope.PolicyVersion
            || row.TargetHash != scope.TargetHash || row.ArgumentsHash != scope.ArgumentsHash || row.RequestedBy != scope.RequestedBy)
        {
            return BotGuardrailErrors.ApprovalMismatch;
        }

        if (!await ApproverStillHoldsAsync(workspace, row, ct))
        {
            return BotGuardrailErrors.ApprovalOutOfScope;
        }

        var consumed = await db.BotApprovalRequests
            .Where(x => x.Id == row.Id && x.Status == BotApprovalStatuses.Approved)
            .ExecuteUpdateAsync(set => set
                .SetProperty(x => x.Status, BotApprovalStatuses.Consumed)
                .SetProperty(x => x.ConsumedAt, now), ct);
        if (consumed != 1)
        {
            return BotGuardrailErrors.ApprovalNotPending;
        }

        Record(workspace.TenantId, scope.RequestedBy, AuditActions.BotApprovalConsume, row.BotId, ApprovalMetadata(row));
        return null;
    }

    public async Task<BotGuardrailResult> GetPolicyAsync(Workspace workspace, Guid botId, CancellationToken ct)
    {
        await PrepareAsync(workspace, ct);
        return BotGuardrailResult.Ok(await ViewAsync(workspace, botId, ct));
    }

    public Task<BotGuardrailResult> PublishAsync(
        Workspace workspace, UserId actor, Guid botId, string documentJson, int expectedVersion, string key, string hash, CancellationToken ct) =>
        MutateAsync(workspace, $"publish:{key}", hash, async () =>
        {
            if (!BotPolicyRules.TryParse(documentJson, out var document) || document is null)
            {
                return BotGuardrailResult.Fail(400, BotGuardrailErrors.PolicyInvalid);
            }

            if (!await BotExistsAsync(workspace.Id, botId, ct))
            {
                return BotGuardrailResult.Fail(404, BotGuardrailErrors.PolicyNotFound);
            }

            var policy = await PolicyRowAsync(workspace, actor, botId, ct);
            if (policy.CurrentVersion != expectedVersion)
            {
                return BotGuardrailResult.Fail(409, BotGuardrailErrors.VersionConflict);
            }

            policy.LatestVersion += 1;
            policy.CurrentVersion = policy.LatestVersion;
            policy.UpdatedBy = actor;
            policy.UpdatedAt = clock.UtcNow;
            db.BotPolicyVersions.Add(new BotPolicyVersion
            {
                Id = Guid.NewGuid(),
                TenantId = workspace.TenantId,
                WorkspaceId = workspace.Id,
                PolicyId = policy.Id,
                VersionNumber = policy.CurrentVersion,
                DocumentJson = BotPolicyRules.Serialize(document),
                PublishedBy = actor,
                PublishedAt = clock.UtcNow
            });
            Record(workspace.TenantId, actor, AuditActions.BotPolicyPublish, botId,
                new { workspaceId = workspace.Id.Value, botId, version = policy.CurrentVersion });
            await db.SaveChangesAsync(ct);
            return BotGuardrailResult.Ok(await ViewAsync(workspace, botId, ct));
        }, ct);

    public Task<BotGuardrailResult> RollbackAsync(
        Workspace workspace, UserId actor, Guid botId, int version, string key, string hash, CancellationToken ct) =>
        MutateAsync(workspace, $"rollback:{key}", hash, async () =>
        {
            var policy = await db.BotPolicies.FirstOrDefaultAsync(x => x.WorkspaceId == workspace.Id && x.BotId == botId, ct);
            if (policy is null || await VersionAsync(policy.Id, version, ct) is null)
            {
                return BotGuardrailResult.Fail(404, BotGuardrailErrors.PolicyNotFound);
            }

            policy.CurrentVersion = version;
            policy.UpdatedBy = actor;
            policy.UpdatedAt = clock.UtcNow;
            Record(workspace.TenantId, actor, AuditActions.BotPolicyRollback, botId,
                new { workspaceId = workspace.Id.Value, botId, version });
            await db.SaveChangesAsync(ct);
            return BotGuardrailResult.Ok(await ViewAsync(workspace, botId, ct));
        }, ct);

    public async Task<BotGuardrailResult> SimulateAsync(
        Workspace workspace, Guid botId, string? draftJson, BotGateRequest request, CancellationToken ct)
    {
        await PrepareAsync(workspace, ct);
        BotPolicyDocument? draft = null;
        if (draftJson is not null && !BotPolicyRules.TryParse(draftJson, out draft))
        {
            return BotGuardrailResult.Fail(400, BotGuardrailErrors.PolicyInvalid);
        }

        // Same path as enforcement: inherited policy, kill switches, policy pack and DLP.
        var scoped = request with { BotId = botId };
        var currentDecision = await DecideGateAsync(workspace.TenantId, workspace.Id, scoped, ct);
        var rows = await db.BotPolicies.AsNoTracking()
            .Where(x => x.WorkspaceId == workspace.Id && (x.BotId == botId || x.BotId == Guid.Empty))
            .ToListAsync(ct);
        var row = EffectiveRow(rows, botId);
        var version = row is null ? null : await VersionAsync(row.Id, row.CurrentVersion, ct);
        BotPolicyDocument? current = null;
        if (version is not null)
        {
            BotPolicyRules.TryParse(version.DocumentJson, out current);
        }

        var draftDecision = draft is null
            ? null
            : await DecideGateAsync(
                workspace.TenantId, workspace.Id, scoped, ct, draft, (rows.FirstOrDefault(x => x.BotId == botId)?.LatestVersion ?? 0) + 1);
        return BotGuardrailResult.Ok(new
        {
            current = DecisionView(currentDecision),
            draft = draftDecision is null ? null : DecisionView(draftDecision),
            changed = draft is null ? [] : Changed(current, draft)
        });
    }

    public Task<BotGuardrailResult> KillAsync(
        Workspace workspace, UserId actor, string kind, Guid? botId, Guid? serverId, string? toolName, bool active, string key, string hash, CancellationToken ct) =>
        MutateAsync(workspace, $"kill:{key}", hash, async () =>
        {
            var tool = toolName?.Trim();
            var target = kind switch
            {
                "workspace" => BotKillTargets.Workspace,
                "bot" when botId is Guid bot => BotKillTargets.Bot(bot),
                "server" when serverId is Guid server => BotKillTargets.Server(server),
                "tool" when serverId is Guid server && !string.IsNullOrEmpty(tool) && tool.Length <= BotPolicyRules.MaxItemLength
                    => BotKillTargets.Tool(server, tool),
                _ => null
            };
            if (target is null)
            {
                return BotGuardrailResult.Fail(400, BotGuardrailErrors.Invalid);
            }

            var policy = await PolicyRowAsync(workspace, actor, Guid.Empty, ct);
            var kills = policy.Kills.Where(item => item != target).ToList();
            if (active)
            {
                if (kills.Count >= BotPolicyRules.MaxListItems)
                {
                    return BotGuardrailResult.Fail(409, BotGuardrailErrors.Invalid);
                }

                kills.Add(target);
            }

            policy.Kills = kills.ToArray();
            policy.UpdatedBy = actor;
            policy.UpdatedAt = clock.UtcNow;
            Record(workspace.TenantId, actor, AuditActions.BotKillSwitch, botId ?? Guid.Empty,
                new { workspaceId = workspace.Id.Value, target, active });
            await db.SaveChangesAsync(ct);
            return BotGuardrailResult.Ok(new { kills = policy.Kills });
        }, ct);

    public async Task<BotGuardrailResult> ApprovalsAsync(Workspace workspace, UserId viewer, CancellationToken ct)
    {
        await PrepareAsync(workspace, ct);
        var now = clock.UtcNow;
        var rows = await db.BotApprovalRequests.AsNoTracking()
            .Where(x => x.WorkspaceId == workspace.Id)
            .OrderByDescending(x => x.CreatedAt)
            .Take(50)
            .ToListAsync(ct);
        var visible = new List<BotApprovalRequest>(rows.Count);
        foreach (var row in rows)
        {
            if (await InScopeAsync(workspace.Id, row.ChannelId, viewer, ct))
            {
                visible.Add(row);
            }
        }

        var items = await DescribeAsync(workspace, visible, now, ct);

        return BotGuardrailResult.Ok(new { items });
    }

    public Task<BotGuardrailResult> DecideApprovalAsync(
        Workspace workspace, UserId actor, Guid approvalId, bool approve, string key, string hash, CancellationToken ct) =>
        MutateAsync(workspace, $"decide:{key}", hash, async () =>
        {
            var now = clock.UtcNow;
            var row = await db.BotApprovalRequests.AsNoTracking()
                .FirstOrDefaultAsync(x => x.WorkspaceId == workspace.Id && x.Id == approvalId, ct);
            if (row is null)
            {
                return BotGuardrailResult.Fail(404, BotGuardrailErrors.ApprovalNotFound);
            }

            if (!await MayApproveAsync(workspace, actor, ct) || !await InScopeAsync(workspace.Id, row.ChannelId, actor, ct))
            {
                return BotGuardrailResult.Fail(403, BotGuardrailErrors.ApprovalOutOfScope);
            }

            if (row.ExpiresAt <= now)
            {
                return BotGuardrailResult.Fail(409, BotGuardrailErrors.ApprovalExpired);
            }

            var status = approve ? BotApprovalStatuses.Approved : BotApprovalStatuses.Denied;
            var updated = await db.BotApprovalRequests
                .Where(x => x.Id == row.Id && x.Status == BotApprovalStatuses.Pending)
                .ExecuteUpdateAsync(set => set
                    .SetProperty(x => x.Status, status)
                    .SetProperty(x => x.DecidedBy, actor.Value)
                    .SetProperty(x => x.DecidedAt, now), ct);
            if (updated != 1)
            {
                return BotGuardrailResult.Fail(409, BotGuardrailErrors.ApprovalNotPending);
            }

            Record(workspace.TenantId, actor, AuditActions.BotApprovalDecide, row.BotId,
                new { workspaceId = workspace.Id.Value, approvalId, botId = row.BotId, toolName = row.ToolName, decision = status });
            await db.SaveChangesAsync(ct);
            row.Status = status;
            return BotGuardrailResult.Ok(ApprovalView(row, now));
        }, ct);

    /// <summary>Safety findings: denials with reason codes, never the screened content.</summary>
    public async Task<BotGuardrailResult> FindingsAsync(Workspace workspace, CancellationToken ct)
    {
        await PrepareAsync(workspace, ct);
        var marker = workspace.Id.Value.ToString();
        var rows = await db.AuditEvents.AsNoTracking()
            .Where(x => x.TenantId == workspace.TenantId && x.Action == AuditActions.BotGuardrailDeny && x.MetadataJson.Contains(marker))
            .OrderByDescending(x => x.OccurredAt)
            .Take(50)
            .Select(x => new { x.OccurredAt, x.MetadataJson })
            .ToListAsync(ct);
        return BotGuardrailResult.Ok(new
        {
            items = rows.Select(x => new { occurredAt = x.OccurredAt, detail = JsonSerializer.Deserialize<JsonElement>(x.MetadataJson) }).ToArray()
        });
    }

    /// <summary>The approver reads names, not ids: which server, who asked, in which channel.</summary>
    private async Task<object[]> DescribeAsync(Workspace workspace, List<BotApprovalRequest> rows, DateTimeOffset now, CancellationToken ct)
    {
        var serverIds = rows.Select(x => x.ServerId).Distinct().ToArray();
        var servers = await db.McpServers.AsNoTracking()
            .Where(x => x.WorkspaceId == workspace.Id && serverIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, x => x.Name, ct);
        var userIds = rows.Select(x => x.RequestedBy).Distinct().ToList();
        var users = await db.UserProfiles.AsNoTracking()
            .Where(x => userIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, x => x.DisplayName, ct);
        var channels = new Dictionary<Guid, string?>();
        foreach (var id in rows.Select(x => x.ChannelId).OfType<Guid>().Distinct())
        {
            channels[id] = (await ChannelAsync(workspace.Id, id, ct))?.Name;
        }

        return rows.Select(row => ApprovalView(
            row,
            now,
            servers.GetValueOrDefault(row.ServerId),
            users.GetValueOrDefault(row.RequestedBy),
            row.ChannelId is Guid channel ? channels.GetValueOrDefault(channel) : null)).ToArray();
    }

    private async Task<bool> MayApproveAsync(Workspace workspace, UserId user, CancellationToken ct)
    {
        // Roles of this workspace only: being admin somewhere else in the tenant does not count.
        var roles = await db.WorkspaceMembers.AsNoTracking()
            .Where(x => x.TenantId == workspace.TenantId && x.WorkspaceId == workspace.Id && x.UserId == user)
            .Select(x => x.Role)
            .ToListAsync(ct);
        return roles.Any(role => RolePermissionCatalog.For(role).Contains(Permissions.Ai.ApproveTools))
            && !await db.AccessRevocations.AsNoTracking().AnyAsync(x => x.TenantId == workspace.TenantId && x.UserId == user, ct);
    }

    private async Task<object> ViewAsync(Workspace workspace, Guid botId, CancellationToken ct)
    {
        var rows = await db.BotPolicies.AsNoTracking()
            .Where(x => x.WorkspaceId == workspace.Id && (x.BotId == botId || x.BotId == Guid.Empty))
            .ToListAsync(ct);
        var row = rows.FirstOrDefault(x => x.BotId == botId);
        var versions = row is null
            ? []
            : await db.BotPolicyVersions.AsNoTracking()
                .Where(x => x.PolicyId == row.Id)
                .OrderByDescending(x => x.VersionNumber)
                .Take(20)
                .ToListAsync(ct);
        var current = versions.FirstOrDefault(x => x.VersionNumber == row!.CurrentVersion)
            ?? (row is null ? null : await VersionAsync(row.Id, row.CurrentVersion, ct));
        // A bot without its own policy runs under the workspace default: the view says so instead of looking denied.
        var effective = EffectiveRow(rows, botId);
        var inherited = effective is null || effective.BotId == botId
            ? null
            : await VersionAsync(effective.Id, effective.CurrentVersion, ct);
        return new
        {
            botId,
            currentVersion = row?.CurrentVersion ?? 0,
            document = current is null ? (JsonElement?)null : JsonSerializer.Deserialize<JsonElement>(current.DocumentJson),
            inherited = inherited is null
                ? null
                : new { version = inherited.VersionNumber, document = JsonSerializer.Deserialize<JsonElement>(inherited.DocumentJson) },
            operatorStopped = OperatorStopped(workspace.TenantId),
            versions = versions.Select(x => new { version = x.VersionNumber, publishedAt = x.PublishedAt }).ToArray(),
            kills = rows.FirstOrDefault(x => x.BotId == Guid.Empty)?.Kills ?? []
        };
    }

    private async Task<BotPolicy> PolicyRowAsync(Workspace workspace, UserId actor, Guid botId, CancellationToken ct)
    {
        var policy = await db.BotPolicies.FirstOrDefaultAsync(x => x.WorkspaceId == workspace.Id && x.BotId == botId, ct);
        if (policy is null)
        {
            policy = new BotPolicy
            {
                Id = Guid.NewGuid(),
                TenantId = workspace.TenantId,
                WorkspaceId = workspace.Id,
                BotId = botId,
                UpdatedBy = actor,
                UpdatedAt = clock.UtcNow
            };
            db.BotPolicies.Add(policy);
        }

        return policy;
    }

    private Task<BotPolicyVersion?> VersionAsync(Guid policyId, int version, CancellationToken ct) =>
        db.BotPolicyVersions.AsNoTracking().FirstOrDefaultAsync(x => x.PolicyId == policyId && x.VersionNumber == version, ct);

    private async Task<bool> BotExistsAsync(WorkspaceId workspaceId, Guid botId, CancellationToken ct) =>
        botId == Guid.Empty || await db.AiBotDefinitions.AsNoTracking().AnyAsync(x => x.WorkspaceId == workspaceId && x.Id == botId, ct);

    private Task<Channel?> ChannelAsync(WorkspaceId workspaceId, Guid channelId, CancellationToken ct)
    {
        var id = new ChannelId(channelId);
        return db.Channels.AsNoTracking().FirstOrDefaultAsync(x => x.WorkspaceId == workspaceId && x.Id == id, ct);
    }

    private async Task<bool> InScopeAsync(WorkspaceId workspaceId, Guid? channelId, UserId user, CancellationToken ct)
    {
        if (channelId is not Guid id)
        {
            return true;
        }

        var channel = await ChannelAsync(workspaceId, id, ct);
        if (channel is null)
        {
            return false;
        }

        return !channel.Type.RequiresChannelMembership()
            || await db.ChannelMembers.AsNoTracking().AnyAsync(x => x.ChannelId == channel.Id && x.UserId == user && x.LeftAt == null, ct);
    }

    private async Task PrepareAsync(Workspace workspace, CancellationToken ct)
    {
        tenant.SetTenant(workspace.TenantId);
        await RlsSession.EnsureAppliedAsync(db, tenant, ct);
    }

    private async Task<BotGuardrailResult> MutateAsync(
        Workspace workspace, string key, string hash, Func<Task<BotGuardrailResult>> action, CancellationToken ct)
    {
        await PrepareAsync(workspace, ct);
        // The column holds 96 characters; the client key alone may use 80.
        var storeKey = "bg:" + BotApprovalBinding.Hash($"{workspace.Id.Value:N}:{key}");
        var existing = await idempotency.FindAsync(workspace.TenantId, storeKey, ct);
        if (existing is not null)
        {
            return string.Equals(existing.RequestHash, hash, StringComparison.Ordinal)
                ? BotGuardrailResult.Ok(JsonSerializer.Deserialize<JsonElement>(existing.ResultJson))
                : BotGuardrailResult.Fail(409, BotGuardrailErrors.IdempotencyConflict);
        }

        BotGuardrailResult result;
        try
        {
            result = await action();
        }
        catch (DbUpdateException)
        {
            // Another admin changed the same row first; nothing is committed.
            return BotGuardrailResult.Fail(409, BotGuardrailErrors.VersionConflict);
        }

        if (result.Error is null)
        {
            await idempotency.StoreAsync(new IdempotencyRecord(
                workspace.TenantId, storeKey, hash, JsonSerializer.Serialize(result.Body, BotPolicyRules.JsonOptions), clock.UtcNow), ct);
            await db.SaveChangesAsync(ct);
            await RlsSession.CommitAsync(db, ct);
        }

        return result;
    }

    private void Record(TenantId tenantId, UserId? actor, string action, Guid botId, object metadata) =>
        audit.Add(new AuditEvent
        {
            TenantId = tenantId,
            ActorUserId = actor,
            Action = action,
            EntityType = "BotGuardrail",
            EntityId = botId.ToString(),
            MetadataJson = JsonSerializer.Serialize(metadata, BotPolicyRules.JsonOptions),
            OccurredAt = clock.UtcNow
        });

    private static object ApprovalMetadata(BotApprovalRequest row) => new
    {
        workspaceId = row.WorkspaceId.Value,
        approvalId = row.Id,
        botId = row.BotId,
        toolName = row.ToolName,
        impact = row.Impact,
        policyVersion = row.PolicyVersion
    };

    private static object ApprovalView(
        BotApprovalRequest row, DateTimeOffset now, string? serverName = null, string? requesterName = null, string? channelName = null) => new
        {
            serverName,
            requesterName,
            channelName,
            id = row.Id,
            botId = row.BotId,
            serverId = row.ServerId,
            toolName = row.ToolName,
            impact = row.Impact,
            channelId = row.ChannelId,
            arguments = JsonSerializer.Deserialize<JsonElement>(row.ArgumentsPreview),
            status = row.Status is BotApprovalStatuses.Pending or BotApprovalStatuses.Approved && row.ExpiresAt <= now ? "expired" : row.Status,
            requestedBy = row.RequestedBy.Value,
            expiresAt = row.ExpiresAt,
            createdAt = row.CreatedAt
        };

    private static object DecisionView(BotGateDecision decision) => new
    {
        outcome = decision.Outcome,
        reasonCode = decision.ReasonCode,
        policyVersion = decision.PolicyVersion,
        limits = decision.Limits
    };

    private static string[] Changed(BotPolicyDocument? current, BotPolicyDocument draft)
    {
        var before = current is null ? default : JsonSerializer.SerializeToElement(current, BotPolicyRules.JsonOptions);
        return JsonSerializer.SerializeToElement(draft, BotPolicyRules.JsonOptions)
            .EnumerateObject()
            .Where(property => current is null
                || !before.TryGetProperty(property.Name, out var old)
                || old.GetRawText() != property.Value.GetRawText())
            .Select(property => property.Name)
            .ToArray();
    }
}
