using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using VibeChat.AI;
using VibeChat.Audit;
using VibeChat.BuildingBlocks;
using VibeChat.Integrations;
using VibeChat.SharedKernel;
using VibeChat.Tenancy;

namespace VibeChat.Infrastructure;

public sealed record McpCommandResult(int Status, string? Error, object? Body);

public sealed record McpRegistration(
    string? Name,
    string? Endpoint,
    string? Transport,
    string? Command,
    string? AuthKind,
    string? Token,
    string? Audience,
    string? Resource,
    string[]? Allowlist);

public sealed record McpCallRequest(
    Guid BotId,
    Guid ServerId,
    string? ToolName,
    JsonObject? Arguments,
    Guid? ChannelId,
    Guid? UserId,
    string? Classification,
    bool Confirmed,
    Guid? ApprovalId = null,
    Guid? RunId = null);

public sealed class McpServerService(
    VibeChatDbContext db,
    ITenantContext tenant,
    IAuditWriter audit,
    IOutboxWriter outbox,
    IIdempotencyStore idempotency,
    IClock clock,
    IOptions<McpOptions> options,
    IOptions<BotToolWriteOptions> writes,
    RuntimeSecretProtector secrets,
    IConnectorAddressLookup lookup,
    IMcpTransport transport,
    ILogger<McpServerService> logger,
    VibeChat.Infrastructure.Ai.BotGuardrailService guardrails)
{
    public async Task<McpCommandResult> ListAsync(Workspace workspace, CancellationToken ct)
    {
        await PrepareAsync(workspace, ct);
        var rows = await db.McpServers.AsNoTracking()
            .Where(x => x.WorkspaceId == workspace.Id)
            .OrderBy(x => x.CreatedAt)
            .ToListAsync(ct);
        return Ok(rows.Select(Summary).ToArray());
    }

    public async Task<McpCommandResult> GetAsync(Workspace workspace, Guid serverId, CancellationToken ct)
    {
        await PrepareAsync(workspace, ct);
        var server = await FindAsync(workspace.Id, serverId, ct);
        return server is null ? Fail(404, McpErrors.NotFound) : Ok(await DetailAsync(server, ct));
    }

    public Task<McpCommandResult> CreateAsync(Workspace workspace, UserId actor, McpRegistration input, string key, string hash, CancellationToken ct) =>
        MutateAsync(workspace, key, hash, async () =>
        {
            if (!McpPolicies.TryCanonicalEndpoint(input.Endpoint, out var canonical, out var host))
            {
                return Fail(400, McpErrors.InvalidServer);
            }

            var allowlist = (input.Allowlist ?? []).Select(item => item.Trim().TrimEnd('.').ToLowerInvariant()).Distinct().ToArray();
            var error = McpPolicies.RejectRegistration(input.Name, input.Transport, input.Command, input.AuthKind, input.Token, canonical, input.Audience, input.Resource, allowlist);
            if (error is not null)
            {
                return Fail(400, error);
            }

            if (!allowlist.Contains(host, StringComparer.OrdinalIgnoreCase))
            {
                return Fail(400, McpErrors.EgressBlocked);
            }

            if (await db.McpServers.CountAsync(x => x.WorkspaceId == workspace.Id && x.Status != McpServerStatus.Revoked, ct) >= Math.Max(1, options.Value.MaxServersPerWorkspace))
            {
                return Fail(409, McpErrors.QuotaExceeded);
            }

            if (!secrets.IsEncryptionAvailable)
            {
                return Fail(503, McpErrors.SecretUnavailable);
            }

            var egress = McpPolicies.EgressBlock(new Uri(canonical), lookup.Lookup(host), lookup.Lookup(host), allowlist);
            if (egress is not null)
            {
                return Fail(400, egress);
            }

            var now = clock.UtcNow;
            var server = new McpServer
            {
                Id = Guid.NewGuid(),
                TenantId = workspace.TenantId,
                WorkspaceId = workspace.Id,
                Name = input.Name!.Trim(),
                Endpoint = canonical,
                Transport = McpTransportKind.StreamableHttp,
                Status = McpServerStatus.Disabled,
                Allowlist = allowlist,
                CreatedBy = actor,
                IdempotencyKey = key,
                CreatedAt = now,
                UpdatedAt = now
            };
            var auth = new McpAuthReference
            {
                Id = Guid.NewGuid(),
                TenantId = workspace.TenantId,
                WorkspaceId = workspace.Id,
                ServerId = server.Id,
                Kind = input.AuthKind!,
                Audience = canonical,
                Resource = canonical,
                UpdatedAt = now
            };
            auth.Secret = secrets.Protect(input.Token!.Trim(), McpPolicies.CredentialKind, workspace.TenantId, workspace.Id, auth.Id.ToString("N"), now);
            db.McpServers.Add(server);
            db.McpAuthReferences.Add(auth);
            Touch(server, actor, AuditActions.McpRegister, McpServerStatus.Disabled, string.Empty, string.Empty, now);
            await db.SaveChangesAsync(ct);
            logger.LogInformation("MCP server {ServerId} registered", server.Id);
            return Ok(201, await DetailAsync(server, ct));
        }, ct);

    public Task<McpCommandResult> DiscoverAsync(Workspace workspace, UserId actor, Guid serverId, string key, string hash, CancellationToken ct) =>
        MutateAsync(workspace, key, hash, async () =>
        {
            var server = await FindTrackedAsync(workspace.Id, serverId, ct);
            if (server is null)
            {
                return Fail(404, McpErrors.NotFound);
            }

            if (server.Status == McpServerStatus.Revoked)
            {
                return Fail(409, McpErrors.ServerRevoked);
            }

            var (protocol, rpcError) = await InitializeAsync(server, ct);
            if (rpcError is not null)
            {
                return await FailRemoteAsync(server, actor, rpcError, ct);
            }

            var list = await RpcAsync(server, "tools/list", new JsonObject(), ct);
            if (list.Error is not null || list.Result?["tools"] is not JsonArray tools)
            {
                return await FailRemoteAsync(server, actor, list.Error ?? McpErrors.CallFailed, ct);
            }

            var now = clock.UtcNow;
            server.ProtocolVersion = protocol!;
            server.LastHealthAt = now;
            server.LastError = null;
            ApplyCircuit(server, ConnectorPolicies.RecordSuccess(), now);
            foreach (var node in tools)
            {
                if (node is not JsonObject tool)
                {
                    continue;
                }

                var name = tool["name"] is JsonValue value && value.TryGetValue<string>(out var text) ? text.Trim() : string.Empty;
                if (name.Length is < 1 or > McpPolicies.MaxNameLength || tool["inputSchema"] is not JsonObject schema)
                {
                    continue;
                }

                if (McpPolicies.RejectSchema(schema) is not null)
                {
                    continue;
                }

                var schemaHash = McpPolicies.SchemaHash(schema);
                var canonical = McpPolicies.Canonical(schema);
                var description = tool["description"] is JsonValue described && described.TryGetValue<string>(out var raw)
                    ? raw.Trim()
                    : string.Empty;
                if (description.Length > McpPolicies.MaxDescriptionLength)
                {
                    description = description[..McpPolicies.MaxDescriptionLength];
                }

                var row = await db.McpTools.FirstOrDefaultAsync(x => x.ServerId == server.Id && x.Name == name, ct);
                if (row is null)
                {
                    row = new McpTool
                    {
                        Id = Guid.NewGuid(),
                        TenantId = server.TenantId,
                        WorkspaceId = server.WorkspaceId,
                        ServerId = server.Id,
                        Name = name,
                        Status = McpToolStatus.Observed
                    };
                    db.McpTools.Add(row);
                }

                row.Description = description;
                row.UpdatedAt = now;
                if (!string.Equals(row.SchemaHash, schemaHash, StringComparison.Ordinal))
                {
                    if (row.Status == McpToolStatus.Approved)
                    {
                        row.Status = McpToolStatus.Blocked;
                    }

                    row.SchemaHash = schemaHash;
                }

                var known = await db.McpToolVersions.AnyAsync(x => x.ToolId == row.Id && x.SchemaHash == schemaHash, ct);
                if (!known)
                {
                    var version = await db.McpToolVersions.CountAsync(x => x.ToolId == row.Id, ct) + 1;
                    db.McpToolVersions.Add(new McpToolVersion
                    {
                        Id = Guid.NewGuid(),
                        TenantId = server.TenantId,
                        WorkspaceId = server.WorkspaceId,
                        ServerId = server.Id,
                        ToolId = row.Id,
                        VersionNumber = version,
                        SchemaJson = canonical,
                        SchemaHash = schemaHash,
                        ObservedAt = now
                    });
                }
            }

            server.UpdatedAt = now;
            Touch(server, actor, AuditActions.McpDiscover, server.Status, string.Empty, string.Empty, now);
            await db.SaveChangesAsync(ct);
            return Ok(await DetailAsync(server, ct));
        }, ct);

    public Task<McpCommandResult> SetEnabledAsync(Workspace workspace, UserId actor, Guid serverId, bool enabled, string key, string hash, CancellationToken ct) =>
        MutateAsync(workspace, key, hash, async () =>
        {
            var server = await FindTrackedAsync(workspace.Id, serverId, ct);
            if (server is null)
            {
                return Fail(404, McpErrors.NotFound);
            }

            if (server.Status == McpServerStatus.Revoked)
            {
                return Fail(409, McpErrors.ServerRevoked);
            }

            if (enabled && string.IsNullOrEmpty(server.ProtocolVersion))
            {
                return Fail(409, McpErrors.NotNegotiated);
            }

            var now = clock.UtcNow;
            server.Status = enabled ? McpServerStatus.Enabled : McpServerStatus.Disabled;
            server.UpdatedAt = now;
            Touch(server, actor, enabled ? AuditActions.McpEnable : AuditActions.McpDisable, server.Status, string.Empty, string.Empty, now);
            await db.SaveChangesAsync(ct);
            return Ok(await DetailAsync(server, ct));
        }, ct);

    public Task<McpCommandResult> RotateAsync(Workspace workspace, UserId actor, Guid serverId, McpRegistration input, string key, string hash, CancellationToken ct) =>
        MutateAsync(workspace, key, hash, async () =>
        {
            var server = await FindTrackedAsync(workspace.Id, serverId, ct);
            var auth = server is null ? null : await db.McpAuthReferences.FirstOrDefaultAsync(x => x.ServerId == server.Id && x.RevokedAt == null, ct);
            if (server is null || auth is null)
            {
                return Fail(404, McpErrors.NotFound);
            }

            var error = McpPolicies.RejectRegistration(server.Name, McpTransportKind.StreamableHttp, input.Command, input.AuthKind ?? auth.Kind, input.Token, server.Endpoint, input.Audience, input.Resource, server.Allowlist);
            if (error is not null)
            {
                return Fail(400, error);
            }

            if (!secrets.IsEncryptionAvailable)
            {
                return Fail(503, McpErrors.SecretUnavailable);
            }

            var now = clock.UtcNow;
            auth.Kind = input.AuthKind ?? auth.Kind;
            auth.Audience = server.Endpoint;
            auth.Resource = server.Endpoint;
            auth.Secret = secrets.Protect(input.Token!.Trim(), McpPolicies.CredentialKind, server.TenantId, server.WorkspaceId, auth.Id.ToString("N"), now);
            auth.UpdatedAt = now;
            server.UpdatedAt = now;
            Touch(server, actor, AuditActions.McpRotate, server.Status, string.Empty, string.Empty, now);
            await db.SaveChangesAsync(ct);
            return Ok(await DetailAsync(server, ct));
        }, ct);

    public Task<McpCommandResult> RevokeAsync(Workspace workspace, UserId actor, Guid serverId, string key, string hash, CancellationToken ct) =>
        MutateAsync(workspace, key, hash, async () =>
        {
            var server = await FindTrackedAsync(workspace.Id, serverId, ct);
            if (server is null)
            {
                return Fail(404, McpErrors.NotFound);
            }

            var now = clock.UtcNow;
            server.Status = McpServerStatus.Revoked;
            server.UpdatedAt = now;
            var auths = await db.McpAuthReferences.Where(x => x.ServerId == server.Id).ToListAsync(ct);
            foreach (var auth in auths)
            {
                auth.Secret.Clear();
                auth.RevokedAt = now;
                auth.UpdatedAt = now;
            }

            var grants = await db.BotMcpGrants.Where(x => x.ServerId == server.Id && x.RevokedAt == null).ToListAsync(ct);
            foreach (var grant in grants)
            {
                grant.RevokedAt = now;
            }

            Touch(server, actor, AuditActions.McpRevoke, server.Status, string.Empty, string.Empty, now);
            await db.SaveChangesAsync(ct);
            return Ok(await DetailAsync(server, ct));
        }, ct);

    public Task<McpCommandResult> ApproveAsync(Workspace workspace, UserId actor, Guid serverId, Guid toolId, string? impact, string key, string hash, CancellationToken ct) =>
        MutateAsync(workspace, key, hash, async () =>
        {
            var server = await FindTrackedAsync(workspace.Id, serverId, ct);
            var tool = server is null ? null : await db.McpTools.FirstOrDefaultAsync(x => x.Id == toolId && x.ServerId == server.Id, ct);
            if (server is null || tool is null)
            {
                return Fail(404, tool is null && server is not null ? McpErrors.ToolNotFound : McpErrors.NotFound);
            }

            if (!McpImpact.All.Contains(impact ?? string.Empty, StringComparer.Ordinal) || string.IsNullOrEmpty(tool.SchemaHash))
            {
                return Fail(400, McpErrors.InvalidServer);
            }

            var now = clock.UtcNow;
            tool.ImpactClass = impact!;
            tool.ApprovedSchemaHash = tool.SchemaHash;
            tool.Status = McpToolStatus.Approved;
            tool.UpdatedAt = now;
            Touch(server, actor, AuditActions.McpApprove, tool.Status, tool.Name, tool.SchemaHash, now);
            await db.SaveChangesAsync(ct);
            return Ok(await DetailAsync(server, ct));
        }, ct);

    public Task<McpCommandResult> GrantAsync(Workspace workspace, UserId actor, Guid serverId, Guid toolId, Guid botId, string? classification, Guid[]? channelIds, Guid[]? userIds, string key, string hash, CancellationToken ct) =>
        MutateAsync(workspace, key, hash, async () =>
        {
            var server = await FindTrackedAsync(workspace.Id, serverId, ct);
            var tool = server is null ? null : await db.McpTools.AsNoTracking().FirstOrDefaultAsync(x => x.Id == toolId && x.ServerId == server.Id, ct);
            if (server is null || tool is null)
            {
                return Fail(404, McpErrors.NotFound);
            }

            if (tool.Status != McpToolStatus.Approved || !string.Equals(tool.SchemaHash, tool.ApprovedSchemaHash, StringComparison.Ordinal))
            {
                return Fail(409, McpErrors.ToolNotApproved);
            }

            if (!McpPolicies.Classifications.Contains(classification ?? string.Empty, StringComparer.Ordinal))
            {
                return Fail(400, McpErrors.InvalidServer);
            }

            var bot = await db.AiBotDefinitions.FirstOrDefaultAsync(x => x.Id == botId && x.WorkspaceId == workspace.Id, ct);
            if (bot is null)
            {
                return Fail(404, McpErrors.BotNotFound);
            }

            var now = clock.UtcNow;
            var grant = new BotMcpGrant
            {
                Id = Guid.NewGuid(),
                TenantId = workspace.TenantId,
                WorkspaceId = workspace.Id,
                BotId = bot.Id,
                ServerId = server.Id,
                ToolId = tool.Id,
                Operation = tool.Name,
                SchemaHash = tool.SchemaHash,
                Classification = classification!,
                ChannelIds = (channelIds ?? []).Where(id => id != Guid.Empty).Distinct().ToArray(),
                UserIds = (userIds ?? []).Where(id => id != Guid.Empty).Distinct().ToArray(),
                GrantedBy = actor,
                CreatedAt = now
            };
            db.BotMcpGrants.Add(grant);
            bot.McpToolGrantIds = bot.McpToolGrantIds.Append(grant.Id).Distinct().ToArray();
            bot.UpdatedAt = now;
            Touch(server, actor, AuditActions.McpGrant, tool.Status, tool.Name, tool.SchemaHash, now);
            await db.SaveChangesAsync(ct);
            return Ok(new { id = grant.Id, botId = grant.BotId, toolId = grant.ToolId, operation = grant.Operation, schemaHash = grant.SchemaHash, classification = grant.Classification, channelIds = grant.ChannelIds, userIds = grant.UserIds, revokedAt = grant.RevokedAt });
        }, ct);

    public Task<McpCommandResult> RevokeGrantAsync(Workspace workspace, UserId actor, Guid serverId, Guid grantId, string key, string hash, CancellationToken ct) =>
        MutateAsync(workspace, key, hash, async () =>
        {
            var grant = await db.BotMcpGrants.FirstOrDefaultAsync(x => x.Id == grantId && x.ServerId == serverId && x.WorkspaceId == workspace.Id, ct);
            var server = grant is null ? null : await FindTrackedAsync(workspace.Id, serverId, ct);
            if (grant is null || server is null)
            {
                return Fail(404, McpErrors.GrantNotFound);
            }

            var now = clock.UtcNow;
            grant.RevokedAt = now;
            var bot = await db.AiBotDefinitions.FirstOrDefaultAsync(x => x.Id == grant.BotId, ct);
            if (bot is not null)
            {
                bot.McpToolGrantIds = bot.McpToolGrantIds.Where(id => id != grant.Id).ToArray();
                bot.UpdatedAt = now;
            }

            Touch(server, actor, AuditActions.McpRevoke, server.Status, grant.Operation, grant.SchemaHash, now);
            await db.SaveChangesAsync(ct);
            return Ok(new { id = grant.Id, revokedAt = grant.RevokedAt });
        }, ct);

    public Task<McpCommandResult> CallAsync(Workspace workspace, UserId actor, McpCallRequest input, string key, string hash, CancellationToken ct)
    {
        // Set once an approval is spent: from there on the caller cannot undo what gets recorded.
        var spent = false;
        return MutateAsync(workspace, key, hash, async () =>
        {
            var server = await FindTrackedAsync(workspace.Id, input.ServerId, ct);
            if (server is null)
            {
                return Fail(404, McpErrors.NotFound);
            }

            if (server.Status == McpServerStatus.Revoked)
            {
                return Fail(409, McpErrors.ServerRevoked);
            }

            if (!McpPolicies.IsOn(server.Status))
            {
                return Fail(409, McpErrors.ServerDisabled);
            }

            var toolName = (input.ToolName ?? string.Empty).Trim();
            var tool = await db.McpTools.FirstOrDefaultAsync(x => x.ServerId == server.Id && x.Name == toolName, ct);
            if (tool is null)
            {
                return Fail(404, McpErrors.ToolNotFound);
            }

            if (!string.IsNullOrEmpty(tool.ApprovedSchemaHash) && !string.Equals(tool.SchemaHash, tool.ApprovedSchemaHash, StringComparison.Ordinal))
            {
                return Fail(403, McpErrors.SchemaDrift);
            }

            if (tool.Status != McpToolStatus.Approved)
            {
                return Fail(403, McpErrors.ToolNotApproved);
            }

            var classification = (input.Classification ?? string.Empty).Trim();
            var grants = await db.BotMcpGrants.AsNoTracking()
                .Where(x => x.BotId == input.BotId && x.ToolId == tool.Id && x.RevokedAt == null)
                .ToListAsync(ct);
            if (!grants.Any(grant => McpPolicies.ScopeAllows(grant, tool.Name, tool.SchemaHash, input.ChannelId, input.UserId, classification)))
            {
                return Fail(403, McpErrors.ToolNotGranted);
            }

            // With guardrails on, a boolean "confirmed" is never enough: writes need the flag and a bound approval.
            var blocked = guardrails.Enabled
                ? McpPolicies.GuardedImpactBlock(tool.ImpactClass, writes.Value.Enabled)
                : McpPolicies.ImpactBlock(tool.ImpactClass, writes.Value.Enabled, input.Confirmed);
            if (blocked is not null)
            {
                Touch(server, actor, AuditActions.McpCall, blocked, tool.Name, tool.SchemaHash, clock.UtcNow);
                await db.SaveChangesAsync(ct);
                return new McpCommandResult(403, blocked, new { error = blocked, approvalRequired = McpImpact.NeedsHumanApproval(tool.ImpactClass) || blocked == McpErrors.ApprovalRequired });
            }

            var version = await db.McpToolVersions.AsNoTracking()
                .Where(x => x.ToolId == tool.Id && x.SchemaHash == tool.SchemaHash)
                .OrderByDescending(x => x.VersionNumber)
                .FirstOrDefaultAsync(ct);
            var argumentError = McpPolicies.ArgumentError(version?.SchemaJson ?? "{}", input.Arguments);
            if (argumentError is not null)
            {
                return Fail(400, argumentError);
            }

            if (McpPolicies.CallsToday(tool, clock.UtcNow) >= Math.Max(1, options.Value.MaxCallsPerTool))
            {
                return Fail(429, McpErrors.CallQuotaExceeded);
            }

            var circuit = McpPolicies.CircuitBlock(server, clock.UtcNow);
            if (circuit is not null)
            {
                return Fail(429, circuit);
            }

            BotGateRequest? gate = null;
            if (guardrails.Enabled)
            {
                gate = new BotGateRequest(
                    BotGates.PreTool,
                    input.BotId,
                    ToolName: tool.Name,
                    ServerId: server.Id,
                    Impact: tool.ImpactClass,
                    Destination: new Uri(server.Endpoint).Host,
                    DataClass: classification,
                    Text: input.Arguments?.ToJsonString(),
                    ChannelId: input.ChannelId,
                    Usage: new BotUsage(Turns: 1, ToolCalls: 1, Depth: 1));
                var refused = await GateToolAsync(workspace, actor, input, tool, gate, ct);
                if (refused is not null)
                {
                    return refused;
                }

                if (tool.ImpactClass != McpImpact.Read)
                {
                    // The consumption is committed before anything leaves: a dropped request never revives it.
                    await db.SaveChangesAsync(ct);
                    await RlsSession.CommitAsync(db, ct);
                    spent = true;
                    ct = CancellationToken.None;
                    await PrepareAsync(workspace, ct);
                }
            }

            var rpc = await RpcAsync(server, "tools/call", new JsonObject
            {
                ["name"] = tool.Name,
                ["arguments"] = input.Arguments ?? new JsonObject()
            }, ct);
            var now = clock.UtcNow;
            tool.CallCount = McpPolicies.CallsToday(tool, now) + 1;
            tool.LastCallAt = now;
            if (rpc.Error is not null)
            {
                return await FailRemoteAsync(server, actor, rpc.Error, ct);
            }

            var text = ReadToolText(rpc.Result);
            var screened = McpPolicies.ScreenResult(text, options.Value.MaxResultBytes);
            if (screened is null && gate is not null)
            {
                var after = await guardrails.EvaluateAsync(
                    workspace.TenantId, workspace.Id, gate with { Gate = BotGates.PostTool, Impact = null, Destination = null, Text = text }, ct);
                if (after.Denied)
                {
                    screened = after.ReasonCode;
                }
            }

            // A write that ran is reported as run; only its response is withheld.
            var withheld = spent && screened is not null && !RemoteReportedError(rpc.Result);
            ApplyCircuit(server, ConnectorPolicies.RecordSuccess(), now);
            server.LastError = screened;
            server.UpdatedAt = now;
            Touch(server, actor, AuditActions.McpCall, screened ?? "ok", tool.Name, tool.SchemaHash, now);
            await db.SaveChangesAsync(ct);
            if (withheld)
            {
                return Ok(new
                {
                    status = "ok",
                    toolName = tool.Name,
                    schemaHash = tool.SchemaHash,
                    impactClass = tool.ImpactClass,
                    approvalRequired = false,
                    text = (string?)null,
                    outputWithheld = screened
                });
            }

            if (screened is not null)
            {
                return new McpCommandResult(422, screened, new { error = screened, approvalRequired = false });
            }

            return Ok(new
            {
                status = "ok",
                toolName = tool.Name,
                schemaHash = tool.SchemaHash,
                impactClass = tool.ImpactClass,
                approvalRequired = false,
                text
            });
        }, ct, () => spent);
    }

    private async Task<(string? Protocol, string? Error)> InitializeAsync(McpServer server, CancellationToken ct)
    {
        var rpc = await RpcAsync(server, "initialize", new JsonObject
        {
            ["protocolVersion"] = McpPolicies.ProtocolVersion,
            ["capabilities"] = new JsonObject(),
            ["clientInfo"] = new JsonObject { ["name"] = "vibechat", ["version"] = "1" }
        }, ct);
        if (rpc.Error is not null)
        {
            return (null, rpc.Error);
        }

        var version = rpc.Result?["protocolVersion"] is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
        return (version, McpPolicies.AcceptProtocol(version));
    }

    private async Task<(JsonObject? Result, string? Error)> RpcAsync(McpServer server, string method, JsonObject parameters, CancellationToken ct)
    {
        var block = McpPolicies.CircuitBlock(server, clock.UtcNow);
        if (block is not null)
        {
            return (null, block);
        }

        var auth = await db.McpAuthReferences.AsNoTracking().FirstOrDefaultAsync(x => x.ServerId == server.Id && x.RevokedAt == null, ct);
        if (auth is null || auth.RevokedAt is not null || !auth.Secret.IsPresent)
        {
            return (null, McpErrors.TokenRevoked);
        }

        if (!string.Equals(auth.Audience, server.Endpoint, StringComparison.Ordinal) || !string.Equals(auth.Resource, server.Endpoint, StringComparison.Ordinal))
        {
            return (null, McpErrors.AudienceMismatch);
        }

        string token;
        try
        {
            token = secrets.Unprotect(auth.Secret, McpPolicies.CredentialKind, server.TenantId, server.WorkspaceId, auth.Id.ToString("N"));
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning("MCP secret for {ServerId} could not be opened", server.Id);
            return (null, McpErrors.TokenRevoked);
        }

        var egress = McpPolicies.EgressBlock(new Uri(server.Endpoint), lookup.Lookup(new Uri(server.Endpoint).IdnHost), lookup.Lookup(new Uri(server.Endpoint).IdnHost), server.Allowlist);
        if (egress is not null)
        {
            return (null, egress);
        }

        var body = new JsonObject
        {
            ["jsonrpc"] = "2.0",
            ["id"] = 1,
            ["method"] = method,
            ["params"] = parameters
        };
        var result = await transport.SendAsync(new McpHttpRequest(new Uri(server.Endpoint), body.ToJsonString(), token, TimeSpan.FromSeconds(Math.Clamp(options.Value.TimeoutSeconds, 1, 15))), ct);
        if (result.ErrorCode is not null)
        {
            ApplyCircuit(server, ConnectorPolicies.RecordFailure(server.FailureCount, clock.UtcNow), clock.UtcNow);
            return (null, result.ErrorCode);
        }

        if (result.StatusCode is >= 300 and < 400)
        {
            return (null, McpErrors.EgressBlocked);
        }

        if (result.StatusCode is 401 or 403)
        {
            return (null, McpErrors.TokenRejected);
        }

        if (result.StatusCode != 200)
        {
            ApplyCircuit(server, ConnectorPolicies.RecordFailure(server.FailureCount, clock.UtcNow), clock.UtcNow);
            return (null, McpErrors.CallFailed);
        }

        var payload = McpPolicies.UnwrapRpc(result.ContentType, result.Body);
        if (payload is null)
        {
            return (null, McpErrors.CallFailed);
        }

        try
        {
            var document = JsonNode.Parse(payload)?.AsObject();
            if (document?["error"] is not null)
            {
                return (null, McpErrors.CallFailed);
            }

            return (document?["result"] as JsonObject, document?["result"] is JsonObject ? null : McpErrors.CallFailed);
        }
        catch (JsonException)
        {
            return (null, McpErrors.CallFailed);
        }
    }

    private async Task<McpCommandResult> FailRemoteAsync(McpServer server, UserId actor, string error, CancellationToken ct)
    {
        var now = clock.UtcNow;
        server.LastError = error;
        server.UpdatedAt = now;
        Touch(server, actor, AuditActions.McpCall, error, string.Empty, string.Empty, now);
        await db.SaveChangesAsync(ct);
        var status = error is McpErrors.Timeout or McpErrors.CircuitOpen ? 429 : 502;
        return new McpCommandResult(status, error, new { error });
    }

    private static bool RemoteReportedError(JsonObject? result) =>
        result?["isError"] is JsonValue flag && flag.TryGetValue<bool>(out var failed) && failed;

    private static string? ReadToolText(JsonObject? result)
    {
        if (RemoteReportedError(result))
        {
            return null;
        }

        if (result?["content"] is JsonArray content)
        {
            foreach (var item in content)
            {
                if (item is JsonObject part && part["text"] is JsonValue text && text.TryGetValue<string>(out var value))
                {
                    return value;
                }
            }
        }

        return result?["text"] is JsonValue direct && direct.TryGetValue<string>(out var plain) ? plain : null;
    }

    private static void ApplyCircuit(McpServer server, CircuitSnapshot snapshot, DateTimeOffset now)
    {
        server.Circuit = snapshot.Circuit;
        server.FailureCount = snapshot.Failures;
        server.OpenUntil = snapshot.OpenUntil;
        server.NextAttemptAt = snapshot.NextAttemptAt;
        server.UpdatedAt = now;
    }

    private async Task<McpCommandResult?> GateToolAsync(
        Workspace workspace, UserId actor, McpCallRequest input, McpTool tool, BotGateRequest gate, CancellationToken ct)
    {
        var decision = await guardrails.EvaluateAsync(workspace.TenantId, workspace.Id, gate, ct);
        if (decision.Denied)
        {
            return new McpCommandResult(403, decision.ReasonCode, new
            {
                error = decision.ReasonCode,
                toolName = tool.Name,
                policyVersion = decision.PolicyVersion,
                approvalRequired = false
            });
        }

        if (decision.Outcome != BotGuardrailOutcomes.RequireApproval)
        {
            return null;
        }

        var arguments = input.Arguments ?? new JsonObject();
        var scope = new VibeChat.Infrastructure.Ai.BotApprovalScope(
            input.BotId,
            tool.ServerId,
            tool.Name,
            tool.SchemaHash,
            tool.ImpactClass ?? string.Empty,
            decision.PolicyVersion,
            input.ChannelId,
            BotApprovalBinding.Target(input.ChannelId, input.UserId, gate.DataClass ?? string.Empty, input.RunId),
            BotApprovalBinding.Hash(McpPolicies.Canonical(arguments)),
            actor);
        if (input.ApprovalId is Guid approvalId)
        {
            var reason = await guardrails.ConsumeApprovalAsync(workspace, approvalId, scope, ct);
            return reason is null ? null : new McpCommandResult(403, reason, new { error = reason, toolName = tool.Name, approvalRequired = true });
        }

        var policy = decision.PolicyVersion;
        var ttl = await guardrails.ApprovalTtlAsync(workspace, input.BotId, policy, ct);
        var request = await guardrails.RequestApprovalAsync(workspace, scope, ttl, arguments.ToJsonString(), ct);
        return new McpCommandResult(403, McpErrors.ApprovalRequired, new
        {
            error = McpErrors.ApprovalRequired,
            approvalRequired = true,
            approvalRequestId = request.Id,
            approvalStatus = request.Status,
            toolName = tool.Name,
            impactClass = tool.ImpactClass,
            expiresAt = request.ExpiresAt
        });
    }

    private async Task<McpCommandResult> MutateAsync(
        Workspace workspace, string key, string hash, Func<Task<McpCommandResult>> action, CancellationToken ct, Func<bool>? mustPersist = null)
    {
        await PrepareAsync(workspace, ct);
        var storeKey = $"mcp:{workspace.Id.Value:N}:{key}";
        var existing = await idempotency.FindAsync(workspace.TenantId, storeKey, ct);
        if (existing is not null)
        {
            if (!string.Equals(existing.RequestHash, hash, StringComparison.Ordinal))
            {
                return Fail(409, McpErrors.IdempotencyConflict);
            }

            var envelope = JsonSerializer.Deserialize<StoredBody>(existing.ResultJson);
            return envelope is null
                ? Fail(409, McpErrors.IdempotencyConflict)
                : new McpCommandResult(envelope.Status, null, envelope.Body);
        }

        var result = await action();
        if (mustPersist?.Invoke() == true)
        {
            ct = CancellationToken.None;
        }

        if (result.Error is null && result.Body is not null)
        {
            await idempotency.StoreAsync(new IdempotencyRecord(
                workspace.TenantId,
                storeKey,
                hash,
                JsonSerializer.Serialize(new StoredBody(result.Status, Redacted(result.Body))),
                clock.UtcNow), ct);
            await db.SaveChangesAsync(ct);
        }

        if (result.Error is null || result.Body is not null)
        {
            await RlsSession.CommitAsync(db, ct);
        }

        return result;
    }

    private async Task PrepareAsync(Workspace workspace, CancellationToken ct)
    {
        tenant.SetTenant(workspace.TenantId);
        await RlsSession.EnsureAppliedAsync(db, tenant, ct);
    }

    private void Touch(McpServer server, UserId actor, string action, string status, string toolName, string schemaHash, DateTimeOffset now)
    {
        var document = McpPolicies.EventDocument(server.Id, server.WorkspaceId.Value, server.TenantId.Value, actor.Value, action, status, toolName, schemaHash);
        var decision = PublicEventCatalog.Validate(PublicEventCatalog.McpAudited, 1, document);
        if (!decision.Accepted)
        {
            throw new InvalidOperationException(decision.Reason);
        }

        outbox.Add(new OutboxMessage
        {
            Id = Guid.NewGuid(),
            TenantId = server.TenantId,
            Type = PublicEventCatalog.McpAudited,
            Payload = document,
            OccurredAt = now
        });
        audit.Add(new AuditEvent
        {
            TenantId = server.TenantId,
            ActorUserId = actor,
            Action = action,
            EntityType = "McpServer",
            EntityId = server.Id.ToString(),
            MetadataJson = document,
            OccurredAt = now
        });
    }

    private async Task<object> DetailAsync(McpServer server, CancellationToken ct)
    {
        var auth = await db.McpAuthReferences.AsNoTracking().FirstOrDefaultAsync(x => x.ServerId == server.Id && x.RevokedAt == null, ct);
        var tools = await db.McpTools.AsNoTracking().Where(x => x.ServerId == server.Id).OrderBy(x => x.Name).ToListAsync(ct);
        var versions = await db.McpToolVersions.AsNoTracking().Where(x => x.ServerId == server.Id).ToListAsync(ct);
        var grants = await db.BotMcpGrants.AsNoTracking().Where(x => x.ServerId == server.Id).OrderBy(x => x.CreatedAt).ToListAsync(ct);
        return new
        {
            id = server.Id,
            name = server.Name,
            endpoint = server.Endpoint,
            transport = server.Transport,
            protocolVersion = server.ProtocolVersion,
            status = McpPolicies.ShownStatus(server.Status),
            allowlist = server.Allowlist,
            circuit = server.Circuit,
            failureCount = server.FailureCount,
            lastError = server.LastError,
            lastHealthAt = server.LastHealthAt,
            authKind = auth?.Kind,
            audience = auth?.Audience,
            resource = auth?.Resource,
            tokenMask = auth?.Secret.MaskSuffix,
            tokenConfigured = auth?.Secret.IsPresent == true,
            tools = tools.Select(tool =>
            {
                var history = versions.Where(version => version.ToolId == tool.Id).OrderBy(version => version.VersionNumber).ToArray();
                var current = history.LastOrDefault(version => version.SchemaHash == tool.SchemaHash);
                var previous = history.LastOrDefault(version => version.SchemaHash != tool.SchemaHash);
                return new
                {
                    id = tool.Id,
                    name = tool.Name,
                    description = tool.Description,
                    impactClass = tool.ImpactClass,
                    status = tool.Status,
                    schemaHash = tool.SchemaHash,
                    approvedSchemaHash = tool.ApprovedSchemaHash,
                    previousSchemaHash = previous?.SchemaHash,
                    inputSchema = current?.SchemaJson,
                    callCount = McpPolicies.CallsToday(tool, clock.UtcNow),
                    lastCallAt = tool.LastCallAt,
                    approvalRequired = McpImpact.NeedsHumanApproval(tool.ImpactClass)
                };
            }).ToArray(),
            grants = grants.Select(grant => new
            {
                id = grant.Id,
                botId = grant.BotId,
                toolId = grant.ToolId,
                operation = grant.Operation,
                schemaHash = grant.SchemaHash,
                classification = grant.Classification,
                channelIds = grant.ChannelIds,
                userIds = grant.UserIds,
                revokedAt = grant.RevokedAt
            }).ToArray()
        };
    }

    private async Task<McpServer?> FindAsync(WorkspaceId workspaceId, Guid serverId, CancellationToken ct) =>
        await db.McpServers.AsNoTracking().FirstOrDefaultAsync(x => x.WorkspaceId == workspaceId && x.Id == serverId, ct);

    private async Task<McpServer?> FindTrackedAsync(WorkspaceId workspaceId, Guid serverId, CancellationToken ct) =>
        await db.McpServers.FirstOrDefaultAsync(x => x.WorkspaceId == workspaceId && x.Id == serverId, ct);

    private static object Summary(McpServer server) => new
    {
        id = server.Id,
        name = server.Name,
        endpoint = server.Endpoint,
        status = McpPolicies.ShownStatus(server.Status),
        protocolVersion = server.ProtocolVersion,
        lastError = server.LastError
    };

    private static JsonElement Redacted(object body)
    {
        var element = JsonSerializer.SerializeToElement(body);
        if (element.ValueKind != JsonValueKind.Object || !element.TryGetProperty("text", out _))
        {
            return element;
        }

        var node = JsonNode.Parse(element.GetRawText())!.AsObject();
        node.Remove("text");
        node["redacted"] = true;
        return JsonSerializer.SerializeToElement(node);
    }

    private static McpCommandResult Ok(object body) => new(200, null, body);
    private static McpCommandResult Ok(int status, object body) => new(status, null, body);
    private static McpCommandResult Fail(int status, string error) => new(status, error, null);

    private sealed record StoredBody(int Status, JsonElement Body);
}
