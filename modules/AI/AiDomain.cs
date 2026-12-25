using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using VibeChat.SharedKernel;

namespace VibeChat.AI;

public sealed class AiUsageRecord
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public WorkspaceId WorkspaceId { get; set; }
    public string Provider { get; set; } = string.Empty;
    public int PromptTokens { get; set; }
    public int CompletionTokens { get; set; }
    public decimal CostUsd { get; set; }
    public int LatencyMs { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class AiSettings
{
    public WorkspaceId WorkspaceId { get; set; }
    public TenantId TenantId { get; set; }
    public bool Enabled { get; set; }
    public string Provider { get; set; } = "Mock";

    /// <summary>Encrypted OpenRouter API key (ADR-020). Never expose plaintext via API.</summary>
    public EncryptedSecretEnvelope OpenRouterApiKey { get; set; } = new();
}

/// <summary>Sampling knobs of one call. Null leaves the provider's own default untouched.</summary>
public sealed record AiSampling(
    int? MaxTokens = null,
    double? Temperature = null,
    double? TopP = null,
    double? PresencePenalty = null,
    double? FrequencyPenalty = null,
    long? Seed = null,
    IReadOnlyList<string>? Stop = null);

/// <param name="ApiKey">Optional per-call OpenRouter key (ADR-020). Never log.</param>
/// <param name="Model">Model of this call; null keeps the provider's default.</param>
/// <param name="MaxTextChars">Longest answer the caller can use; the rest is cut.</param>
public sealed record AiCompletionRequest(
    string SystemPrompt,
    string UserPrompt,
    string? ApiKey = null,
    string? BaseUrl = null,
    string? Model = null,
    AiSampling? Sampling = null,
    int MaxTextChars = AiCompletionRequest.DefaultMaxTextChars)
{
    public const int DefaultMaxTextChars = 4000;
}

/// <param name="CostUsd">What the call cost, in US dollars; null when the provider did not say.</param>
/// <param name="Failed">There is no usable answer: the provider refused, broke, or sent something else.</param>
public sealed record AiCompletionResponse(
    string Text,
    int PromptTokens,
    int CompletionTokens,
    int LatencyMs,
    decimal? CostUsd = null,
    bool Failed = false);

/// <summary>Result of channel summarize. When Ok is false, Error is a stable code (e.g. AiDisabled, ProviderError).</summary>
public sealed record SummarizeChannelResult(bool Ok, string Summary, string? Error = null);

/// <summary>Result of suggest-reply. When Ok is false, Error is a stable code (e.g. AiDisabled, ProviderError).</summary>
public sealed record SuggestChannelReplyResult(bool Ok, string Suggestion, string? Error = null);

/// <summary>Result of audio transcription. When Ok is false, Error is a stable code (e.g. AiDisabled, ProviderError).</summary>
public sealed record TranscribeAttachmentResult(bool Ok, string Text, string? Language, string? Provider, string? Error = null);

public interface IAiCompletionProvider
{
    string Name { get; }
    Task<AiCompletionResponse> CompleteAsync(AiCompletionRequest request, CancellationToken cancellationToken);
}

public sealed class NullAiProvider : IAiCompletionProvider
{
    public string Name => "Null";

    public Task<AiCompletionResponse> CompleteAsync(AiCompletionRequest request, CancellationToken cancellationToken) =>
        Task.FromResult(new AiCompletionResponse("AI is disabled.", 0, 0, 0));
}

public sealed class MockAiProvider : IAiCompletionProvider
{
    public string Name => "Mock";

    public Task<AiCompletionResponse> CompleteAsync(AiCompletionRequest request, CancellationToken cancellationToken)
    {
        if (QuestionOf(request.UserPrompt) is { } question)
        {
            var answer = $"Mock answer: {question}";
            return Task.FromResult(new AiCompletionResponse(answer, request.UserPrompt.Length / 4, answer.Length / 4, 1));
        }

        var lines = request.UserPrompt.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        var count = Math.Min(lines.Length, 5);
        var isSuggest = request.SystemPrompt.Contains("Suggest", StringComparison.OrdinalIgnoreCase);
        var isTranscribe = request.SystemPrompt.Contains("Transcribe", StringComparison.OrdinalIgnoreCase);
        var text = isTranscribe
            ? (count == 0
                ? "Mock transcription: no audio metadata available."
                : $"Mock transcription: spoken content approximating {count} audio segment(s).")
            : isSuggest
            ? (count == 0
                ? "Thanks for the update — happy to help with the next step."
                : "Mock suggestion: Acknowledge the recent points and propose a clear next step.")
            : (count == 0
                ? "No recent messages to summarize."
                : $"Mock summary: {count} recent messages discuss {string.Join(", ", lines.Take(count).Select((_, i) => $"point {i + 1}"))}.");

        return Task.FromResult(new AiCompletionResponse(text, request.UserPrompt.Length / 4, text.Length / 4, 1));
    }

    /// <summary>A question to a bot comes fenced (B-161); everything else is a summary, a suggestion or a transcript.</summary>
    private static string? QuestionOf(string prompt)
    {
        const string open = "<question>";
        var start = prompt.LastIndexOf(open, StringComparison.Ordinal);
        var end = prompt.LastIndexOf("</question>", StringComparison.Ordinal);
        if (start < 0 || end <= start)
        {
            return null;
        }

        var text = WebUtility.HtmlDecode(prompt[(start + open.Length)..end]).Trim();
        return text.Length > 200 ? text[..200] : text;
    }
}

public sealed class OpenRouterAiProvider(HttpClient httpClient) : IAiCompletionProvider
{
    public const string DefaultModel = "openai/gpt-4o-mini";

    public string Name => "OpenRouter";

    public async Task<AiCompletionResponse> CompleteAsync(AiCompletionRequest request, CancellationToken cancellationToken)
    {
        var started = DateTimeOffset.UtcNow;
        var baseUrl = string.IsNullOrWhiteSpace(request.BaseUrl)
            ? (httpClient.BaseAddress?.ToString()?.TrimEnd('/') ?? "https://openrouter.ai/api/v1")
            : request.BaseUrl.Trim().TrimEnd('/');
        using var httpRequest = new HttpRequestMessage(HttpMethod.Post, new Uri($"{baseUrl}/chat/completions"))
        {
            Content = JsonContent.Create(Payload(request))
        };

        if (!string.IsNullOrWhiteSpace(request.ApiKey))
        {
            httpRequest.Headers.Authorization =
                new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", request.ApiKey.Trim());
        }

        using var response = await httpClient.SendAsync(httpRequest, cancellationToken);

        if (!response.IsSuccessStatusCode)
        {
            return new AiCompletionResponse("OpenRouter provider is unavailable.", 0, 0, ElapsedSince(started), Failed: true);
        }

        var body = await response.Content.ReadAsStringAsync(cancellationToken);
        return ReadCompletion(body, request, ElapsedSince(started));
    }

    /// <summary>
    /// Reads the answer and what it cost. Without a usage block the tokens are estimated and the cost stays unknown.
    /// With the workspace's own provider key, OpenRouter reports the provider's charge apart from its own.
    /// </summary>
    public static AiCompletionResponse ReadCompletion(string json, AiCompletionRequest request, int latencyMs)
    {
        var text = ExtractChatCompletionText(json, request.MaxTextChars);
        var promptTokens = (request.SystemPrompt.Length + request.UserPrompt.Length) / 4;
        var completionTokens = text.Length / 4;
        decimal? cost = null;
        var failed = true;
        try
        {
            using var doc = JsonDocument.Parse(json);
            failed = !HasAnswer(doc.RootElement);
            if (Child(doc.RootElement, "usage") is { } usage)
            {
                promptTokens = Whole(usage, "prompt_tokens") ?? promptTokens;
                completionTokens = Whole(usage, "completion_tokens") ?? completionTokens;
                cost = Money(usage, "cost");
                if (usage.TryGetProperty("is_byok", out var own) && own.ValueKind == JsonValueKind.True
                    && Child(usage, "cost_details") is { } details
                    && Money(details, "upstream_inference_cost") is { } upstream)
                {
                    cost = (cost ?? 0m) + upstream;
                }
            }
        }
        catch (JsonException)
        {
            // Not JSON: there is no answer and nothing says what it cost.
        }

        return new AiCompletionResponse(text, promptTokens, completionTokens, latencyMs, cost, failed);
    }

    public static string ExtractChatCompletionText(string json, int maxChars = AiCompletionRequest.DefaultMaxTextChars)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (AnswerOf(doc.RootElement) is { } text)
            {
                return text.Length > maxChars ? text[..maxChars] : text;
            }
        }
        catch (JsonException)
        {
            // Fall through to truncated raw body — never throw from provider parse.
        }

        return json.Length > 512 ? json[..512] : json;
    }

    private static JsonObject Payload(AiCompletionRequest request)
    {
        var payload = new JsonObject
        {
            ["model"] = string.IsNullOrWhiteSpace(request.Model) ? DefaultModel : request.Model.Trim(),
            ["messages"] = new JsonArray(
                new JsonObject { ["role"] = "system", ["content"] = request.SystemPrompt },
                new JsonObject { ["role"] = "user", ["content"] = request.UserPrompt })
        };
        if (request.Sampling is not { } sampling)
        {
            return payload;
        }

        Set("max_completion_tokens", sampling.MaxTokens);
        Set("temperature", sampling.Temperature);
        Set("top_p", sampling.TopP);
        Set("presence_penalty", sampling.PresencePenalty);
        Set("frequency_penalty", sampling.FrequencyPenalty);
        Set("seed", sampling.Seed);
        if (sampling.Stop is { Count: > 0 } stop)
        {
            payload["stop"] = new JsonArray(stop.Select(x => (JsonNode?)JsonValue.Create(x)).ToArray());
        }

        return payload;

        void Set<T>(string name, T? value) where T : struct
        {
            if (value is { } known)
            {
                payload[name] = JsonValue.Create(known);
            }
        }
    }

    private static int ElapsedSince(DateTimeOffset started) => (int)(DateTimeOffset.UtcNow - started).TotalMilliseconds;

    /// <summary>HTTP 200 can still carry an error, at the root or inside the only choice.</summary>
    private static bool HasAnswer(JsonElement root) =>
        !string.IsNullOrWhiteSpace(AnswerOf(root))
        && !(FirstChoice(root) is { } choice
            && choice.TryGetProperty("finish_reason", out var reason)
            && reason.ValueKind == JsonValueKind.String
            && reason.GetString() == "error");

    private static string? AnswerOf(JsonElement root) =>
        FirstChoice(root) is { } choice
        && Child(choice, "message") is { } message
        && message.TryGetProperty("content", out var content)
        && content.ValueKind == JsonValueKind.String
            ? content.GetString()
            : null;

    private static JsonElement? FirstChoice(JsonElement root) =>
        root.ValueKind == JsonValueKind.Object
        && root.TryGetProperty("choices", out var choices)
        && choices.ValueKind == JsonValueKind.Array
        && choices.GetArrayLength() > 0
        && choices[0].ValueKind == JsonValueKind.Object
            ? choices[0]
            : null;

    private static JsonElement? Child(JsonElement node, string name) =>
        node.ValueKind == JsonValueKind.Object && node.TryGetProperty(name, out var child) && child.ValueKind == JsonValueKind.Object
            ? child
            : null;

    private static int? Whole(JsonElement node, string name) =>
        node.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var number) && number >= 0
            ? number
            : null;

    private static decimal? Money(JsonElement node, string name) =>
        node.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number && value.TryGetDecimal(out var number) && number >= 0
            ? number
            : null;
}

public interface ISummarizeChannelFeature
{
    Task<SummarizeChannelResult> SummarizeAsync(TenantId tenantId, WorkspaceId workspaceId, ChannelId channelId, CancellationToken cancellationToken);
}

public interface ISuggestChannelReplyFeature
{
    Task<SuggestChannelReplyResult> SuggestAsync(TenantId tenantId, WorkspaceId workspaceId, ChannelId channelId, CancellationToken cancellationToken);
}

public interface ITranscribeAttachmentFeature
{
    Task<TranscribeAttachmentResult> TranscribeAsync(
        TenantId tenantId,
        WorkspaceId workspaceId,
        ChannelId channelId,
        MessageId messageId,
        Guid attachmentId,
        CancellationToken cancellationToken);
}
