using System.Net;
using System.Net.Security;
using System.Net.Sockets;
using System.Security.Authentication;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using FluentAssertions;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using VibeChat.Infrastructure;
using VibeChat.Infrastructure.Ai;
using VibeChat.Infrastructure.Compliance;

namespace VibeChat.UnitTests;

/// <summary>
/// The policies said yes to a name and, by the time of the connection, it points at this machine.
/// </summary>
public sealed class EgressHttpHandlerTests
{
    [Theory]
    [InlineData(LinkPreviewFetcher.HttpClientName, "localhost", "127.0.0.1")]
    [InlineData(HttpConnectorTransport.HttpClientName, "localhost", "127.0.0.1")]
    [InlineData(HttpMcpTransport.HttpClientName, "localhost", "127.0.0.1")]
    [InlineData(SiemExportService.HttpClientName, "localhost", "127.0.0.1")]
    // localhost is the plugin lab, so here the destination is another loopback address.
    [InlineData(PluginCallbackDispatcher.HttpClientName, "127.0.0.2", "127.0.0.2")]
    public async Task Client_never_connects_to_an_address_that_is_not_public(string client, string host, string address)
    {
        using var machine = new Machine(address);
        await using var app = App();
        using var http = app.GetRequiredService<IHttpClientFactory>().CreateClient(client);

        var call = () => http.GetAsync($"http://{host}:{machine.Port}/");

        await call.Should().ThrowAsync<HttpRequestException>();
        machine.Heard.Should().BeEmpty();
    }

    [Fact]
    public async Task Bot_source_never_connects_to_an_address_that_is_not_public()
    {
        using var machine = new Machine("127.0.0.1");

        var call = () => new HttpBotKnowledgeDirectory().GetAsync(
            new Uri($"http://localhost:{machine.Port}/"), 1024, TimeSpan.FromSeconds(5), CancellationToken.None);

        await call.Should().ThrowAsync<HttpRequestException>();
        machine.Heard.Should().BeEmpty();
    }

    [Fact]
    public async Task Plugin_lab_still_reaches_localhost()
    {
        using var machine = new Machine("127.0.0.1");
        await using var app = App();
        using var http = app.GetRequiredService<IHttpClientFactory>().CreateClient(PluginCallbackDispatcher.HttpClientName);

        using var response = await http.GetAsync($"http://localhost:{machine.Port}/");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    /// <summary>The proxy resolves the destination, and any member picks where a link preview goes.</summary>
    [Theory]
    [InlineData(HttpConnectorTransport.HttpClientName, true)]
    [InlineData(HttpMcpTransport.HttpClientName, true)]
    [InlineData(SiemExportService.HttpClientName, true)]
    [InlineData(PluginCallbackDispatcher.HttpClientName, true)]
    [InlineData(LinkPreviewFetcher.HttpClientName, false)]
    public async Task Private_proxy_of_the_operator_serves_every_client_but_the_link_preview(string client, bool serves)
    {
        using var proxy = new Machine("127.0.0.2");
        await using var app = App();
        using var handler = app.GetRequiredService<IHttpMessageHandlerFactory>().CreateHandler(client);
        var last = handler;
        while (last is DelegatingHandler { InnerHandler: { } inner })
        {
            last = inner;
        }

        last.Should().BeOfType<SocketsHttpHandler>().Which.Proxy = new ProxyFor("api.example.com", proxy);
        using var http = new HttpClient(handler);

        var call = () => http.GetAsync("https://api.example.com/");

        await call.Should().ThrowAsync<HttpRequestException>();
        proxy.Heard.Should().HaveCount(serves ? 1 : 0).And.OnlyContain(x => x.StartsWith("CONNECT api.example.com:443 "));
    }

    [Fact]
    public async Task Private_proxy_of_the_operator_serves_the_bot_sources()
    {
        using var proxy = new Machine("127.0.0.2");
        var environment = HttpClient.DefaultProxy;
        HttpClient.DefaultProxy = new ProxyFor("docs.example.com", proxy);
        try
        {
            var call = () => new HttpBotKnowledgeDirectory().GetAsync(
                new Uri("https://docs.example.com/"), 1024, TimeSpan.FromSeconds(5), CancellationToken.None);

            await call.Should().ThrowAsync<HttpRequestException>();
        }
        finally
        {
            HttpClient.DefaultProxy = environment;
        }

        proxy.Heard.Should().ContainSingle().Which.Should().StartWith("CONNECT docs.example.com:443 ");
    }

    /// <summary>The same handler serves every tenant for minutes.</summary>
    [Fact]
    public async Task Cookie_of_one_answer_stays_out_of_the_next_request()
    {
        using var site = new Machine("127.0.0.1");
        using var http = new HttpClient(EgressHttpHandler.Create(_ => true));

        using var first = await http.GetAsync($"http://127.0.0.1:{site.Port}/sign-in");
        using var second = await http.GetAsync($"http://127.0.0.1:{site.Port}/account");

        first.Headers.Should().ContainKey("Set-Cookie");
        site.Heard.Should().HaveCount(2).And.NotContain(x => x.Contains("Cookie", StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>A certificate may say where its issuer is published: one more address that the site chose.</summary>
    [Fact]
    public async Task Issuer_that_a_site_left_out_is_not_fetched()
    {
        using var publisher = new Machine("127.0.0.1");
        var (certificate, _) = Certify($"http://127.0.0.1:{publisher.Port}/issuer.cer", sendsIssuer: false);
        using var site = new Machine("127.0.0.1", certificate);
        using var http = new HttpClient(EgressHttpHandler.Create(_ => true));

        var call = () => http.GetAsync($"https://localhost:{site.Port}/");

        await call.Should().ThrowAsync<HttpRequestException>();
        publisher.Heard.Should().BeEmpty();
    }

    [Fact]
    public async Task Site_that_sends_its_issuer_opens()
    {
        var (certificate, root) = Certify("http://127.0.0.1:9/issuer.cer", sendsIssuer: true);
        using var site = new Machine("127.0.0.1", certificate);
        using var handler = EgressHttpHandler.Create(_ => true);
        var policy = handler.SslOptions.CertificateChainPolicy!;
        policy.TrustMode = X509ChainTrustMode.CustomRootTrust;
        policy.CustomTrustStore.Add(root);
        using var http = new HttpClient(handler);

        using var response = await http.GetAsync($"https://localhost:{site.Port}/");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    /// <summary>A certificate for localhost, from an issuer under a root of its own.</summary>
    private static (SslStreamCertificateContext Site, X509Certificate2 Root) Certify(string issuerUrl, bool sendsIssuer)
    {
        var from = DateTimeOffset.UtcNow.AddHours(-1);
        var to = from.AddDays(1);
        using var rootKey = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        using var issuerKey = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        using var siteKey = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var root = Authority("Root", rootKey).CreateSelfSigned(from, to);
        var issuer = Authority("Issuer", issuerKey).Create(root, from, to, [1]).CopyWithPrivateKey(issuerKey);

        var request = new CertificateRequest("CN=localhost", siteKey, HashAlgorithmName.SHA256);
        var names = new SubjectAlternativeNameBuilder();
        names.AddDnsName("localhost");
        request.CertificateExtensions.Add(names.Build());
        request.CertificateExtensions.Add(new X509AuthorityInformationAccessExtension(null, [issuerUrl]));
        var site = request.Create(issuer, from, to, [2]).CopyWithPrivateKey(siteKey);
        return (SslStreamCertificateContext.Create(site, sendsIssuer ? [issuer, root] : null, offline: true), root);
    }

    private static CertificateRequest Authority(string name, ECDsa key)
    {
        var request = new CertificateRequest($"CN={name}", key, HashAlgorithmName.SHA256);
        request.CertificateExtensions.Add(new X509BasicConstraintsExtension(true, false, 0, true));
        return request;
    }

    private static ServiceProvider App()
    {
        var services = new ServiceCollection();
        services.AddLogging().AddVibeChatInfrastructure(new ConfigurationBuilder().Build());
        return services.BuildServiceProvider();
    }

    /// <summary>A proxy for one name only: the default one is of the whole process.</summary>
    private sealed class ProxyFor(string host, Machine proxy) : IWebProxy
    {
        public ICredentials? Credentials { get; set; }

        public Uri GetProxy(Uri destination) => new($"http://127.0.0.2:{proxy.Port}");

        public bool IsBypassed(Uri destination) => destination.Host != host;
    }

    /// <summary>A service that only this machine should reach. It answers 200 with a cookie, and opens no tunnel.</summary>
    private sealed class Machine : IDisposable
    {
        private readonly TcpListener _listener;
        private readonly SslStreamCertificateContext? _certificate;
        private readonly List<string> _heard = [];

        public Machine(string address, SslStreamCertificateContext? certificate = null)
        {
            _certificate = certificate;
            _listener = new TcpListener(IPAddress.Parse(address), 0);
            _listener.Start();
            _ = ServeAsync();
        }

        public int Port => ((IPEndPoint)_listener.LocalEndpoint).Port;

        public IReadOnlyList<string> Heard
        {
            get
            {
                lock (_heard)
                {
                    return [.. _heard];
                }
            }
        }

        public void Dispose() => _listener.Dispose();

        private async Task ServeAsync()
        {
            try
            {
                while (true)
                {
                    using var visitor = await _listener.AcceptTcpClientAsync();
                    await using var stream = await OpenAsync(visitor);
                    using var reader = new StreamReader(stream, Encoding.ASCII);
                    var head = new StringBuilder();
                    while (await reader.ReadLineAsync() is { Length: > 0 } line)
                    {
                        head.AppendLine(line);
                    }

                    var request = head.ToString();
                    lock (_heard)
                    {
                        _heard.Add(request);
                    }

                    var status = request.StartsWith("CONNECT", StringComparison.Ordinal) ? "502 Bad Gateway" : "200 OK";
                    await stream.WriteAsync(Encoding.ASCII.GetBytes(
                        $"HTTP/1.1 {status}\r\nSet-Cookie: who=first\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"));
                }
            }
            catch (Exception error) when (error is SocketException or ObjectDisposedException or IOException or AuthenticationException)
            {
                // The test is over, or the visitor refused the certificate.
            }
        }

        private async Task<Stream> OpenAsync(TcpClient visitor)
        {
            if (_certificate is null)
            {
                return visitor.GetStream();
            }

            var tls = new SslStream(visitor.GetStream());
            await tls.AuthenticateAsServerAsync(new SslServerAuthenticationOptions { ServerCertificateContext = _certificate });
            return tls;
        }
    }
}
