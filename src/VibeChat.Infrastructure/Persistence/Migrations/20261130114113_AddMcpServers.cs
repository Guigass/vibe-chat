using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VibeChat.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddMcpServers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "bot_mcp_grants",
                schema: "integrations",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false),
                    WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                    BotId = table.Column<Guid>(type: "uuid", nullable: false),
                    ServerId = table.Column<Guid>(type: "uuid", nullable: false),
                    ToolId = table.Column<Guid>(type: "uuid", nullable: false),
                    Operation = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    SchemaHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    Classification = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    ChannelIds = table.Column<Guid[]>(type: "uuid[]", nullable: false),
                    UserIds = table.Column<Guid[]>(type: "uuid[]", nullable: false),
                    GrantedBy = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    RevokedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_bot_mcp_grants", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "mcp_auth_references",
                schema: "integrations",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false),
                    WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                    ServerId = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    Audience = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    Resource = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    SecretCiphertext = table.Column<byte[]>(type: "bytea", nullable: true),
                    SecretNonce = table.Column<byte[]>(type: "bytea", nullable: true),
                    SecretTag = table.Column<byte[]>(type: "bytea", nullable: true),
                    SecretKeyVersion = table.Column<int>(type: "integer", nullable: true),
                    SecretFormatVersion = table.Column<short>(type: "smallint", nullable: true),
                    SecretMaskSuffix = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: true),
                    SecretRotatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    RevokedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_mcp_auth_references", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "mcp_servers",
                schema: "integrations",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false),
                    WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    Endpoint = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    Transport = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    ProtocolVersion = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    Status = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    Allowlist = table.Column<string[]>(type: "text[]", nullable: false),
                    Circuit = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    FailureCount = table.Column<int>(type: "integer", nullable: false),
                    OpenUntil = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    NextAttemptAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    LastError = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    LastHealthAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    CreatedBy = table.Column<Guid>(type: "uuid", nullable: false),
                    IdempotencyKey = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_mcp_servers", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "mcp_tool_versions",
                schema: "integrations",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false),
                    WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                    ServerId = table.Column<Guid>(type: "uuid", nullable: false),
                    ToolId = table.Column<Guid>(type: "uuid", nullable: false),
                    VersionNumber = table.Column<int>(type: "integer", nullable: false),
                    SchemaJson = table.Column<string>(type: "jsonb", nullable: false),
                    SchemaHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    ObservedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_mcp_tool_versions", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "mcp_tools",
                schema: "integrations",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false),
                    WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                    ServerId = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    Description = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    ImpactClass = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    Status = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    SchemaHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    ApprovedSchemaHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    CallCount = table.Column<int>(type: "integer", nullable: false),
                    LastCallAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_mcp_tools", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_bot_mcp_grants_TenantId_BotId_ToolId_RevokedAt",
                schema: "integrations",
                table: "bot_mcp_grants",
                columns: new[] { "TenantId", "BotId", "ToolId", "RevokedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_mcp_auth_references_TenantId_ServerId_RevokedAt",
                schema: "integrations",
                table: "mcp_auth_references",
                columns: new[] { "TenantId", "ServerId", "RevokedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_mcp_servers_TenantId_WorkspaceId_CreatedAt",
                schema: "integrations",
                table: "mcp_servers",
                columns: new[] { "TenantId", "WorkspaceId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_mcp_tool_versions_TenantId_ToolId_SchemaHash",
                schema: "integrations",
                table: "mcp_tool_versions",
                columns: new[] { "TenantId", "ToolId", "SchemaHash" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_mcp_tools_TenantId_ServerId_Name",
                schema: "integrations",
                table: "mcp_tools",
                columns: new[] { "TenantId", "ServerId", "Name" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "bot_mcp_grants",
                schema: "integrations");

            migrationBuilder.DropTable(
                name: "mcp_auth_references",
                schema: "integrations");

            migrationBuilder.DropTable(
                name: "mcp_servers",
                schema: "integrations");

            migrationBuilder.DropTable(
                name: "mcp_tool_versions",
                schema: "integrations");

            migrationBuilder.DropTable(
                name: "mcp_tools",
                schema: "integrations");
        }
    }
}
