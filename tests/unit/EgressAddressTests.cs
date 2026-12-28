using System.Net;
using System.Net.Sockets;
using System.Text;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using VibeChat.Administration;
using VibeChat.Infrastructure;
using VibeChat.Integrations;
using VibeChat.Messaging;

namespace VibeChat.UnitTests;

/// <summary>
/// Every door that takes a destination from a person or a tenant gives the same answer about an
/// address. One row per block of the IANA special-purpose registries, plus the one Azure keeps.
/// </summary>
public sealed class EgressAddressTests
{
    [Theory]
    [InlineData("0.0.0.0", "this host")]
    [InlineData("0.255.255.255", "this network")]
    [InlineData("10.0.0.1", "private")]
    [InlineData("100.64.0.1", "carrier-grade NAT")]
    [InlineData("127.0.0.2", "loopback")]
    [InlineData("127.255.255.254", "loopback")]
    [InlineData("168.63.129.16", "the platform services of Azure")]
    [InlineData("169.254.169.254", "cloud metadata")]
    [InlineData("172.16.5.5", "private")]
    [InlineData("172.31.255.255", "private")]
    [InlineData("192.0.0.1", "protocol assignments")]
    [InlineData("192.0.2.1", "documentation")]
    [InlineData("192.88.99.1", "retired 6to4 relay")]
    [InlineData("192.168.1.1", "private")]
    [InlineData("198.18.0.1", "benchmarking")]
    [InlineData("198.19.255.255", "benchmarking")]
    [InlineData("198.51.100.1", "documentation")]
    [InlineData("203.0.113.1", "documentation")]
    [InlineData("224.0.0.1", "multicast")]
    [InlineData("240.0.0.1", "reserved")]
    [InlineData("255.255.255.255", "broadcast")]
    [InlineData("::", "this host")]
    [InlineData("::7f00:1", "loopback, as an IPv4-compatible address")]
    [InlineData("::ffff:10.0.0.1", "private, as an IPv4-mapped address")]
    [InlineData("::ffff:0:10.0.0.1", "private, as an IPv4-translated address")]
    [InlineData("64:ff9b::10.0.0.1", "private, through NAT64")]
    [InlineData("64:ff9b::169.254.169.254", "cloud metadata, through NAT64")]
    [InlineData("64:ff9b:1::1", "NAT64 of the local network")]
    [InlineData("100::1", "discard only")]
    [InlineData("2001::1", "Teredo")]
    [InlineData("2001:2::1", "benchmarking")]
    [InlineData("2001:20::1", "ORCHID")]
    [InlineData("2001:db8::1", "documentation")]
    [InlineData("2002:a00:1::1", "private, through 6to4")]
    [InlineData("3fff::1", "documentation")]
    [InlineData("4000::1", "not assigned yet")]
    [InlineData("5f00::1", "segment routing")]
    [InlineData("fc00::1", "private")]
    [InlineData("fd12:3456:789a::1", "private")]
    [InlineData("fe80::1", "link-local")]
    [InlineData("fec0::1", "site-local, retired")]
    [InlineData("ff02::1", "multicast")]
    public async Task No_door_opens_to_an_address_that_is_not_public(string address, string what) =>
        (await DoorsOpenTo(address)).Should().BeEmpty("{0} is {1}", address, what);

    [Theory]
    [InlineData("127.0.0.1")]
    [InlineData("::1")]
    public async Task This_machine_is_only_for_the_plugin_lab(string address) =>
        (await DoorsOpenTo(address)).Should().Equal("plugin callback");

    [Theory]
    [InlineData("1.1.1.1")]
    [InlineData("8.8.8.8")]
    [InlineData("9.255.255.255")]
    [InlineData("11.0.0.0")]
    [InlineData("100.63.255.255")]
    [InlineData("100.128.0.0")]
    [InlineData("126.255.255.255")]
    [InlineData("128.0.0.0")]
    [InlineData("168.63.129.15")]
    [InlineData("168.63.129.17")]
    [InlineData("169.253.255.255")]
    [InlineData("169.255.0.0")]
    [InlineData("172.15.255.255")]
    [InlineData("172.32.0.0")]
    [InlineData("192.0.1.0")]
    [InlineData("192.0.3.0")]
    [InlineData("192.88.98.255")]
    [InlineData("192.88.100.0")]
    [InlineData("192.167.255.255")]
    [InlineData("192.169.0.0")]
    [InlineData("198.17.255.255")]
    [InlineData("198.20.0.0")]
    [InlineData("198.51.99.255")]
    [InlineData("198.51.101.0")]
    [InlineData("203.0.112.255")]
    [InlineData("203.0.114.0")]
    [InlineData("223.255.255.255")]
    [InlineData("::ffff:8.8.8.8")]
    [InlineData("64:ff9b::8.8.8.8")]
    [InlineData("2000::1")]
    [InlineData("2001:200::1")]
    [InlineData("2001:db7:ffff::1")]
    [InlineData("2001:db9::1")]
    [InlineData("2001:4860:4860::8888")]
    [InlineData("2003::1")]
    [InlineData("2606:4700:4700::1111")]
    [InlineData("3ffe:ffff::1")]
    [InlineData("3fff:1000::1")]
    public async Task Every_door_opens_to_a_public_address(string address) =>
        (await DoorsOpenTo(address)).Should().HaveCount(4);

    private static async Task<IReadOnlyList<string>> DoorsOpenTo(string address)
    {
        var ip = IPAddress.Parse(address);
        var host = ip.AddressFamily == AddressFamily.InterNetworkV6 ? $"[{address}]" : address;
        var preview = await new LinkPreviewFetcher(new Web(), NullLogger<LinkPreviewFetcher>.Instance)
            .FetchAsync($"http://{host}/", 1000, CancellationToken.None);
        // SIEM, MCP and bot sources ask the connector policy.
        var connector = ConnectorPolicies.Authorize(new Uri("https://api.example.com/"), [ip], [ip], ["api.example.com"]);

        return new (string Door, bool Open)[]
        {
            ("link preview", preview.Status == LinkPreviewStatus.Ready),
            ("connector", connector.Allowed),
            ("plugin callback", PluginManifestRules.TryAcceptCallbackUrl($"https://{host}/hook", out _, out _)),
            ("AI provider", OpenRouterBaseUrlPolicies.IsValid($"https://{host}/api"))
        }.Where(x => x.Open).Select(x => x.Door).ToArray();
    }

    private sealed class Web : HttpMessageHandler, IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(this, disposeHandler: false);

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("<title>A page</title>", Encoding.UTF8, "text/html")
            });
    }
}
