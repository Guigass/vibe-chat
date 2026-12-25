using FluentAssertions;
using VibeChat.AI;
using Xunit;

namespace VibeChat.UnitTests;

public sealed class BotRuntimeTests
{
    private static readonly BotRuntimeOptions Options = new() { Enabled = true };

    [Fact]
    public void Terminal_states_never_leave_and_the_happy_path_is_allowed()
    {
        foreach (var terminal in new[] { BotRunStates.Completed, BotRunStates.Failed, BotRunStates.Cancelled, BotRunStates.Expired })
        {
            BotRuntimePolicies.IsTerminal(terminal).Should().BeTrue();
            foreach (var next in BotRunStates.All)
            {
                BotRuntimePolicies.CanTransition(terminal, next).Should().BeFalse($"{terminal} -> {next}");
            }
        }

        BotRuntimePolicies.CanTransition(BotRunStates.Queued, BotRunStates.Running).Should().BeTrue();
        BotRuntimePolicies.CanTransition(BotRunStates.Running, BotRunStates.WaitingApproval).Should().BeTrue();
        BotRuntimePolicies.CanTransition(BotRunStates.WaitingApproval, BotRunStates.Queued).Should().BeTrue();
        BotRuntimePolicies.CanTransition(BotRunStates.WaitingApproval, BotRunStates.Running).Should().BeFalse("only a claim puts a run to work");
        BotRuntimePolicies.CanTransition(BotRunStates.Queued, BotRunStates.Completed).Should().BeFalse();
        BotRuntimePolicies.CanTransition(BotRunStates.WaitingApproval, BotRunStates.Completed).Should().BeFalse();
    }

    [Fact]
    public void Every_non_terminal_state_can_still_be_cancelled_or_expired()
    {
        foreach (var state in BotRunStates.Active)
        {
            BotRuntimePolicies.CanTransition(state, BotRunStates.Cancelled).Should().BeTrue(state);
            BotRuntimePolicies.CanTransition(state, BotRunStates.Expired).Should().BeTrue(state);
        }
    }

    [Fact]
    public void The_key_follows_the_invocation_and_the_bot_version()
    {
        var bot = Guid.NewGuid();
        var same = BotRuntimePolicies.DeriveKey(bot, 1, "invocation-1");
        BotRuntimePolicies.DeriveKey(bot, 1, "invocation-1").Should().Be(same);
        BotRuntimePolicies.DeriveKey(bot, 2, "invocation-1").Should().NotBe(same);
        BotRuntimePolicies.DeriveKey(bot, 1, "invocation-2").Should().NotBe(same);
        BotRuntimePolicies.DeriveKey(Guid.NewGuid(), 1, "invocation-1").Should().NotBe(same);
        same.Length.Should().Be(BotRuntimePolicies.IdempotencyKeyLength);
    }

    [Theory]
    [InlineData(null, 0, "ask", false)]
    [InlineData("   ", 0, "ask", false)]
    [InlineData("pergunta", -1, "ask", false)]
    [InlineData("pergunta", 21, "ask", false)]
    [InlineData("pergunta", 5, "ask", true)]
    [InlineData("pergunta", 0, "dm", true)]
    [InlineData("pergunta", 0, "autonomous", false)]
    public void Requests_are_validated_before_anything_is_stored(string? question, int context, string trigger, bool valid)
    {
        var request = new BotRunRequest(Guid.NewGuid(), question, context, trigger, null);
        (BotRuntimePolicies.RequestError(request, Options, out _) is null).Should().Be(valid);
    }

    [Fact]
    public void A_mention_without_its_message_and_an_oversized_question_are_refused()
    {
        BotRuntimePolicies.RequestError(new BotRunRequest(Guid.NewGuid(), "oi", 0, "mention", null), Options, out _)
            .Should().Be(BotRuntimeErrors.Invalid);
        BotRuntimePolicies.RequestError(new BotRunRequest(Guid.NewGuid(), new string('x', Options.MaxQuestionChars + 1), 0, "ask", null), Options, out _)
            .Should().Be(BotRuntimeErrors.Invalid);
        BotRuntimePolicies.RequestError(new BotRunRequest(Guid.Empty, "oi", 0, "ask", null), Options, out _)
            .Should().Be(BotRuntimeErrors.Invalid);
        BotRuntimePolicies.RequestError(new BotRunRequest(Guid.NewGuid(), "oi", 0, "ask", null, Guid.NewGuid(), Guid.NewGuid()), Options, out _)
            .Should().Be(BotRuntimeErrors.Invalid, "an answer goes to one place: a topic or a thread");
        BotRuntimePolicies.RequestError(new BotRunRequest(Guid.NewGuid(), "oi\0", 0, "ask", null), Options, out _)
            .Should().Be(BotRuntimeErrors.Invalid, "the database cannot store it");
    }

    [Fact]
    public void Text_from_outside_loses_the_character_the_database_cannot_store()
    {
        BotRuntimePolicies.Storable("São\0 30 dias\0").Should().Be("São 30 dias");
        BotRuntimePolicies.Storable(null).Should().BeEmpty();
    }

    [Fact]
    public void Depth_beyond_the_limit_is_a_loop()
    {
        BotRuntimePolicies.LoopBlocked(0, 1).Should().BeFalse();
        BotRuntimePolicies.LoopBlocked(1, 1).Should().BeFalse();
        BotRuntimePolicies.LoopBlocked(2, 1).Should().BeTrue();
    }

    [Fact]
    public void Concurrency_is_capped_per_user_bot_and_workspace()
    {
        BotRuntimePolicies.ConcurrencyBlock(0, 0, 0, Options).Should().BeNull();
        BotRuntimePolicies.ConcurrencyBlock(Options.MaxActiveRunsPerUser, 0, 0, Options).Should().Be(BotRuntimeErrors.Concurrency);
        BotRuntimePolicies.ConcurrencyBlock(0, Options.MaxActiveRunsPerBot, 0, Options).Should().Be(BotRuntimeErrors.Concurrency);
        BotRuntimePolicies.ConcurrencyBlock(0, 0, Options.MaxActiveRunsPerWorkspace, Options).Should().Be(BotRuntimeErrors.Concurrency);
    }

    [Fact]
    public void A_run_gets_the_lowest_of_the_bot_and_the_policy_limits()
    {
        var version = new AiBotVersion { MaxInputTokens = 4000, MaxTurns = 4, DailyBudgetUsd = 2m };

        BotRunLimits.Of(version, 30_000, null)
            .Should().Be(new BotRunLimits(4000, 4, BotRuntimePolicies.MaxToolCalls, 120_000, 2m), "every turn may take the whole model timeout");
        BotRunLimits.Of(version, 30_000, new BotPolicyLimits(1000, 9000, 9, 1, 9, 50_000, 9, 9m))
            .Should().Be(new BotRunLimits(1000, 4, 1, 50_000, 2m));
        BotRunLimits.Of(version, 30_000, new BotPolicyLimits(9000, 9000, 2, 9, 9, 900_000, 9, 0.5m))
            .Should().Be(new BotRunLimits(4000, 2, BotRuntimePolicies.MaxToolCalls, 120_000, 0.5m));
    }

    [Fact]
    public void The_last_turn_is_kept_for_the_answer()
    {
        var limits = new BotRunLimits(1000, MaxTurns: 3, MaxToolCalls: 2, 1000, 1m);
        limits.MayUseTools(turns: 0, toolCalls: 0).Should().BeTrue();
        limits.MayUseTools(turns: 1, toolCalls: 1).Should().BeTrue();
        limits.MayUseTools(turns: 2, toolCalls: 1).Should().BeFalse("nobody would read the result");
        limits.MayUseTools(turns: 1, toolCalls: 2).Should().BeFalse();
        limits.OutOfTime(999).Should().BeFalse();
        limits.OutOfTime(1000).Should().BeTrue();
    }

    [Theory]
    [InlineData(true, 1.0, 0.99, false)]
    [InlineData(true, 1.0, 1.0, true)]
    [InlineData(true, 0, 0, true)]
    [InlineData(false, 0, 0, false)]
    [InlineData(false, 1.0, 50, false)]
    public void The_daily_budget_holds_only_a_provider_that_charges(bool paid, double budget, double spent, bool stops)
    {
        new BotRunLimits(1000, 3, 2, 1000, (decimal)budget).OutOfMoney(paid, (decimal)spent).Should().Be(stops);
    }

    [Fact]
    public void Only_provider_trouble_is_retried()
    {
        BotRuntimePolicies.IsRetryable(BotRuntimeErrors.ProviderUnavailable).Should().BeTrue();
        BotRuntimePolicies.IsRetryable(BotRuntimeErrors.PolicyDenied).Should().BeFalse();
        BotRuntimePolicies.IsRetryable(BotRuntimeErrors.AccessRevoked).Should().BeFalse();
        BotRuntimePolicies.IsRetryable(BotRuntimeErrors.ApprovalDenied).Should().BeFalse();
    }

    [Fact]
    public void Message_and_step_keys_are_stable_per_run()
    {
        var run = Guid.NewGuid();
        BotRuntimePolicies.MessageKey(run).Should().Be(BotRuntimePolicies.MessageKey(run));
        BotRuntimePolicies.StepKey(run, 0).Should().NotBe(BotRuntimePolicies.StepKey(run, 1));
        BotRuntimePolicies.NoticeKey(run, "failure").Should().Be(BotRuntimePolicies.NoticeKey(run, "failure"));
        BotRuntimePolicies.NoticeKey(run, "approval:0").MessageId.Should().NotBe(BotRuntimePolicies.NoticeKey(run, "approval:1").MessageId);
        BotRuntimePolicies.MessageKey(run).Should().StartWith(BotRuntimePolicies.RunKeyPrefix, "the trail refuses these keys from anyone else");
        BotRuntimePolicies.Expired(DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddMinutes(-1)).Should().BeTrue();
    }

    [Fact]
    public void Every_finished_run_has_a_reason_the_audit_trail_knows()
    {
        var known = new Dictionary<string, string[]>
        {
            [BotRunStates.Completed] = [BotAuditStopReasons.Completed],
            [BotRunStates.Cancelled] = [BotAuditStopReasons.Cancelled],
            [BotRunStates.Expired] = [BotAuditStopReasons.Timeout],
            [BotRunStates.Failed] =
            [
                BotAuditStopReasons.Timeout, BotAuditStopReasons.Budget, BotAuditStopReasons.PolicyDenied,
                BotAuditStopReasons.ToolError, BotAuditStopReasons.Error
            ]
        };
        foreach (var error in typeof(BotRuntimeErrors).GetFields().Select(x => (string?)x.GetRawConstantValue()).Append(null))
        {
            foreach (var (status, reasons) in known)
            {
                BotRuntimePolicies.StopReasonOf(status, error).Should().BeOneOf(reasons, $"{status} / {error}");
            }
        }

        BotRunStates.Active.Select(x => BotRuntimePolicies.StopReasonOf(x, null)).Should().OnlyContain(x => x == null);
        BotRuntimePolicies.StopReasonOf(BotRunStates.Failed, BotRuntimeErrors.DailyBudget).Should().Be(BotAuditStopReasons.Budget);
        BotRuntimePolicies.StopReasonOf(BotRunStates.Failed, BotRuntimeErrors.ActionUnconfirmed).Should().Be(BotAuditStopReasons.ToolError);
    }

    [Fact]
    public void Each_retry_waits_longer_up_to_a_limit()
    {
        var waits = Enumerable.Range(1, 12).Select(BotRuntimePolicies.RetryDelay).ToArray();
        waits.Should().BeInAscendingOrder();
        waits[0].Should().Be(TimeSpan.FromSeconds(15));
        waits[^1].Should().Be(TimeSpan.FromMinutes(2));
    }

    [Fact]
    public void What_a_run_already_paid_for_survives_a_restart()
    {
        var progress = new BotRunProgress([new BotExchange("stock", """{"sku":"A1"}""", "42 <unidades>")], "Há 42.");
        BotRunProgress.Parse(progress.ToJson()).Should().BeEquivalentTo(progress);
        foreach (var unreadable in new[] { null, "", "{}", "[]", "{not json", """{"exchanges":null}""" })
        {
            BotRunProgress.Parse(unreadable).Should().BeSameAs(BotRunProgress.Empty, unreadable);
        }
    }

    [Theory]
    [InlineData("  abc  ", 10, "abc")]
    [InlineData("abcdef", 3, "abc")]
    [InlineData("ab\ud83d\ude00cd", 3, "ab")]
    [InlineData("ab\ud83d\ude00cd", 4, "ab\ud83d\ude00")]
    [InlineData("abc", 0, "")]
    [InlineData(null, 5, "")]
    public void A_clipped_text_never_ends_in_half_an_emoji(string? text, int max, string expected)
    {
        BotRuntimePolicies.Clip(text, max).Should().Be(expected);
    }
}
