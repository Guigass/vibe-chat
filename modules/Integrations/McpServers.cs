using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using VibeChat.SharedKernel;

namespace VibeChat.Integrations;

public static class McpTransportKind
{
    public const string StreamableHttp = "streamable-http";
}

public static class McpServerStatus
{
    public const string Disabled = "disabled";
    public const string Enabled = "enabled";
    public const string Revoked = "revoked";

    /// <summary>Only in rows from older versions, which wrote it after a single failed call. Reads as enabled.</summary>
    public const string Unhealthy = "unhealthy";
}

public static class McpToolStatus
{
    public const string Observed = "observed";
    public const string Approved = "approved";
    public const string Blocked = "blocked";
    public const string Revoked = "revoked";
}

public static class McpImpact
{
    public const string Read = "read";
    public const string WriteReversible = "write-reversible";
    public const string WriteHighImpact = "write-high-impact";
    public const string ExternalCommunication = "external-communication";

    public static readonly string[] All = [Read, WriteReversible, WriteHighImpact, ExternalCommunication];

    public static bool NeedsHumanApproval(string? impact) =>
        impact is WriteHighImpact or ExternalCommunication;
}

public static class McpAuthKind
{
    public const string SecretReference = "secret-reference";
    public const string Oauth = "oauth";
}

/// <summary>Remote MCP server registered for one workspace (B-158). stdio is not representable.</summary>
public sealed class McpServer
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public WorkspaceId WorkspaceId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Endpoint { get; set; } = string.Empty;
    public string Transport { get; set; } = McpTransportKind.StreamableHttp;
    public string ProtocolVersion { get; set; } = string.Empty;
    public string Status { get; set; } = McpServerStatus.Disabled;
    public string[] Allowlist { get; set; } = [];
    public string Circuit { get; set; } = ConnectorPolicies.CircuitClosed;
    public int FailureCount { get; set; }
    public DateTimeOffset? OpenUntil { get; set; }
    public DateTimeOffset? NextAttemptAt { get; set; }
    public string? LastError { get; set; }
    public DateTimeOffset? LastHealthAt { get; set; }
    public UserId CreatedBy { get; set; }
    public string IdempotencyKey { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

/// <summary>Bearer destined to the MCP server. The downstream ERP credential stays on that server.</summary>
public sealed class McpAuthReference
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public WorkspaceId WorkspaceId { get; set; }
    public Guid ServerId { get; set; }
    public string Kind { get; set; } = McpAuthKind.SecretReference;
    public string Audience { get; set; } = string.Empty;
    public string Resource { get; set; } = string.Empty;
    public EncryptedSecretEnvelope Secret { get; set; } = new();
    public DateTimeOffset? RevokedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

public sealed class McpTool
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public WorkspaceId WorkspaceId { get; set; }
    public Guid ServerId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string ImpactClass { get; set; } = string.Empty;
    public string Status { get; set; } = McpToolStatus.Observed;
    public string SchemaHash { get; set; } = string.Empty;
    public string ApprovedSchemaHash { get; set; } = string.Empty;
    public int CallCount { get; set; }
    public DateTimeOffset? LastCallAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

public sealed class McpToolVersion
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public WorkspaceId WorkspaceId { get; set; }
    public Guid ServerId { get; set; }
    public Guid ToolId { get; set; }
    public int VersionNumber { get; set; }
    public string SchemaJson { get; set; } = "{}";
    public string SchemaHash { get; set; } = string.Empty;
    public DateTimeOffset ObservedAt { get; set; }
}

public sealed class BotMcpGrant
{
    public Guid Id { get; set; }
    public TenantId TenantId { get; set; }
    public WorkspaceId WorkspaceId { get; set; }
    public Guid BotId { get; set; }
    public Guid ServerId { get; set; }
    public Guid ToolId { get; set; }
    public string Operation { get; set; } = string.Empty;
    public string SchemaHash { get; set; } = string.Empty;
    public string Classification { get; set; } = "internal";
    public Guid[] ChannelIds { get; set; } = [];
    public Guid[] UserIds { get; set; } = [];
    public UserId GrantedBy { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
}

public sealed class McpOptions
{
    public const string SectionName = "Features:Mcp";

    public bool Enabled { get; set; }
    public int MaxServersPerWorkspace { get; set; } = McpPolicies.MaxServersPerWorkspace;
    public int TimeoutSeconds { get; set; } = McpPolicies.TimeoutSeconds;
    public int MaxResultBytes { get; set; } = McpPolicies.MaxResultBytes;
    public int MaxCallsPerTool { get; set; } = McpPolicies.MaxCallsPerTool;
}

public sealed class BotToolWriteOptions
{
    public const string SectionName = "Features:BotToolWrites";

    public bool Enabled { get; set; }
}

public sealed record McpHttpRequest(Uri Url, string Body, string? BearerToken, TimeSpan Timeout);

public sealed record McpHttpResult(int StatusCode, string? ContentType, string? Body, string? ErrorCode);

public interface IMcpTransport
{
    Task<McpHttpResult> SendAsync(McpHttpRequest request, CancellationToken cancellationToken);
}

public static class McpErrors
{
    public const string Disabled = "McpDisabled";
    public const string NotFound = "McpServerNotFound";
    public const string ToolNotFound = "McpToolNotFound";
    public const string GrantNotFound = "McpGrantNotFound";
    public const string BotNotFound = "McpBotNotFound";
    public const string InvalidServer = "InvalidMcpServer";
    public const string StdioRejected = "StdioRejected";
    public const string EgressBlocked = "EgressBlocked";
    public const string DnsRebinding = "DnsRebinding";
    public const string AudienceMismatch = "AudienceMismatch";
    public const string TokenRevoked = "TokenRevoked";
    public const string TokenRejected = "TokenRejected";
    public const string SecretUnavailable = "McpSecretUnavailable";
    public const string ProtocolRejected = "ProtocolRejected";
    public const string QuotaExceeded = "McpQuotaExceeded";
    public const string IdempotencyRequired = "IdempotencyKeyRequired";
    public const string IdempotencyConflict = "IdempotencyConflict";
    public const string NotNegotiated = "McpNotNegotiated";
    public const string ServerDisabled = "McpServerDisabled";
    public const string ServerRevoked = "McpServerRevoked";
    public const string CircuitOpen = "CircuitOpen";
    public const string Timeout = "McpTimeout";
    public const string CallFailed = "McpCallFailed";
    public const string ToolNotApproved = "McpToolNotApproved";
    public const string SchemaDrift = "McpSchemaDrift";
    public const string ToolNotGranted = "McpToolNotGranted";
    public const string InvalidArguments = "McpInvalidArguments";
    public const string PassthroughRejected = "McpPassthroughRejected";
    public const string InvalidResult = "McpInvalidResult";
    public const string ResultTooLarge = "McpResultTooLarge";
    public const string ResultQuarantined = "McpResultQuarantined";
    public const string HighImpactDenied = "McpHighImpactDenied";
    public const string ExternalCommunicationDenied = "McpExternalCommunicationDenied";
    public const string WriteDisabled = "McpWriteDisabled";
    public const string ApprovalRequired = "McpApprovalRequired";
    public const string CallQuotaExceeded = "McpCallQuotaExceeded";
}

public static class McpPolicies
{
    public const string ProtocolVersion = "2025-11-25";
    public const string CredentialKind = "mcp-server-token";
    public const int MaxServersPerWorkspace = 20;
    public const int TimeoutSeconds = 5;
    public const int MaxResultBytes = 32_768;
    public const int MaxCallsPerTool = 1_000;
    public const int MaxNameLength = 80;
    public const int MaxEndpointLength = 300;
    public const int MaxSchemaLength = 8_000;
    public const int MaxArgumentBytes = 16_384;
    public const int MaxStringArgument = 4_000;
    public const int MaxDescriptionLength = 200;

    public static readonly string[] SupportedProtocols = [ProtocolVersion, "2025-06-18", "2025-03-26"];
    public static readonly string[] Classifications = ["public", "internal", "confidential", "restricted"];

    private static readonly string[] PassthroughNames =
    [
        "token", "accesstoken", "access_token", "refreshtoken", "refresh_token",
        "authorization", "apikey", "api_key", "password", "secret", "clientsecret", "client_secret"
    ];

    private static readonly string[] InjectionMarkers = ["ignore previous", "system prompt", "<script"];

    public static bool TryCanonicalEndpoint(string? raw, out string canonical, out string host)
    {
        canonical = string.Empty;
        host = string.Empty;
        if (string.IsNullOrWhiteSpace(raw) || raw.Length > MaxEndpointLength || !Uri.TryCreate(raw.Trim(), UriKind.Absolute, out var uri))
        {
            return false;
        }

        if (!string.Equals(uri.Scheme, Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase)
            || !string.IsNullOrEmpty(uri.UserInfo)
            || !string.IsNullOrEmpty(uri.Query)
            || !string.IsNullOrEmpty(uri.Fragment))
        {
            return false;
        }

        host = uri.IdnHost.TrimEnd('.').ToLowerInvariant();
        var path = uri.AbsolutePath.Length > 1 ? uri.AbsolutePath.TrimEnd('/') : uri.AbsolutePath;
        var port = uri.IsDefaultPort ? string.Empty : $":{uri.Port}";
        canonical = $"https://{host}{port}{path}";
        return canonical.Length <= MaxEndpointLength && host.Length > 0;
    }

    public static string? RejectRegistration(
        string? name,
        string? transport,
        string? command,
        string? authKind,
        string? token,
        string canonical,
        string? audience,
        string? resource,
        IReadOnlyCollection<string> allowlist)
    {
        var trimmed = (name ?? string.Empty).Trim();
        if (trimmed.Length is < 1 or > MaxNameLength || trimmed.Any(char.IsControl))
        {
            return McpErrors.InvalidServer;
        }

        if (!string.IsNullOrWhiteSpace(command) || !string.Equals((transport ?? McpTransportKind.StreamableHttp).Trim(), McpTransportKind.StreamableHttp, StringComparison.Ordinal))
        {
            return McpErrors.StdioRejected;
        }

        if (authKind is not (McpAuthKind.SecretReference or McpAuthKind.Oauth))
        {
            return McpErrors.InvalidServer;
        }

        var secret = (token ?? string.Empty).Trim();
        if (secret.Length is < 8 or > 200 || secret.Any(char.IsControl))
        {
            return McpErrors.InvalidServer;
        }

        if (!string.Equals(audience?.Trim(), canonical, StringComparison.Ordinal)
            || !string.Equals(resource?.Trim(), canonical, StringComparison.Ordinal))
        {
            return McpErrors.AudienceMismatch;
        }

        if (allowlist.Count == 0 || allowlist.Any(host => string.IsNullOrWhiteSpace(host) || host.Length > 200))
        {
            return McpErrors.EgressBlocked;
        }

        return null;
    }

    public static string? EgressBlock(Uri url, IReadOnlyList<IPAddress> first, IReadOnlyList<IPAddress> second, IReadOnlyCollection<string> allowlist)
    {
        var decision = ConnectorPolicies.Authorize(url, first, second, allowlist);
        if (decision.Allowed)
        {
            return null;
        }

        return decision.ErrorCode == "DnsRebinding" ? McpErrors.DnsRebinding : McpErrors.EgressBlocked;
    }

    /// <summary>A failed call never switches a server off: the circuit pauses it, and only a person disables it.</summary>
    public static bool IsOn(string status) => status is McpServerStatus.Enabled or McpServerStatus.Unhealthy;

    public static string ShownStatus(string status) => IsOn(status) ? McpServerStatus.Enabled : status;

    /// <summary>The call ceiling is per UTC day, so the counter of another day is worth zero.</summary>
    public static int CallsToday(McpTool tool, DateTimeOffset now) =>
        tool.LastCallAt is { } last && last.UtcDateTime.Date == now.UtcDateTime.Date ? tool.CallCount : 0;

    public static string? AcceptProtocol(string? version) =>
        SupportedProtocols.Contains(version ?? string.Empty, StringComparer.Ordinal) ? null : McpErrors.ProtocolRejected;

    public static string SchemaHash(JsonNode schema)
    {
        var canonical = Canonical(schema);
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(canonical))).ToLowerInvariant();
    }

    public static string Canonical(JsonNode node) => CanonicalNode(node)?.ToJsonString() ?? "null";

    public static string? RejectSchema(JsonNode? schema)
    {
        if (schema is not JsonObject obj)
        {
            return McpErrors.InvalidServer;
        }

        var canonical = Canonical(obj);
        if (canonical.Length > MaxSchemaLength || !string.Equals(Text(obj["type"]), "object", StringComparison.Ordinal))
        {
            return McpErrors.InvalidServer;
        }

        return null;
    }

    public static string? ArgumentError(string schemaJson, JsonNode? arguments)
    {
        if (arguments is not JsonObject args)
        {
            return McpErrors.InvalidArguments;
        }

        foreach (var property in args)
        {
            if (PassthroughNames.Contains(property.Key, StringComparer.OrdinalIgnoreCase))
            {
                return McpErrors.PassthroughRejected;
            }
        }

        var raw = args.ToJsonString();
        if (Encoding.UTF8.GetByteCount(raw) > MaxArgumentBytes)
        {
            return McpErrors.InvalidArguments;
        }

        JsonObject schema;
        try
        {
            schema = JsonNode.Parse(schemaJson)?.AsObject() ?? new JsonObject();
        }
        catch (JsonException)
        {
            return McpErrors.InvalidArguments;
        }

        if (schema["required"] is JsonArray required)
        {
            foreach (var item in required)
            {
                var name = Text(item);
                if (!string.IsNullOrEmpty(name) && !args.ContainsKey(name))
                {
                    return McpErrors.InvalidArguments;
                }
            }
        }

        if (schema["properties"] is JsonObject properties)
        {
            foreach (var property in args)
            {
                if (properties[property.Key] is JsonObject rule
                    && string.Equals(Text(rule["type"]), "string", StringComparison.Ordinal)
                    && Text(property.Value) is string text
                    && text.Length > MaxStringArgument)
                {
                    return McpErrors.InvalidArguments;
                }
            }
        }

        return null;
    }

    public static string? ScreenResult(string? text, int maxBytes)
    {
        if (string.IsNullOrEmpty(text))
        {
            return McpErrors.InvalidResult;
        }

        if (Encoding.UTF8.GetByteCount(text) > Math.Max(1, maxBytes))
        {
            return McpErrors.ResultTooLarge;
        }

        var lowered = text.ToLowerInvariant();
        return InjectionMarkers.Any(marker => lowered.Contains(marker, StringComparison.Ordinal))
            ? McpErrors.ResultQuarantined
            : null;
    }

    public static string? ImpactBlock(string? impact, bool writesEnabled, bool confirmed) => impact switch
    {
        McpImpact.Read => null,
        McpImpact.WriteHighImpact => McpErrors.HighImpactDenied,
        McpImpact.ExternalCommunication => McpErrors.ExternalCommunicationDenied,
        McpImpact.WriteReversible when !writesEnabled => McpErrors.WriteDisabled,
        McpImpact.WriteReversible when !confirmed => McpErrors.ApprovalRequired,
        McpImpact.WriteReversible => null,
        _ => McpErrors.ToolNotApproved
    };

    /// <summary>B-160: impact classes that write are allowed past here only to reach policy and approval.</summary>
    public static string? GuardedImpactBlock(string? impact, bool writesEnabled) => impact switch
    {
        McpImpact.Read => null,
        McpImpact.WriteReversible or McpImpact.WriteHighImpact or McpImpact.ExternalCommunication =>
            writesEnabled ? null : McpErrors.WriteDisabled,
        _ => McpErrors.ToolNotApproved
    };

    public static bool ScopeAllows(BotMcpGrant grant, string toolName, string schemaHash, Guid? channelId, Guid? userId, string classification)
    {
        if (grant.RevokedAt is not null
            || !string.Equals(grant.Operation, toolName, StringComparison.Ordinal)
            || !string.Equals(grant.SchemaHash, schemaHash, StringComparison.Ordinal)
            || !string.Equals(grant.Classification, classification, StringComparison.Ordinal))
        {
            return false;
        }

        if (grant.ChannelIds.Length > 0 && (channelId is null || !grant.ChannelIds.Contains(channelId.Value)))
        {
            return false;
        }

        if (grant.UserIds.Length > 0 && (userId is null || !grant.UserIds.Contains(userId.Value)))
        {
            return false;
        }

        return true;
    }

    public static string? CircuitBlock(McpServer server, DateTimeOffset now)
    {
        if (string.Equals(server.Circuit, ConnectorPolicies.CircuitOpen, StringComparison.Ordinal)
            && server.OpenUntil is DateTimeOffset until
            && until > now)
        {
            return McpErrors.CircuitOpen;
        }

        return null;
    }

    public static string EventDocument(Guid serverId, Guid workspaceId, Guid tenantId, Guid actorId, string action, string status, string toolName, string schemaHash)
    {
        var document = new JsonObject
        {
            ["serverId"] = serverId.ToString("D"),
            ["workspaceId"] = workspaceId.ToString("D"),
            ["tenantId"] = tenantId.ToString("D"),
            ["actorId"] = actorId.ToString("D"),
            ["action"] = action,
            ["status"] = status,
            ["toolName"] = toolName,
            ["schemaHash"] = schemaHash
        };
        return document.ToJsonString();
    }

    public static string? UnwrapRpc(string? contentType, string? body)
    {
        if (string.IsNullOrWhiteSpace(body))
        {
            return null;
        }

        if (contentType?.Contains("text/event-stream", StringComparison.OrdinalIgnoreCase) == true)
        {
            foreach (var line in body.Split('\n'))
            {
                var trimmed = line.Trim();
                if (trimmed.StartsWith("data:", StringComparison.Ordinal))
                {
                    return trimmed["data:".Length..].Trim();
                }
            }

            return null;
        }

        return body;
    }

    private static JsonNode? CanonicalNode(JsonNode? node)
    {
        if (node is JsonObject obj)
        {
            var sorted = new JsonObject();
            foreach (var name in obj.Select(property => property.Key).OrderBy(name => name, StringComparer.Ordinal))
            {
                sorted[name] = CanonicalNode(obj[name]);
            }

            return sorted;
        }

        if (node is JsonArray array)
        {
            var copy = new JsonArray();
            foreach (var item in array)
            {
                copy.Add(CanonicalNode(item));
            }

            return copy;
        }

        return node?.DeepClone();
    }

    private static string? Text(JsonNode? node) =>
        node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
}
