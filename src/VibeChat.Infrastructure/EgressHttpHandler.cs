using System.Net;
using System.Net.Security;
using System.Net.Sockets;
using System.Security.Cryptography.X509Certificates;
using VibeChat.BuildingBlocks;

namespace VibeChat.Infrastructure;

/// <summary>
/// Handler for requests whose destination a person or a tenant chose. The policies look the name up
/// before the request; this looks at the address the socket is about to use, so a name that changes
/// its answer in between gains nothing. One handler serves every tenant, so it keeps no cookies.
/// </summary>
public static class EgressHttpHandler
{
    /// <param name="trusted">Connections that may go to an address that is not public. None by default.</param>
    public static SocketsHttpHandler Create(Func<SocketsHttpConnectionContext, bool>? trusted = null) => new()
    {
        AllowAutoRedirect = false,
        UseCookies = false,
        ConnectCallback = (context, cancellationToken) =>
            ConnectAsync(context.DnsEndPoint, trusted?.Invoke(context) is true, cancellationToken),
        SslOptions = new SslClientAuthenticationOptions
        {
            // A certificate says where its issuer and its revocation list are published. The runtime
            // would fetch them with a client of its own, which skips the callback above.
            CertificateChainPolicy = new X509ChainPolicy
            {
                DisableCertificateDownloads = true,
                RevocationMode = X509RevocationMode.NoCheck
            }
        }
    };

    /// <summary>
    /// The handler opening its own tunnel to the proxy the operator set (HTTPS_PROXY), which is often
    /// a private address. From there on it is the proxy that looks the destination up.
    /// </summary>
    public static bool IsOperatorProxy(SocketsHttpConnectionContext context) =>
        context.InitialRequestMessage.Method == HttpMethod.Connect;

    private static async ValueTask<Stream> ConnectAsync(DnsEndPoint endpoint, bool trusted, CancellationToken cancellationToken)
    {
        IPAddress[] addresses = IPAddress.TryParse(endpoint.Host, out var literal)
            ? [literal]
            : await Dns.GetHostAddressesAsync(endpoint.Host, cancellationToken);
        SocketException? failure = null;
        foreach (var address in addresses)
        {
            if (!trusted && !EgressAddress.IsPublic(address))
            {
                continue;
            }

            var socket = new Socket(address.AddressFamily, SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
            try
            {
                await socket.ConnectAsync(new IPEndPoint(address, endpoint.Port), cancellationToken);
                return new NetworkStream(socket, ownsSocket: true);
            }
            catch (SocketException error)
            {
                socket.Dispose();
                failure = error;
            }
            catch
            {
                socket.Dispose();
                throw;
            }
        }

        throw new HttpRequestException($"No public address answered for host '{endpoint.Host}'.", failure);
    }
}
