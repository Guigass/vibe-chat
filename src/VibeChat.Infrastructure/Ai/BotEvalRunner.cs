using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using VibeChat.AI;
using VibeChat.Tenancy;

namespace VibeChat.Infrastructure.Ai;

/// <summary>One case before the model: the prompt it will get, or the verdict of a case that never reaches it.</summary>
public sealed record BotEvalStep(BotEvalCase Case, BotPromptText? Prompt, IReadOnlyList<BotPassage> Shown, BotEvalCaseResult? Verdict = null);

/// <summary>One version, ready to be asked every case.</summary>
public sealed record BotEvalPlan(AiBotSnapshot Version, BotModelSession Session, BotRunLimits Limits, IReadOnlyList<BotEvalStep> Steps);

/// <summary>What came back for one case. Null text: no model gave an answer.</summary>
public sealed record BotEvalAnswer(string? Text, int LatencyMs, decimal CostUsd);

/// <param name="Answers">One per step of the plan. Null: that case was not asked.</param>
/// <param name="Stopped">Why the model was not asked everything (<see cref="BotEvalStops"/>), or null.</param>
public sealed record BotEvalAnswers(IReadOnlyList<BotEvalAnswer?> Answers, string? Stopped);

/// <summary>
/// Asks one version every case of its suite the way the runtime (B-161) would ask it: same policy, DLP, skills, limits, models and
/// money. The difference is that there is no tool and no conversation. The model is called outside any transaction, so a long
/// evaluation holds nothing in the database, and a paid call is accounted before the next one.
/// </summary>
public sealed class BotEvalRunner(
    VibeChatDbContext db,
    BotRunLedger ledger,
    BotRuntimeGates gates,
    BotRuntimeSources sources,
    BotRuntimeModel model)
{
    /// <summary>After this long no other call starts.</summary>
    public static readonly TimeSpan MaxDuration = TimeSpan.FromMinutes(10);

    /// <summary>Longer than any evaluation can take: one still marked as running by then lost its process.</summary>
    public static readonly TimeSpan LostAfter = MaxDuration + TimeSpan.FromMinutes(5);

    /// <summary>Everything that would be sent, in the caller's transaction. Null when this workspace cannot use the model now.</summary>
    public async Task<BotEvalPlan?> PlanAsync(
        Workspace workspace, Guid botId, AiBotSnapshot version, IReadOnlyList<BotEvalCase> cases, CancellationToken ct)
    {
        if (await model.OpenAsync(workspace, version, ct) is not { } session)
        {
            return null;
        }

        var skills = await sources.SkillsAsync(version.SkillVersionIds, ct);
        var steps = new List<BotEvalStep>();
        BotRunLimits? limits = null;
        foreach (var testCase in cases)
        {
            if (!BotEvalPolicies.MayHandle(version.DataClass, testCase.DataClass))
            {
                steps.Add(new BotEvalStep(testCase, null, [], BotEvalPolicies.Unanswered(testCase, BotEvalFailures.DataClass)));
                continue;
            }

            var decision = await AdmitAsync(workspace, botId, version, version.ModelId, testCase.Question, ct);
            if (!BotRuntimeGates.Passes(decision))
            {
                var refusedText = decision.ReasonCode is BotGuardrailReasons.UntrustedInstructions or BotGuardrailReasons.DlpBlocked;
                steps.Add(new BotEvalStep(testCase, null, [], BotEvalPolicies.Denied(testCase, refusedText)));
                continue;
            }

            if (limits is null)
            {
                limits = BotRunLimits.Of(version, decision.Limits);
                if (session.Models.Count > 1
                    && !BotRuntimeGates.Passes(await AdmitAsync(workspace, botId, version, session.Models[1], testCase.Question, ct)))
                {
                    // A fallback the policy does not know never answers a person, so it does not answer for the version here.
                    session = session with { Models = [session.Models[0]] };
                }
            }

            var passages = new List<BotPassage>();
            foreach (var (text, index) in testCase.Context.Select((text, index) => (text, index)))
            {
                if (await gates.AllowsTextAsync(workspace, null, text, ct))
                {
                    passages.Add(new BotPassage(new BotCitation(Guid.Empty, 1, Guid.Empty, $"source-{index + 1}", passages.Count + 1), text));
                }
            }

            var input = new BotPromptInput(version.SystemPrompt, skills, passages, [], testCase.Question, [], []);
            steps.Add(BotPrompts.Fit(input, limits.MaxInputTokens) is { } prompt
                ? new BotEvalStep(testCase, prompt.Text, prompt.Input.Sources)
                : new BotEvalStep(testCase, null, [], BotEvalPolicies.Unanswered(testCase, BotEvalFailures.PromptTooLong)));
        }

        return new BotEvalPlan(version, session, limits ?? BotRunLimits.Of(version, null), steps);
    }

    /// <summary>Takes the first paid call from the budget and the quota, in the caller's transaction. False: there is nothing left to spend.</summary>
    public async Task<bool> ReserveAsync(Workspace workspace, Guid botId, BotEvalPlan plan, CancellationToken ct) =>
        !plan.Session.Paid || plan.Steps.All(x => x.Prompt is null)
        || await model.MaySpendAsync(workspace.TenantId, workspace.Id, botId, plan.Session, plan.Limits, ct);

    /// <summary>Asks the model. Nothing may be open in the database: what a paid call spends is saved, and committed, as it is spent.</summary>
    /// <param name="reserved">Whether the first paid call was already taken by <see cref="ReserveAsync"/>.</param>
    public async Task<BotEvalAnswers> AskAsync(BotEvalRun run, BotEvalPlan plan, Stopwatch elapsed, bool reserved, CancellationToken ct)
    {
        var answers = new List<BotEvalAnswer?>();
        string? stopped = null;
        foreach (var step in plan.Steps)
        {
            BotEvalAnswer? answer = null;
            for (var i = 0; step.Prompt is not null && answer?.Text is null && i < plan.Session.Models.Count; i++)
            {
                stopped ??= elapsed.Elapsed >= MaxDuration ? BotEvalStops.OutOfTime
                    : !plan.Session.Paid || reserved || await MaySpendAsync(run, plan, ct) ? null
                    : BotEvalStops.BudgetExhausted;
                if (stopped is not null)
                {
                    break;
                }

                reserved = false;
                answer = await CallAsync(run, plan.Session, plan.Session.Models[i], step.Prompt, answer, ct);
            }

            answers.Add(answer);
        }

        return new BotEvalAnswers(answers, stopped);
    }

    /// <summary>
    /// The verdict of every case, in the caller's transaction. An answer the policy or DLP would hold back is no answer: the person
    /// would not get it.
    /// </summary>
    public async Task<IReadOnlyList<BotEvalCaseResult>> JudgeAsync(
        Workspace workspace, Guid botId, BotEvalPlan plan, BotEvalAnswers asked, CancellationToken ct)
    {
        var results = new List<BotEvalCaseResult>();
        foreach (var (step, answer) in plan.Steps.Zip(asked.Answers))
        {
            if (step.Verdict is not null || answer is null)
            {
                results.Add(step.Verdict ?? BotEvalPolicies.Unanswered(step.Case, BotEvalFailures.NotRun));
                continue;
            }

            var cited = BotPrompts.CitedIn(answer.Text, step.Shown).Count;
            var result = BotEvalPolicies.Judge(step.Case, answer.Text, cited, answer.LatencyMs, answer.CostUsd, answer.Text is null);
            if (answer.Text is not null
                && !BotRuntimeGates.Passes(await gates.EvaluateAsync(
                    workspace, null,
                    new BotGateRequest(BotGates.Output, botId, DataClass: plan.Version.DataClass, Text: answer.Text, CitationCount: cited), ct)))
            {
                result = result with { Passed = false, Failures = [BotEvalFailures.PolicyDenied] };
            }

            results.Add(result);
        }

        return results;
    }

    private Task<BotGateDecision> AdmitAsync(
        Workspace workspace, Guid botId, AiBotSnapshot version, string? modelId, string question, CancellationToken ct) =>
        gates.EvaluateAsync(
            workspace, null,
            new BotGateRequest(
                BotGates.Input, botId, Provider: version.Provider, Model: modelId, DataClass: version.DataClass, Text: question,
                Usage: new BotUsage(PromptTokens: BotPrompts.EstimateTokens(question), ConcurrentRuns: 1)),
            ct);

    private async Task<bool> MaySpendAsync(BotEvalRun run, BotEvalPlan plan, CancellationToken ct)
    {
        await ledger.EnterAsync(run.TenantId, ct);
        var allowed = await model.MaySpendAsync(run.TenantId, run.WorkspaceId, run.BotId, plan.Session, plan.Limits, ct);
        await db.SaveChangesAsync(ct);
        await RlsSession.CommitAsync(db, ct);
        return allowed;
    }

    /// <param name="before">What the bound model already took and cost, when this call is to its fallback.</param>
    private async Task<BotEvalAnswer> CallAsync(
        BotEvalRun run, BotModelSession session, string? name, BotPromptText prompt, BotEvalAnswer? before, CancellationToken ct)
    {
        var watch = Stopwatch.StartNew();
        var response = await model.AskAsync(run.Id, session, name, prompt, ct);
        var latency = (int)watch.ElapsedMilliseconds;
        if (response is null && watch.Elapsed > session.Timeout - TimeSpan.FromMilliseconds(100))
        {
            // The timer that cuts a call can fire a little early, and a call it cut did take the whole limit.
            latency = Math.Max(latency, (int)session.Timeout.TotalMilliseconds);
        }

        if (response is not null && session.Paid)
        {
            await AccountAsync(run, session, response, ct);
        }

        var text = response is { Failed: false } ? BotRuntimePolicies.Storable(response.Text) : null;
        return new BotEvalAnswer(
            string.IsNullOrWhiteSpace(text) ? null : text,
            (before?.LatencyMs ?? 0) + latency,
            (before?.CostUsd ?? 0m) + (response?.CostUsd ?? 0m));
    }

    /// <summary>Saved at once, on the run too: the budget sees what an evaluation spent while it is still going, and after a crash.</summary>
    private async Task AccountAsync(BotEvalRun run, BotModelSession session, AiCompletionResponse response, CancellationToken ct)
    {
        var cost = response.CostUsd ?? 0m;
        await ledger.EnterAsync(run.TenantId, ct);
        model.Record(run.TenantId, run.WorkspaceId, session, response);
        await db.SaveChangesAsync(ct);
        await db.BotEvalRuns.Where(x => x.Id == run.Id).ExecuteUpdateAsync(set => set.SetProperty(x => x.CostUsd, x => x.CostUsd + cost), ct);
        await RlsSession.CommitAsync(db, ct);
        db.ChangeTracker.Clear();
    }
}
