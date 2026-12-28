using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VibeChat.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddBotEvaluation : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "bot_eval_cases",
                schema: "ai",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false),
                    WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                    SuiteId = table.Column<Guid>(type: "uuid", nullable: false),
                    Key = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    Category = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    Question = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: false),
                    Context = table.Column<string[]>(type: "text[]", nullable: false),
                    ExpectJson = table.Column<string>(type: "jsonb", nullable: false),
                    Blocking = table.Column<bool>(type: "boolean", nullable: false),
                    Synthetic = table.Column<bool>(type: "boolean", nullable: false),
                    DataClass = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    ExpiresAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    Position = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_bot_eval_cases", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "bot_eval_runs",
                schema: "ai",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false),
                    WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                    BotId = table.Column<Guid>(type: "uuid", nullable: false),
                    SuiteId = table.Column<Guid>(type: "uuid", nullable: false),
                    SuiteHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    CandidateHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    CandidateVersion = table.Column<int>(type: "integer", nullable: true),
                    BaselineVersion = table.Column<int>(type: "integer", nullable: true),
                    Status = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    Total = table.Column<int>(type: "integer", nullable: false),
                    Passed = table.Column<int>(type: "integer", nullable: false),
                    BlockingFailed = table.Column<int>(type: "integer", nullable: false),
                    CostUsd = table.Column<decimal>(type: "numeric", nullable: false),
                    LatencyP95Ms = table.Column<int>(type: "integer", nullable: false),
                    Provider = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    EvidenceJson = table.Column<string>(type: "jsonb", nullable: false),
                    EvidenceSha256 = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    CreatedBy = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_bot_eval_runs", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "bot_eval_suites",
                schema: "ai",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false),
                    WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                    BotId = table.Column<Guid>(type: "uuid", nullable: false),
                    Revision = table.Column<int>(type: "integer", nullable: false),
                    UpdatedBy = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_bot_eval_suites", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "bot_rollouts",
                schema: "ai",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false),
                    WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                    BotId = table.Column<Guid>(type: "uuid", nullable: false),
                    BaselineVersion = table.Column<int>(type: "integer", nullable: false),
                    CandidateVersion = table.Column<int>(type: "integer", nullable: false),
                    EvalRunId = table.Column<Guid>(type: "uuid", nullable: false),
                    Status = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    Percent = table.Column<int>(type: "integer", nullable: false),
                    ChannelIds = table.Column<Guid[]>(type: "uuid[]", nullable: false),
                    UserIds = table.Column<Guid[]>(type: "uuid[]", nullable: false),
                    StartedBy = table.Column<Guid>(type: "uuid", nullable: false),
                    StartedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    EndedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    EndedBy = table.Column<Guid>(type: "uuid", nullable: true),
                    EndReason = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_bot_rollouts", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_bot_eval_cases_TenantId_SuiteId_Key",
                schema: "ai",
                table: "bot_eval_cases",
                columns: new[] { "TenantId", "SuiteId", "Key" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_bot_eval_runs_TenantId_BotId_CreatedAt",
                schema: "ai",
                table: "bot_eval_runs",
                columns: new[] { "TenantId", "BotId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_bot_eval_suites_TenantId_BotId",
                schema: "ai",
                table: "bot_eval_suites",
                columns: new[] { "TenantId", "BotId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_bot_rollouts_TenantId_BotId",
                schema: "ai",
                table: "bot_rollouts",
                columns: new[] { "TenantId", "BotId" },
                unique: true,
                filter: "\"Status\" = 'canary'");

            migrationBuilder.CreateIndex(
                name: "IX_bot_rollouts_TenantId_BotId_StartedAt",
                schema: "ai",
                table: "bot_rollouts",
                columns: new[] { "TenantId", "BotId", "StartedAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "bot_eval_cases",
                schema: "ai");

            migrationBuilder.DropTable(
                name: "bot_eval_runs",
                schema: "ai");

            migrationBuilder.DropTable(
                name: "bot_eval_suites",
                schema: "ai");

            migrationBuilder.DropTable(
                name: "bot_rollouts",
                schema: "ai");
        }
    }
}
