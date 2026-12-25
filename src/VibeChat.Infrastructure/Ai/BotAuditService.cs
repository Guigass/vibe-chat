using System.Diagnostics.Metrics;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using VibeChat.Administration;
using VibeChat.AI;
using VibeChat.Audit;
using VibeChat.BuildingBlocks;
using VibeChat.Identity;
using VibeChat.Integrations;
using VibeChat.SharedKernel;
using VibeChat.Tenancy;

namespace VibeChat.Infrastructure.Ai;

public sealed record BotAuditCommandResult(int Status, string? Error, object? Body)
{
    public static BotAuditCommandResult Ok(object body, int status = 200) => new(status, null, body);

    public static BotAuditCommandResult Fail(int status, string error) => new(status, error, null);
}

public sealed class BotAuditService(
    VibeChatDbContext db,
    ITenantContext tenant,
    IAuditWriter audit,
    IOutboxWriter outbox,
    IIdempotencyStore idempotency,
    IClock clock,
    IOptions<BotAuditOptions> options,
    IOptions<BotTranscriptOptions> transcripts)
{
    private static readonly Meter Meter = new("VibeChat.BotAudit", "1.0.0");
    private static readonly Counter<long> Recorded = Meter.CreateCounter<long>("vibechat.bot_audit.runs");

    private static BotAuditCommandResult Ok(object body, int status = 200) => BotAuditCommandResult.Ok(body, status);

    private static BotAuditCommandResult Fail(int status, string error) => BotAuditCommandResult.Fail(status, error);

    public async Task<BotAuditCommandResult> ListAsync(Workspace workspace, Guid? botId, string? cursor, int limit, CancellationToken ct)
    {
        await PrepareAsync(workspace, ct);
        if (!TryCursor(cursor, out var mark, out var error))
        {
            return Fail(400, error!);
        }

        limit = Math.Clamp(limit <= 0 ? 20 : limit, 1, BotAuditPolicies.MaxPage);
        var query = db.BotRuns.AsNoTracking().Where(x => x.WorkspaceId == workspace.Id);
        if (botId is Guid filter)
        {
            query = query.Where(x => x.BotId == filter);
        }

        if (mark is { } page)
        {
            query = query.Where(x => x.CreatedAt < page.At || (x.CreatedAt == page.At && x.Id.CompareTo(page.Id) < 0));
        }

        var rows = await query
            .OrderByDescending(x => x.CreatedAt)
            .ThenByDescending(x => x.Id)
            .Take(limit + 1)
            .ToListAsync(ct);
        var pageRows = rows.Take(limit).ToArray();
        return Ok(new
        {
            items = pageRows.Select(Summary).ToArray(),
            nextCursor = rows.Count > limit ? Encode(pageRows[^1]) : null
        });
    }

    public async Task<BotAuditCommandResult> GetAsync(Workspace workspace, Guid runId, CancellationToken ct)
    {
        await PrepareAsync(workspace, ct);
        var run = await db.BotRuns.AsNoTracking().FirstOrDefaultAsync(x => x.WorkspaceId == workspace.Id && x.Id == runId, ct);
        if (run is null)
        {
            return Fail(404, BotAuditErrors.NotFound);
        }

        return Ok(await DetailAsync(run, ct));
    }

    public async Task<BotAuditCommandResult> MetricsAsync(Workspace workspace, Guid? botId, CancellationToken ct)
    {
        await PrepareAsync(workspace, ct);
        var window = Math.Clamp(options.Value.MetricsWindow, 1, 5000);
        var query = db.BotRuns.AsNoTracking().Where(x => x.WorkspaceId == workspace.Id);
        if (botId is Guid filter)
        {
            query = query.Where(x => x.BotId == filter);
        }

        var samples = await query
            .OrderByDescending(x => x.CreatedAt)
            .Take(window)
            .Select(x => new BotAuditMetricSample(
                x.Status,
                x.LatencyMs,
                x.EstimatedCostUsd,
                x.PromptTokens,
                x.CompletionTokens,
                x.ToolDenyCount,
                x.ApprovalCount,
                x.CitationCount,
                x.RetrievalDeniedCount,
                x.IndexLagSeconds,
                x.StaleVectorCount,
                x.DeletePropagationCount,
                x.PolicyDenyCount))
            .ToListAsync(ct);
        var metrics = BotAuditPolicies.Aggregate(samples);
        return Ok(new
        {
            runs = metrics.Runs,
            success = metrics.Success,
            errors = metrics.Errors,
            p95LatencyMs = metrics.P95LatencyMs,
            estimatedCostUsd = metrics.EstimatedCostUsd,
            promptTokens = metrics.PromptTokens,
            completionTokens = metrics.CompletionTokens,
            toolDenies = metrics.ToolDenies,
            approvals = metrics.Approvals,
            citations = metrics.Citations,
            retrievalDenied = metrics.RetrievalDenied,
            indexLagSeconds = metrics.IndexLagSeconds,
            staleVectors = metrics.StaleVectors,
            deletePropagations = metrics.DeletePropagations,
            policyDenies = metrics.PolicyDenies
        });
    }

    public async Task<BotAuditCommandResult> ExportAsync(Workspace workspace, string? cursor, int limit, CancellationToken ct)
    {
        var page = await ListAsync(workspace, null, cursor, limit, ct);
        if (page.Error is not null || page.Body is null)
        {
            return page;
        }

        var json = JsonSerializer.SerializeToElement(page.Body, BotAuditPolicies.JsonOptions);
        var items = json.GetProperty("items").EnumerateArray().Select(item => new
        {
            runId = item.GetProperty("id").GetGuid(),
            botId = item.GetProperty("botId").GetGuid(),
            version = item.GetProperty("botVersion").GetInt32(),
            status = item.GetProperty("status").GetString(),
            stopReason = item.GetProperty("stopReason").GetString(),
            correlationId = item.GetProperty("correlationId").GetGuid(),
            estimatedCostUsd = item.GetProperty("estimatedCostUsd").GetDecimal(),
            latencyMs = item.GetProperty("latencyMs").GetInt32()
        }).ToArray();
        return Ok(new { items, nextCursor = json.TryGetProperty("nextCursor", out var next) && next.ValueKind == JsonValueKind.String ? next.GetString() : null });
    }

    /// <param name="capped">Whether the workspace ceiling applies. It bounds what is sent in; what the bots do is always recorded.</param>
    public Task<BotAuditCommandResult> RecordAsync(
        Workspace workspace, UserId actor, JsonElement body, string key, string hash, bool capped, CancellationToken ct)
    {
        // Refused before anything is saved under it: a key of the runtime (B-161) taken by someone else would lose its run.
        if (capped && key.StartsWith(BotRuntimePolicies.RunKeyPrefix, StringComparison.Ordinal))
        {
            return Task.FromResult(Fail(400, BotAuditErrors.Invalid));
        }

        return WriteAsync(workspace, actor, body, key, hash, capped, ct);
    }

    private Task<BotAuditCommandResult> WriteAsync(
        Workspace workspace, UserId actor, JsonElement body, string key, string hash, bool capped, CancellationToken ct) =>
        MutateAsync(workspace, $"run:{key}", hash, async () =>
        {
            if (body.GetRawText().Length > 32_768)
            {
                return Fail(400, BotAuditErrors.Invalid);
            }

            if (!BotAuditPolicies.TryNormalize(body, out var draft, out var error) || draft is null)
            {
                return Fail(400, error ?? BotAuditErrors.Invalid);
            }

            // The runtime's own runs do not use up the room of what other systems send in.
            if (capped
                && await db.BotRuns.CountAsync(
                    x => x.WorkspaceId == workspace.Id && !x.IdempotencyKey.StartsWith(BotRuntimePolicies.RunKeyPrefix), ct)
                    >= options.Value.MaxRunsPerWorkspace)
            {
                return Fail(409, BotAuditErrors.QuotaExceeded);
            }

            var now = clock.UtcNow;
            var omitted = draft.Omitted.ToList();
            string? transcript = null;
            if (draft.Transcript is not null)
            {
                if (transcripts.Value.Enabled)
                {
                    transcript = draft.Transcript;
                }
                else if (!omitted.Contains("transcript"))
                {
                    omitted.Add("transcript");
                }
            }

            var run = new BotRun
            {
                Id = Guid.NewGuid(),
                TenantId = workspace.TenantId,
                WorkspaceId = workspace.Id,
                BotId = draft.BotId,
                BotVersionNumber = draft.BotVersion,
                PromptSha256 = draft.PromptSha256,
                Provider = draft.Provider,
                ModelId = draft.ModelId,
                ParametersHash = draft.ParametersHash,
                SkillVersionIds = draft.SkillVersionIds,
                KnowledgeGrantIds = draft.KnowledgeGrantIds,
                McpToolGrantIds = draft.McpToolGrantIds,
                PolicyVersion = draft.PolicyVersion,
                ActorUserId = actor,
                DelegatorUserId = draft.DelegatorUserId is Guid delegator ? new UserId(delegator) : null,
                ConversationId = draft.ConversationId,
                CorrelationId = draft.CorrelationId,
                CausationId = draft.CausationId,
                Status = draft.Status,
                StopReason = draft.StopReason,
                PromptTokens = draft.PromptTokens,
                CompletionTokens = draft.CompletionTokens,
                EstimatedCostUsd = draft.EstimatedCostUsd,
                LatencyMs = draft.LatencyMs,
                RetryCount = draft.RetryCount,
                CacheHit = draft.CacheHit,
                FallbackUsed = draft.FallbackUsed,
                CitationCount = draft.CitationCount,
                RetrievalDeniedCount = draft.RetrievalDeniedCount,
                ToolDenyCount = draft.Tools.Count(tool => tool.Status == "denied"),
                ApprovalCount = draft.Approvals.Count,
                PolicyDenyCount = draft.Decisions.Count(decision => decision.Outcome == "deny"),
                IndexLagSeconds = draft.IndexLagSeconds,
                StaleVectorCount = draft.StaleVectorCount,
                DeletePropagationCount = draft.DeletePropagationCount,
                Omitted = omitted.Distinct(StringComparer.Ordinal).ToArray(),
                IdempotencyKey = key,
                CreatedAt = now,
                CompletedAt = draft.Status == BotAuditStatuses.Started ? null : now
            };
            var steps = draft.Steps.Select((step, index) => new BotRunStep
            {
                Id = Guid.NewGuid(),
                TenantId = workspace.TenantId,
                WorkspaceId = workspace.Id,
                RunId = run.Id,
                Ordinal = index,
                Kind = step.Kind,
                Status = step.Status,
                LatencyMs = step.LatencyMs,
                Summary = step.Summary
            }).ToArray();
            var calls = draft.Tools.Select(tool => new BotToolCall
            {
                Id = Guid.NewGuid(),
                TenantId = workspace.TenantId,
                WorkspaceId = workspace.Id,
                RunId = run.Id,
                ToolName = tool.ToolName,
                SchemaHash = tool.SchemaHash,
                Status = tool.Status,
                Effect = tool.Effect,
                CorrelationId = tool.CorrelationId,
                CausationId = tool.CausationId,
                ArgumentsJson = tool.ArgumentsJson,
                ResultJson = tool.ResultJson,
                LatencyMs = tool.LatencyMs
            }).ToArray();
            var approvals = draft.Approvals.Select(item => new BotApproval
            {
                Id = Guid.NewGuid(),
                TenantId = workspace.TenantId,
                WorkspaceId = workspace.Id,
                RunId = run.Id,
                ToolCallId = calls.First(call => call.CausationId == item.CausationId).Id,
                CorrelationId = item.CorrelationId,
                CausationId = item.CausationId,
                ActorUserId = actor,
                Decision = item.Decision,
                ReasonCode = item.ReasonCode
            }).ToArray();
            var decisions = draft.Decisions.Select(item => new BotPolicyDecision
            {
                Id = Guid.NewGuid(),
                TenantId = workspace.TenantId,
                WorkspaceId = workspace.Id,
                RunId = run.Id,
                PolicyVersion = draft.PolicyVersion,
                ReasonCode = item.ReasonCode,
                Outcome = item.Outcome,
                CorrelationId = item.CorrelationId
            }).ToArray();

            if (!TryEvents(workspace, actor, run, calls, approvals, decisions, now, out error))
            {
                return Fail(400, error!);
            }

            db.BotRuns.Add(run);
            db.BotRunSteps.AddRange(steps);
            db.BotToolCalls.AddRange(calls);
            db.BotApprovals.AddRange(approvals);
            db.BotPolicyDecisions.AddRange(decisions);
            if (transcript is not null)
            {
                var hours = Math.Clamp(options.Value.TranscriptTtlHours, 0, 24 * 365);
                db.BotRunTranscripts.Add(new BotRunTranscript
                {
                    Id = Guid.NewGuid(),
                    TenantId = workspace.TenantId,
                    WorkspaceId = workspace.Id,
                    RunId = run.Id,
                    Body = transcript,
                    ExpiresAt = now.AddHours(hours),
                    CreatedAt = now
                });
            }

            Touch(workspace, actor, "ai.bot.run", run.BotId, new { runId = run.Id, status = run.Status, stopReason = run.StopReason, correlationId = run.CorrelationId, latencyMs = run.LatencyMs }, now);
            Recorded.Add(1, new KeyValuePair<string, object?>("status", run.Status));
            return Ok(await ViewAsync(run, steps, calls, approvals, decisions, [], transcript is not null, ct), 201);
        }, ct);

    public async Task<BotAuditCommandResult> ReportAsync(
        Workspace workspace, UserId actor, Guid runId, JsonElement body, string key, string hash, CancellationToken ct)
    {
        return await MutateAsync(workspace, $"report:{runId:N}:{key}", hash, async () =>
        {
            if (!BotAuditPolicies.TryReportReason(Text(body, "reasonCode"), out var reason, out var error))
            {
                return Fail(400, error!);
            }

            var run = await db.BotRuns.AsNoTracking().FirstOrDefaultAsync(x => x.WorkspaceId == workspace.Id && x.Id == runId, ct);
            if (run is null)
            {
                return Fail(404, BotAuditErrors.NotFound);
            }

            var omitted = body.TryGetProperty("note", out var note) && note.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(note.GetString())
                ? new[] { "note" }
                : Array.Empty<string>();
            var now = clock.UtcNow;
            var report = new BotRunReport
            {
                Id = Guid.NewGuid(),
                TenantId = workspace.TenantId,
                WorkspaceId = workspace.Id,
                RunId = runId,
                ReporterUserId = actor,
                ReasonCode = reason,
                IdempotencyKey = key,
                CreatedAt = now
            };
            db.BotRunReports.Add(report);
            Touch(workspace, actor, "ai.bot.report", run.BotId, new { runId, reasonCode = reason }, now);
            return Ok(new { id = report.Id, reasonCode = reason, omitted }, 201);
        }, ct);
    }

    public async Task<BotAuditCommandResult> PurgeAsync(Workspace workspace, UserId actor, CancellationToken ct)
    {
        await PrepareAsync(workspace, ct);
        var now = clock.UtcNow;
        var held = await db.LegalHolds.AnyAsync(
            x => x.WorkspaceId == workspace.Id && x.Status == LegalHoldStatus.Active && (x.ExpiresAt == null || x.ExpiresAt > now), ct);
        var expired = await db.BotRunTranscripts.Where(x => x.WorkspaceId == workspace.Id && x.ExpiresAt <= now).ToListAsync(ct);
        if (held)
        {
            return Ok(new { purged = 0, preserved = expired.Count, reason = "legal_hold" });
        }

        db.BotRunTranscripts.RemoveRange(expired);
        Touch(workspace, actor, "ai.bot.purge", workspace.Id.Value, new { purged = expired.Count }, now);
        await db.SaveChangesAsync(ct);
        return Ok(new { purged = expired.Count, preserved = 0, reason = (string?)null });
    }

    private async Task<BotAuditCommandResult> MutateAsync(
        Workspace workspace, string key, string hash, Func<Task<BotAuditCommandResult>> action, CancellationToken ct)
    {
        await PrepareAsync(workspace, ct);
        var storeKey = $"botaudit:{workspace.Id.Value:N}:{key}";
        var existing = await idempotency.FindAsync(workspace.TenantId, storeKey, ct);
        if (existing is not null)
        {
            if (!string.Equals(existing.RequestHash, hash, StringComparison.Ordinal))
            {
                return Fail(409, BotAuditErrors.IdempotencyConflict);
            }

            var envelope = JsonSerializer.Deserialize<StoredBody>(existing.ResultJson);
            return envelope is null ? Fail(409, BotAuditErrors.IdempotencyConflict) : new BotAuditCommandResult(envelope.Status, null, envelope.Body);
        }

        var result = await action();
        if (result.Error is null && result.Body is not null)
        {
            var stored = JsonSerializer.Serialize(new StoredBody(result.Status, JsonSerializer.SerializeToElement(result.Body, BotAuditPolicies.JsonOptions)));
            if (BotAuditPolicies.ContainsSecret(stored))
            {
                return Fail(400, BotAuditErrors.SecretRejected);
            }

            await idempotency.StoreAsync(new IdempotencyRecord(workspace.TenantId, storeKey, hash, stored, clock.UtcNow), ct);
            await db.SaveChangesAsync(ct);
        }

        return result;
    }

    private bool TryEvents(
        Workspace workspace,
        UserId actor,
        BotRun run,
        BotToolCall[] calls,
        BotApproval[] approvals,
        BotPolicyDecision[] decisions,
        DateTimeOffset now,
        out string? error)
    {
        error = null;
        if (!Emit(workspace, BotRunEvent(PublicEventCatalog.BotRunStarted, run, actor, completed: false), now, out error))
        {
            return false;
        }

        if (run.Status != BotAuditStatuses.Started
            && !Emit(workspace, BotRunEvent(PublicEventCatalog.BotRunCompleted, run, actor, completed: true), now, out error))
        {
            return false;
        }

        foreach (var call in calls)
        {
            if (!Emit(workspace, ToolEvent(PublicEventCatalog.BotToolRequested, workspace, run.Id, call, completed: false), now, out error))
            {
                return false;
            }

            if (call.Status != "requested"
                && !Emit(workspace, ToolEvent(PublicEventCatalog.BotToolCompleted, workspace, run.Id, call, completed: true), now, out error))
            {
                return false;
            }

            Touch(workspace, actor, "ai.bot.tool", run.BotId, new { runId = run.Id, toolCallId = call.Id, status = call.Status, correlationId = call.CorrelationId, causationId = call.CausationId }, now);
        }

        foreach (var approval in approvals)
        {
            var payload = Ids(workspace, run.Id);
            payload["approvalId"] = approval.Id.ToString("D");
            payload["correlationId"] = approval.CorrelationId.ToString("D");
            payload["causationId"] = approval.CausationId.ToString("D");
            payload["decision"] = approval.Decision;
            payload["reasonCode"] = approval.ReasonCode;
            if (!Emit(workspace, (PublicEventCatalog.BotApprovalDecided, payload), now, out error))
            {
                return false;
            }

            Touch(workspace, actor, "ai.bot.approval", run.BotId, new { runId = run.Id, approvalId = approval.Id, decision = approval.Decision, correlationId = approval.CorrelationId, causationId = approval.CausationId }, now);
        }

        foreach (var decision in decisions.Where(item => item.Outcome == "deny"))
        {
            var payload = Ids(workspace, run.Id);
            payload["decisionId"] = decision.Id.ToString("D");
            payload["correlationId"] = decision.CorrelationId.ToString("D");
            payload["reasonCode"] = decision.ReasonCode;
            if (!Emit(workspace, (PublicEventCatalog.BotPolicyDenied, payload), now, out error))
            {
                return false;
            }

            Touch(workspace, actor, "ai.bot.policy.denied", run.BotId, new { runId = run.Id, decisionId = decision.Id, reasonCode = decision.ReasonCode, correlationId = decision.CorrelationId }, now);
        }

        return true;
    }

    private static (string Type, JsonObject Payload) BotRunEvent(string type, BotRun run, UserId actor, bool completed)
    {
        var payload = new JsonObject
        {
            ["runId"] = run.Id.ToString("D"),
            ["botId"] = run.BotId.ToString("D"),
            ["workspaceId"] = run.WorkspaceId.Value.ToString("D"),
            ["tenantId"] = run.TenantId.Value.ToString("D"),
            ["version"] = run.BotVersionNumber,
            ["actorId"] = actor.Value.ToString("D"),
            ["correlationId"] = run.CorrelationId.ToString("D")
        };
        if (completed)
        {
            payload["status"] = run.Status;
            payload["stopReason"] = run.StopReason;
            payload["promptTokens"] = run.PromptTokens;
            payload["completionTokens"] = run.CompletionTokens;
            payload["estimatedCostUsd"] = JsonValue.Create(decimal.ToDouble(run.EstimatedCostUsd));
            payload["latencyMs"] = run.LatencyMs;
        }
        else
        {
            payload["promptSha256"] = run.PromptSha256;
            payload["provider"] = run.Provider;
            payload["modelId"] = run.ModelId;
        }

        return (type, payload);
    }

    private static (string Type, JsonObject Payload) ToolEvent(string type, Workspace workspace, Guid runId, BotToolCall call, bool completed)
    {
        var payload = Ids(workspace, runId);
        payload["toolCallId"] = call.Id.ToString("D");
        payload["correlationId"] = call.CorrelationId.ToString("D");
        payload["causationId"] = call.CausationId.ToString("D");
        if (completed)
        {
            payload["status"] = call.Status;
        }
        else
        {
            payload["toolName"] = call.ToolName;
            payload["schemaHash"] = call.SchemaHash;
        }

        return (type, payload);
    }

    private static JsonObject Ids(Workspace workspace, Guid runId) => new()
    {
        ["runId"] = runId.ToString("D"),
        ["workspaceId"] = workspace.Id.Value.ToString("D"),
        ["tenantId"] = workspace.TenantId.Value.ToString("D")
    };

    private bool Emit(Workspace workspace, (string Type, JsonObject Payload) message, DateTimeOffset now, out string? error)
    {
        var json = message.Payload.ToJsonString();
        if (BotAuditPolicies.ContainsSecret(json))
        {
            error = BotAuditErrors.SecretRejected;
            return false;
        }

        var decision = PublicEventCatalog.Validate(message.Type, 1, json);
        if (!decision.Accepted)
        {
            error = BotAuditErrors.Invalid;
            return false;
        }

        outbox.Add(new OutboxMessage
        {
            Id = Guid.NewGuid(),
            TenantId = workspace.TenantId,
            Type = message.Type,
            Payload = json,
            OccurredAt = now
        });
        error = null;
        return true;
    }

    private async Task<object> DetailAsync(BotRun run, CancellationToken ct)
    {
        var steps = await db.BotRunSteps.AsNoTracking().Where(x => x.RunId == run.Id).OrderBy(x => x.Ordinal).ToListAsync(ct);
        var calls = await db.BotToolCalls.AsNoTracking().Where(x => x.RunId == run.Id).ToListAsync(ct);
        var approvals = await db.BotApprovals.AsNoTracking().Where(x => x.RunId == run.Id).ToListAsync(ct);
        var decisions = await db.BotPolicyDecisions.AsNoTracking().Where(x => x.RunId == run.Id).ToListAsync(ct);
        var reports = await db.BotRunReports.AsNoTracking().Where(x => x.RunId == run.Id).OrderBy(x => x.CreatedAt).ToListAsync(ct);
        var transcript = await db.BotRunTranscripts.AsNoTracking().AnyAsync(x => x.RunId == run.Id, ct);
        return await ViewAsync(run, steps, calls, approvals, decisions, reports, transcript, ct);
    }

    private async Task<object> ViewAsync(
        BotRun run,
        IReadOnlyList<BotRunStep> steps,
        IReadOnlyList<BotToolCall> calls,
        IReadOnlyList<BotApproval> approvals,
        IReadOnlyList<BotPolicyDecision> decisions,
        IReadOnlyList<BotRunReport> reports,
        bool transcriptStored,
        CancellationToken ct)
    {
        var botKey = run.BotId.ToString();
        var config = await db.AuditEvents.AsNoTracking()
            .Where(x => x.EntityId == botKey && (x.Action.StartsWith("ai.bot.") || x.Action.StartsWith("integration.mcp.")))
            .OrderByDescending(x => x.OccurredAt)
            .Take(20)
            .Select(x => new { action = x.Action, occurredAt = x.OccurredAt })
            .ToListAsync(ct);
        return new
        {
            id = run.Id,
            botId = run.BotId,
            botVersion = run.BotVersionNumber,
            status = run.Status,
            stopReason = run.StopReason,
            provider = run.Provider,
            modelId = run.ModelId,
            promptSha256 = run.PromptSha256,
            parametersHash = run.ParametersHash,
            policyVersion = run.PolicyVersion,
            skillVersionIds = run.SkillVersionIds,
            knowledgeGrantIds = run.KnowledgeGrantIds,
            mcpToolGrantIds = run.McpToolGrantIds,
            actorId = run.ActorUserId.Value,
            delegatorId = run.DelegatorUserId.HasValue ? run.DelegatorUserId.Value.Value : (Guid?)null,
            conversationId = run.ConversationId,
            correlationId = run.CorrelationId,
            causationId = run.CausationId,
            promptTokens = run.PromptTokens,
            completionTokens = run.CompletionTokens,
            estimatedCostUsd = run.EstimatedCostUsd,
            latencyMs = run.LatencyMs,
            retryCount = run.RetryCount,
            cacheHit = run.CacheHit,
            fallbackUsed = run.FallbackUsed,
            citationCount = run.CitationCount,
            retrievalDeniedCount = run.RetrievalDeniedCount,
            toolDenyCount = run.ToolDenyCount,
            approvalCount = run.ApprovalCount,
            policyDenyCount = run.PolicyDenyCount,
            indexLagSeconds = run.IndexLagSeconds,
            staleVectorCount = run.StaleVectorCount,
            deletePropagationCount = run.DeletePropagationCount,
            omitted = run.Omitted,
            transcriptStored,
            createdAt = run.CreatedAt,
            steps = steps.Select(step => new { step.Ordinal, step.Kind, step.Status, step.LatencyMs, step.Summary }).ToArray(),
            tools = calls.Select(call => new
            {
                id = call.Id,
                call.ToolName,
                call.Status,
                call.Effect,
                call.SchemaHash,
                call.CorrelationId,
                call.CausationId,
                arguments = Parse(call.ArgumentsJson),
                result = Parse(call.ResultJson),
                call.LatencyMs
            }).ToArray(),
            approvals = approvals.Select(item => new { item.Id, item.ToolCallId, item.CorrelationId, item.CausationId, item.Decision, item.ReasonCode }).ToArray(),
            decisions = decisions.Select(item => new { item.Id, item.Outcome, item.ReasonCode, item.CorrelationId, item.PolicyVersion }).ToArray(),
            reports = reports.Select(item => new { item.Id, item.ReasonCode, item.CreatedAt }).ToArray(),
            configAudit = config
        };
    }

    private static object Summary(BotRun run) => new
    {
        id = run.Id,
        botId = run.BotId,
        botVersion = run.BotVersionNumber,
        status = run.Status,
        stopReason = run.StopReason,
        correlationId = run.CorrelationId,
        estimatedCostUsd = run.EstimatedCostUsd,
        latencyMs = run.LatencyMs,
        omitted = run.Omitted,
        createdAt = run.CreatedAt
    };

    private void Touch(Workspace workspace, UserId actor, string action, Guid entityId, object metadata, DateTimeOffset now)
    {
        var json = JsonSerializer.Serialize(metadata, BotAuditPolicies.JsonOptions);
        if (BotAuditPolicies.ContainsSecret(json))
        {
            json = "{}";
        }

        audit.Add(new AuditEvent
        {
            TenantId = workspace.TenantId,
            ActorUserId = actor,
            Action = action,
            EntityType = "AiBotRun",
            EntityId = entityId.ToString(),
            MetadataJson = json,
            OccurredAt = now
        });
    }

    private async Task PrepareAsync(Workspace workspace, CancellationToken ct)
    {
        tenant.SetTenant(workspace.TenantId);
        await RlsSession.EnsureAppliedAsync(db, tenant, ct);
    }

    private static JsonElement Parse(string json)
    {
        try
        {
            using var document = JsonDocument.Parse(string.IsNullOrWhiteSpace(json) ? "{}" : json);
            return document.RootElement.Clone();
        }
        catch (JsonException)
        {
            return JsonSerializer.SerializeToElement(new { omitted = "invalid" });
        }
    }

    private static string? Text(JsonElement body, string name) =>
        body.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static string Encode(BotRun run) =>
        Convert.ToBase64String(Encoding.UTF8.GetBytes($"{run.CreatedAt.UtcTicks}:{run.Id:N}"));

    private static bool TryCursor(string? cursor, out (DateTimeOffset At, Guid Id)? mark, out string? error)
    {
        mark = null;
        error = null;
        if (string.IsNullOrWhiteSpace(cursor))
        {
            return true;
        }

        try
        {
            var text = Encoding.UTF8.GetString(Convert.FromBase64String(cursor));
            var split = text.Split(':');
            if (split.Length == 2 && long.TryParse(split[0], out var ticks) && Guid.TryParse(split[1], out var id))
            {
                mark = (new DateTimeOffset(ticks, TimeSpan.Zero), id);
                return true;
            }
        }
        catch (FormatException)
        {
            // Invalid cursor falls through.
        }

        error = BotAuditErrors.CursorInvalid;
        return false;
    }

    private sealed record StoredBody(int Status, JsonElement Body);
}
