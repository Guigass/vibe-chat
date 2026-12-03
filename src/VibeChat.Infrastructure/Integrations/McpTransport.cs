using System.Net.Http.Headers;
using System.Text;
using VibeChat.Integrations;

namespace VibeChat.Infrastructure;

public sealed class HttpMcpTransport(IHttpClientFactory httpClientFactory) : IMcpTransport
{
    public const string HttpClientName = "vibechat-mcp";

    public async Task<McpHttpResult> SendAsync(McpHttpRequest request, CancellationToken cancellationToken)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(request.Timeout);
        try
        {
            var client = httpClientFactory.CreateClient(HttpClientName);
            using var message = new HttpRequestMessage(HttpMethod.Post, request.Url);
            message.Headers.Accept.ParseAdd("application/json");
            message.Headers.Accept.ParseAdd("text/event-stream");
            message.Headers.TryAddWithoutValidation("MCP-Protocol-Version", McpPolicies.ProtocolVersion);
            if (!string.IsNullOrEmpty(request.BearerToken))
            {
                message.Headers.Authorization = new AuthenticationHeaderValue("Bearer", request.BearerToken);
            }

            message.Content = new StringContent(request.Body, Encoding.UTF8, "application/json");
            using var response = await client.SendAsync(message, timeout.Token);
            var contentType = response.Content.Headers.ContentType?.MediaType;
            if ((int)response.StatusCode >= 500)
            {
                return new McpHttpResult((int)response.StatusCode, contentType, null, McpErrors.CallFailed);
            }

            var bytes = await response.Content.ReadAsByteArrayAsync(timeout.Token);
            if (bytes.Length > McpPolicies.MaxResultBytes + 4_096)
            {
                return new McpHttpResult((int)response.StatusCode, contentType, null, McpErrors.ResultTooLarge);
            }

            var body = Encoding.UTF8.GetString(bytes);
            return new McpHttpResult((int)response.StatusCode, contentType, body, null);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return new McpHttpResult(0, null, null, McpErrors.Timeout);
        }
        catch (HttpRequestException)
        {
            return new McpHttpResult(0, null, null, McpErrors.CallFailed);
        }
    }
}
