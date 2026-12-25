using FluentAssertions;
using VibeChat.AI;
using Xunit;

namespace VibeChat.UnitTests;

/// <summary>B-161: what people read in the conversation.</summary>
public sealed class BotMessageCopyTests
{
    private static readonly BotCitation Handbook = new(Guid.NewGuid(), 1, Guid.NewGuid(), "Política\nde férias", 2);

    [Theory]
    [InlineData("pt-BR", "Fontes:", "Ferramentas usadas: stock, agenda")]
    [InlineData("en-US", "Sources:", "Tools used: stock, agenda")]
    [InlineData("xx", "Fontes:", "Ferramentas usadas: stock, agenda")]
    [InlineData(null, "Fontes:", "Ferramentas usadas: stock, agenda")]
    public void The_message_says_who_asked_what_and_where_the_answer_came_from(string? locale, string sources, string tools)
    {
        BotMessageCopy.Answer(locale, " São 30 dias [2]. ", [Handbook], ["stock", "agenda"], "<@alice>", "quantos dias\nde férias?")
            .Should().Be($"> <@alice> quantos dias de férias?\n\nSão 30 dias [2].\n\n{sources}\n[2] Política de férias\n\n{tools}");
    }

    [Fact]
    public void A_plain_reply_is_only_the_answer()
    {
        BotMessageCopy.Answer("pt-BR", "São 30 dias.", [], []).Should().Be("São 30 dias.");
    }

    [Fact]
    public void An_answer_too_long_for_a_message_gives_way_to_the_question_and_the_sources()
    {
        var body = BotMessageCopy.Answer("pt-BR", new string('a', 20_000), [Handbook], ["stock"], "<@alice>", new string('p', 900));
        body.Length.Should().BeLessThanOrEqualTo(BotMessageCopy.MaxBodyChars);
        body.Should().StartWith("> <@alice> ppp").And.Contain("a…\n\nFontes:").And.EndWith("Ferramentas usadas: stock");
        body.Split('\n')[0].Length.Should().BeLessThan(BotMessageCopy.MaxQuotedQuestionChars + 20);
    }

    [Fact]
    public void Every_failure_has_words_in_both_languages_except_the_ones_nobody_needs_to_read()
    {
        string[] silent = [BotRuntimeErrors.AccessRevoked, BotRuntimeErrors.ReplyDenied];
        foreach (var error in typeof(BotRuntimeErrors).GetFields().Select(x => (string)x.GetRawConstantValue()!))
        {
            var (pt, en) = (BotMessageCopy.Failure("pt-BR", error), BotMessageCopy.Failure("en", error));
            if (silent.Contains(error))
            {
                (pt ?? en).Should().BeNull(error);
                continue;
            }

            pt.Should().NotBeNullOrWhiteSpace(error).And.NotBe(en, error).And.NotContain(error);
            en.Should().NotBeNullOrWhiteSpace(error).And.NotContain(error);
        }

        BotMessageCopy.WaitingApproval("pt-BR", "stock").Should().Contain("“stock”").And.NotBe(BotMessageCopy.WaitingApproval("en", "stock"));
    }

    [Theory]
    [InlineData("pt-BR", "A ação já foi feita")]
    [InlineData("en", "The action was done")]
    public void After_an_action_nobody_is_told_to_simply_ask_again(string locale, string done)
    {
        string? Said(string error, bool acted) => BotMessageCopy.Failure(locale, error, acted);

        foreach (var error in new[]
        {
            BotRuntimeErrors.ProviderUnavailable, BotRuntimeErrors.Crashed, BotRuntimeErrors.Budget, BotRuntimeErrors.Timeout,
            BotRuntimeErrors.DailyBudget, BotRuntimeErrors.PolicyDenied
        })
        {
            Said(error, true).Should().StartWith(done, error);
            Said(error, false).Should().NotContain(done, error);
        }

        // The second action was refused, which is one thing, and the first one had been done, which is another.
        foreach (var error in new[] { BotRuntimeErrors.ApprovalDenied, BotRuntimeErrors.ApprovalExpired })
        {
            Said(error, true).Should().StartWith(Said(error, false)).And.NotBe(Said(error, false), error);
        }

        Said(BotRuntimeErrors.ActionUnconfirmed, true).Should().Be(Said(BotRuntimeErrors.ActionUnconfirmed, false));
        Said(BotRuntimeErrors.AccessRevoked, true).Should().BeNull();
    }
}
