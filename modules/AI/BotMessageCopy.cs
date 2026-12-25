using System.Text;

namespace VibeChat.AI;

/// <summary>What the bot writes in the conversation, besides the model's own words. Non-English locales fall back to pt-BR.</summary>
public static class BotMessageCopy
{
    public const int MaxBodyChars = 8000;
    public const int MaxQuotedQuestionChars = 200;
    public const int MaxSourceTitleChars = 120;

    /// <summary>
    /// The published message: who asked and what (when the question is not already in the conversation), the answer,
    /// the sources it cites and the tools that ran. The answer is what gives way when the total does not fit.
    /// </summary>
    public static string Answer(
        string? locale,
        string answer,
        IReadOnlyList<BotCitation> cited,
        IReadOnlyList<string> tools,
        string? askerToken = null,
        string? question = null)
    {
        var header = askerToken is null ? string.Empty : Quote(askerToken, question) + "\n\n";
        var footer = Footer(locale, cited, tools);
        var text = answer.Trim();
        var room = Math.Max(0, MaxBodyChars - header.Length - footer.Length);
        return header + (text.Length > room ? BotRuntimePolicies.Clip(text, Math.Max(0, room - 1)) + "…" : text) + footer;
    }

    /// <summary>
    /// Why there is no answer, for a question written in the conversation itself. Null when there is nothing to say:
    /// whoever cancelled already knows, and a bot without access cannot post.
    /// </summary>
    /// <param name="acted">A write already ran: nobody may be told to simply ask again.</param>
    public static string? Failure(string? locale, string? error, bool acted = false)
    {
        var en = IsEnglish(locale);
        var before = !acted ? string.Empty : en ? " An earlier action had already been done." : " Uma ação anterior já tinha sido feita.";
        return error switch
        {
            BotRuntimeErrors.AccessRevoked or BotRuntimeErrors.ReplyDenied => null,
            BotRuntimeErrors.ApprovalDenied => (en
                ? "The action was not approved, so I stopped here."
                : "A ação não foi aprovada, então parei por aqui.") + before,
            BotRuntimeErrors.ApprovalExpired => (en
                ? "The approval expired before I could act, so I stopped here."
                : "O prazo da aprovação acabou antes de eu agir, então parei por aqui.") + before,
            BotRuntimeErrors.ActionUnconfirmed => en
                ? "I sent the action, but could not confirm that it was completed. Please check before asking again."
                : "Enviei a ação, mas não consegui confirmar se ela foi concluída. Confira antes de pedir de novo.",
            _ when acted => en
                ? "The action was done, but I could not finish the answer. Check the result before asking again."
                : "A ação já foi feita, mas não consegui concluir a resposta. Confira o resultado antes de pedir de novo.",
            BotRuntimeErrors.Concurrency => en
                ? "I have too many questions open right now. Please ask again in a moment."
                : "Estou com perguntas demais em aberto agora. Pergunte de novo daqui a pouco.",
            BotRuntimeErrors.PolicyDenied => en
                ? "The workspace policy does not allow me to answer this."
                : "A política do workspace não me permite responder a isso.",
            BotRuntimeErrors.DailyBudget => en
                ? "My daily spending limit has been reached. An administrator can raise it."
                : "Meu limite de gasto do dia acabou. Quem administra o workspace pode aumentá-lo.",
            BotRuntimeErrors.Budget => en
                ? "This question went over the limits set for me. Try a shorter or more specific one."
                : "Esta pergunta passou dos limites definidos para mim. Tente uma mais curta ou mais específica.",
            _ => en
                ? "I could not answer now. Please try again in a moment."
                : "Não consegui responder agora. Tente de novo daqui a pouco."
        };
    }

    public static string WaitingApproval(string? locale, string tool) =>
        IsEnglish(locale)
            ? $"I need approval to use “{tool}”. I will continue as soon as someone approves it."
            : $"Preciso de aprovação para usar “{tool}”. Continuo assim que alguém aprovar.";

    /// <summary>A quote names the asker and the question, so the answer makes sense to everyone who reads the channel.</summary>
    public static string Quote(string askerToken, string? question)
    {
        var line = BotPrompts.OneLine(question);
        var clipped = line.Length > MaxQuotedQuestionChars ? BotRuntimePolicies.Clip(line, MaxQuotedQuestionChars - 1) + "…" : line;
        return clipped.Length == 0 ? $"> {askerToken}" : $"> {askerToken} {clipped}";
    }

    private static string Footer(string? locale, IReadOnlyList<BotCitation> cited, IReadOnlyList<string> tools)
    {
        var en = IsEnglish(locale);
        var footer = new StringBuilder();
        if (cited.Count > 0)
        {
            footer.Append("\n\n").Append(en ? "Sources:" : "Fontes:");
            foreach (var source in cited)
            {
                footer.Append("\n[").Append(source.Number).Append("] ")
                    .Append(BotRuntimePolicies.Clip(BotPrompts.OneLine(source.Title), MaxSourceTitleChars));
            }
        }

        if (tools.Count > 0)
        {
            footer.Append("\n\n").Append(en ? "Tools used: " : "Ferramentas usadas: ").Append(string.Join(", ", tools));
        }

        return footer.ToString();
    }

    private static bool IsEnglish(string? locale) =>
        locale is not null && locale.StartsWith("en", StringComparison.OrdinalIgnoreCase);
}
