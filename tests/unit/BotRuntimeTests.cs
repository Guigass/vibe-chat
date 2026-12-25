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
        BotRuntimePolicies.CanTransition(BotRunStates.WaitingApproval, BotRunStates.Running).Should().BeTrue();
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
    public void Budget_stops_a_runaway_loop_on_turns_tools_or_tokens()
    {
        BotRuntimePolicies.HitsBudget(0, 0, 0, 0, 3, 5, 1000).Should().BeFalse();
        BotRuntimePolicies.HitsBudget(3, 0, 0, 0, 3, 5, 1000).Should().BeTrue();
        BotRuntimePolicies.HitsBudget(1, 5, 0, 0, 3, 5, 1000).Should().BeTrue();
        BotRuntimePolicies.HitsBudget(1, 0, 600, 400, 3, 5, 1000).Should().BeTrue();
        BotRuntimePolicies.HitsBudget(1, 0, 600, 300, 3, 5, 0).Should().BeFalse();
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
    public void The_prompt_keeps_a_fixed_precedence_and_fences_data()
    {
        var (system, user) = BotRuntimePolicies.Compose(
            "BOT-RULES",
            ["SKILL-ONE"],
            [new BotCitation(Guid.NewGuid(), 1, Guid.NewGuid(), "evidence text")],
            ["#1: earlier message"],
            "the question?",
            ["stock"]);
        system.IndexOf(BotRuntimePolicies.PlatformRules, StringComparison.Ordinal).Should().Be(0);
        system.IndexOf("BOT-RULES", StringComparison.Ordinal).Should().BeGreaterThan(0);
        system.IndexOf("SKILL-ONE", StringComparison.Ordinal).Should().BeGreaterThan(system.IndexOf("BOT-RULES", StringComparison.Ordinal));
        system.Should().Contain("stock");
        user.IndexOf("<sources>", StringComparison.Ordinal).Should().BeLessThan(user.IndexOf("<conversation>", StringComparison.Ordinal));
        user.IndexOf("<conversation>", StringComparison.Ordinal).Should().BeLessThan(user.IndexOf("<question>", StringComparison.Ordinal));
        user.Should().Contain("[1] evidence text");
    }

    [Fact]
    public void Without_tools_sources_or_context_the_prompt_claims_nothing()
    {
        var (system, user) = BotRuntimePolicies.Compose("Assistente geral.", [], [], [], "oi");
        system.Should().NotContain("Available tools").And.NotContain("\"tool\"");
        user.Should().NotContain("<sources>").And.NotContain("<conversation>");
        BotRuntimePolicies.FinalBody("resposta", [], []).Should().Be("resposta");
    }

    [Theory]
    [InlineData("""{"tool":"stock","arguments":{"sku":"A1"}}""", "stock")]
    [InlineData("""{"tool":"stock"}""", "stock")]
    public void A_tool_request_is_read_only_from_a_strict_json_object(string text, string tool)
    {
        BotRuntimePolicies.ParseToolRequest(text)!.Tool.Should().Be(tool);
    }

    [Theory]
    [InlineData("Use the stock tool please")]
    [InlineData("""{"answer":"x"}""")]
    [InlineData("""{"tool":"   "}""")]
    [InlineData("""{"tool": 5}""")]
    [InlineData("{not json}")]
    [InlineData("")]
    public void Prose_and_malformed_json_are_never_a_tool_call(string text)
    {
        BotRuntimePolicies.ParseToolRequest(text).Should().BeNull();
    }

    [Fact]
    public void The_final_message_lists_sources_and_the_tools_that_ran()
    {
        var body = BotRuntimePolicies.FinalBody(
            "Resposta.",
            [new BotCitation(Guid.NewGuid(), 1, Guid.NewGuid(), "trecho da política")],
            ["stock"]);
        body.Should().StartWith("Resposta.").And.Contain("[1] trecho da política").And.EndWith("tools: stock");
    }

    [Fact]
    public void Message_and_step_keys_are_stable_per_run()
    {
        var run = Guid.NewGuid();
        BotRuntimePolicies.MessageKey(run).Should().Be(BotRuntimePolicies.MessageKey(run));
        BotRuntimePolicies.StepKey(run, 0).Should().NotBe(BotRuntimePolicies.StepKey(run, 1));
        BotRuntimePolicies.Expired(DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddMinutes(-1)).Should().BeTrue();
    }
}
