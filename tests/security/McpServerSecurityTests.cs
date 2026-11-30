using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VibeChat.Infrastructure;
using VibeChat.Integrations;
using VibeChat.SharedKernel;
using VibeChat.Tenancy;
using VibeChat.TestHost;

namespace VibeChat.SecurityTests;

[Collection(SecurityCollection.Name)]
public sealed class McpServerSecurityTests(VibeChatApiFactory factory)
{
    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNameCaseInsensitive = true };
    private static readonly Guid DemoWorkspace = SeedData.DemoWorkspaceId.Value;
    private const string Token = "mcp-foreign-token-77c1";
    private const string Endpoint = "https://mcp.example/mcp";

    [Fact]
    public async Task Member_cannot_register_or_read_the_token()
    {
        using var host = Host();
        using var member = Client(host, "alice");
        var denied = await SendAsync(member, HttpMethod.Post, ListUrl(DemoWorkspace), Registration(Token), NewKey());
        denied.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await denied.Content.ReadAsStringAsync()).Should().NotContain(Token);

        using var admin = Client(host, "demo");
        var created = await SendAsync(admin, HttpMethod.Post, ListUrl(DemoWorkspace), Registration(Token), NewKey());
        created.StatusCode.Should().Be(HttpStatusCode.Created, await created.Content.ReadAsStringAsync());
        var server = (await created.Content.ReadFromJsonAsync<IdDto>(JsonOptions))!;
        (await created.Content.ReadAsStringAsync()).Should().NotContain(Token);
        var hidden = await member.GetAsync($"{ListUrl(DemoWorkspace)}/{server.Id}");
        hidden.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await hidden.Content.ReadAsStringAsync()).Should().NotContain(Token);
    }

    [Fact]
    public async Task Another_tenant_does_not_receive_the_server_or_the_secret()
    {
        using var host = Host();
        using var admin = Client(host, "demo");
        var foreign = await SeedForeignWorkspaceAsync();
        var created = await SendAsync(admin, HttpMethod.Post, ListUrl(foreign), Registration(Token), NewKey());
        created.StatusCode.Should().Be(HttpStatusCode.Created, await created.Content.ReadAsStringAsync());
        var server = (await created.Content.ReadFromJsonAsync<IdDto>(JsonOptions))!;
        (await created.Content.ReadAsStringAsync()).Should().NotContain(Token);

        var hidden = await admin.GetAsync($"{ListUrl(DemoWorkspace)}/{server.Id}");
        hidden.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await hidden.Content.ReadAsStringAsync()).Should().NotContain(Token);

        await using var db = factory.CreateMigratorDbContext();
        var row = await db.McpServers.IgnoreQueryFilters().SingleAsync(x => x.Id == server.Id);
        row.TenantId.Should().Be(new TenantId(foreign));
        var auth = await db.McpAuthReferences.IgnoreQueryFilters().SingleAsync(x => x.ServerId == server.Id);
        auth.Secret.IsPresent.Should().BeTrue();
        Convert.ToBase64String(auth.Secret.Ciphertext!).Should().NotContain(Token);
    }

    private async Task<Guid> SeedForeignWorkspaceAsync()
    {
        await using var db = factory.CreateMigratorDbContext();
        var now = DateTimeOffset.UtcNow;
        var workspaceId = WorkspaceId.New();
        db.Workspaces.Add(new Workspace
        {
            Id = workspaceId,
            TenantId = new TenantId(workspaceId.Value),
            Name = "Foreign mcp",
            Slug = $"foreign-mcp-{workspaceId.Value:N}",
            AiEnabled = false,
            CreatedAt = now
        });
        db.WorkspaceMembers.Add(new WorkspaceMember
        {
            Id = Guid.NewGuid(),
            TenantId = new TenantId(workspaceId.Value),
            WorkspaceId = workspaceId,
            UserId = SeedData.DemoUserId,
            Role = Role.WorkspaceOwner,
            JoinedAt = now
        });
        await db.SaveChangesAsync();
        return workspaceId.Value;
    }

    private WebApplicationFactory<Program> Host() =>
        factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Features:Mcp:Enabled", "true");
            builder.ConfigureTestServices(services =>
            {
                services.AddSingleton<IConnectorAddressLookup>(new StaticLookup(System.Net.IPAddress.Parse("1.1.1.1")));
                services.AddSingleton<IMcpTransport>(new QuietMcp());
            });
        });

    private static HttpClient Client(WebApplicationFactory<Program> host, string user)
    {
        var client = host.CreateClient();
        client.DefaultRequestHeaders.Add("X-Dev-User", user);
        return client;
    }

    private static async Task<HttpResponseMessage> SendAsync(HttpClient client, HttpMethod method, string url, object body, string key)
    {
        var request = new HttpRequestMessage(method, url) { Content = JsonContent.Create(body) };
        request.Headers.Add("Idempotency-Key", key);
        return await client.SendAsync(request);
    }

    private static string ListUrl(Guid workspaceId) => $"/api/v1/admin/integrations/mcp/workspaces/{workspaceId}";

    private static string NewKey() => $"mcp-{Guid.NewGuid():N}";

    private static object Registration(string token) => new
    {
        name = "ERP",
        endpoint = Endpoint,
        transport = McpTransportKind.StreamableHttp,
        authKind = McpAuthKind.Oauth,
        token,
        audience = Endpoint,
        resource = Endpoint,
        allowlist = new[] { "mcp.example" }
    };

    private sealed record IdDto(Guid Id);

    private sealed class QuietMcp : IMcpTransport
    {
        public Task<McpHttpResult> SendAsync(McpHttpRequest request, CancellationToken cancellationToken) =>
            Task.FromResult(new McpHttpResult(200, "application/json", """{"jsonrpc":"2.0","id":1,"result":{}}""", null));
    }

    private sealed class StaticLookup(System.Net.IPAddress address) : IConnectorAddressLookup
    {
        public IReadOnlyList<System.Net.IPAddress> Lookup(string host) => [address];
    }
}
