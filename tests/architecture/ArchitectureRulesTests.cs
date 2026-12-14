using FluentAssertions;
using NetArchTest.Rules;
using VibeChat.AI;
using VibeChat.Conversations;
using VibeChat.Identity;
using VibeChat.Integrations;
using VibeChat.Messaging;
using VibeChat.Search;
using VibeChat.Tenancy;

namespace VibeChat.ArchitectureTests;

public sealed class ArchitectureRulesTests
{
    [Fact]
    public void Messaging_module_does_not_reference_administration_internals()
    {
        var result = Types.InAssembly(typeof(Message).Assembly)
            .ShouldNot()
            .HaveDependencyOn("VibeChat.Administration")
            .GetResult();

        result.IsSuccessful.Should().BeTrue();
    }

    [Fact]
    public void Ai_catalog_does_not_reference_integrations_or_infrastructure()
    {
        var result = Types.InAssembly(typeof(AiBotDefinition).Assembly)
            .ShouldNot()
            .HaveDependencyOnAny("VibeChat.Integrations", "VibeChat.Infrastructure", "VibeChat.Api", "VibeChat.Administration")
            .GetResult();

        result.IsSuccessful.Should().BeTrue(string.Join(", ", result.FailingTypeNames ?? []));
        typeof(IntegrationBot).Assembly.GetName().Name.Should().Be("VibeChat.Integrations");
    }

    [Fact]
    public void Core_domain_modules_do_not_reference_infrastructure_or_api()
    {
        var assemblies = new[]
        {
            typeof(Message).Assembly,
            typeof(Channel).Assembly,
            typeof(Workspace).Assembly,
            typeof(UserProfile).Assembly,
            typeof(ISearchQuery).Assembly
        };

        foreach (var assembly in assemblies)
        {
            var result = Types.InAssembly(assembly)
                .ShouldNot()
                .HaveDependencyOnAny("VibeChat.Infrastructure", "VibeChat.Api")
                .GetResult();

            result.IsSuccessful.Should().BeTrue();
        }
    }

    [Fact]
    public void Rls_catalog_covers_all_tenant_scoped_business_tables()
    {
        var sqlPath = FindRepoFile(Path.Combine("infra", "compose", "postgres", "03-rls.sql"));
        var sql = File.ReadAllText(sqlPath);

        // Keep in sync with VibeChatDbContext tables that carry TenantId (identity.user_profiles excluded).
        string[] tenantTables =
        [
            "tenancy.workspaces",
            "tenancy.workspace_members",
            "directory.spaces",
            "directory.contact_groups",
            "directory.contact_group_members",
            "directory.channel_invites",
            "directory.workspace_templates",
            "directory.workspace_onboarding",
            "directory.template_applications",
            "conversations.channels",
            "conversations.channel_members",
            "conversations.channel_topics",
            "messaging.messages",
            "messaging.threads",
            "messaging.pinned_messages",
            "messaging.saved_messages",
            "messaging.commitments",
            "messaging.commitment_changes",
            "messaging.tasks",
            "messaging.task_assignees",
            "messaging.task_checklist_items",
            "messaging.forms",
            "messaging.form_versions",
            "messaging.form_submissions",
            "messaging.form_decisions",
            "automation.definitions",
            "automation.versions",
            "automation.runs",
            "automation.steps",
            "incident.rooms",
            "incident.responders",
            "incident.steps",
            "incident.timeline",
            "connectors.installations",
            "connectors.effects",
            "connectors.deliveries",
            "connectors.checkpoints",
            "knowledge.collections",
            "knowledge.pages",
            "knowledge.page_versions",
            "knowledge.canvas_documents",
            "knowledge.canvas_updates",
            "knowledge.canvas_snapshots",
            "search.semantic_chunks",
            "search.semantic_settings",
            "search.semantic_usage",
            "messaging.inbox_snoozes",
            "messaging.scheduled_messages",
            "messaging.reminders",
            "messaging.thread_subscriptions",
            "messaging.topic_subscriptions",
            "files.attachments",
            "messaging.reactions",
            "messaging.message_mentions",
            "messaging.read_cursors",
            "messaging.conversation_sequences",
            "messaging.idempotency",
            "messaging.message_retention_settings",
            "messaging.message_lifecycle_policies",
            "messaging.message_versions",
            "messaging.message_moves",
            "messaging.polls",
            "messaging.poll_options",
            "messaging.poll_votes",
            "messaging.announcements",
            "messaging.announcement_acknowledgements",
            "messaging.link_previews",
            "messaging.message_link_previews",
            "messaging.link_preview_settings",
            "building_blocks.outbox_messages",
            "audit.audit_events",
            "audit.content_audit_settings",
            "ai.usage_records",
            "ai.settings",
            "ai.bot_definitions",
            "ai.bot_versions",
            "ai.bot_channel_scopes",
            "ai.model_bindings",
            "ai.skill_definitions",
            "ai.skill_versions",
            "ai.knowledge_sources",
            "ai.knowledge_source_versions",
            "ai.knowledge_chunks",
            "ai.knowledge_ingestion_jobs",
            "ai.bot_knowledge_grants",
            "ai.bot_runs",
            "ai.bot_run_steps",
            "ai.bot_tool_calls",
            "ai.bot_approvals",
            "ai.bot_policy_decisions",
            "ai.bot_run_transcripts",
            "ai.bot_run_reports",
            "integrations.mcp_servers",
            "integrations.mcp_auth_references",
            "integrations.mcp_tools",
            "integrations.mcp_tool_versions",
            "integrations.bot_mcp_grants",
            "notifications.preferences",
            "notifications.digest_schedules",
            "notifications.digest_runs",
            "notifications.digest_items",
            "notifications.email_settings",
            "notifications.push_subscriptions",
            "integrations.webhook_endpoints",
            "integrations.bots",
            "integrations.bot_tokens",
            "integrations.bot_channel_scopes",
            "integrations.plugins",
            "integrations.plugin_history_grants",
            "integrations.plugin_interactive_offers",
            "integrations.plugin_action_receipts",
            "integrations.plugin_quota_counters",
            "integrations.plugin_registry_installs",
            "integrations.plugin_registry_quarantine",
            "integrations.bridges",
            "integrations.bridge_identities",
            "integrations.bridge_events",
            "integrations.federation_trusts",
            "integrations.federation_rooms",
            "integrations.federation_identities",
            "integrations.federation_events",
            "conversations.live_sessions",
            "conversations.live_participants",
            "conversations.live_tokens",
            "conversations.live_policies",
            "conversations.live_recordings",
            "conversations.live_recording_consents",
            "conversations.live_transcripts",
            "conversations.live_transcript_consents",
            "conversations.live_transcript_segments",
            "conversations.live_note_suggestions",
            "messaging.e2ee_devices",
            "messaging.e2ee_backups",
            "messaging.e2ee_verifications",
            "identity.visual_preferences",
            "files.settings",
            "building_blocks.rate_limit_settings",
            "identity.user_statuses",
            "identity.scim_tokens",
            "identity.scim_principals",
            "identity.scim_groups",
            "identity.scim_group_members",
            "identity.scim_group_mappings",
            "identity.scim_membership_grants",
            "identity.access_revocations",
            "identity.member_profiles",
            "identity.desktop_devices",
            "identity.mobile_devices",
            "directory.brand_settings",
            "import.jobs",
            "import.id_map",
            "import.historical_principals",
            "support.bundles",
            "support.repair_jobs",
            "compliance.grants",
            "compliance.legal_holds",
            "compliance.discovery_cases",
            "compliance.discovery_exports",
            "compliance.custody_events",
            "compliance.dlp_policies",
            "compliance.data_labels",
            "compliance.label_assignments",
            "compliance.dlp_rules",
            "compliance.dlp_detectors",
            "compliance.dlp_exceptions",
            "compliance.dlp_false_positives",
            "compliance.dlp_decisions",
            "compliance.siem_destinations",
            "compliance.siem_deliveries",
            "compliance.policy_assignments",
            "compliance.scoped_role_assignments",
            "compliance.quotas",
            "compliance.quota_counters",
            "compliance.quota_alerts",
            "files.storage_ledgers",
            "files.storage_objects",
            "files.storage_tombstones",
            "files.storage_jobs"
        ];

        foreach (var table in tenantTables)
        {
            sql.Should().Contain(table, because: $"RLS catalog must enable policy coverage for {table}");
            var policyNeedle = $"ON {table}";
            sql.Should().Contain(policyNeedle, because: $"RLS catalog must define a policy on {table}");
            sql.Should().Contain($"ALTER TABLE IF EXISTS {table} FORCE ROW LEVEL SECURITY",
                because: $"SEC-RLS-RUNTIME requires FORCE RLS on {table}");
        }

        sql.Should().Contain("WITH CHECK (\"TenantId\" = app.current_tenant_id())",
            because: "SEC-RLS-RUNTIME requires WITH CHECK on tenant writes");
        sql.Should().Contain("app.current_tenant_id()",
            because: "RLS policies must read app.tenant_id via fail-closed helper");
        sql.Should().Contain("app.current_invite_token_hash()",
            because: "B-040 accept lookup must use a fail-closed invite hash GUC, not BYPASSRLS");
        sql.Should().Contain("app.current_scim_token_hash()",
            because: "B-128 token lookup must use a fail-closed hash GUC, not BYPASSRLS");
    }

    private static string FindRepoFile(string relativePath)
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null)
        {
            var candidate = Path.Combine(dir.FullName, relativePath);
            if (File.Exists(candidate))
            {
                return candidate;
            }

            dir = dir.Parent;
        }

        throw new FileNotFoundException($"Could not locate '{relativePath}' from test base directory.");
    }

    [Fact]
    public void Mutable_api_v1_maps_declare_RequirePermission_or_exempt()
    {
        var maps = ReadApiMaps();
        var violations = ApiEndpointInventory.MissingPermissionDeclarations(maps);

        violations.Should().BeEmpty(
            "B-174: each mutable map must declare its own permission or exemption:"
            + Environment.NewLine + string.Join(Environment.NewLine, violations));
    }

    [Fact]
    public void Api_v1_maps_are_listed_in_authz_matriz()
    {
        var maps = ReadApiMaps();
        var matrix = File.ReadAllText(FindRepoFile(Path.Combine("docs", "security", "authz-matriz.md")));
        var missing = ApiEndpointInventory.MissingMatrixEntries(maps, matrix);

        missing.Should().BeEmpty(
            "B-175: each HTTP method and path must be listed in docs/security/authz-matriz.md:"
            + Environment.NewLine + string.Join(Environment.NewLine, missing));
    }

    private static ApiEndpointMap[] ReadApiMaps()
    {
        var apiRoot = Path.GetDirectoryName(FindRepoFile(Path.Combine("apps", "api", "Program.cs")))!;
        var sources = Directory.EnumerateFiles(apiRoot, "*.cs", SearchOption.AllDirectories)
            .Where(path => !Path.GetRelativePath(apiRoot, path).Split(Path.DirectorySeparatorChar)
                .Any(segment => segment is "bin" or "obj"))
            .Select(path => new KeyValuePair<string, string>(Path.GetRelativePath(apiRoot, path), File.ReadAllText(path)));
        var maps = ApiEndpointInventory.Read(sources);

        maps.Should().Contain(map => map.Source.StartsWith("Endpoints" + Path.DirectorySeparatorChar),
            "B-178 moves handlers into the Endpoints directory");
        maps.Should().Contain(map => map.Source == "GroupDmEndpoints.cs",
            "group DM maps must also remain covered");
        return maps;
    }
    [Fact]
    public void Nginx_configs_include_documented_csp()
    {
        var headersPath = FindRepoFile(Path.Combine("infra", "nginx", "security-headers.conf"));
        var headers = File.ReadAllText(headersPath);

        headers.Should().Contain("Content-Security-Policy", because: "B-077 requires CSP on the official web/proxy path");
        headers.Should().Contain("default-src 'self'", because: "CSP baseline must restrict default origins to self");
        headers.Should().Contain("http://localhost:5080", because: "lab self-host web calls API/SignalR on :5080 (connect-src)");
        headers.Should().Contain("ws://localhost:5080", because: "SignalR WebSocket lab origin must be in connect-src");
        headers.Should().NotContain("unsafe-eval", because: "B-077 forbids masking XSS with unsafe-eval");
        headers.Should().NotContain("*", because: "B-077 forbids wildcard CSP sources in production reference");

        foreach (var relativePath in new[] { Path.Combine("infra", "proxy", "nginx.conf"), Path.Combine("apps", "web", "nginx.conf") })
        {
            var nginx = File.ReadAllText(FindRepoFile(relativePath));
            nginx.Should().Contain("security-headers.conf",
                because: $"{relativePath} must include the shared B-077 header snippet");
        }
    }
}
