using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using FluentAssertions;
using VibeChat.AI;
using Xunit;

namespace VibeChat.UnitTests;

/// <summary>What is sent to OpenRouter and what its answer costs (B-161).</summary>
public sealed class OpenRouterAiProviderTests
{
    private static readonly AiCompletionRequest Plain = new("system", "user");

    [Fact]
    public async Task Without_a_model_or_parameters_the_request_is_the_one_summaries_always_sent()
    {
        var wire = new Wire("""{"choices":[{"message":{"content":"ok"}}]}""");
        await wire.AskAsync(Plain);
        wire.Sent.ToJsonString().Should().Be(
            """{"model":"openai/gpt-4o-mini","messages":[{"role":"system","content":"system"},{"role":"user","content":"user"}]}""");
    }

    [Fact]
    public async Task The_model_and_the_parameters_asked_for_are_the_ones_sent()
    {
        var wire = new Wire("""{"choices":[{"message":{"content":"ok"}}]}""");
        await wire.AskAsync(Plain with { Model = " vendor/model ", Sampling = new AiSampling(300, 0.7, 0.9, Seed: 7, Stop: ["FIM"]) });
        wire.Sent["model"]!.GetValue<string>().Should().Be("vendor/model");
        wire.Sent["max_completion_tokens"]!.GetValue<int>().Should().Be(300);
        wire.Sent["temperature"]!.GetValue<double>().Should().Be(0.7);
        wire.Sent["top_p"]!.GetValue<double>().Should().Be(0.9);
        wire.Sent["seed"]!.GetValue<int>().Should().Be(7);
        wire.Sent["stop"]!.AsArray().Select(x => x!.GetValue<string>()).Should().Equal("FIM");
        wire.Sent.AsObject().ContainsKey("presence_penalty").Should().BeFalse("what nobody set is left to the model");
    }

    [Theory]
    [InlineData("""{"prompt_tokens":100,"completion_tokens":20,"cost":0.0123}""", 100, 20, 0.0123)]
    [InlineData("""{"prompt_tokens":100,"completion_tokens":20,"cost":0.001,"is_byok":true,"cost_details":{"upstream_inference_cost":0.02}}""", 100, 20, 0.021)]
    [InlineData("""{"prompt_tokens":100,"completion_tokens":20,"cost":0.001,"is_byok":false,"cost_details":{"upstream_inference_cost":0.02}}""", 100, 20, 0.001)]
    public void What_was_charged_is_read_from_the_answer(string usage, int prompt, int completion, double cost)
    {
        var response = Read($$$"""{"choices":[{"message":{"content":"ok"}}],"usage":{{{usage}}}}""");
        (response.Text, response.Failed, response.PromptTokens, response.CompletionTokens, response.CostUsd)
            .Should().Be(("ok", false, prompt, completion, (decimal?)(decimal)cost));
    }

    [Fact]
    public void Without_a_usage_block_the_tokens_are_estimated_and_the_cost_is_unknown()
    {
        var response = Read("""{"choices":[{"message":{"content":"12345678"}}]}""");
        (response.PromptTokens, response.CompletionTokens, response.CostUsd).Should().Be((2, 2, null));
    }

    [Theory]
    [InlineData("""{"error":{"code":429,"message":"rate limited"}}""")]
    [InlineData("""{"choices":[{"finish_reason":"error","message":{"content":"half an ans"}}]}""")]
    [InlineData("""{"choices":[{"message":{"content":"  "}}]}""")]
    [InlineData("""{"choices":[]}""")]
    [InlineData("<html>bad gateway</html>")]
    public void An_error_that_comes_with_http_200_is_a_failure(string body)
    {
        Read(body).Failed.Should().BeTrue();
    }

    [Fact]
    public void A_failed_answer_still_says_what_it_cost()
    {
        var response = Read("""{"choices":[{"finish_reason":"error","message":{"content":""}}],"usage":{"prompt_tokens":9,"completion_tokens":0,"cost":0.5}}""");
        (response.Failed, response.CostUsd).Should().Be((true, 0.5m));
    }

    [Fact]
    public async Task An_http_error_is_a_failure()
    {
        (await new Wire("{}", HttpStatusCode.BadGateway).AskAsync(Plain)).Failed.Should().BeTrue();
    }

    [Fact]
    public async Task The_free_model_answers_the_question_it_was_asked()
    {
        var prompt = BotPrompts.Compose(new BotPromptInput("regras", [], [], [], "a < b?", [], []));
        var response = await new MockAiProvider().CompleteAsync(new AiCompletionRequest(prompt.System, prompt.User), CancellationToken.None);
        response.Text.Should().Be("Mock answer: a < b?");
    }

    private static AiCompletionResponse Read(string json) => OpenRouterAiProvider.ReadCompletion(json, Plain, 1);

    private sealed class Wire(string answer, HttpStatusCode status = HttpStatusCode.OK) : HttpMessageHandler
    {
        public JsonNode Sent { get; private set; } = null!;

        public Task<AiCompletionResponse> AskAsync(AiCompletionRequest request) =>
            new OpenRouterAiProvider(new HttpClient(this)).CompleteAsync(request, CancellationToken.None);

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Sent = JsonNode.Parse(await request.Content!.ReadAsStringAsync(cancellationToken))!;
            return new HttpResponseMessage(status) { Content = new StringContent(answer, Encoding.UTF8, "application/json") };
        }
    }
}
