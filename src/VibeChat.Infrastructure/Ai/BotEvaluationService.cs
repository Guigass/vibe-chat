using System.Diagnostics;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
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
/// The evaluation asks the same model with the same prompt the runtime builds, and no tool: tools and grants are checked as gates,
/// never exercised, so an evaluation can never act on a workspace or read what a person could not.
/// </summary>
public sealed class BotEvaluationService(
    VibeChatDbContext db,
    ITenantContext tenant,
    IClock clock,
    IAuditWriter audit,
    IOptions<BotEvalOptions> options,
    AiBotCatalogService catalog,
    BotEvalRunner runner,
    BotEvalRetention retention,
    BotRunLedger ledger,
    ILogger<BotEvaluationService> logger)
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
            await catalog.LockAsync(botId, ct);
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
    public async Task<AiBotCommandResult> PutSuiteAsync(
        Workspace workspace, UserId actor, Guid botId, int expectedRevision, IReadOnlyList<BotEvalCaseInput> inputs, string key, string hash, CancellationToken ct)
    {
        var saved = await catalog.MutateAsync(workspace, $"{key}:suite", hash, async () =>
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
            catch (DbUpdateException ex) when (ex is DbUpdateConcurrencyException || AiBotCatalogService.IsUniqueViolation(ex))
            {
                return AiBotCatalogService.Fail(409, BotEvalErrors.SuiteConflict);
            }

            // Only a receipt: this is kept to answer a repeated request, and the questions may not outlive the date they were allowed for.
            return AiBotCatalogService.Ok(new { id = suite.Id, revision = suite.Revision });
        }, ct, botId);
        return saved.Error is null ? await GetSuiteAsync(workspace, botId, ct) : saved;
    }

    /// <summary>
    /// Evaluates the draft, or a published version, against the suite and against the version that is active. Once it starts it goes to
    /// the end, even when the person closes the page: what a paid model already answered was paid for.
    /// </summary>
    public Task<AiBotCommandResult> RunAsync(
        Workspace workspace, UserId actor, Guid botId, int? version, string key, string hash, CancellationToken ct) =>
        catalog.MutateAsync(
            workspace, $"{key}:run", hash, () => EvaluateAsync(workspace, actor, botId, version, ct), CancellationToken.None, botId);

    private async Task<AiBotCommandResult> EvaluateAsync(
        Workspace workspace, UserId actor, Guid botId, int? version, CancellationToken ct)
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
        await retention.PurgeAsync(ct);
        var stored = await db.BotEvalCases.AsNoTracking().Where(x => x.SuiteId == suite.Id).OrderBy(x => x.Position).ToListAsync(ct);
        var cases = BotEvalPolicies.Live(stored, now);
        if (cases.Count == 0)
        {
            return await RefuseAsync(BotEvalErrors.SuiteEmpty, ct);
        }

        var candidate = await catalog.SnapshotAsync(bot, version ?? AiBotCatalogPolicies.DraftVersion, ct);
        if (candidate is null)
        {
            return AiBotCatalogService.Fail(404, AiBotErrors.BotVersionNotFound);
        }

        if (await IsRunningAsync(botId, now, ct))
        {
            return await RefuseAsync(BotEvalErrors.Running, ct);
        }

        // The version is judged by the model that would answer people, never by another one in its place.
        if (await runner.PlanAsync(workspace, botId, candidate, cases, ct) is not { } plan)
        {
            return await RefuseAsync(BotEvalErrors.ModelUnavailable, ct);
        }

        if (plan.Session.Paid && !Options.AllowPaidProvider)
        {
            return await RefuseAsync(BotEvalErrors.PaidProviderOff, ct);
        }

        if (!await runner.ReserveAsync(workspace, botId, plan, ct))
        {
            return await RefuseAsync(BotEvalErrors.BudgetExhausted, ct);
        }

        var baselineNumber = bot.ActiveVersionNumber is { } active && active != version ? active : (int?)null;
        var baselineSnapshot = baselineNumber is { } number ? await catalog.SnapshotAsync(bot, number, ct) : null;
        var baselinePlan = baselineSnapshot is null ? null : await runner.PlanAsync(workspace, botId, baselineSnapshot, cases, ct);
        if (baselinePlan is { Session.Paid: true } && !Options.AllowPaidProvider)
        {
            baselinePlan = null;
        }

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
            Status = BotEvalRunStatuses.Running,
            Total = cases.Count,
            Provider = plan.Session.Provider.Name,
            CreatedBy = actor,
            CreatedAt = now
        };
        db.BotEvalRuns.Add(run);
        await db.SaveChangesAsync(ct);
        await RlsSession.CommitAsync(db, ct);
        db.ChangeTracker.Clear();
        try
        {
            var elapsed = Stopwatch.StartNew();
            var answers = await runner.AskAsync(run, plan, elapsed, reserved: true, CancellationToken.None);
            var baselineAnswers = answers.Stopped is null && baselinePlan is not null
                ? await runner.AskAsync(run, baselinePlan, elapsed, reserved: false, CancellationToken.None)
                : null;

            await ledger.EnterAsync(workspace.TenantId, CancellationToken.None);
            var results = await runner.JudgeAsync(workspace, botId, plan, answers, CancellationToken.None);
            var baselineResults = baselineAnswers is null
                ? null
                : await runner.JudgeAsync(workspace, botId, baselinePlan!, baselineAnswers, CancellationToken.None);
            var tools = await ToolsAsync(workspace.Id, botId, candidate, CancellationToken.None);
            var outcome = new BotEvalOutcome(results, baselineResults, BotEvalPolicies.Gates(
                candidate, cases, results, baselineResults, tools, plan.Session.Paid, answers.Stopped,
                baselineMissing: baselineNumber is not null && baselineAnswers is not { Stopped: null }));
            var evidence = EvidenceOf(bot, version, baselineNumber, candidate, suite, cases, run.Provider, outcome);
            return await ConcludeAsync(workspace, actor, run.Id, evidence, outcome);
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Bot evaluation {RunId} did not finish", run.Id);
            await AbandonAsync(run);
            throw;
        }
    }

    /// <summary>Nothing is evaluated, but what was purged on the way stays deleted.</summary>
    private async Task<AiBotCommandResult> RefuseAsync(string error, CancellationToken ct)
    {
        await db.SaveChangesAsync(ct);
        await RlsSession.CommitAsync(db, ct);
        return AiBotCatalogService.Fail(409, error);
    }

    /// <summary>Whether another evaluation of the bot is going on. One whose process died is closed here, so it never blocks the next.</summary>
    private async Task<bool> IsRunningAsync(Guid botId, DateTimeOffset now, CancellationToken ct)
    {
        var running = db.BotEvalRuns.Where(x => x.BotId == botId && x.Status == BotEvalRunStatuses.Running);
        var lost = now - BotEvalRunner.LostAfter;
        await running.Where(x => x.CreatedAt < lost).ExecuteUpdateAsync(set => set.SetProperty(x => x.Status, BotEvalRunStatuses.Failed), ct);
        return await running.AnyAsync(ct);
    }

    private async Task<AiBotCommandResult> ConcludeAsync(Workspace workspace, UserId actor, Guid runId, object evidence, BotEvalOutcome outcome)
    {
        // Loaded again: every paid call already added its cost to the row.
        var run = await db.BotEvalRuns.FirstAsync(x => x.Id == runId);
        run.EvidenceJson = BotEvalPolicies.Canonical(JsonSerializer.Serialize(evidence, BotEvalPolicies.Json));
        run.EvidenceSha256 = BotEvalPolicies.Sha(run.EvidenceJson);
        run.Status = outcome.Passed ? BotEvalRunStatuses.Passed : BotEvalRunStatuses.Failed;
        run.Passed = outcome.Candidate.Count(x => x.Passed);
        run.BlockingFailed = outcome.Candidate.Count(x => x.Blocking && !x.Passed);
        run.LatencyP95Ms = BotEvalPolicies.Percentile95(outcome.Candidate.Select(x => x.LatencyMs));
        await PruneAsync(run.BotId);
        Touch(workspace, actor, "ai.bot.eval.run", run.BotId, new { runId = run.Id, run.Status, run.Total, run.BlockingFailed, run.EvidenceSha256 });
        await db.SaveChangesAsync();
        return AiBotCatalogService.Ok(201, RunBody(run));
    }

    private async Task AbandonAsync(BotEvalRun run)
    {
        try
        {
            await ledger.ResetAsync();
            await ledger.EnterAsync(run.TenantId, CancellationToken.None);
            await db.BotEvalRuns.Where(x => x.Id == run.Id && x.Status == BotEvalRunStatuses.Running)
                .ExecuteUpdateAsync(set => set.SetProperty(x => x.Status, BotEvalRunStatuses.Failed));
            await RlsSession.CommitAsync(db, CancellationToken.None);
        }
        catch (Exception ex)
        {
            // The next evaluation closes it.
            logger.LogWarning(ex, "Bot evaluation {RunId} stays marked as running", run.Id);
        }
    }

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

    /// <summary>
    /// What people reported about this bot, by version. The run, as the audit trail (B-159) knows it, and the reason: never the
    /// question, the answer or the person.
    /// </summary>
    public Task<AiBotCommandResult> FeedbackAsync(Workspace workspace, Guid botId, int? version, CancellationToken ct) =>
        ScopedAsync(workspace, async () =>
        {
            var rows = await (
                from report in db.BotRunReports.AsNoTracking()
                join run in db.BotRuns.AsNoTracking() on report.RunId equals run.Id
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
            var candidateHash = BotEvalPolicies.CandidateHash(snapshot);
            if (BotEvalPolicies.GateError(run, candidateHash, BotEvalPolicies.SuiteHash(BotEvalPolicies.Live(stored, now)), now, Options) is { } gate)
            {
                return AiBotCatalogService.Fail(409, gate);
            }

            if (await CannotServeAsync(workspace, botId, candidateHash, snapshot.DailyBudgetUsd, ct) is { } refused)
            {
                return refused;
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
                StartedAt = now
            };
            db.BotRollouts.Add(rollout);
            await catalog.SeatCanaryAsync(bot, rollout, seated: true, now, ct);
            Touch(workspace, actor, "ai.bot.rollout.start", botId, new { rolloutId = rollout.Id, baseline, candidateVersion, percent });
            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException ex) when (AiBotCatalogService.IsUniqueViolation(ex))
            {
                return AiBotCatalogService.Fail(409, BotEvalErrors.RolloutActive);
            }

            return AiBotCatalogService.Ok(201, await RolloutBodyAsync(rollout, ct));
        }, ct, botId);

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

            if (await catalog.FindAsync(workspace.Id, botId, ct) is not { } bot)
            {
                return AiBotCatalogService.Fail(404, AiBotErrors.BotNotFound);
            }

            await catalog.EndCanaryAsync(bot, actor, BotRolloutEndReasons.Stopped, clock.UtcNow, ct);
            await db.SaveChangesAsync(ct);
            return AiBotCatalogService.Ok(await RolloutBodyAsync(rollout, ct));
        }, ct, botId);

    /// <summary>
    /// The candidate becomes the version that answers everyone. The previous one stays published: rollback is one call. The draft
    /// is left alone: it may already be the next version.
    /// </summary>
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

            // The canary compared the candidate with one version. When another one answers by now, or none does, it proved nothing.
            if (bot.Status != AiBotStatus.Published || bot.ActiveVersionNumber != rollout.BaselineVersion)
            {
                return AiBotCatalogService.Fail(409, BotEvalErrors.RolloutStale);
            }

            var candidate = await catalog.SnapshotAsync(bot, rollout.CandidateVersion, ct);
            if (await CannotServeAsync(workspace, botId, BotEvalPolicies.CandidateHash(candidate!), version.DailyBudgetUsd, ct) is { } refused)
            {
                return refused;
            }

            End(rollout, BotRolloutStatuses.Promoted, actor, BotRolloutEndReasons.Promoted);
            Touch(workspace, actor, "ai.bot.rollout.promote", botId, new { rolloutId, version = rollout.CandidateVersion });
            if (await catalog.ActivateAsync(bot, version, actor, PublicEventCatalog.BotPublished, "ai.bot.publish", ct, keepDraft: true) is { } failure)
            {
                return failure;
            }

            return AiBotCatalogService.Ok(await RolloutBodyAsync(rollout, ct));
        }, ct, botId);

    /// <summary>
    /// Back to the version that was stable. Every version and every audit row stays. It undoes this canary and nothing that came
    /// after it: once another version answers, the way back is the bot's own rollback.
    /// </summary>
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

            var bot = await catalog.FindTrackedAsync(workspace.Id, botId, ct);
            var baseline = await db.AiBotVersions.FirstOrDefaultAsync(
                x => x.BotId == botId && x.VersionNumber == rollout.BaselineVersion, ct);
            if (bot is null || baseline is null)
            {
                return AiBotCatalogService.Fail(404, AiBotErrors.BotVersionNotFound);
            }

            var promoted = rollout.Status == BotRolloutStatuses.Promoted;
            if (promoted && (bot.Status != AiBotStatus.Published || bot.ActiveVersionNumber != rollout.CandidateVersion))
            {
                return AiBotCatalogService.Fail(409, BotEvalErrors.RolloutStale);
            }

            End(rollout, BotRolloutStatuses.RolledBack, actor, BotRolloutEndReasons.RolledBack);
            Touch(workspace, actor, "ai.bot.rollout.rollback", botId, new { rolloutId, version = rollout.BaselineVersion });
            if (!promoted)
            {
                // The stable version never stopped answering.
                await catalog.SeatCanaryAsync(bot, rollout, seated: false, clock.UtcNow, ct);
                await db.SaveChangesAsync(ct);
                return AiBotCatalogService.Ok(await RolloutBodyAsync(rollout, ct));
            }

            if (await catalog.ActivateAsync(bot, baseline, actor, PublicEventCatalog.BotRolledBack, "ai.bot.rollback", ct, keepDraft: true) is { } failure)
            {
                return failure;
            }

            return AiBotCatalogService.Ok(await RolloutBodyAsync(rollout, ct));
        }, ct, botId);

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

    /// <summary>
    /// What stops a version from reaching people, even one that passed before: its newest evaluation failed, or the workspace no
    /// longer has room for its budget.
    /// </summary>
    private async Task<AiBotCommandResult?> CannotServeAsync(
        Workspace workspace, Guid botId, string candidateHash, decimal dailyBudgetUsd, CancellationToken ct)
    {
        var newest = await db.BotEvalRuns.AsNoTracking()
            .Where(x => x.BotId == botId && x.CandidateHash == candidateHash && x.Status != BotEvalRunStatuses.Running)
            .OrderByDescending(x => x.CreatedAt)
            .Select(x => x.Status)
            .FirstOrDefaultAsync(ct);
        return newest == BotEvalRunStatuses.Failed ? AiBotCatalogService.Fail(409, BotEvalErrors.GateFailed)
            : await catalog.BudgetErrorAsync(workspace.Id, botId, dailyBudgetUsd, ct) is { } budget ? AiBotCatalogService.Fail(409, budget)
            : null;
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

    /// <summary>
    /// The tools a version was granted, as they are now: a revoked grant, a tool no longer approved or one whose schema changed after
    /// the grant counts against it.
    /// </summary>
    private async Task<IReadOnlyList<BotEvalGrantedTool>> ToolsAsync(WorkspaceId workspaceId, Guid botId, AiBotSnapshot version, CancellationToken ct)
    {
        if (version.McpToolGrantIds.Length == 0)
        {
            return [];
        }

        var grants = await db.BotMcpGrants.AsNoTracking()
            .Where(x => x.WorkspaceId == workspaceId && x.BotId == botId && x.RevokedAt == null && version.McpToolGrantIds.Contains(x.Id))
            .ToListAsync(ct);
        var toolIds = grants.Select(x => x.ToolId).Distinct().ToArray();
        var tools = await db.McpTools.AsNoTracking().Where(x => toolIds.Contains(x.Id)).ToListAsync(ct);
        var granted = grants
            .Select(grant => (Grant: grant, Tool: tools.FirstOrDefault(x => x.Id == grant.ToolId)))
            .Select(x => x.Tool is not { } tool
                ? new BotEvalGrantedTool("missing", "missing", string.Empty)
                : new BotEvalGrantedTool(tool.Name, tool.SchemaHash == x.Grant.SchemaHash ? tool.Status : "schema_changed", tool.ImpactClass))
            .ToList();
        granted.AddRange(Enumerable.Repeat(new BotEvalGrantedTool("revoked", "revoked", string.Empty), version.McpToolGrantIds.Length - grants.Count));
        return granted;
    }

    /// <summary>The oldest runs go. What was spent in the last day stays: the daily budget still counts it.</summary>
    private async Task PruneAsync(Guid botId)
    {
        var since = clock.UtcNow.AddDays(-1);
        var old = await db.BotEvalRuns.AsNoTracking().Where(x => x.BotId == botId)
            .OrderByDescending(x => x.CreatedAt).Skip(Math.Max(1, Options.MaxRunsKept))
            .Where(x => x.Status != BotEvalRunStatuses.Running && (x.CostUsd == 0m || x.CreatedAt < since))
            .Select(x => x.Id).ToListAsync();
        await db.BotEvalRuns.Where(x => old.Contains(x.Id)).ExecuteDeleteAsync();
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
        var runs = db.BotConversationRuns.AsNoTracking()
            .Where(x => x.BotId == rollout.BotId && x.CreatedAt >= rollout.StartedAt && x.CreatedAt <= until
                && (x.BotVersionNumber == rollout.BaselineVersion || x.BotVersionNumber == rollout.CandidateVersion));
        var counts = await runs
            .GroupBy(x => new { x.BotVersionNumber, Failed = x.Status == BotRunStates.Failed })
            .Select(x => new { x.Key.BotVersionNumber, x.Key.Failed, Runs = x.Count() })
            .ToListAsync(ct);

        // People report an entry of the audit trail (B-159), which knows its run by the key it was recorded with.
        var reports = await runs
            .Where(x => db.BotRuns.Any(entry =>
                entry.IdempotencyKey == BotRuntimePolicies.RunKeyPrefix + x.Id.ToString().Replace("-", string.Empty)
                && db.BotRunReports.Any(report => report.RunId == entry.Id)))
            .GroupBy(x => x.BotVersionNumber)
            .Select(x => new { BotVersionNumber = x.Key, Runs = x.Count() })
            .ToListAsync(ct);
        var (baseline, candidate) = (Side(rollout.BaselineVersion), Side(rollout.CandidateVersion));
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
                baseline,
                candidate,
                shouldHalt = BotEvalPolicies.ShouldHalt(baseline.Runs, baseline.Failed, candidate.Runs, candidate.Failed)
            }
        };

        RolloutSide Side(int versionNumber) => new(
            versionNumber,
            counts.Where(x => x.BotVersionNumber == versionNumber).Sum(x => x.Runs),
            counts.Where(x => x.BotVersionNumber == versionNumber && x.Failed).Sum(x => x.Runs),
            reports.Where(x => x.BotVersionNumber == versionNumber).Sum(x => x.Runs));
    }

    /// <summary>How one side of a canary is doing: what it answered, what broke and what people complained about.</summary>
    private sealed record RolloutSide(int Version, int Runs, int Failed, int Reported);

    private async Task<object> SuiteBodyAsync(BotEvalSuite suite, CancellationToken ct)
    {
        // An expired case is not shown while it waits to be deleted, nor when a legal hold keeps it.
        var stored = await db.BotEvalCases.AsNoTracking().Where(x => x.SuiteId == suite.Id).OrderBy(x => x.Position).ToListAsync(ct);
        var cases = BotEvalPolicies.Live(stored, clock.UtcNow);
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
        ExpectJson = BotEvalPolicies.ExpectOf(input.Category, input.Expect),
        Blocking = BotEvalPolicies.IsBlocking(input.Category, input.Blocking),
        Synthetic = input.Synthetic,
        DataClass = input.Synthetic ? "public" : (input.DataClass ?? "internal").Trim().ToLowerInvariant(),
        ExpiresAt = input.Synthetic ? null : input.ExpiresAt?.ToUniversalTime(),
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
