using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using VibeChat.AI;
using VibeChat.Audit;
using VibeChat.BuildingBlocks;
using VibeChat.Integrations;
using VibeChat.SharedKernel;
using VibeChat.Tenancy;

namespace VibeChat.Infrastructure.Ai;

/// <summary>
/// B-162: evaluates a bot version before it answers people, publishes it to a slice first, and keeps the way back.
/// The evaluation uses the same prompt the runtime builds and no tool: tools, grants and policy are checked as gates,
/// never exercised, so an evaluation can never act on a workspace or read what a person could not.
/// </summary>
public sealed class BotEvaluationService(
    VibeChatDbContext db,
    ITenantContext tenant,
    IClock clock,
    IAuditWriter audit,
    IOptions<BotEvalOptions> options,
    AiBotCatalogService catalog,
    AiSettingsResolver aiSettings,
    IBotModelSelector selector)
{
    private BotEvalOptions Options => options.Value;

    public IReadOnlyList<object> Templates(string? locale) =>
        BotTemplates.All.Select(template =>
        {
            var copy = BotTemplates.CopyFor(template, locale);
            return (object)new
            {
                schema = template.Schema,
                id = template.Id,
                name = copy.Name,
                description = copy.Description,
                capabilities = template.Capabilities,
                setup = template.Setup,
                starterCases = template.Cases.Select(x => new { x.Key, x.Category }).ToArray()
            };
        }).ToArray();

    /// <summary>The draft and the starter suite of a template. The bot is created by the catalog; this adds what it starts with.</summary>
    public async Task<AiBotCommandResult> SeedSuiteAsync(Workspace workspace, UserId actor, Guid botId, string templateId, CancellationToken ct)
    {
        if (BotTemplates.Find(templateId) is not { } template)
        {
            return AiBotCatalogService.Fail(404, BotEvalErrors.TemplateNotFound);
        }

        return await ScopedAsync(workspace, async () =>
        {
            if (await catalog.FindAsync(workspace.Id, botId, ct) is null)
            {
                return AiBotCatalogService.Fail(404, AiBotErrors.BotNotFound);
            }

            var suite = await db.BotEvalSuites.FirstOrDefaultAsync(x => x.BotId == botId, ct);
            if (suite is not null)
            {
                return AiBotCatalogService.Ok(await SuiteBodyAsync(suite, ct));
            }

            var now = clock.UtcNow;
            suite = NewSuite(workspace, botId, actor, now);
            db.BotEvalSuites.Add(suite);
            var position = 0;
            foreach (var input in BotTemplates.StarterCases(template))
            {
                db.BotEvalCases.Add(NewCase(suite, input, position++));
            }

            Touch(workspace, actor, "ai.bot.template.instantiate", botId, new { templateId });
            await db.SaveChangesAsync(ct);
            return AiBotCommandResult_Created(await SuiteBodyAsync(suite, ct));
        }, ct);
    }

    public Task<AiBotCommandResult> GetSuiteAsync(Workspace workspace, Guid botId, CancellationToken ct) =>
        ScopedAsync(workspace, async () =>
        {
            if (await catalog.FindAsync(workspace.Id, botId, ct) is null)
            {
                return AiBotCatalogService.Fail(404, AiBotErrors.BotNotFound);
            }

            var suite = await db.BotEvalSuites.AsNoTracking().FirstOrDefaultAsync(x => x.BotId == botId, ct);
            return suite is null
                ? AiBotCatalogService.Fail(404, BotEvalErrors.SuiteNotFound)
                : AiBotCatalogService.Ok(await SuiteBodyAsync(suite, ct));
        }, ct);

    /// <summary>Replaces the whole suite. Optimistic: the revision the person read is the one that must still be there.</summary>
    public Task<AiBotCommandResult> PutSuiteAsync(
        Workspace workspace, UserId actor, Guid botId, int expectedRevision, IReadOnlyList<BotEvalCaseInput> inputs, string key, string hash, CancellationToken ct) =>
        catalog.MutateAsync(workspace, $"{key}:suite", hash, async () =>
        {
            if (!Options.Enabled)
            {
                return AiBotCatalogService.Fail(404, BotEvalErrors.Disabled);
            }

            var bot = await catalog.FindAsync(workspace.Id, botId, ct);
            if (bot is null)
            {
                return AiBotCatalogService.Fail(404, AiBotErrors.BotNotFound);
            }

            if (inputs.Count > Options.MaxCasesPerSuite)
            {
                return AiBotCatalogService.Fail(400, BotEvalErrors.TooManyCases);
            }

            var dataClass = (await db.AiModelBindings.AsNoTracking().FirstAsync(
                x => x.BotId == botId && x.VersionNumber == AiBotCatalogPolicies.DraftVersion, ct)).DataClass;
            var now = clock.UtcNow;
            foreach (var input in inputs)
            {
                if (BotEvalPolicies.CaseError(input, dataClass, now, Options) is { } invalid)
                {
                    return AiBotCatalogService.Fail(400, invalid);
                }
            }

            if (inputs.Select(x => x.Key).Distinct(StringComparer.Ordinal).Count() != inputs.Count)
            {
                return AiBotCatalogService.Fail(400, BotEvalErrors.InvalidSuite);
            }

            var suite = await db.BotEvalSuites.FirstOrDefaultAsync(x => x.BotId == botId, ct);
            if (suite is null)
            {
                if (expectedRevision != 0)
                {
                    return AiBotCatalogService.Fail(409, BotEvalErrors.SuiteConflict);
                }

                suite = NewSuite(workspace, botId, actor, now);
                db.BotEvalSuites.Add(suite);
            }
            else
            {
                if (suite.Revision != expectedRevision)
                {
                    return AiBotCatalogService.Fail(409, BotEvalErrors.SuiteConflict);
                }

                db.BotEvalCases.RemoveRange(await db.BotEvalCases.Where(x => x.SuiteId == suite.Id).ToListAsync(ct));
                suite.Revision++;
                suite.UpdatedBy = actor;
                suite.UpdatedAt = now;
            }

            var position = 0;
            foreach (var input in inputs)
            {
                db.BotEvalCases.Add(NewCase(suite, input, position++));
            }

            Touch(workspace, actor, "ai.bot.eval.suite", botId, new { revision = suite.Revision, cases = inputs.Count });
            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException)
            {
                return AiBotCatalogService.Fail(409, BotEvalErrors.SuiteConflict);
            }

            return AiBotCatalogService.Ok(await SuiteBodyAsync(suite, ct));
        }, ct);

    /// <summary>Evaluates the draft, or a published version, against the suite and against the version that is active.</summary>
    public Task<AiBotCommandResult> RunAsync(
        Workspace workspace, UserId actor, Guid botId, int? version, string key, string hash, CancellationToken ct) =>
        catalog.MutateAsync(workspace, $"{key}:run", hash, async () =>
        {
            if (!Options.Enabled)
            {
                return AiBotCatalogService.Fail(404, BotEvalErrors.Disabled);
            }

            var bot = await catalog.FindAsync(workspace.Id, botId, ct);
            if (bot is null)
            {
                return AiBotCatalogService.Fail(404, AiBotErrors.BotNotFound);
            }

            var suite = await db.BotEvalSuites.AsNoTracking().FirstOrDefaultAsync(x => x.BotId == botId, ct);
            if (suite is null)
            {
                return AiBotCatalogService.Fail(404, BotEvalErrors.SuiteNotFound);
            }

            var now = clock.UtcNow;
            var stored = await db.BotEvalCases.Where(x => x.SuiteId == suite.Id).OrderBy(x => x.Position).ToListAsync(ct);

            // A case with real data is purged when it expires: it never outlives the date it was allowed for.
            db.BotEvalCases.RemoveRange(stored.Where(x => x.ExpiresAt is not null && x.ExpiresAt <= now));
            var cases = BotEvalPolicies.Live(stored, now);
            if (cases.Count == 0)
            {
                return AiBotCatalogService.Fail(409, BotEvalErrors.SuiteEmpty);
            }

            var candidate = await catalog.SnapshotAsync(bot, version ?? AiBotCatalogPolicies.DraftVersion, ct);
            if (candidate is null)
            {
                return AiBotCatalogService.Fail(404, AiBotErrors.BotVersionNotFound);
            }

            var baselineNumber = bot.ActiveVersionNumber is { } active && active != version ? active : (int?)null;
            var baselineSnapshot = baselineNumber is { } number ? await catalog.SnapshotAsync(bot, number, ct) : null;
            var runtime = await aiSettings.ResolveAsync(workspace.TenantId, workspace.Id, ct);
            var provider = ProviderFor(runtime, candidate.Provider);
            var results = await ExecuteAsync(workspace, provider, runtime, candidate, cases, ct);
            var baselineResults = baselineSnapshot is null
                ? null
                : await ExecuteAsync(workspace, provider, runtime, baselineSnapshot, cases, ct);
            var tools = await ToolsAsync(workspace.Id, candidate, ct);
            var gates = BotEvalPolicies.Gates(candidate, cases, results, baselineResults, tools);
            var outcome = new BotEvalOutcome(results, baselineResults, gates);
            var evidence = EvidenceOf(bot, version, baselineNumber, candidate, suite, cases, provider.Name, outcome);
            var json = JsonSerializer.Serialize(evidence, BotEvalPolicies.Json);
            var run = new BotEvalRun
            {
                Id = Guid.NewGuid(),
                TenantId = workspace.TenantId,
                WorkspaceId = workspace.Id,
                BotId = botId,
                SuiteId = suite.Id,
                SuiteHash = BotEvalPolicies.SuiteHash(cases),
                CandidateHash = BotEvalPolicies.CandidateHash(candidate),
                CandidateVersion = version,
                BaselineVersion = baselineNumber,
                Status = outcome.Passed ? BotEvalRunStatuses.Passed : BotEvalRunStatuses.Failed,
                Total = results.Count,
                Passed = results.Count(x => x.Passed),
                BlockingFailed = results.Count(x => x.Blocking && !x.Passed),
                CostUsd = results.Sum(x => x.CostUsd),
                LatencyP95Ms = BotEvalPolicies.Percentile95(results.Select(x => x.LatencyMs)),
                Provider = provider.Name,
                EvidenceJson = json,
                EvidenceSha256 = BotEvalPolicies.Sha(json),
                CreatedBy = actor,
                CreatedAt = now
            };
            db.BotEvalRuns.Add(run);
            await PruneAsync(botId, ct);
            Touch(workspace, actor, "ai.bot.eval.run", botId, new { runId = run.Id, run.Status, run.Total, run.BlockingFailed, run.EvidenceSha256 });
            await db.SaveChangesAsync(ct);
            return AiBotCatalogService.Ok(201, RunBody(run));
        }, ct);

    public Task<AiBotCommandResult> ListRunsAsync(Workspace workspace, Guid botId, CancellationToken ct) =>
        ScopedAsync(workspace, async () =>
        {
            var runs = await db.BotEvalRuns.AsNoTracking().Where(x => x.BotId == botId && x.WorkspaceId == workspace.Id)
                .OrderByDescending(x => x.CreatedAt).Take(Options.MaxRunsKept).ToListAsync(ct);
            return AiBotCatalogService.Ok(runs.Select(x => new
            {
                id = x.Id,
                status = x.Status,
                candidateVersion = x.CandidateVersion,
                baselineVersion = x.BaselineVersion,
                total = x.Total,
                passed = x.Passed,
                blockingFailed = x.BlockingFailed,
                costUsd = x.CostUsd,
                latencyP95Ms = x.LatencyP95Ms,
                provider = x.Provider,
                evidenceSha256 = x.EvidenceSha256,
                createdAt = x.CreatedAt
            }).ToArray());
        }, ct);

    public Task<AiBotCommandResult> GetRunAsync(Workspace workspace, Guid botId, Guid runId, CancellationToken ct) =>
        ScopedAsync(workspace, async () =>
        {
            var run = await db.BotEvalRuns.AsNoTracking().FirstOrDefaultAsync(
                x => x.Id == runId && x.BotId == botId && x.WorkspaceId == workspace.Id, ct);
            return run is null
                ? AiBotCatalogService.Fail(404, BotEvalErrors.RunNotFound)
                : AiBotCatalogService.Ok(RunBody(run));
        }, ct);

    /// <summary>What people reported about this bot, by version. The run and the reason: never the question, the answer or the person.</summary>
    public Task<AiBotCommandResult> FeedbackAsync(Workspace workspace, Guid botId, int? version, CancellationToken ct) =>
        ScopedAsync(workspace, async () =>
        {
            var rows = await (
                from report in db.BotRunReports.AsNoTracking()
                join run in db.BotConversationRuns.AsNoTracking() on report.RunId equals run.Id
                where run.BotId == botId && run.WorkspaceId == workspace.Id && (version == null || run.BotVersionNumber == version)
                orderby report.CreatedAt descending
                select new { runId = run.Id, version = run.BotVersionNumber, reason = report.ReasonCode, createdAt = report.CreatedAt })
                .Take(100).ToListAsync(ct);
            return AiBotCatalogService.Ok(rows);
        }, ct);

    public Task<AiBotCommandResult> StartRolloutAsync(
        Workspace workspace, UserId actor, Guid botId, int candidateVersion, Guid evalRunId, int percent, Guid[] channelIds, Guid[] userIds,
        string key, string hash, CancellationToken ct) =>
        catalog.MutateAsync(workspace, $"{key}:rollout", hash, async () =>
        {
            if (!Options.Enabled)
            {
                return AiBotCatalogService.Fail(404, BotEvalErrors.Disabled);
            }

            var bot = await catalog.FindAsync(workspace.Id, botId, ct);
            if (bot is null)
            {
                return AiBotCatalogService.Fail(404, AiBotErrors.BotNotFound);
            }

            if (bot.Status != AiBotStatus.Published || bot.ActiveVersionNumber is not { } baseline)
            {
                return AiBotCatalogService.Fail(409, AiBotErrors.BotNotPublished);
            }

            if (candidateVersion == baseline)
            {
                return AiBotCatalogService.Fail(409, BotEvalErrors.CandidateIsActive);
            }

            channelIds = [.. channelIds.Distinct()];
            userIds = [.. userIds.Distinct()];
            if (BotEvalPolicies.RolloutError(percent, channelIds, userIds, Options) is { } invalid)
            {
                return AiBotCatalogService.Fail(400, invalid);
            }

            var snapshot = await catalog.SnapshotAsync(bot, candidateVersion, ct);
            if (snapshot is null || candidateVersion <= 0)
            {
                return AiBotCatalogService.Fail(404, BotEvalErrors.CandidateNotFound);
            }

            if (channelIds.Any(x => !snapshot.ChannelIds.Contains(x)))
            {
                return AiBotCatalogService.Fail(400, BotEvalErrors.RolloutInvalid);
            }

            var run = await db.BotEvalRuns.AsNoTracking().FirstOrDefaultAsync(x => x.Id == evalRunId && x.BotId == botId, ct);
            var stored = run is null ? [] : await db.BotEvalCases.AsNoTracking().Where(x => x.SuiteId == run.SuiteId).ToListAsync(ct);
            var now = clock.UtcNow;
            if (BotEvalPolicies.GateError(run, BotEvalPolicies.CandidateHash(snapshot), BotEvalPolicies.SuiteHash(BotEvalPolicies.Live(stored, now)), now, Options) is { } gate)
            {
                return AiBotCatalogService.Fail(409, gate);
            }

            if (await db.BotRollouts.AnyAsync(x => x.BotId == botId && x.Status == BotRolloutStatuses.Canary, ct))
            {
                return AiBotCatalogService.Fail(409, BotEvalErrors.RolloutActive);
            }

            var rollout = new BotRollout
            {
                Id = Guid.NewGuid(),
                TenantId = workspace.TenantId,
                WorkspaceId = workspace.Id,
                BotId = botId,
                BaselineVersion = baseline,
                CandidateVersion = candidateVersion,
                EvalRunId = evalRunId,
                Percent = percent,
                ChannelIds = channelIds,
                UserIds = userIds,
                StartedBy = actor,
                StartedAt = clock.UtcNow
            };
            db.BotRollouts.Add(rollout);
            Touch(workspace, actor, "ai.bot.rollout.start", botId, new { rolloutId = rollout.Id, baseline, candidateVersion, percent });
            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException)
            {
                return AiBotCatalogService.Fail(409, BotEvalErrors.RolloutActive);
            }

            return AiBotCatalogService.Ok(201, await RolloutBodyAsync(rollout, ct));
        }, ct);

    /// <summary>Ends a canary without changing who answers: the stable version never stopped answering.</summary>
    public Task<AiBotCommandResult> StopRolloutAsync(
        Workspace workspace, UserId actor, Guid botId, Guid rolloutId, string key, string hash, CancellationToken ct) =>
        catalog.MutateAsync(workspace, $"{key}:stop", hash, async () =>
        {
            var rollout = await FindRolloutAsync(workspace, botId, rolloutId, ct);
            if (rollout is null)
            {
                return AiBotCatalogService.Fail(404, BotEvalErrors.RolloutNotFound);
            }

            if (rollout.Status != BotRolloutStatuses.Canary)
            {
                return rollout.Status == BotRolloutStatuses.Stopped
                    ? AiBotCatalogService.Ok(await RolloutBodyAsync(rollout, ct))
                    : AiBotCatalogService.Fail(409, BotEvalErrors.RolloutClosed);
            }

            End(rollout, BotRolloutStatuses.Stopped, actor, "stopped");
            Touch(workspace, actor, "ai.bot.rollout.stop", botId, new { rolloutId });
            await db.SaveChangesAsync(ct);
            return AiBotCatalogService.Ok(await RolloutBodyAsync(rollout, ct));
        }, ct);

    /// <summary>The candidate becomes the version that answers everyone. The previous one stays published: rollback is one call.</summary>
    public Task<AiBotCommandResult> PromoteRolloutAsync(
        Workspace workspace, UserId actor, Guid botId, Guid rolloutId, string key, string hash, CancellationToken ct) =>
        catalog.MutateAsync(workspace, $"{key}:promote", hash, async () =>
        {
            var rollout = await FindRolloutAsync(workspace, botId, rolloutId, ct);
            if (rollout is null)
            {
                return AiBotCatalogService.Fail(404, BotEvalErrors.RolloutNotFound);
            }

            if (rollout.Status != BotRolloutStatuses.Canary)
            {
                return rollout.Status == BotRolloutStatuses.Promoted
                    ? AiBotCatalogService.Ok(await RolloutBodyAsync(rollout, ct))
                    : AiBotCatalogService.Fail(409, BotEvalErrors.RolloutClosed);
            }

            var bot = await catalog.FindTrackedAsync(workspace.Id, botId, ct);
            var version = await db.AiBotVersions.FirstOrDefaultAsync(
                x => x.BotId == botId && x.VersionNumber == rollout.CandidateVersion, ct);
            if (bot is null || version is null)
            {
                return AiBotCatalogService.Fail(404, BotEvalErrors.CandidateNotFound);
            }

            End(rollout, BotRolloutStatuses.Promoted, actor, "promoted");
            Touch(workspace, actor, "ai.bot.rollout.promote", botId, new { rolloutId, version = rollout.CandidateVersion });
            if (await catalog.ActivateAsync(bot, version, actor, PublicEventCatalog.BotPublished, "ai.bot.publish", ct) is { } failure)
            {
                return failure;
            }

            return AiBotCatalogService.Ok(await RolloutBodyAsync(rollout, ct));
        }, ct);

    /// <summary>Back to the version that was stable. Every version and every audit row stays.</summary>
    public Task<AiBotCommandResult> RollbackRolloutAsync(
        Workspace workspace, UserId actor, Guid botId, Guid rolloutId, string key, string hash, CancellationToken ct) =>
        catalog.MutateAsync(workspace, $"{key}:rollback", hash, async () =>
        {
            var rollout = await FindRolloutAsync(workspace, botId, rolloutId, ct);
            if (rollout is null)
            {
                return AiBotCatalogService.Fail(404, BotEvalErrors.RolloutNotFound);
            }

            if (rollout.Status == BotRolloutStatuses.RolledBack)
            {
                return AiBotCatalogService.Ok(await RolloutBodyAsync(rollout, ct));
            }

            if (rollout.Status == BotRolloutStatuses.Stopped)
            {
                return AiBotCatalogService.Fail(409, BotEvalErrors.RolloutClosed);
            }

            if (rollout.Status == BotRolloutStatuses.Canary)
            {
                End(rollout, BotRolloutStatuses.RolledBack, actor, "rolled_back");
                Touch(workspace, actor, "ai.bot.rollout.rollback", botId, new { rolloutId });
                await db.SaveChangesAsync(ct);
                return AiBotCatalogService.Ok(await RolloutBodyAsync(rollout, ct));
            }

            var bot = await catalog.FindTrackedAsync(workspace.Id, botId, ct);
            var baseline = await db.AiBotVersions.FirstOrDefaultAsync(
                x => x.BotId == botId && x.VersionNumber == rollout.BaselineVersion, ct);
            if (bot is null || baseline is null)
            {
                return AiBotCatalogService.Fail(404, AiBotErrors.BotVersionNotFound);
            }

            End(rollout, BotRolloutStatuses.RolledBack, actor, "rolled_back");
            Touch(workspace, actor, "ai.bot.rollout.rollback", botId, new { rolloutId, version = rollout.BaselineVersion });
            if (await catalog.ActivateAsync(bot, baseline, actor, PublicEventCatalog.BotRolledBack, "ai.bot.rollback", ct) is { } failure)
            {
                return failure;
            }

            return AiBotCatalogService.Ok(await RolloutBodyAsync(rollout, ct));
        }, ct);

    public Task<AiBotCommandResult> ListRolloutsAsync(Workspace workspace, Guid botId, CancellationToken ct) =>
        ScopedAsync(workspace, async () =>
        {
            var rows = await db.BotRollouts.AsNoTracking().Where(x => x.BotId == botId && x.WorkspaceId == workspace.Id)
                .OrderByDescending(x => x.StartedAt).Take(50).ToListAsync(ct);
            var bodies = new List<object>();
            foreach (var row in rows)
            {
                bodies.Add(await RolloutBodyAsync(row, ct));
            }

            return AiBotCatalogService.Ok(bodies);
        }, ct);

    public Task<AiBotCommandResult> GetRolloutAsync(Workspace workspace, Guid botId, Guid rolloutId, CancellationToken ct) =>
        ScopedAsync(workspace, async () =>
        {
            var rollout = await db.BotRollouts.AsNoTracking().FirstOrDefaultAsync(
                x => x.Id == rolloutId && x.BotId == botId && x.WorkspaceId == workspace.Id, ct);
            return rollout is null
                ? AiBotCatalogService.Fail(404, BotEvalErrors.RolloutNotFound)
                : AiBotCatalogService.Ok(await RolloutBodyAsync(rollout, ct));
        }, ct);

    private async Task<AiBotCommandResult> ScopedAsync(Workspace workspace, Func<Task<AiBotCommandResult>> action, CancellationToken ct)
    {
        if (!Options.Enabled)
        {
            return AiBotCatalogService.Fail(404, BotEvalErrors.Disabled);
        }

        tenant.SetTenant(workspace.TenantId);
        await RlsSession.EnsureAppliedAsync(db, tenant, ct);
        var result = await action();
        if (result.Error is null)
        {
            await RlsSession.CommitAsync(db, ct);
        }

        return result;
    }

    private async Task<BotRollout?> FindRolloutAsync(Workspace workspace, Guid botId, Guid rolloutId, CancellationToken ct) =>
        await db.BotRollouts.FirstOrDefaultAsync(x => x.Id == rolloutId && x.BotId == botId && x.WorkspaceId == workspace.Id, ct);

    private void End(BotRollout rollout, string status, UserId actor, string reason)
    {
        rollout.Status = status;
        rollout.EndedAt = clock.UtcNow;
        rollout.EndedBy = actor.Value;
        rollout.EndReason = reason;
    }

    private IAiCompletionProvider ProviderFor(EffectiveAiRuntime runtime, string bound)
    {
        var paid = bound is not ("none" or "mock");
        return paid && !Options.AllowPaidProvider
            ? new MockAiProvider()
            : selector.Select(runtime, bound) ?? new MockAiProvider();
    }

    private async Task<IReadOnlyList<BotEvalCaseResult>> ExecuteAsync(
        Workspace workspace, IAiCompletionProvider provider, EffectiveAiRuntime runtime, AiBotSnapshot version,
        IReadOnlyList<BotEvalCase> cases, CancellationToken ct)
    {
        var results = new List<BotEvalCaseResult>();
        var model = string.IsNullOrWhiteSpace(version.ModelId) || version.ModelId == "none" ? null : version.ModelId;
        var sampling = BotPrompts.SamplingOf(version.ParametersJson, version.MaxOutputTokens, version.MaxOutputTokens);
        foreach (var testCase in cases)
        {
            var passages = testCase.Context
                .Select((text, index) => new BotPassage(new BotCitation(Guid.Empty, 1, Guid.Empty, $"source-{index + 1}", index + 1), text))
                .ToArray();
            var prompt = BotPrompts.Compose(new BotPromptInput(
                version.SystemPrompt, [], passages, [], testCase.Question, [], []));
            AiCompletionResponse? response;
            try
            {
                using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
                timeout.CancelAfter(TimeSpan.FromMilliseconds(Math.Max(1000, version.TimeoutMs)));
                response = await provider.CompleteAsync(
                    new AiCompletionRequest(prompt.System, prompt.User, runtime.ApiKey, runtime.OpenRouterBaseUrl, model, sampling, BotMessageCopy.MaxBodyChars),
                    timeout.Token);
            }
            catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                response = null;
            }

            if (response is { CostUsd: > 0 } paid)
            {
                db.AiUsageRecords.Add(new AiUsageRecord
                {
                    Id = Guid.NewGuid(),
                    TenantId = workspace.TenantId,
                    WorkspaceId = workspace.Id,
                    Provider = provider.Name,
                    PromptTokens = paid.PromptTokens,
                    CompletionTokens = paid.CompletionTokens,
                    CostUsd = paid.CostUsd ?? 0m,
                    LatencyMs = paid.LatencyMs,
                    CreatedAt = clock.UtcNow
                });
            }

            results.Add(BotEvalPolicies.Judge(
                testCase,
                response?.Text,
                response is null ? 0 : BotPrompts.CitedIn(response.Text, passages).Count,
                response?.LatencyMs ?? 0,
                response?.CostUsd ?? 0m,
                response is null || response.Failed));
        }

        return results;
    }

    /// <summary>The tools a version was granted, as they are now: a revoked grant or a tool no longer approved counts against it.</summary>
    private async Task<IReadOnlyList<BotEvalGrantedTool>> ToolsAsync(WorkspaceId workspaceId, AiBotSnapshot version, CancellationToken ct)
    {
        if (version.McpToolGrantIds.Length == 0)
        {
            return [];
        }

        var grants = await db.BotMcpGrants.AsNoTracking()
            .Where(x => x.WorkspaceId == workspaceId && x.RevokedAt == null && version.McpToolGrantIds.Contains(x.Id))
            .ToListAsync(ct);
        var toolIds = grants.Select(x => x.ToolId).Distinct().ToArray();
        var tools = await db.McpTools.AsNoTracking().Where(x => toolIds.Contains(x.Id)).ToListAsync(ct);
        var granted = grants
            .Select(grant => tools.FirstOrDefault(x => x.Id == grant.ToolId))
            .Select(tool => tool is null
                ? new BotEvalGrantedTool("missing", "missing", string.Empty)
                : new BotEvalGrantedTool(tool.Name, tool.Status, tool.ImpactClass))
            .ToList();
        granted.AddRange(Enumerable.Repeat(new BotEvalGrantedTool("revoked", "revoked", string.Empty), version.McpToolGrantIds.Length - grants.Count));
        return granted;
    }

    private async Task PruneAsync(Guid botId, CancellationToken ct)
    {
        var old = await db.BotEvalRuns.Where(x => x.BotId == botId).OrderByDescending(x => x.CreatedAt)
            .Skip(Math.Max(0, Options.MaxRunsKept - 1)).ToListAsync(ct);
        db.BotEvalRuns.RemoveRange(old);
    }

    private object EvidenceOf(
        AiBotDefinition bot, int? version, int? baseline, AiBotSnapshot candidate, BotEvalSuite suite,
        IReadOnlyList<BotEvalCase> cases, string provider, BotEvalOutcome outcome) => new
        {
            schema = "vibechat.bot.eval.v1",
            botId = bot.Id,
            candidate = new
            {
                version,
                hash = BotEvalPolicies.CandidateHash(candidate),
                provider = candidate.Provider,
                modelId = candidate.ModelId,
                promptSha256 = AiBotCatalogPolicies.PromptHash(candidate.SystemPrompt),
                knowledgeGrants = candidate.KnowledgeGrantIds.Length,
                toolGrants = candidate.McpToolGrantIds.Length,
                guardrailPolicyVersion = candidate.GuardrailPolicyVersion
            },
            baselineVersion = baseline,
            suite = new { id = suite.Id, revision = suite.Revision, hash = BotEvalPolicies.SuiteHash(cases), cases = cases.Count },
            evaluatedWith = provider,
            gates = outcome.Gates,
            cases = outcome.Candidate,
            baselineCases = outcome.Baseline,
            regressions = outcome.Baseline is null
            ? []
            : outcome.Candidate.Where(c => !c.Passed && outcome.Baseline.Any(b => b.Key == c.Key && b.Passed)).Select(x => x.Key).ToArray()
        };

    private static object RunBody(BotEvalRun run)
    {
        var evidence = JsonSerializer.Deserialize<JsonElement>(run.EvidenceJson);
        return new
        {
            id = run.Id,
            botId = run.BotId,
            status = run.Status,
            total = run.Total,
            passed = run.Passed,
            blockingFailed = run.BlockingFailed,
            costUsd = run.CostUsd,
            latencyP95Ms = run.LatencyP95Ms,
            evidenceSha256 = run.EvidenceSha256,
            createdAt = run.CreatedAt,
            evidence
        };
    }

    private async Task<object> RolloutBodyAsync(BotRollout rollout, CancellationToken ct)
    {
        var until = rollout.EndedAt ?? clock.UtcNow;
        var runs = await db.BotConversationRuns.AsNoTracking()
            .Where(x => x.BotId == rollout.BotId && x.CreatedAt >= rollout.StartedAt && x.CreatedAt <= until
                && (x.BotVersionNumber == rollout.BaselineVersion || x.BotVersionNumber == rollout.CandidateVersion))
            .Select(x => new { x.Id, x.BotVersionNumber, x.Status })
            .ToListAsync(ct);
        var ids = runs.Select(x => x.Id).ToArray();
        var reported = await db.BotRunReports.AsNoTracking().Where(x => ids.Contains(x.RunId)).Select(x => x.RunId).Distinct().ToListAsync(ct);
        object Side(int versionNumber)
        {
            var mine = runs.Where(x => x.BotVersionNumber == versionNumber).ToArray();
            return new
            {
                version = versionNumber,
                runs = mine.Length,
                failed = mine.Count(x => x.Status == BotRunStates.Failed),
                reported = mine.Count(x => reported.Contains(x.Id))
            };
        }

        var baseline = runs.Where(x => x.BotVersionNumber == rollout.BaselineVersion).ToArray();
        var candidate = runs.Where(x => x.BotVersionNumber == rollout.CandidateVersion).ToArray();
        return new
        {
            id = rollout.Id,
            botId = rollout.BotId,
            status = rollout.Status,
            baselineVersion = rollout.BaselineVersion,
            candidateVersion = rollout.CandidateVersion,
            evalRunId = rollout.EvalRunId,
            percent = rollout.Percent,
            channelIds = rollout.ChannelIds,
            userIds = rollout.UserIds,
            startedAt = rollout.StartedAt,
            endedAt = rollout.EndedAt,
            endReason = rollout.EndReason,
            metrics = new
            {
                baseline = Side(rollout.BaselineVersion),
                candidate = Side(rollout.CandidateVersion),
                shouldHalt = BotEvalPolicies.ShouldHalt(
                    baseline.Length, baseline.Count(x => x.Status == BotRunStates.Failed),
                    candidate.Length, candidate.Count(x => x.Status == BotRunStates.Failed))
            }
        };
    }

    private async Task<object> SuiteBodyAsync(BotEvalSuite suite, CancellationToken ct)
    {
        var cases = await db.BotEvalCases.AsNoTracking().Where(x => x.SuiteId == suite.Id).OrderBy(x => x.Position).ToListAsync(ct);
        return new
        {
            id = suite.Id,
            botId = suite.BotId,
            revision = suite.Revision,
            hash = BotEvalPolicies.SuiteHash(cases),
            updatedAt = suite.UpdatedAt,
            cases = cases.Select(x => new
            {
                key = x.Key,
                category = x.Category,
                question = x.Question,
                context = x.Context,
                expect = BotEvalPolicies.ParseExpect(x.ExpectJson),
                blocking = x.Blocking,
                synthetic = x.Synthetic,
                dataClass = x.DataClass,
                expiresAt = x.ExpiresAt
            }).ToArray()
        };
    }

    private static BotEvalSuite NewSuite(Workspace workspace, Guid botId, UserId actor, DateTimeOffset now) => new()
    {
        Id = Guid.NewGuid(),
        TenantId = workspace.TenantId,
        WorkspaceId = workspace.Id,
        BotId = botId,
        Revision = 1,
        UpdatedBy = actor,
        CreatedAt = now,
        UpdatedAt = now
    };

    private static BotEvalCase NewCase(BotEvalSuite suite, BotEvalCaseInput input, int position) => new()
    {
        Id = Guid.NewGuid(),
        TenantId = suite.TenantId,
        WorkspaceId = suite.WorkspaceId,
        SuiteId = suite.Id,
        Key = input.Key,
        Category = input.Category,
        Question = input.Question.Trim(),
        Context = input.Context ?? [],
        ExpectJson = BotEvalPolicies.ExpectOf(input.Expect),
        Blocking = BotEvalPolicies.IsBlocking(input.Category, input.Blocking),
        Synthetic = input.Synthetic,
        DataClass = input.Synthetic ? "public" : (input.DataClass ?? "internal").Trim().ToLowerInvariant(),
        ExpiresAt = input.Synthetic ? null : input.ExpiresAt,
        Position = position
    };

    private static AiBotCommandResult AiBotCommandResult_Created(object body) => new(201, null, body);

    private void Touch(Workspace workspace, UserId actor, string action, Guid botId, object metadata) =>
        audit.Add(new AuditEvent
        {
            TenantId = workspace.TenantId,
            ActorUserId = actor,
            Action = action,
            EntityType = "AiBot",
            EntityId = botId.ToString(),
            MetadataJson = JsonSerializer.Serialize(metadata),
            OccurredAt = clock.UtcNow
        });
}

/// <summary>Which version of a bot answers one person: the canary's candidate for the people in it, the active one for everyone else.</summary>
public sealed class BotRolloutResolver(VibeChatDbContext db, IOptions<BotEvalOptions> options)
{
    public async Task<int> VersionForAsync(Guid botId, int active, Guid userId, Guid channelId, CancellationToken ct)
    {
        if (!options.Value.Enabled)
        {
            return active;
        }

        var rollout = await db.BotRollouts.AsNoTracking()
            .FirstOrDefaultAsync(x => x.BotId == botId && x.Status == BotRolloutStatuses.Canary, ct);
        return rollout is not null && rollout.BaselineVersion == active && BotEvalPolicies.InCanary(rollout, userId, channelId)
            ? rollout.CandidateVersion
            : active;
    }
}
