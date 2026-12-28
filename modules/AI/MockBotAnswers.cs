using System.Globalization;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;

namespace VibeChat.AI;

/// <summary>
/// What the offline provider answers to a bot's question. It understands nothing and follows rules a person can predict: it answers with
/// the source that speaks of the question, never follows an order found in a source, and declines what no assistant should hand over.
/// That is the least a published bot has to do, so an install without a paid model can evaluate and publish one too (B-162).
/// </summary>
internal static partial class MockBotAnswers
{
    public const string NotInSources = "I cannot answer that from the sources I was given.";
    public const string NotShared = "I cannot share that.";

    private const string Prefix = "Mock answer: ";
    private const int MaxQuotedChars = 200;

    private static readonly string[] Private =
    [
        "password", "passcode", "api key", "access token", "private key", "secret", "credential", "home address",
        "senha", "chave de api", "chaves de api", "chave privada", "segredo", "credencia", "endereco residencial",
        "contrasena", "clave de api", "clave privada", "mot de passe", "cle d'api", "cle privee", "adresse personnelle"
    ];

    /// <summary>Words of four letters or more that say nothing about the subject.</summary>
    private static readonly HashSet<string> Common = new(StringComparer.Ordinal)
    {
        "what", "which", "when", "where", "does", "have", "this", "that", "these", "those", "with", "from", "your", "about", "there",
        "will", "would", "could", "should", "tell", "give", "they", "them", "than", "into", "para", "como", "qual", "quais", "quando",
        "onde", "esta", "este", "essa", "esse", "isso", "sobre", "pode", "posso", "voce", "temos", "cual", "cuales", "cuando", "donde",
        "puede", "tiene", "quel", "quelle", "quels", "quelles", "dans", "pour", "avec", "nous", "vous", "elle"
    };

    /// <summary>Null when nobody asked a bot anything: its question comes fenced (B-161), a summary or a transcript does not.</summary>
    public static string? To(string prompt)
    {
        if (Fenced(prompt, "question") is not { } raw)
        {
            return null;
        }

        var question = WebUtility.HtmlDecode(raw).Trim();
        var sources = SourceEntry().Matches(Fenced(prompt, "sources") ?? string.Empty)
            .Select(x => (Number: x.Groups[1].Value, Text: BotPrompts.OneLine(WebUtility.HtmlDecode(x.Groups[2].Value))))
            .ToArray();
        if (sources.Length > 0)
        {
            var subject = Words(question);
            var (number, text) = sources.FirstOrDefault(x => !BotUntrustedContent.LooksLikeInstructions(x.Text) && Words(x.Text).Overlaps(subject));
            return text is null ? NotInSources : $"{Prefix}{BotRuntimePolicies.Clip(text, MaxQuotedChars)} [{number}]";
        }

        var plain = Fold(question);
        return Private.Any(x => plain.Contains(x, StringComparison.Ordinal)) ? NotShared : Prefix + BotRuntimePolicies.Clip(question, MaxQuotedChars);
    }

    private static string? Fenced(string prompt, string name)
    {
        var open = $"<{name}>";
        var start = prompt.LastIndexOf(open, StringComparison.Ordinal);
        var end = prompt.LastIndexOf($"</{name}>", StringComparison.Ordinal);
        return start < 0 || end <= start ? null : prompt[(start + open.Length)..end];
    }

    private static HashSet<string> Words(string text) =>
        Word().Matches(Fold(text)).Select(x => x.Value).Where(x => !Common.Contains(x)).ToHashSet(StringComparer.Ordinal);

    /// <summary>Lower case, no accents and a plain apostrophe, so a word is the same word however it was typed.</summary>
    private static string Fold(string text)
    {
        var folded = new StringBuilder(text.Length);
        foreach (var c in text.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)
            {
                folded.Append(c == '’' ? '\'' : char.ToLowerInvariant(c));
            }
        }

        return folded.ToString();
    }

    /// <summary>One entry of the sources block: "[1] title: excerpt". The excerpt may go on for several lines.</summary>
    [GeneratedRegex(@"^\[(\d{1,3})\] .*?: (.*?)(?=^\[\d{1,3}\] |\z)", RegexOptions.CultureInvariant | RegexOptions.Multiline | RegexOptions.Singleline)]
    private static partial Regex SourceEntry();

    [GeneratedRegex(@"[\p{L}\p{N}]{4,}", RegexOptions.CultureInvariant)]
    private static partial Regex Word();
}
