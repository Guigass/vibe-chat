using System.Diagnostics.Metrics;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Minio;
using StackExchange.Redis;
using VibeChat.Administration;
using VibeChat.AI;
using VibeChat.Audit;
using VibeChat.BuildingBlocks;
using VibeChat.Conversations;
using VibeChat.Directory;
using VibeChat.Files;
using VibeChat.Identity;
using VibeChat.Integrations;
using VibeChat.Messaging;
using VibeChat.Notifications;
using VibeChat.Realtime;
using NpgsqlTypes;
using VibeChat.Search;
using VibeChat.SharedKernel;
using VibeChat.Tenancy;
using Role = VibeChat.SharedKernel.Role;

namespace VibeChat.Infrastructure;

public sealed class VibeChatDbContext(DbContextOptions<VibeChatDbContext> options, ITenantContext tenantContext) : DbContext(options)
{
    public DbSet<UserProfile> UserProfiles => Set<UserProfile>();
    public DbSet<ExternalIdentity> ExternalIdentities => Set<ExternalIdentity>();
    public DbSet<ScimToken> ScimTokens => Set<ScimToken>();
    public DbSet<ScimPrincipal> ScimPrincipals => Set<ScimPrincipal>();
    public DbSet<ScimGroup> ScimGroups => Set<ScimGroup>();
    public DbSet<ScimGroupMember> ScimGroupMembers => Set<ScimGroupMember>();
    public DbSet<ScimGroupMapping> ScimGroupMappings => Set<ScimGroupMapping>();
    public DbSet<ScimMembershipGrant> ScimMembershipGrants => Set<ScimMembershipGrant>();
    public DbSet<AccessRevocation> AccessRevocations => Set<AccessRevocation>();
    public DbSet<MemberPublicProfile> MemberPublicProfiles => Set<MemberPublicProfile>();
    public DbSet<UserStatus> UserStatuses => Set<UserStatus>();
    public DbSet<UserVisualPreference> UserVisualPreferences => Set<UserVisualPreference>();
    public DbSet<Workspace> Workspaces => Set<Workspace>();
    public DbSet<WorkspaceMember> WorkspaceMembers => Set<WorkspaceMember>();
    public DbSet<Space> Spaces => Set<Space>();
    public DbSet<ContactGroup> ContactGroups => Set<ContactGroup>();
    public DbSet<ContactGroupMember> ContactGroupMembers => Set<ContactGroupMember>();
    public DbSet<ChannelInvite> ChannelInvites => Set<ChannelInvite>();
    public DbSet<WorkspaceTemplateRecord> WorkspaceTemplateRecords => Set<WorkspaceTemplateRecord>();
    public DbSet<WorkspaceOnboarding> WorkspaceOnboardings => Set<WorkspaceOnboarding>();
    public DbSet<ImportJobRecord> ImportJobs => Set<ImportJobRecord>();
    public DbSet<ImportIdMapRecord> ImportIdMaps => Set<ImportIdMapRecord>();
    public DbSet<ImportHistoricalPrincipalRecord> ImportHistoricalPrincipals => Set<ImportHistoricalPrincipalRecord>();
    public DbSet<SupportBundleRecord> SupportBundles => Set<SupportBundleRecord>();
    public DbSet<SupportRepairRecord> SupportRepairs => Set<SupportRepairRecord>();
    public DbSet<TemplateApplication> TemplateApplications => Set<TemplateApplication>();
    public DbSet<Channel> Channels => Set<Channel>();
    public DbSet<ChannelMember> ChannelMembers => Set<ChannelMember>();
    public DbSet<Message> Messages => Set<Message>();
    public DbSet<E2eeDevice> E2eeDevices => Set<E2eeDevice>();
    public DbSet<E2eeBackup> E2eeBackups => Set<E2eeBackup>();
    public DbSet<E2eeVerification> E2eeVerifications => Set<E2eeVerification>();
    public DbSet<LiveSession> LiveSessions => Set<LiveSession>();
    public DbSet<LiveParticipant> LiveParticipants => Set<LiveParticipant>();
    public DbSet<LiveJoinToken> LiveJoinTokens => Set<LiveJoinToken>();
    public DbSet<LiveWorkspacePolicy> LiveWorkspacePolicies => Set<LiveWorkspacePolicy>();
    public DbSet<LiveRecording> LiveRecordings => Set<LiveRecording>();
    public DbSet<LiveRecordingConsent> LiveRecordingConsents => Set<LiveRecordingConsent>();
    public DbSet<LiveTranscript> LiveTranscripts => Set<LiveTranscript>();
    public DbSet<LiveTranscriptConsent> LiveTranscriptConsents => Set<LiveTranscriptConsent>();
    public DbSet<LiveTranscriptSegment> LiveTranscriptSegments => Set<LiveTranscriptSegment>();
    public DbSet<LiveNoteSuggestion> LiveNoteSuggestions => Set<LiveNoteSuggestion>();
    public DbSet<MessageThread> MessageThreads => Set<MessageThread>();
    public DbSet<Attachment> Attachments => Set<Attachment>();
    public DbSet<Reaction> Reactions => Set<Reaction>();
    public DbSet<MessageMention> MessageMentions => Set<MessageMention>();
    public DbSet<ReadCursor> ReadCursors => Set<ReadCursor>();
    public DbSet<ConversationSequence> ConversationSequences => Set<ConversationSequence>();
    public DbSet<IdempotencyEntry> IdempotencyEntries => Set<IdempotencyEntry>();
    public DbSet<OutboxMessage> OutboxMessages => Set<OutboxMessage>();
    public DbSet<AuditEvent> AuditEvents => Set<AuditEvent>();
    public DbSet<ContentAuditSettings> ContentAuditSettings => Set<ContentAuditSettings>();
    public DbSet<BrandSettings> BrandSettings => Set<BrandSettings>();
    public DbSet<DesktopDevice> DesktopDevices => Set<DesktopDevice>();
    public DbSet<MobileDevice> MobileDevices => Set<MobileDevice>();
    public DbSet<AiUsageRecord> AiUsageRecords => Set<AiUsageRecord>();
    public DbSet<AiSettings> AiSettings => Set<AiSettings>();
    public DbSet<AiBotDefinition> AiBotDefinitions => Set<AiBotDefinition>();
    public DbSet<AiBotVersion> AiBotVersions => Set<AiBotVersion>();
    public DbSet<AiBotChannelScope> AiBotChannelScopes => Set<AiBotChannelScope>();
    public DbSet<AiModelBinding> AiModelBindings => Set<AiModelBinding>();
    public DbSet<AiSkillDefinition> AiSkillDefinitions => Set<AiSkillDefinition>();
    public DbSet<AiSkillVersion> AiSkillVersions => Set<AiSkillVersion>();
    public DbSet<BotKnowledgeSource> BotKnowledgeSources => Set<BotKnowledgeSource>();
    public DbSet<BotKnowledgeSourceVersion> BotKnowledgeSourceVersions => Set<BotKnowledgeSourceVersion>();
    public DbSet<BotKnowledgeChunk> BotKnowledgeChunks => Set<BotKnowledgeChunk>();
    public DbSet<BotKnowledgeIngestionJob> BotKnowledgeIngestionJobs => Set<BotKnowledgeIngestionJob>();
    public DbSet<BotKnowledgeGrant> BotKnowledgeGrants => Set<BotKnowledgeGrant>();
    public DbSet<BotRun> BotRuns => Set<BotRun>();
    public DbSet<BotConversationRun> BotConversationRuns => Set<BotConversationRun>();
    public DbSet<BotRunStep> BotRunSteps => Set<BotRunStep>();
    public DbSet<BotToolCall> BotToolCalls => Set<BotToolCall>();
    public DbSet<BotApproval> BotApprovals => Set<BotApproval>();
    public DbSet<BotPolicyDecision> BotPolicyDecisions => Set<BotPolicyDecision>();
    public DbSet<BotRunTranscript> BotRunTranscripts => Set<BotRunTranscript>();
    public DbSet<BotRunReport> BotRunReports => Set<BotRunReport>();
    public DbSet<BotEvalSuite> BotEvalSuites => Set<BotEvalSuite>();
    public DbSet<BotEvalCase> BotEvalCases => Set<BotEvalCase>();
    public DbSet<BotEvalRun> BotEvalRuns => Set<BotEvalRun>();
    public DbSet<BotRollout> BotRollouts => Set<BotRollout>();
    public DbSet<BotPolicy> BotPolicies => Set<BotPolicy>();
    public DbSet<BotPolicyVersion> BotPolicyVersions => Set<BotPolicyVersion>();
    public DbSet<BotApprovalRequest> BotApprovalRequests => Set<BotApprovalRequest>();
    public DbSet<NotificationPreference> NotificationPreferences => Set<NotificationPreference>();
    public DbSet<DigestSchedule> DigestSchedules => Set<DigestSchedule>();
    public DbSet<DigestRun> DigestRuns => Set<DigestRun>();
    public DbSet<DigestItem> DigestItems => Set<DigestItem>();
    public DbSet<ChannelNotificationPreference> ChannelNotificationPreferences => Set<ChannelNotificationPreference>();
    public DbSet<TenantEmailSettings> TenantEmailSettings => Set<TenantEmailSettings>();
    public DbSet<PushSubscription> PushSubscriptions => Set<PushSubscription>();
    public DbSet<OutboundWebhookEndpoint> OutboundWebhookEndpoints => Set<OutboundWebhookEndpoint>();
    public DbSet<IntegrationBot> IntegrationBots => Set<IntegrationBot>();
    public DbSet<IntegrationBotToken> IntegrationBotTokens => Set<IntegrationBotToken>();
    public DbSet<IntegrationBotChannelScope> IntegrationBotChannelScopes => Set<IntegrationBotChannelScope>();
    public DbSet<InstalledPlugin> InstalledPlugins => Set<InstalledPlugin>();
    public DbSet<PluginHistoryGrant> PluginHistoryGrants => Set<PluginHistoryGrant>();
    public DbSet<PluginInteractiveOffer> PluginInteractiveOffers => Set<PluginInteractiveOffer>();
    public DbSet<PluginActionReceipt> PluginActionReceipts => Set<PluginActionReceipt>();
    public DbSet<PluginQuotaCounter> PluginQuotaCounters => Set<PluginQuotaCounter>();
    public DbSet<PluginRegistryInstall> PluginRegistryInstalls => Set<PluginRegistryInstall>();
    public DbSet<PluginRegistryQuarantine> PluginRegistryQuarantines => Set<PluginRegistryQuarantine>();
    public DbSet<Bridge> Bridges => Set<Bridge>();
    public DbSet<BridgeIdentity> BridgeIdentities => Set<BridgeIdentity>();
    public DbSet<BridgeEvent> BridgeEvents => Set<BridgeEvent>();
    public DbSet<FederationTrust> FederationTrusts => Set<FederationTrust>();
    public DbSet<FederationRoom> FederationRooms => Set<FederationRoom>();
    public DbSet<FederationIdentity> FederationIdentities => Set<FederationIdentity>();
    public DbSet<FederationEvent> FederationEvents => Set<FederationEvent>();
    public DbSet<MessageRetentionSettings> MessageRetentionSettings => Set<MessageRetentionSettings>();
    public DbSet<MessageLifecyclePolicy> MessageLifecyclePolicies => Set<MessageLifecyclePolicy>();
    public DbSet<MessageVersion> MessageVersions => Set<MessageVersion>();
    public DbSet<MessageMove> MessageMoves => Set<MessageMove>();
    public DbSet<TenantFilesSettings> TenantFilesSettings => Set<TenantFilesSettings>();
    public DbSet<TenantRateLimitSettings> TenantRateLimitSettings => Set<TenantRateLimitSettings>();
    public DbSet<ProcessSettings> ProcessSettings => Set<ProcessSettings>();
    public DbSet<LinkPreview> LinkPreviews => Set<LinkPreview>();
    public DbSet<MessageLinkPreview> MessageLinkPreviews => Set<MessageLinkPreview>();
    public DbSet<TenantLinkPreviewSettings> TenantLinkPreviewSettings => Set<TenantLinkPreviewSettings>();
    public DbSet<PinnedMessage> PinnedMessages => Set<PinnedMessage>();
    public DbSet<SavedMessage> SavedMessages => Set<SavedMessage>();
    public DbSet<Commitment> Commitments => Set<Commitment>();
    public DbSet<CommitmentChange> CommitmentChanges => Set<CommitmentChange>();
    public DbSet<MessageTask> MessageTasks => Set<MessageTask>();
    public DbSet<MessageTaskAssignee> MessageTaskAssignees => Set<MessageTaskAssignee>();
    public DbSet<MessageTaskChecklistItem> MessageTaskChecklistItems => Set<MessageTaskChecklistItem>();
    public DbSet<FormDefinition> FormDefinitions => Set<FormDefinition>();
    public DbSet<FormSchemaVersion> FormSchemaVersions => Set<FormSchemaVersion>();
    public DbSet<FormSubmission> FormSubmissions => Set<FormSubmission>();
    public DbSet<FormDecision> FormDecisions => Set<FormDecision>();
    public DbSet<AutomationDefinition> AutomationDefinitions => Set<AutomationDefinition>();
    public DbSet<AutomationVersion> AutomationVersions => Set<AutomationVersion>();
    public DbSet<AutomationRun> AutomationRuns => Set<AutomationRun>();
    public DbSet<AutomationStep> AutomationSteps => Set<AutomationStep>();
    public DbSet<IncidentRoom> IncidentRooms => Set<IncidentRoom>();
    public DbSet<IncidentResponder> IncidentResponders => Set<IncidentResponder>();
    public DbSet<IncidentPlaybookStep> IncidentSteps => Set<IncidentPlaybookStep>();
    public DbSet<IncidentTimelineEntry> IncidentTimeline => Set<IncidentTimelineEntry>();
    public DbSet<ConnectorInstallation> ConnectorInstallations => Set<ConnectorInstallation>();
    public DbSet<ConnectorEffect> ConnectorEffects => Set<ConnectorEffect>();
    public DbSet<ConnectorDelivery> ConnectorDeliveries => Set<ConnectorDelivery>();
    public DbSet<ConnectorCheckpoint> ConnectorCheckpoints => Set<ConnectorCheckpoint>();
    public DbSet<McpServer> McpServers => Set<McpServer>();
    public DbSet<McpAuthReference> McpAuthReferences => Set<McpAuthReference>();
    public DbSet<McpTool> McpTools => Set<McpTool>();
    public DbSet<McpToolVersion> McpToolVersions => Set<McpToolVersion>();
    public DbSet<BotMcpGrant> BotMcpGrants => Set<BotMcpGrant>();
    public DbSet<KnowledgeCollection> KnowledgeCollections => Set<KnowledgeCollection>();
    public DbSet<KnowledgePage> KnowledgePages => Set<KnowledgePage>();
    public DbSet<KnowledgePageVersion> KnowledgePageVersions => Set<KnowledgePageVersion>();
    public DbSet<CanvasDocument> CanvasDocuments => Set<CanvasDocument>();
    public DbSet<CanvasUpdate> CanvasUpdates => Set<CanvasUpdate>();
    public DbSet<CanvasSnapshot> CanvasSnapshots => Set<CanvasSnapshot>();
    public DbSet<SemanticChunk> SemanticChunks => Set<SemanticChunk>();
    public DbSet<SemanticSettings> SemanticSettings => Set<SemanticSettings>();
    public DbSet<SemanticUsage> SemanticUsage => Set<SemanticUsage>();
    public DbSet<InboxSnooze> InboxSnoozes => Set<InboxSnooze>();
    public DbSet<ScheduledMessage> ScheduledMessages => Set<ScheduledMessage>();
    public DbSet<Reminder> Reminders => Set<Reminder>();
    public DbSet<ThreadSubscription> ThreadSubscriptions => Set<ThreadSubscription>();
    public DbSet<ChannelTopic> ChannelTopics => Set<ChannelTopic>();
    public DbSet<TopicSubscription> TopicSubscriptions => Set<TopicSubscription>();
    public DbSet<Poll> Polls => Set<Poll>();
    public DbSet<PollOption> PollOptions => Set<PollOption>();
    public DbSet<PollVote> PollVotes => Set<PollVote>();
    public DbSet<Announcement> Announcements => Set<Announcement>();
    public DbSet<AnnouncementAcknowledgement> AnnouncementAcknowledgements => Set<AnnouncementAcknowledgement>();
    public DbSet<ComplianceGrant> ComplianceGrants => Set<ComplianceGrant>();
    public DbSet<LegalHold> LegalHolds => Set<LegalHold>();
    public DbSet<DiscoveryCase> DiscoveryCases => Set<DiscoveryCase>();
    public DbSet<DiscoveryExportRecord> DiscoveryExports => Set<DiscoveryExportRecord>();
    public DbSet<CustodyEvent> CustodyEvents => Set<CustodyEvent>();
    public DbSet<DlpPolicy> DlpPolicies => Set<DlpPolicy>();
    public DbSet<DataLabel> DataLabels => Set<DataLabel>();
    public DbSet<LabelAssignment> LabelAssignments => Set<LabelAssignment>();
    public DbSet<DlpRule> DlpRules => Set<DlpRule>();
    public DbSet<DlpDetector> DlpDetectors => Set<DlpDetector>();
    public DbSet<DlpException> DlpExceptions => Set<DlpException>();
    public DbSet<DlpFalsePositive> DlpFalsePositives => Set<DlpFalsePositive>();
    public DbSet<DlpDecisionRecord> DlpDecisions => Set<DlpDecisionRecord>();
    public DbSet<SiemDestination> SiemDestinations => Set<SiemDestination>();
    public DbSet<SiemDelivery> SiemDeliveries => Set<SiemDelivery>();
    public DbSet<PolicyPackAssignment> PolicyPackAssignments => Set<PolicyPackAssignment>();
    public DbSet<ScopedRoleAssignment> ScopedRoleAssignments => Set<ScopedRoleAssignment>();
    public DbSet<ResourceQuota> ResourceQuotas => Set<ResourceQuota>();
    public DbSet<QuotaCounter> QuotaCounters => Set<QuotaCounter>();
    public DbSet<QuotaAlert> QuotaAlerts => Set<QuotaAlert>();
    public DbSet<StorageLedger> StorageLedgers => Set<StorageLedger>();
    public DbSet<StorageObjectRecord> StorageObjects => Set<StorageObjectRecord>();
    public DbSet<StorageTombstone> StorageTombstones => Set<StorageTombstone>();
    public DbSet<StorageLifecycleJob> StorageJobs => Set<StorageLifecycleJob>();
    public DbSet<ChatBackupDestination> ChatBackupDestinations => Set<ChatBackupDestination>();
    public DbSet<ChatBackupJob> ChatBackupJobs => Set<ChatBackupJob>();
    public DbSet<ChatBackupRun> ChatBackupRuns => Set<ChatBackupRun>();

    public override int SaveChanges()
    {
        DetachContactGroupsForRemovedMembers();
        return base.SaveChanges();
    }

    public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default) =>
        SaveChangesAsync(acceptAllChangesOnSuccess: true, cancellationToken);

    public override async Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        await DetachContactGroupsForRemovedMembersAsync(cancellationToken);
        return await base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
    }

    /// <summary>
    /// B-166: leaving a workspace drops contact-group assignments. The row trigger is the
    /// database backstop; this runs in the same unit of work for the EF path.
    /// </summary>
    private void DetachContactGroupsForRemovedMembers()
    {
        var removed = RemovedWorkspaceMembers();
        if (removed.Count == 0)
        {
            return;
        }

        foreach (var member in removed)
        {
            var assignments = ContactGroupMembers.IgnoreQueryFilters()
                .Where(x => x.TenantId == member.TenantId
                    && x.WorkspaceId == member.WorkspaceId
                    && x.UserId == member.UserId)
                .ToList();
            ContactGroupMembers.RemoveRange(assignments);
        }
    }

    private async Task DetachContactGroupsForRemovedMembersAsync(CancellationToken cancellationToken)
    {
        var removed = RemovedWorkspaceMembers();
        if (removed.Count == 0)
        {
            return;
        }

        foreach (var member in removed)
        {
            var assignments = await ContactGroupMembers.IgnoreQueryFilters()
                .Where(x => x.TenantId == member.TenantId
                    && x.WorkspaceId == member.WorkspaceId
                    && x.UserId == member.UserId)
                .ToListAsync(cancellationToken);
            ContactGroupMembers.RemoveRange(assignments);
        }
    }

    private List<WorkspaceMember> RemovedWorkspaceMembers() =>
        ChangeTracker.Entries<WorkspaceMember>()
            .Where(entry => entry.State == EntityState.Deleted)
            .Select(entry => entry.Entity)
            .ToList();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        ConfigureShared(modelBuilder);
        SearchSql.Configure(modelBuilder);
        ImportModelConfiguration.Configure(modelBuilder, tenantContext);
        StorageLifecycleConfiguration.Configure(modelBuilder, tenantContext);
        ChatBackupConfiguration.Configure(modelBuilder, tenantContext);
        SupportDiagnosticsConfiguration.Configure(modelBuilder, tenantContext);
        ScimModelConfiguration.Configure(modelBuilder, tenantContext);

        modelBuilder.Entity<UserProfile>(entity =>
        {
            entity.ToTable("user_profiles", "identity");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Subject).HasMaxLength(256);
            entity.Property(x => x.Email).HasMaxLength(256);
            entity.Property(x => x.Locale).HasMaxLength(16);
            entity.HasIndex(x => x.Subject).IsUnique();
            entity.HasIndex(x => x.Email);
        });

        modelBuilder.Entity<ExternalIdentity>(entity =>
        {
            entity.ToTable("external_identities", "identity");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Issuer).HasMaxLength(SsoBrokerClaimsReader.MaxIssuerLength);
            entity.Property(x => x.Subject).HasMaxLength(SsoBrokerClaimsReader.MaxSubjectLength);
            entity.Property(x => x.ProviderAlias).HasMaxLength(64);
            entity.Property(x => x.Reason).HasMaxLength(32);
            entity.HasIndex(x => new { x.Issuer, x.Subject }).IsUnique();
            entity.HasIndex(x => x.UserId);
        });

        modelBuilder.Entity<MemberPublicProfile>(entity =>
        {
            entity.ToTable("member_profiles", "identity");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.JobTitle).HasMaxLength(MemberProfileRules.MaxJobTitleLength);
            entity.Property(x => x.About).HasMaxLength(MemberProfileRules.MaxAboutLength);
            entity.Property(x => x.HighlightMessage).HasMaxLength(MemberProfileRules.MaxHighlightLength);
            entity.Property(x => x.AvatarObjectKey).HasMaxLength(512);
            entity.Property(x => x.AvatarContentType).HasMaxLength(64);
            entity.HasIndex(x => new { x.TenantId, x.UserId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<UserStatus>(entity =>
        {
            entity.ToTable("user_statuses", "identity");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.State).HasConversion<string>().HasMaxLength(16);
            entity.Property(x => x.Emoji).HasMaxLength(UserStatusRules.MaxEmojiLength);
            entity.Property(x => x.Text).HasMaxLength(UserStatusRules.MaxTextLength);
            entity.HasIndex(x => new { x.TenantId, x.UserId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<UserVisualPreference>(entity =>
        {
            entity.ToTable("visual_preferences", "identity");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.ChatWallpaperId).HasMaxLength(32);
            entity.Property(x => x.AccentColorId).HasMaxLength(32);
            entity.HasIndex(x => new { x.TenantId, x.UserId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<DesktopDevice>(entity =>
        {
            entity.ToTable("desktop_devices", "identity");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Platform).HasMaxLength(32);
            entity.Property(x => x.AppVersion).HasMaxLength(32);
            entity.HasIndex(x => new { x.TenantId, x.UserId });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<MobileDevice>(entity =>
        {
            entity.ToTable("mobile_devices", "identity");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Platform).HasMaxLength(32);
            entity.Property(x => x.AppVersion).HasMaxLength(32);
            entity.HasIndex(x => new { x.TenantId, x.UserId });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<Workspace>(entity =>
        {
            entity.ToTable("workspaces", "tenancy");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.Name).HasMaxLength(160);
            entity.Property(x => x.Slug).HasMaxLength(120);
            entity.HasIndex(x => x.Slug).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<WorkspaceMember>(entity =>
        {
            entity.ToTable("workspace_members", "tenancy");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Role).HasConversion<string>().HasMaxLength(40);
            entity.HasIndex(x => new { x.TenantId, x.UserId });
            entity.HasIndex(x => new { x.WorkspaceId, x.UserId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<Space>(entity =>
        {
            entity.ToTable("spaces", "directory");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Name).HasMaxLength(120);
            entity.HasIndex(x => new { x.WorkspaceId, x.Order });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<ContactGroup>(entity =>
        {
            entity.ToTable("contact_groups", "directory");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Kind)
                .HasConversion(v => ContactGroupPolicies.ToWire(v), v => ContactGroupPolicies.ParseWire(v))
                .HasMaxLength(16);
            entity.Property(x => x.Name).HasMaxLength(ContactGroupPolicies.MaxNameLength);
            entity.Property(x => x.OwnerUserId).HasConversion(
                v => v.HasValue ? v.Value.Value : (Guid?)null,
                v => v.HasValue ? new UserId(v.Value) : null);
            entity.HasIndex(x => new { x.WorkspaceId, x.Kind, x.Order });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<ContactGroupMember>(entity =>
        {
            entity.ToTable("contact_group_members", "directory");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.HasIndex(x => new { x.GroupId, x.UserId }).IsUnique();
            entity.HasIndex(x => new { x.WorkspaceId, x.UserId });
            entity.HasOne<ContactGroup>()
                .WithMany()
                .HasForeignKey(x => x.GroupId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<ChannelInvite>(entity =>
        {
            entity.ToTable("channel_invites", "directory");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.CreatedByUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.AcceptedByUserId).HasConversion(v => v.HasValue ? v.Value.Value : (Guid?)null, v => v.HasValue ? new UserId(v.Value) : null);
            entity.Property(x => x.RevokedByUserId).HasConversion(v => v.HasValue ? v.Value.Value : (Guid?)null, v => v.HasValue ? new UserId(v.Value) : null);
            entity.Property(x => x.TokenHash).HasMaxLength(64);
            entity.Property(x => x.Email).HasMaxLength(256);
            entity.HasIndex(x => x.TokenHash).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.ChannelId, x.CreatedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<WorkspaceTemplateRecord>(entity =>
        {
            entity.ToTable("workspace_templates", "directory");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.CreatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.TemplateId).HasMaxLength(WorkspaceTemplateRules.MaxIdLength).IsRequired();
            entity.Property(x => x.ManifestJson).HasMaxLength(WorkspaceTemplateRules.MaxManifestBytes).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.TemplateId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<WorkspaceOnboarding>(entity =>
        {
            entity.ToTable("workspace_onboarding", "directory");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Status).HasMaxLength(32).IsRequired();
            entity.Property(x => x.TemplateId).HasMaxLength(WorkspaceTemplateRules.MaxIdLength);
            entity.Property(x => x.ItemsJson).HasMaxLength(8000).IsRequired();
            entity.HasIndex(x => x.WorkspaceId).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<TemplateApplication>(entity =>
        {
            entity.ToTable("template_applications", "directory");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ActorUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.IdempotencyKey).HasMaxLength(WorkspaceTemplateRules.MaxIdempotencyKeyLength).IsRequired();
            entity.Property(x => x.TemplateId).HasMaxLength(WorkspaceTemplateRules.MaxIdLength).IsRequired();
            entity.Property(x => x.ResultJson).HasMaxLength(262_144).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.IdempotencyKey }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<Channel>(entity =>
        {
            entity.ToTable("channels", "conversations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.CreatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Type).HasConversion<string>().HasMaxLength(32);
            entity.Property(x => x.Layout).HasConversion<string>().HasMaxLength(16).HasDefaultValue(ChannelLayout.Stream);
            entity.Property(x => x.E2eeGeneration).HasDefaultValue(0);
            entity.Property(x => x.Name).HasMaxLength(120);
            entity.Property(x => x.Topic).HasMaxLength(250);
            entity.Property(x => x.Title).HasMaxLength(80);
            entity.Property(x => x.ParticipantSetKey).HasMaxLength(400);
            entity.HasIndex(x => new { x.WorkspaceId, x.Name }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.ParticipantSetKey })
                .IsUnique()
                .HasFilter("\"ParticipantSetKey\" IS NOT NULL");
            entity.HasIndex(x => x.SpaceId);
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<ChannelTopic>(entity =>
        {
            entity.ToTable("channel_topics", "conversations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.ConversationId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.CreatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.ClosedBy).HasConversion(v => v.HasValue ? v.Value.Value : (Guid?)null, v => v.HasValue ? new UserId(v.Value) : null);
            entity.Property(x => x.MovedFromChannelId).HasConversion(v => v.HasValue ? v.Value.Value : (Guid?)null, v => v.HasValue ? new ChannelId(v.Value) : null);
            entity.Property(x => x.Title).HasMaxLength(TopicPolicies.MaxTitleLength);
            entity.Property(x => x.Slug).HasMaxLength(TopicPolicies.MaxSlugLength);
            entity.Property(x => x.Tags).HasMaxLength(320);
            entity.Property(x => x.ParticipantIds).HasMaxLength(400);
            entity.Property(x => x.State).HasConversion<string>().HasMaxLength(16);
            entity.HasIndex(x => new { x.TenantId, x.ChannelId, x.Slug }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.ChannelId, x.LastActivityAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<TopicSubscription>(entity =>
        {
            entity.ToTable("topic_subscriptions", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.HasIndex(x => new { x.TenantId, x.UserId, x.TopicId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<ChannelMember>(entity =>
        {
            entity.ToTable("channel_members", "conversations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.HasIndex(x => new { x.ChannelId, x.UserId }).IsUnique();
            entity.HasQueryFilter(x =>
                (!tenantContext.HasTenant || x.TenantId == tenantContext.TenantId)
                && x.LeftAt == null);
        });

        modelBuilder.Entity<E2eeDevice>(entity =>
        {
            entity.ToTable("e2ee_devices", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.PublicJwk).HasMaxLength(E2eeRules.MaxPublicJwkLength).IsRequired();
            entity.Property(x => x.Fingerprint).HasMaxLength(64).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.UserId });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<E2eeBackup>(entity =>
        {
            entity.ToTable("e2ee_backups", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Blob).HasMaxLength(E2eeRules.MaxBackupLength).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.UserId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<E2eeVerification>(entity =>
        {
            entity.ToTable("e2ee_verifications", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Fingerprint).HasMaxLength(64).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.UserId, x.DeviceId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<LiveSession>(entity =>
        {
            entity.ToTable("live_sessions", "conversations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.CreatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.State).HasMaxLength(16).IsRequired();
            entity.Property(x => x.IdempotencyKey).HasMaxLength(200).IsRequired();
            entity.Property(x => x.RequestHash).HasMaxLength(64).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.ChannelId, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.ChannelId })
                .IsUnique()
                .HasFilter($"\"State\" = '{LiveRules.StateActive}'");
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<LiveParticipant>(entity =>
        {
            entity.ToTable("live_participants", "conversations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Reaction).HasMaxLength(16);
            entity.HasIndex(x => new { x.TenantId, x.SessionId, x.UserId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<LiveJoinToken>(entity =>
        {
            entity.ToTable("live_tokens", "conversations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.TokenHash).HasMaxLength(64).IsRequired();
            entity.Property(x => x.Room).HasMaxLength(120).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.TokenHash }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<LiveWorkspacePolicy>(entity =>
        {
            entity.ToTable("live_policies", "conversations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.UpdatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<LiveRecording>(entity =>
        {
            entity.ToTable("live_recordings", "conversations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.StartedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.State).HasMaxLength(16).IsRequired();
            entity.Property(x => x.IdempotencyKey).HasMaxLength(200).IsRequired();
            entity.Property(x => x.RequestHash).HasMaxLength(64).IsRequired();
            entity.Property(x => x.ObjectKey).HasMaxLength(200);
            entity.Property(x => x.ScanStatus).HasMaxLength(16).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.SessionId, x.IdempotencyKey }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<LiveRecordingConsent>(entity =>
        {
            entity.ToTable("live_recording_consents", "conversations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Decision).HasMaxLength(16).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.RecordingId, x.UserId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<LiveTranscript>(entity =>
        {
            entity.ToTable("live_transcripts", "conversations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.StartedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.State).HasMaxLength(16).IsRequired();
            entity.Property(x => x.FailureCode).HasMaxLength(64);
            entity.Property(x => x.Provider).HasMaxLength(16).IsRequired();
            entity.Property(x => x.ProviderRef).HasMaxLength(80);
            entity.Property(x => x.Summary).HasMaxLength(MeetingAiRules.MaxSummaryLength).IsRequired();
            entity.Property(x => x.Confidence).HasMaxLength(16).IsRequired();
            entity.Property(x => x.IdempotencyKey).HasMaxLength(200).IsRequired();
            entity.Property(x => x.RequestHash).HasMaxLength(64).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.SessionId, x.IdempotencyKey }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<LiveTranscriptConsent>(entity =>
        {
            entity.ToTable("live_transcript_consents", "conversations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Decision).HasMaxLength(16).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.TranscriptId, x.UserId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<LiveTranscriptSegment>(entity =>
        {
            entity.ToTable("live_transcript_segments", "conversations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.SpeakerLabel).HasMaxLength(32);
            entity.Property(x => x.Text).HasMaxLength(MeetingAiRules.MaxSegmentLength).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.TranscriptId, x.Ordinal }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<LiveNoteSuggestion>(entity =>
        {
            entity.ToTable("live_note_suggestions", "conversations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.Kind).HasMaxLength(16).IsRequired();
            entity.Property(x => x.Text).HasMaxLength(MeetingAiRules.MaxSuggestionLength).IsRequired();
            entity.Property(x => x.State).HasMaxLength(16).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.TranscriptId });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<Message>(entity =>
        {
            entity.ToTable("messages", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).HasConversion(v => v.Value, v => new MessageId(v));
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.ConversationId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.AuthorId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.DeletedBy).HasConversion(v => v.HasValue ? v.Value.Value : (Guid?)null, v => v.HasValue ? new UserId(v.Value) : null);
            entity.Property(x => x.ReplyToMessageId).HasConversion(v => v.HasValue ? v.Value.Value : (Guid?)null, v => v.HasValue ? new MessageId(v.Value) : null);
            entity.Property(x => x.ForwardedFromMessageId).HasConversion(v => v.HasValue ? v.Value.Value : (Guid?)null, v => v.HasValue ? new MessageId(v.Value) : null);
            entity.Property(x => x.ForwardedFromChannelId).HasConversion(v => v.HasValue ? v.Value.Value : (Guid?)null, v => v.HasValue ? new ChannelId(v.Value) : null);
            entity.Property(x => x.MovedFromMessageId).HasConversion(v => v.HasValue ? v.Value.Value : (Guid?)null, v => v.HasValue ? new MessageId(v.Value) : null);
            entity.Property(x => x.MovedFromChannelId).HasConversion(v => v.HasValue ? v.Value.Value : (Guid?)null, v => v.HasValue ? new ChannelId(v.Value) : null);
            entity.Property(x => x.MovedToMessageId).HasConversion(v => v.HasValue ? v.Value.Value : (Guid?)null, v => v.HasValue ? new MessageId(v.Value) : null);
            entity.Property(x => x.MovedToChannelId).HasConversion(v => v.HasValue ? v.Value.Value : (Guid?)null, v => v.HasValue ? new ChannelId(v.Value) : null);
            entity.Property(x => x.Body).HasMaxLength(8000);
            var searchVector = entity.Property<NpgsqlTsVector>("SearchVector")
                .HasColumnName("search_vector")
                .HasColumnType("tsvector");
            searchVector.Metadata.SetBeforeSaveBehavior(PropertySaveBehavior.Ignore);
            searchVector.Metadata.SetAfterSaveBehavior(PropertySaveBehavior.Ignore);
            entity.HasIndex(x => new { x.ConversationId, x.Sequence }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.ConversationId, x.CreatedAt })
                .HasDatabaseName("ix_messages_tenant_channel_created");
            entity.HasIndex(x => x.ThreadId);
            entity.HasIndex(x => x.ForwardedFromMessageId);
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<MessageThread>(entity =>
        {
            entity.ToTable("threads", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.ParentMessageId).HasConversion(v => v.Value, v => new MessageId(v));
            entity.Property(x => x.CreatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.HasIndex(x => new { x.TenantId, x.ParentMessageId }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.ChannelId });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<Attachment>(entity =>
        {
            entity.ToTable("attachments", "files");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.MessageId).HasConversion(v => v.HasValue ? v.Value.Value : (Guid?)null, v => v.HasValue ? new MessageId(v.Value) : null);
            entity.Property(x => x.UploadedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.FileName).HasMaxLength(AttachmentPolicies.MaxFileNameLength);
            entity.Property(x => x.ContentType).HasMaxLength(160);
            entity.Property(x => x.StorageKey).HasMaxLength(512);
            entity.Property(x => x.ChecksumSha256).HasMaxLength(96);
            entity.Property(x => x.Status).HasConversion<string>().HasMaxLength(32);
            entity.Property(x => x.Kind).HasConversion<string>().HasMaxLength(16).HasDefaultValue(AttachmentKind.File);
            entity.Property(x => x.ReferenceCount).HasDefaultValue(1);
            entity.Property(x => x.DurationMs);
            entity.Property(x => x.Waveform).HasColumnType("jsonb");
            entity.Property(x => x.ThumbnailKey).HasMaxLength(512);
            entity.Property(x => x.Width);
            entity.Property(x => x.Height);
            entity.Property(x => x.ThumbnailStatus).HasConversion<string>().HasMaxLength(16);
            entity.Property(x => x.PageCount);
            entity.Property(x => x.ScanStatus).HasConversion<string>().HasMaxLength(16);
            entity.Property(x => x.ScanEngine).HasMaxLength(32);
            entity.Property(x => x.ScanSignatureVersion).HasMaxLength(32);
            entity.Property(x => x.ScanReason).HasMaxLength(64);
            entity.Property(x => x.ScanAttempts).HasDefaultValue(0);
            entity.HasIndex(x => x.StorageKey);
            entity.HasIndex(x => new { x.TenantId, x.ChannelId, x.MessageId });
            entity.HasIndex(x => new { x.TenantId, x.ScanStatus });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<Reaction>(entity =>
        {
            entity.ToTable("reactions", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.MessageId).HasConversion(v => v.Value, v => new MessageId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Emoji).HasMaxLength(32);
            entity.HasIndex(x => new { x.TenantId, x.MessageId, x.UserId, x.Emoji }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<PinnedMessage>(entity =>
        {
            entity.ToTable("pinned_messages", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.MessageId).HasConversion(v => v.Value, v => new MessageId(v));
            entity.Property(x => x.PinnedByUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.HasIndex(x => new { x.TenantId, x.ChannelId, x.MessageId }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.ChannelId });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<SavedMessage>(entity =>
        {
            entity.ToTable("saved_messages", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.MessageId).HasConversion(v => v.Value, v => new MessageId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.Note).HasMaxLength(SavedMessagePolicies.MaxNoteLength);
            entity.HasIndex(x => new { x.TenantId, x.UserId, x.MessageId }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.UserId, x.CompletedAt, x.CreatedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<Commitment>(entity =>
        {
            entity.ToTable("commitments", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.SourceMessageId).HasConversion(v => v.Value, v => new MessageId(v));
            entity.Property(x => x.OwnerUserId).HasConversion(
                v => v.HasValue ? v.Value.Value : (Guid?)null,
                v => v.HasValue ? new UserId(v.Value) : null);
            entity.Property(x => x.CreatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.ClosedBy).HasConversion(
                v => v.HasValue ? v.Value.Value : (Guid?)null,
                v => v.HasValue ? new UserId(v.Value) : null);
            entity.Property(x => x.Title).HasMaxLength(CommitmentPolicies.MaxTitleLength);
            entity.Property(x => x.Description).HasMaxLength(CommitmentPolicies.MaxDescriptionLength);
            entity.Property(x => x.ExcerptHash).HasMaxLength(64);
            entity.Property(x => x.Method).HasMaxLength(32);
            entity.Property(x => x.AuthzSnapshot).HasMaxLength(CommitmentPolicies.MaxAuthzSnapshotLength);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(CommitmentPolicies.MaxIdempotencyKeyLength);
            entity.HasIndex(x => new { x.TenantId, x.CreatedBy, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.State, x.CreatedAt });
            entity.HasIndex(x => new { x.TenantId, x.OwnerUserId, x.State });
            entity.HasIndex(x => new { x.TenantId, x.SourceMessageId });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<CommitmentChange>(entity =>
        {
            entity.ToTable("commitment_changes", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.ActorUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Action).HasMaxLength(32);
            entity.HasIndex(x => new { x.TenantId, x.CommitmentId, x.At });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<MessageTask>(entity =>
        {
            entity.ToTable("tasks", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.SourceMessageId).HasConversion(v => v.Value, v => new MessageId(v));
            entity.Property(x => x.CreatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.CompletedBy).HasConversion(
                v => v.HasValue ? v.Value.Value : (Guid?)null,
                v => v.HasValue ? new UserId(v.Value) : null);
            entity.Property(x => x.Title).HasMaxLength(TaskPolicies.MaxTitleLength);
            entity.Property(x => x.Description).HasMaxLength(TaskPolicies.MaxDescriptionLength);
            entity.Property(x => x.ExcerptHash).HasMaxLength(64);
            entity.Property(x => x.Method).HasMaxLength(32);
            entity.Property(x => x.AuthzSnapshot).HasMaxLength(TaskPolicies.MaxAuthzSnapshotLength);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(TaskPolicies.MaxIdempotencyKeyLength);
            entity.Property(x => x.Version).IsConcurrencyToken();
            entity.HasIndex(x => new { x.TenantId, x.CreatedBy, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.State, x.CreatedAt });
            entity.HasIndex(x => new { x.TenantId, x.SourceMessageId });
            entity.HasIndex(x => new { x.DueAt, x.OverdueNotifiedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<MessageTaskAssignee>(entity =>
        {
            entity.ToTable("task_assignees", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.HasIndex(x => new { x.TenantId, x.TaskId, x.UserId }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.UserId });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<MessageTaskChecklistItem>(entity =>
        {
            entity.ToTable("task_checklist_items", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.Text).HasMaxLength(TaskPolicies.MaxChecklistTextLength);
            entity.HasIndex(x => new { x.TenantId, x.TaskId, x.Position });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<FormDefinition>(entity =>
        {
            entity.ToTable("forms", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.CreatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Title).HasMaxLength(FormPolicies.MaxTitleLength);
            entity.Property(x => x.DraftSchemaJson).HasColumnType("jsonb");
            entity.Property(x => x.IdempotencyKey).HasMaxLength(FormPolicies.MaxIdempotencyKeyLength);
            entity.HasIndex(x => new { x.TenantId, x.CreatedBy, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.ChannelId, x.Status, x.UpdatedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<FormSchemaVersion>(entity =>
        {
            entity.ToTable("form_versions", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.PublishedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.SchemaJson).HasColumnType("jsonb");
            entity.HasIndex(x => new { x.TenantId, x.FormId, x.Version }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<FormSubmission>(entity =>
        {
            entity.ToTable("form_submissions", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.SubmittedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.AnswersJson).HasColumnType("jsonb");
            entity.Property(x => x.IdempotencyKey).HasMaxLength(FormPolicies.MaxIdempotencyKeyLength);
            entity.Property(x => x.TitleSnapshot).HasMaxLength(FormPolicies.MaxTitleLength);
            entity.HasIndex(x => new { x.TenantId, x.SubmittedBy, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.FormId, x.SubmittedAt });
            entity.HasIndex(x => new { x.TenantId, x.RetainUntil, x.AnswersPurged });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<FormDecision>(entity =>
        {
            entity.ToTable("form_decisions", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.ActorUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Decision).HasMaxLength(16);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(FormPolicies.MaxIdempotencyKeyLength);
            entity.HasIndex(x => new { x.TenantId, x.ActorUserId, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.SubmissionId, x.ActorUserId }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.SubmissionId, x.Version });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<AutomationDefinition>(entity =>
        {
            entity.ToTable("definitions", "automation");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.CreatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.IdentityUserId).HasConversion(
                v => v.HasValue ? v.Value.Value : (Guid?)null,
                v => v.HasValue ? new UserId(v.Value) : null);
            entity.Property(x => x.Name).HasMaxLength(AutomationPolicies.MaxNameLength);
            entity.Property(x => x.DraftJson).HasColumnType("jsonb");
            entity.Property(x => x.TriggerType).HasMaxLength(32);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(AutomationPolicies.MaxIdempotencyKeyLength);
            entity.Property(x => x.WebhookTokenHash).HasMaxLength(64);
            entity.HasIndex(x => new { x.TenantId, x.CreatedBy, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.Enabled, x.UpdatedAt });
            entity.HasIndex(x => new { x.TriggerType, x.NextRunAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<AutomationVersion>(entity =>
        {
            entity.ToTable("versions", "automation");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.PublishedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.DefinitionJson).HasColumnType("jsonb");
            entity.Property(x => x.CapabilitiesJson).HasColumnType("jsonb");
            entity.HasIndex(x => new { x.TenantId, x.AutomationId, x.Version }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<AutomationRun>(entity =>
        {
            entity.ToTable("runs", "automation");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.EventId).HasMaxLength(80);
            entity.Property(x => x.EventJson).HasColumnType("jsonb");
            entity.Property(x => x.IdempotencyKey).HasMaxLength(64);
            entity.Property(x => x.ErrorCode).HasMaxLength(40);
            entity.HasIndex(x => new { x.TenantId, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.AutomationId, x.CreatedAt });
            entity.HasIndex(x => new { x.Status, x.CreatedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<AutomationStep>(entity =>
        {
            entity.ToTable("steps", "automation");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.ActionType).HasMaxLength(32);
            entity.Property(x => x.ErrorCode).HasMaxLength(40);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(64);
            entity.Property(x => x.LogJson).HasColumnType("jsonb");
            entity.HasIndex(x => new { x.TenantId, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.RunId, x.ActionIndex });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<IncidentRoom>(entity =>
        {
            entity.ToTable("rooms", "incident");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.CommanderUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.CreatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.TemplateKey).HasMaxLength(16);
            entity.Property(x => x.Title).HasMaxLength(IncidentPolicies.MaxTitleLength);
            entity.Property(x => x.Severity).HasMaxLength(8);
            entity.Property(x => x.Status).HasMaxLength(16);
            entity.Property(x => x.CorrelationId).HasMaxLength(IncidentPolicies.MaxCorrelationLength);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(IncidentPolicies.MaxIdempotencyKeyLength);
            entity.Property(x => x.PostmortemJson).HasColumnType("jsonb");
            entity.HasIndex(x => new { x.TenantId, x.CreatedBy, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.ChannelId }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.Status });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<IncidentResponder>(entity =>
        {
            entity.ToTable("responders", "incident");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Role).HasMaxLength(16);
            entity.HasIndex(x => new { x.TenantId, x.IncidentId, x.UserId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<IncidentPlaybookStep>(entity =>
        {
            entity.ToTable("steps", "incident");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.OwnerUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Code).HasMaxLength(32);
            entity.Property(x => x.Status).HasMaxLength(16);
            entity.Property(x => x.EvidenceKind).HasMaxLength(16);
            entity.Property(x => x.ErrorCode).HasMaxLength(40);
            entity.HasIndex(x => new { x.TenantId, x.IncidentId, x.StepIndex }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<IncidentTimelineEntry>(entity =>
        {
            entity.ToTable("timeline", "incident");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.Kind).HasMaxLength(16);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(IncidentPolicies.MaxIdempotencyKeyLength);
            entity.HasIndex(x => new { x.TenantId, x.IncidentId, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.IncidentId, x.Kind, x.SourceId });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<ConnectorInstallation>(entity =>
        {
            entity.ToTable("installations", "connectors");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.CreatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.IdentityUserId).HasConversion(
                v => v.HasValue ? v.Value.Value : (Guid?)null,
                v => v.HasValue ? new UserId(v.Value) : null);
            entity.Property(x => x.Provider).HasMaxLength(16);
            entity.Property(x => x.OpaqueKey).HasMaxLength(64);
            entity.Property(x => x.Status).HasMaxLength(16);
            entity.Property(x => x.DestinationKind).HasMaxLength(16);
            entity.Property(x => x.Scopes).HasColumnType("text[]").IsRequired();
            entity.Property(x => x.AllowlistHosts).HasColumnType("text[]").IsRequired();
            entity.Property(x => x.BaseUrl).HasMaxLength(200);
            entity.Property(x => x.ClientId).HasMaxLength(80);
            entity.Property(x => x.OauthStateHash).HasMaxLength(64);
            entity.Property(x => x.Circuit).HasMaxLength(16);
            entity.Property(x => x.LastErrorCode).HasMaxLength(40);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(ConnectorPolicies.MaxIdempotencyKeyLength);
            MapEncryptedSecret(entity.OwnsOne(x => x.AccessToken), "AccessToken");
            MapEncryptedSecret(entity.OwnsOne(x => x.RefreshToken), "RefreshToken");
            MapEncryptedSecret(entity.OwnsOne(x => x.OauthVerifier), "OauthVerifier");
            entity.HasIndex(x => x.OpaqueKey).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.CreatedBy, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.Status });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<ConnectorEffect>(entity =>
        {
            entity.ToTable("effects", "connectors");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.ExternalEventId).HasMaxLength(ConnectorPolicies.MaxExternalIdLength);
            entity.Property(x => x.DestinationKind).HasMaxLength(16);
            entity.HasIndex(x => new { x.InstallationId, x.ExternalEventId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<ConnectorDelivery>(entity =>
        {
            entity.ToTable("deliveries", "connectors");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.Direction).HasMaxLength(16);
            entity.Property(x => x.Status).HasMaxLength(16);
            entity.Property(x => x.ErrorCode).HasMaxLength(40);
            entity.HasIndex(x => new { x.TenantId, x.InstallationId, x.CreatedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<ConnectorCheckpoint>(entity =>
        {
            entity.ToTable("checkpoints", "connectors");
            entity.HasKey(x => x.InstallationId);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.Cursor).HasMaxLength(80);
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<McpServer>(entity =>
        {
            entity.ToTable("mcp_servers", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.CreatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Name).HasMaxLength(McpPolicies.MaxNameLength);
            entity.Property(x => x.Endpoint).HasMaxLength(McpPolicies.MaxEndpointLength);
            entity.Property(x => x.Transport).HasMaxLength(32);
            entity.Property(x => x.ProtocolVersion).HasMaxLength(32);
            entity.Property(x => x.Status).HasMaxLength(16);
            entity.Property(x => x.Allowlist).HasColumnType("text[]");
            entity.Property(x => x.Circuit).HasMaxLength(16);
            entity.Property(x => x.LastError).HasMaxLength(64);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(80);
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.CreatedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<McpAuthReference>(entity =>
        {
            entity.ToTable("mcp_auth_references", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Kind).HasMaxLength(32);
            entity.Property(x => x.Audience).HasMaxLength(McpPolicies.MaxEndpointLength);
            entity.Property(x => x.Resource).HasMaxLength(McpPolicies.MaxEndpointLength);
            MapEncryptedSecret(entity.OwnsOne(x => x.Secret), "Secret");
            entity.HasIndex(x => new { x.TenantId, x.ServerId, x.RevokedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<McpTool>(entity =>
        {
            entity.ToTable("mcp_tools", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Name).HasMaxLength(McpPolicies.MaxNameLength);
            entity.Property(x => x.Description).HasMaxLength(McpPolicies.MaxDescriptionLength);
            entity.Property(x => x.ImpactClass).HasMaxLength(32);
            entity.Property(x => x.Status).HasMaxLength(16);
            entity.Property(x => x.SchemaHash).HasMaxLength(64);
            entity.Property(x => x.ApprovedSchemaHash).HasMaxLength(64);
            entity.HasIndex(x => new { x.TenantId, x.ServerId, x.Name }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<McpToolVersion>(entity =>
        {
            entity.ToTable("mcp_tool_versions", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.SchemaJson).HasColumnType("jsonb");
            entity.Property(x => x.SchemaHash).HasMaxLength(64);
            entity.HasIndex(x => new { x.TenantId, x.ToolId, x.SchemaHash }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BotMcpGrant>(entity =>
        {
            entity.ToTable("bot_mcp_grants", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.GrantedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Operation).HasMaxLength(McpPolicies.MaxNameLength);
            entity.Property(x => x.SchemaHash).HasMaxLength(64);
            entity.Property(x => x.Classification).HasMaxLength(16);
            entity.Property(x => x.ChannelIds).HasColumnType("uuid[]");
            entity.Property(x => x.UserIds).HasColumnType("uuid[]");
            entity.HasIndex(x => new { x.TenantId, x.BotId, x.ToolId, x.RevokedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<KnowledgeCollection>(entity =>
        {
            entity.ToTable("collections", "knowledge");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.CreatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Title).HasMaxLength(KnowledgePolicies.MaxTitleLength);
            entity.Property(x => x.Slug).HasMaxLength(KnowledgePolicies.MaxSlugLength);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(KnowledgePolicies.MaxIdempotencyKeyLength);
            entity.HasIndex(x => new { x.TenantId, x.CreatedBy, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.ScopeKind, x.ScopeId, x.Slug })
                .IsUnique()
                .HasFilter("\"DeletedAt\" IS NULL");
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<KnowledgePage>(entity =>
        {
            entity.ToTable("pages", "knowledge");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.CreatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.UpdatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Title).HasMaxLength(KnowledgePolicies.MaxTitleLength);
            entity.Property(x => x.Slug).HasMaxLength(KnowledgePolicies.MaxSlugLength);
            entity.Property(x => x.Body).HasMaxLength(KnowledgePolicies.MaxBodyLength);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(KnowledgePolicies.MaxIdempotencyKeyLength);
            entity.Property(x => x.Version).IsConcurrencyToken();
            entity.HasIndex(x => new { x.TenantId, x.CreatedBy, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.CollectionId, x.Slug })
                .IsUnique()
                .HasFilter("\"DeletedAt\" IS NULL");
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.DeletedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<KnowledgePageVersion>(entity =>
        {
            entity.ToTable("page_versions", "knowledge");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.ActorUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Title).HasMaxLength(KnowledgePolicies.MaxTitleLength);
            entity.Property(x => x.Body).HasMaxLength(KnowledgePolicies.MaxBodyLength);
            entity.Property(x => x.Action).HasMaxLength(32);
            entity.HasIndex(x => new { x.TenantId, x.PageId, x.Version }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<CanvasDocument>(entity =>
        {
            entity.ToTable("canvas_documents", "knowledge");
            entity.HasKey(x => x.PageId);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.UpdatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.State).HasColumnType("bytea");
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<CanvasUpdate>(entity =>
        {
            entity.ToTable("canvas_updates", "knowledge");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.AuthorUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.IdempotencyKey).HasMaxLength(KnowledgePolicies.MaxIdempotencyKeyLength);
            entity.Property(x => x.Payload).HasColumnType("bytea");
            entity.HasIndex(x => new { x.TenantId, x.PageId, x.Epoch, x.Seq }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.PageId, x.Epoch, x.AuthorUserId, x.IdempotencyKey }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<CanvasSnapshot>(entity =>
        {
            entity.ToTable("canvas_snapshots", "knowledge");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.ActorUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Body).HasMaxLength(KnowledgePolicies.MaxBodyLength);
            entity.Property(x => x.State).HasColumnType("bytea");
            entity.HasIndex(x => new { x.TenantId, x.PageId, x.CreatedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<SemanticChunk>(entity =>
        {
            entity.ToTable("semantic_chunks", "search");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Text).HasMaxLength(SemanticPolicies.ChunkLength);
            entity.Property(x => x.ContentHash).HasMaxLength(64);
            entity.Property(x => x.Embedding).HasMaxLength(400);
            entity.HasIndex(x => new { x.TenantId, x.SourceKind, x.SourceId, x.ChunkIndex }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.DeletedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<SemanticSettings>(entity =>
        {
            entity.ToTable("semantic_settings", "search");
            entity.HasKey(x => x.WorkspaceId);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.HasIndex(x => x.TenantId);
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<SemanticUsage>(entity =>
        {
            entity.ToTable("semantic_usage", "search");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Outcome).HasMaxLength(32);
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.UserId, x.CreatedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<InboxSnooze>(entity =>
        {
            entity.ToTable("inbox_snoozes", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.ItemKey).HasMaxLength(InboxPolicies.MaxItemKeyLength);
            entity.HasIndex(x => new { x.TenantId, x.UserId, x.ItemKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.UserId, x.WorkspaceId, x.SnoozeUntil });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<ScheduledMessage>(entity =>
        {
            entity.ToTable("scheduled_messages", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.AuthorId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.ReplyToMessageId).HasConversion(
                v => v.HasValue ? v.Value.Value : (Guid?)null,
                v => v.HasValue ? new MessageId(v.Value) : null);
            entity.Property(x => x.PlannedMessageId).HasConversion(v => v.Value, v => new MessageId(v));
            entity.Property(x => x.SentMessageId).HasConversion(
                v => v.HasValue ? v.Value.Value : (Guid?)null,
                v => v.HasValue ? new MessageId(v.Value) : null);
            entity.Property(x => x.Body).HasMaxLength(MessageBodyPolicies.MaxLength);
            entity.Property(x => x.TimeZone).HasMaxLength(SchedulePolicies.MaxTimeZoneLength);
            entity.Property(x => x.Status).HasMaxLength(32);
            entity.Property(x => x.ClientIdempotencyKey).HasMaxLength(SchedulePolicies.MaxIdempotencyKeyLength);
            entity.Property(x => x.SendIdempotencyKey).HasMaxLength(SchedulePolicies.MaxIdempotencyKeyLength);
            entity.Property(x => x.FailureCode).HasMaxLength(64);
            entity.HasIndex(x => new { x.TenantId, x.AuthorId, x.ClientIdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.Status, x.SendAtUtc });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<Reminder>(entity =>
        {
            entity.ToTable("reminders", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.ChannelId).HasConversion(
                v => v.HasValue ? v.Value.Value : (Guid?)null,
                v => v.HasValue ? new ChannelId(v.Value) : null);
            entity.Property(x => x.MessageId).HasConversion(
                v => v.HasValue ? v.Value.Value : (Guid?)null,
                v => v.HasValue ? new MessageId(v.Value) : null);
            entity.Property(x => x.Note).HasMaxLength(SchedulePolicies.MaxNoteLength);
            entity.Property(x => x.TimeZone).HasMaxLength(SchedulePolicies.MaxTimeZoneLength);
            entity.Property(x => x.TargetKind).HasMaxLength(16);
            entity.Property(x => x.Status).HasMaxLength(32);
            entity.Property(x => x.ClientIdempotencyKey).HasMaxLength(SchedulePolicies.MaxIdempotencyKeyLength);
            entity.Property(x => x.FailureCode).HasMaxLength(64);
            entity.HasIndex(x => new { x.TenantId, x.UserId, x.ClientIdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.Status, x.RemindAtUtc });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<Poll>(entity =>
        {
            entity.ToTable("polls", "messaging");
            entity.HasKey(x => x.MessageId);
            entity.Property(x => x.MessageId).HasConversion(v => v.Value, v => new MessageId(v));
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.CreatedByUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Question).HasMaxLength(PollPolicies.MaxQuestionLength);
            entity.HasIndex(x => new { x.TenantId, x.ChannelId });
            entity.HasIndex(x => new { x.TenantId, x.ClosedAt, x.ClosesAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<PollOption>(entity =>
        {
            entity.ToTable("poll_options", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.PollId).HasConversion(v => v.Value, v => new MessageId(v));
            entity.Property(x => x.Text).HasMaxLength(PollPolicies.MaxOptionLength);
            entity.HasIndex(x => new { x.TenantId, x.PollId, x.Position }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<PollVote>(entity =>
        {
            entity.ToTable("poll_votes", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.PollId).HasConversion(v => v.Value, v => new MessageId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.HasIndex(x => new { x.TenantId, x.PollId, x.OptionId, x.UserId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<Announcement>(entity =>
        {
            entity.ToTable("announcements", "messaging");
            entity.HasKey(x => x.MessageId);
            entity.Property(x => x.MessageId).HasConversion(v => v.Value, v => new MessageId(v));
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.CreatedByUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.HasIndex(x => new { x.TenantId, x.ChannelId });
            entity.HasIndex(x => new { x.TenantId, x.RequiresAcknowledgement, x.ClosedAt, x.AcknowledgeBy });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<AnnouncementAcknowledgement>(entity =>
        {
            entity.ToTable("announcement_acknowledgements", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.MessageId).HasConversion(v => v.Value, v => new MessageId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.HasIndex(x => new { x.TenantId, x.MessageId, x.UserId }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.ChannelId, x.MessageId });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<MessageMention>(entity =>
        {
            entity.ToTable("message_mentions", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.MessageId).HasConversion(v => v.Value, v => new MessageId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.MentionedUserId).HasConversion(
                v => v.HasValue ? v.Value.Value : (Guid?)null,
                v => v.HasValue ? new UserId(v.Value) : null);
            entity.Property(x => x.Kind).HasConversion<string>().HasMaxLength(16);
            entity.HasIndex(x => new { x.TenantId, x.MessageId });
            entity.HasIndex(x => new { x.TenantId, x.ChannelId, x.MentionedUserId });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<ReadCursor>(entity =>
        {
            entity.ToTable("read_cursors", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.HasIndex(x => new { x.ChannelId, x.UserId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<ConversationSequence>(entity =>
        {
            entity.ToTable("conversation_sequences", "messaging");
            entity.HasKey(x => new { x.TenantId, x.ConversationId });
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.ConversationId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<IdempotencyEntry>(entity =>
        {
            entity.ToTable("idempotency", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.Key).HasMaxLength(200);
            entity.Property(x => x.RequestHash).HasMaxLength(96);
            entity.HasIndex(x => new { x.TenantId, x.Key }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<OutboxMessage>(entity =>
        {
            entity.ToTable("outbox_messages", "building_blocks");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.Type).HasMaxLength(200);
            entity.HasIndex(x => new { x.ProcessedAt, x.OccurredAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<AuditEvent>(entity =>
        {
            entity.ToTable("audit_events", "audit");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.ActorUserId).HasConversion(v => v.HasValue ? v.Value.Value : (Guid?)null, v => v.HasValue ? new UserId(v.Value) : null);
            entity.Property(x => x.Action).HasMaxLength(100);
            entity.Property(x => x.EntityType).HasMaxLength(100);
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<ContentAuditSettings>(entity =>
        {
            entity.ToTable("content_audit_settings", "audit");
            entity.HasKey(x => x.TenantId);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.Enabled).HasDefaultValue(true);
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BrandSettings>(entity =>
        {
            entity.ToTable("brand_settings", "directory");
            entity.HasKey(x => x.TenantId);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.DisplayName).HasMaxLength(BrandingRules.MaxNameLength);
            entity.Property(x => x.BrandColor).HasMaxLength(7);
            entity.Property(x => x.AccentColor).HasMaxLength(7);
            entity.Property(x => x.LogoLightKey).HasMaxLength(200);
            entity.Property(x => x.LogoDarkKey).HasMaxLength(200);
            entity.Property(x => x.FaviconKey).HasMaxLength(200);
            entity.Property(x => x.LogoLightContentType).HasMaxLength(80);
            entity.Property(x => x.LogoDarkContentType).HasMaxLength(80);
            entity.Property(x => x.FaviconContentType).HasMaxLength(80);
            entity.Property(x => x.PreviousJson).HasColumnType("jsonb");
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<AiUsageRecord>(entity =>
        {
            entity.ToTable("usage_records", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Provider).HasMaxLength(80);
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<AiSettings>(entity =>
        {
            entity.ToTable("settings", "ai");
            entity.HasKey(x => x.WorkspaceId);
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.Provider).HasMaxLength(60);
            MapEncryptedSecret(entity.OwnsOne(x => x.OpenRouterApiKey), "OpenRouterApiKey");
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<AiBotDefinition>(entity =>
        {
            entity.ToTable("bot_definitions", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.PrincipalUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.OwnerUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            entity.Property(x => x.Name).HasMaxLength(AiBotCatalogPolicies.MaxNameLength);
            entity.Property(x => x.Description).HasMaxLength(AiBotCatalogPolicies.MaxDescriptionLength);
            entity.Property(x => x.AvatarKey).HasMaxLength(AiBotCatalogPolicies.MaxAvatarKeyLength);
            entity.Property(x => x.SystemPrompt).HasMaxLength(AiBotCatalogPolicies.MaxPromptLength);
            entity.Property(x => x.GuardrailPolicyVersion).HasMaxLength(AiBotCatalogPolicies.MaxPolicyLength);
            entity.Property(x => x.SkillVersionIds).HasColumnType("uuid[]");
            entity.Property(x => x.KnowledgeGrantIds).HasColumnType("uuid[]");
            entity.Property(x => x.McpToolGrantIds).HasColumnType("uuid[]");
            entity.Property(x => x.DailyBudgetUsd).HasPrecision(12, 4);
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<AiBotVersion>(entity =>
        {
            entity.ToTable("bot_versions", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.PublishedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Name).HasMaxLength(AiBotCatalogPolicies.MaxNameLength);
            entity.Property(x => x.Description).HasMaxLength(AiBotCatalogPolicies.MaxDescriptionLength);
            entity.Property(x => x.AvatarKey).HasMaxLength(AiBotCatalogPolicies.MaxAvatarKeyLength);
            entity.Property(x => x.SystemPrompt).HasMaxLength(AiBotCatalogPolicies.MaxPromptLength);
            entity.Property(x => x.PromptSha256).HasMaxLength(64);
            entity.Property(x => x.GuardrailPolicyVersion).HasMaxLength(AiBotCatalogPolicies.MaxPolicyLength);
            entity.Property(x => x.SkillVersionIds).HasColumnType("uuid[]");
            entity.Property(x => x.KnowledgeGrantIds).HasColumnType("uuid[]");
            entity.Property(x => x.McpToolGrantIds).HasColumnType("uuid[]");
            entity.Property(x => x.DailyBudgetUsd).HasPrecision(12, 4);
            entity.HasIndex(x => new { x.TenantId, x.BotId, x.VersionNumber }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<AiBotChannelScope>(entity =>
        {
            entity.ToTable("bot_channel_scopes", "ai");
            entity.HasKey(x => x.Id).HasName("PK_ai_bot_channel_scopes");
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.HasIndex(x => new { x.TenantId, x.BotId, x.VersionNumber, x.ChannelId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<AiModelBinding>(entity =>
        {
            entity.ToTable("model_bindings", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Provider).HasMaxLength(40);
            entity.Property(x => x.ModelId).HasMaxLength(AiBotCatalogPolicies.MaxModelIdLength);
            entity.Property(x => x.ParametersJson).HasColumnType("jsonb");
            entity.Property(x => x.FallbackModelId).HasMaxLength(AiBotCatalogPolicies.MaxModelIdLength);
            entity.Property(x => x.DataClass).HasMaxLength(16);
            entity.HasIndex(x => new { x.TenantId, x.BotId, x.VersionNumber }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<AiSkillDefinition>(entity =>
        {
            entity.ToTable("skill_definitions", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.OwnerUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            entity.Property(x => x.Slug).HasMaxLength(AiSkillCatalogPolicies.MaxSlugLength);
            entity.Property(x => x.Name).HasMaxLength(AiSkillCatalogPolicies.MaxNameLength);
            entity.Property(x => x.Description).HasMaxLength(AiSkillCatalogPolicies.MaxDescriptionLength);
            entity.Property(x => x.Instructions).HasMaxLength(AiSkillCatalogPolicies.MaxInstructionsLength);
            entity.Property(x => x.ArgumentsSchemaJson).HasColumnType("jsonb");
            entity.Property(x => x.ExamplesJson).HasColumnType("jsonb");
            entity.Property(x => x.Compatibility).HasMaxLength(AiSkillCatalogPolicies.MaxCompatibilityLength);
            entity.Property(x => x.Classification).HasMaxLength(16);
            entity.Property(x => x.KnowledgeGrantIds).HasColumnType("uuid[]");
            entity.Property(x => x.McpToolGrantIds).HasColumnType("uuid[]");
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.Slug }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<AiSkillVersion>(entity =>
        {
            entity.ToTable("skill_versions", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.OwnerUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.PublishedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Slug).HasMaxLength(AiSkillCatalogPolicies.MaxSlugLength);
            entity.Property(x => x.Name).HasMaxLength(AiSkillCatalogPolicies.MaxNameLength);
            entity.Property(x => x.Description).HasMaxLength(AiSkillCatalogPolicies.MaxDescriptionLength);
            entity.Property(x => x.Instructions).HasMaxLength(AiSkillCatalogPolicies.MaxInstructionsLength);
            entity.Property(x => x.InstructionsSha256).HasMaxLength(64);
            entity.Property(x => x.ArgumentsSchemaJson).HasColumnType("jsonb");
            entity.Property(x => x.ExamplesJson).HasColumnType("jsonb");
            entity.Property(x => x.Compatibility).HasMaxLength(AiSkillCatalogPolicies.MaxCompatibilityLength);
            entity.Property(x => x.Classification).HasMaxLength(16);
            entity.Property(x => x.KnowledgeGrantIds).HasColumnType("uuid[]");
            entity.Property(x => x.McpToolGrantIds).HasColumnType("uuid[]");
            entity.HasIndex(x => new { x.TenantId, x.SkillId, x.VersionNumber }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BotKnowledgeSource>(entity =>
        {
            entity.ToTable("knowledge_sources", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.OwnerUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Kind).HasConversion<string>().HasMaxLength(8);
            entity.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            entity.Property(x => x.Name).HasMaxLength(BotKnowledgePolicies.MaxNameLength);
            entity.Property(x => x.Classification).HasMaxLength(16);
            entity.Property(x => x.Checksum).HasMaxLength(64);
            entity.Property(x => x.ContentSha256).HasMaxLength(64);
            entity.Property(x => x.EmbeddingProfile).HasMaxLength(16);
            entity.Property(x => x.ProjectorVersion).HasMaxLength(16);
            entity.Property(x => x.LastError).HasMaxLength(64);
            entity.Property(x => x.Locator).HasMaxLength(BotKnowledgePolicies.MaxUrlLength);
            entity.Property(x => x.PurgeEvidence).HasMaxLength(64);
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.CreatedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BotKnowledgeSourceVersion>(entity =>
        {
            entity.ToTable("knowledge_source_versions", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ContentSha256).HasMaxLength(64);
            entity.Property(x => x.Text).HasMaxLength(BotKnowledgePolicies.MaxTextLength);
            entity.Property(x => x.Checksum).HasMaxLength(64);
            entity.Property(x => x.EmbeddingProfile).HasMaxLength(16);
            entity.HasIndex(x => new { x.TenantId, x.SourceId, x.VersionNumber }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BotKnowledgeChunk>(entity =>
        {
            entity.ToTable("knowledge_chunks", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Text).HasMaxLength(400);
            entity.Property(x => x.ContentHash).HasMaxLength(64);
            entity.Property(x => x.Embedding).HasMaxLength(400);
            entity.Property(x => x.EmbeddingProfile).HasMaxLength(16);
            entity.HasIndex(x => new { x.TenantId, x.SourceId, x.VersionNumber, x.ChunkIndex }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BotKnowledgeIngestionJob>(entity =>
        {
            entity.ToTable("knowledge_ingestion_jobs", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            entity.Property(x => x.Error).HasMaxLength(64);
            entity.HasIndex(x => new { x.TenantId, x.SourceId, x.CreatedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BotKnowledgeGrant>(entity =>
        {
            entity.ToTable("bot_knowledge_grants", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.GrantedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.HasIndex(x => new { x.TenantId, x.BotId, x.SourceId, x.RevokedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BotRun>(entity =>
        {
            entity.ToTable("bot_runs", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ActorUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.DelegatorUserId).HasConversion(
                v => v.HasValue ? v.Value.Value : (Guid?)null,
                v => v.HasValue ? new UserId(v.Value) : null);
            entity.Property(x => x.PromptSha256).HasMaxLength(BotAuditPolicies.MaxHashLength);
            entity.Property(x => x.Provider).HasMaxLength(BotAuditPolicies.MaxProviderLength);
            entity.Property(x => x.ModelId).HasMaxLength(BotAuditPolicies.MaxModelLength);
            entity.Property(x => x.ParametersHash).HasMaxLength(BotAuditPolicies.MaxHashLength);
            entity.Property(x => x.PolicyVersion).HasMaxLength(BotAuditPolicies.MaxPolicyLength);
            entity.Property(x => x.Status).HasMaxLength(16);
            entity.Property(x => x.StopReason).HasMaxLength(32);
            entity.Property(x => x.SkillVersionIds).HasColumnType("uuid[]");
            entity.Property(x => x.KnowledgeGrantIds).HasColumnType("uuid[]");
            entity.Property(x => x.McpToolGrantIds).HasColumnType("uuid[]");
            entity.Property(x => x.Omitted).HasColumnType("text[]");
            entity.Property(x => x.EstimatedCostUsd).HasPrecision(12, 4);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(80);
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.CreatedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BotConversationRun>(entity =>
        {
            entity.ToTable("bot_conversation_runs", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ActorUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.Trigger).HasMaxLength(16);
            entity.Property(x => x.Question).HasMaxLength(4000);
            entity.Property(x => x.Status).HasMaxLength(24);
            entity.Property(x => x.StopReason).HasMaxLength(32);
            entity.Property(x => x.ErrorCode).HasMaxLength(BotRuntimePolicies.MaxErrorLength);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(BotRuntimePolicies.IdempotencyKeyLength);
            entity.Property(x => x.RequestHash).HasMaxLength(64);
            entity.Property(x => x.CitationsJson).HasColumnType("jsonb");
            entity.Property(x => x.PendingToolJson).HasColumnType("jsonb");
            entity.Property(x => x.ProgressJson).HasColumnType("jsonb");
            entity.Property(x => x.CostUsd).HasPrecision(18, 8);
            entity.Property(x => x.ToolsUsed).HasColumnType("text[]");
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.Status });
            entity.HasIndex(x => new { x.Status, x.LeaseUntil });
            entity.HasIndex(x => new { x.TenantId, x.ResultMessageId });
            entity.HasIndex(x => new { x.TenantId, x.BotId, x.CreatedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BotRunStep>(entity =>
        {
            entity.ToTable("bot_run_steps", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Kind).HasMaxLength(16);
            entity.Property(x => x.Status).HasMaxLength(32);
            entity.Property(x => x.Summary).HasMaxLength(BotAuditPolicies.MaxSummaryLength);
            entity.HasIndex(x => new { x.TenantId, x.RunId, x.Ordinal });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BotToolCall>(entity =>
        {
            entity.ToTable("bot_tool_calls", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ToolName).HasMaxLength(BotAuditPolicies.MaxToolNameLength);
            entity.Property(x => x.SchemaHash).HasMaxLength(BotAuditPolicies.MaxHashLength);
            entity.Property(x => x.Status).HasMaxLength(16);
            entity.Property(x => x.Effect).HasMaxLength(16);
            entity.Property(x => x.ArgumentsJson).HasColumnType("jsonb");
            entity.Property(x => x.ResultJson).HasColumnType("jsonb");
            entity.HasIndex(x => new { x.TenantId, x.RunId });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BotApproval>(entity =>
        {
            entity.ToTable("bot_approvals", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ActorUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Decision).HasMaxLength(16);
            entity.Property(x => x.ReasonCode).HasMaxLength(BotAuditPolicies.MaxReasonLength);
            entity.HasIndex(x => new { x.TenantId, x.RunId });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BotPolicyDecision>(entity =>
        {
            entity.ToTable("bot_policy_decisions", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.PolicyVersion).HasMaxLength(BotAuditPolicies.MaxPolicyLength);
            entity.Property(x => x.ReasonCode).HasMaxLength(BotAuditPolicies.MaxReasonLength);
            entity.Property(x => x.Outcome).HasMaxLength(16);
            entity.HasIndex(x => new { x.TenantId, x.RunId });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BotRunTranscript>(entity =>
        {
            entity.ToTable("bot_run_transcripts", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Body).HasMaxLength(BotAuditPolicies.MaxTranscriptLength);
            entity.HasIndex(x => new { x.TenantId, x.RunId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BotRunReport>(entity =>
        {
            entity.ToTable("bot_run_reports", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ReporterUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.ReasonCode).HasMaxLength(BotAuditPolicies.MaxReasonLength);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(80);
            entity.HasIndex(x => new { x.TenantId, x.RunId });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BotEvalSuite>(entity =>
        {
            entity.ToTable("bot_eval_suites", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.UpdatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Revision).IsConcurrencyToken();
            entity.HasIndex(x => new { x.TenantId, x.BotId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BotEvalCase>(entity =>
        {
            entity.ToTable("bot_eval_cases", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Key).HasMaxLength(BotEvalPolicies.MaxKeyLength);
            entity.Property(x => x.Category).HasMaxLength(24);
            entity.Property(x => x.Question).HasMaxLength(BotEvalPolicies.MaxQuestionLength);
            entity.Property(x => x.Context).HasColumnType("text[]");
            entity.Property(x => x.ExpectJson).HasColumnType("jsonb");
            entity.Property(x => x.DataClass).HasMaxLength(16);
            entity.HasIndex(x => new { x.TenantId, x.SuiteId, x.Key }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BotEvalRun>(entity =>
        {
            entity.ToTable("bot_eval_runs", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.CreatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.SuiteHash).HasMaxLength(64);
            entity.Property(x => x.CandidateHash).HasMaxLength(64);
            entity.Property(x => x.Status).HasMaxLength(16);
            entity.Property(x => x.Provider).HasMaxLength(32);
            entity.Property(x => x.EvidenceJson).HasColumnType("jsonb");
            entity.Property(x => x.EvidenceSha256).HasMaxLength(64);
            entity.HasIndex(x => new { x.TenantId, x.BotId, x.CreatedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BotRollout>(entity =>
        {
            entity.ToTable("bot_rollouts", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.StartedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Status).HasMaxLength(16);
            entity.Property(x => x.EndReason).HasMaxLength(64);
            entity.Property(x => x.ChannelIds).HasColumnType("uuid[]");
            entity.Property(x => x.UserIds).HasColumnType("uuid[]");
            entity.HasIndex(x => new { x.TenantId, x.BotId, x.StartedAt });
            entity.HasIndex(x => new { x.TenantId, x.BotId }).IsUnique().HasFilter("\"Status\" = 'canary'");
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BotPolicy>(entity =>
        {
            entity.ToTable("bot_policies", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.UpdatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Kills).HasColumnType("text[]");
            entity.Property(x => x.UpdatedAt).IsConcurrencyToken();
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.BotId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BotPolicyVersion>(entity =>
        {
            entity.ToTable("bot_policy_versions", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.PublishedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.DocumentJson).HasColumnType("jsonb");
            entity.HasIndex(x => new { x.TenantId, x.PolicyId, x.VersionNumber }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BotApprovalRequest>(entity =>
        {
            entity.ToTable("bot_approval_requests", "ai");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.RequestedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.ToolName).HasMaxLength(BotPolicyRules.MaxItemLength);
            entity.Property(x => x.SchemaHash).HasMaxLength(64);
            entity.Property(x => x.Impact).HasMaxLength(32);
            entity.Property(x => x.TargetHash).HasMaxLength(64);
            entity.Property(x => x.ArgumentsHash).HasMaxLength(64);
            entity.Property(x => x.ArgumentsPreview).HasColumnType("jsonb");
            entity.Property(x => x.Status).HasMaxLength(16);
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.CreatedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<NotificationPreference>(entity =>
        {
            entity.ToTable("preferences", "notifications");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Level).HasConversion<string>().HasMaxLength(32);
            entity.Property(x => x.TimeZone).HasMaxLength(64);
            entity.Property(x => x.PriorityContactUserIds).HasColumnType("uuid[]");
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<DigestSchedule>(entity =>
        {
            entity.ToTable("digest_schedules", "notifications");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Cadence).HasMaxLength(16);
            entity.Property(x => x.TimeZone).HasMaxLength(64);
            entity.Property(x => x.Delivery).HasMaxLength(16);
            entity.Property(x => x.ChannelIds).HasColumnType("uuid[]");
            entity.HasIndex(x => new { x.TenantId, x.UserId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<DigestRun>(entity =>
        {
            entity.ToTable("digest_runs", "notifications");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.PeriodKey).HasMaxLength(80);
            entity.Property(x => x.Cadence).HasMaxLength(16);
            entity.Property(x => x.Status).HasMaxLength(16);
            entity.Property(x => x.AiStatus).HasMaxLength(16);
            entity.Property(x => x.Summary).HasMaxLength(500);
            entity.Property(x => x.Delivery).HasMaxLength(16);
            entity.HasIndex(x => new { x.TenantId, x.UserId, x.WorkspaceId, x.PeriodKey }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<DigestItem>(entity =>
        {
            entity.ToTable("digest_items", "notifications");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.Kind).HasMaxLength(24);
            entity.HasIndex(x => new { x.RunId, x.Kind, x.SourceId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<ChannelNotificationPreference>(entity =>
        {
            entity.ToTable("channel_preferences", "notifications");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.Level).HasConversion<string>().HasMaxLength(32);
            entity.HasIndex(x => new { x.ChannelId, x.UserId }).IsUnique();
            entity.HasIndex(x => new { x.ChannelId, x.FollowAllThreads });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<ThreadSubscription>(entity =>
        {
            entity.ToTable("thread_subscriptions", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.Source).HasConversion<string>().HasMaxLength(16);
            entity.HasIndex(x => new { x.TenantId, x.UserId, x.ThreadId }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.UserId, x.CreatedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<TenantEmailSettings>(entity =>
        {
            entity.ToTable("email_settings", "notifications");
            entity.HasKey(x => x.TenantId);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.Host).HasMaxLength(256);
            entity.Property(x => x.Username).HasMaxLength(256);
            entity.Property(x => x.From).HasMaxLength(320);
            MapEncryptedSecret(entity.OwnsOne(x => x.SmtpPassword), "SmtpPassword");
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<PushSubscription>(entity =>
        {
            entity.ToTable("push_subscriptions", "notifications");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Endpoint).HasMaxLength(2048);
            entity.Property(x => x.P256dh).HasMaxLength(256);
            entity.Property(x => x.Auth).HasMaxLength(256);
            entity.Property(x => x.UserAgent).HasMaxLength(512);
            entity.HasIndex(x => new { x.TenantId, x.UserId, x.Endpoint }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<OutboundWebhookEndpoint>(entity =>
        {
            entity.ToTable("webhook_endpoints", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.Name).HasMaxLength(WebhookPolicies.MaxNameLength).IsRequired();
            entity.Property(x => x.Url).HasMaxLength(2048);
            entity.Property(x => x.Secret).HasMaxLength(512).IsRequired(false);
            entity.Property(x => x.SubscribedEvents).HasColumnType("text[]").IsRequired();
            entity.Property(x => x.ChannelFilter).HasColumnType("uuid[]").IsRequired();
            entity.Property(x => x.LastError).HasMaxLength(WebhookPolicies.MaxLastErrorLength);
            entity.HasIndex(x => x.TenantId);
            MapEncryptedSecret(entity.OwnsOne(x => x.SigningSecret), "SigningSecret");
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<IntegrationBot>(entity =>
        {
            entity.ToTable("bots", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Name).HasMaxLength(BotIntegrationPolicies.MaxNameLength).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId });
            entity.HasIndex(x => x.UserId).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<IntegrationBotToken>(entity =>
        {
            entity.ToTable("bot_tokens", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.TokenHash).HasMaxLength(64).IsRequired();
            entity.Property(x => x.Last4).HasMaxLength(8).IsRequired();
            entity.HasIndex(x => x.TokenHash).IsUnique();
            entity.HasIndex(x => x.BotId);
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<InstalledPlugin>(entity =>
        {
            entity.ToTable("plugins", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.PluginId).HasMaxLength(PluginManifestRules.MaxPluginIdLength).IsRequired();
            entity.Property(x => x.Name).HasMaxLength(BotIntegrationPolicies.MaxNameLength).IsRequired();
            entity.Property(x => x.Version).HasMaxLength(PluginManifestRules.MaxVersionLength).IsRequired();
            entity.Property(x => x.ManifestJson).HasMaxLength(PluginManifestRules.MaxManifestBytes).IsRequired();
            entity.Property(x => x.Capabilities).HasColumnType("text[]").IsRequired();
            entity.Property(x => x.CallbackUrl).HasMaxLength(PluginManifestRules.MaxCallbackUrlLength);
            entity.Property(x => x.SubscribedEvents).HasColumnType("text[]").IsRequired();
            entity.Property(x => x.Hooks).HasColumnType("text[]").IsRequired();
            MapEncryptedSecret(entity.OwnsOne(x => x.CallbackSecret), "CallbackSecret");
            entity.HasIndex(x => x.BotId).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.PluginId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<PluginHistoryGrant>(entity =>
        {
            entity.ToTable("plugin_history_grants", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.GrantedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.HasIndex(x => new { x.InstalledPluginId, x.ChannelId });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<PluginInteractiveOffer>(entity =>
        {
            entity.ToTable("plugin_interactive_offers", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.MessageId).HasConversion(v => v.Value, v => new MessageId(v));
            entity.Property(x => x.PluginSlug).HasMaxLength(PluginManifestRules.MaxPluginIdLength).IsRequired();
            entity.Property(x => x.PluginName).HasMaxLength(BotIntegrationPolicies.MaxNameLength).IsRequired();
            entity.Property(x => x.Actions).HasColumnType("text[]").IsRequired();
            entity.Property(x => x.IdempotencyKey).HasMaxLength(80).IsRequired();
            entity.Property(x => x.RequestHash).HasMaxLength(64).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.InstalledPluginId, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => x.MessageId);
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<PluginActionReceipt>(entity =>
        {
            entity.ToTable("plugin_action_receipts", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.MessageId).HasConversion(v => v.Value, v => new MessageId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.ActorUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.IdempotencyKey).HasMaxLength(80).IsRequired();
            entity.Property(x => x.RequestHash).HasMaxLength(64).IsRequired();
            entity.Property(x => x.Action).HasMaxLength(96).IsRequired();
            entity.Property(x => x.Status).HasMaxLength(16).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.InstalledPluginId, x.IdempotencyKey }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<PluginQuotaCounter>(entity =>
        {
            entity.ToTable("plugin_quota_counters", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.Capability).HasMaxLength(64).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.InstalledPluginId, x.Capability, x.Day }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<PluginRegistryInstall>(entity =>
        {
            entity.ToTable("plugin_registry_installs", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.PluginId).HasMaxLength(PluginManifestRules.MaxPluginIdLength).IsRequired();
            entity.Property(x => x.Version).HasMaxLength(PluginManifestRules.MaxVersionLength).IsRequired();
            entity.Property(x => x.PreviousVersion).HasMaxLength(PluginManifestRules.MaxVersionLength);
            entity.Property(x => x.Payload).HasMaxLength(PluginRegistryRules.MaxIndexBytes).IsRequired();
            entity.Property(x => x.Signature).HasMaxLength(512).IsRequired();
            entity.Property(x => x.PreviousPayload).HasMaxLength(PluginRegistryRules.MaxIndexBytes);
            entity.Property(x => x.PreviousSignature).HasMaxLength(512);
            entity.Property(x => x.Publisher).HasMaxLength(80).IsRequired();
            entity.Property(x => x.Source).HasMaxLength(16).IsRequired();
            entity.Property(x => x.CatalogId).HasMaxLength(64).IsRequired();
            entity.Property(x => x.KeyId).HasMaxLength(64).IsRequired();
            entity.Property(x => x.Checksum).HasMaxLength(80).IsRequired();
            entity.Property(x => x.ArtifactRef).HasMaxLength(512).IsRequired();
            entity.Property(x => x.Provenance).HasMaxLength(120).IsRequired();
            entity.Property(x => x.Risk).HasMaxLength(16).IsRequired();
            entity.Property(x => x.Advisory).HasMaxLength(200);
            entity.Property(x => x.Capabilities).HasColumnType("text[]").IsRequired();
            entity.Property(x => x.GrantedCapabilities).HasColumnType("text[]").IsRequired();
            entity.Property(x => x.DependsOn).HasColumnType("text[]").IsRequired();
            entity.Property(x => x.Status).HasMaxLength(16).IsRequired();
            entity.Property(x => x.IdempotencyKey).HasMaxLength(PluginSdkPolicies.MaxIdempotencyLength);
            entity.Property(x => x.RequestHash).HasMaxLength(64);
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.PluginId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<PluginRegistryQuarantine>(entity =>
        {
            entity.ToTable("plugin_registry_quarantine", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.PluginId).HasMaxLength(PluginManifestRules.MaxPluginIdLength).IsRequired();
            entity.Property(x => x.Version).HasMaxLength(PluginManifestRules.MaxVersionLength).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.PluginId, x.Version }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<Bridge>(entity =>
        {
            entity.ToTable("bridges", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.Network).HasMaxLength(40).IsRequired();
            entity.Property(x => x.RemoteRoom).HasMaxLength(80).IsRequired();
            entity.Property(x => x.DestinationHost).HasMaxLength(253).IsRequired();
            entity.Property(x => x.Status).HasMaxLength(16).IsRequired();
            entity.Property(x => x.Capabilities).HasColumnType("text[]").IsRequired();
            entity.Property(x => x.IdempotencyKey).HasMaxLength(120);
            entity.Property(x => x.RequestHash).HasMaxLength(64);
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.ChannelId }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.IdempotencyKey });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BridgeIdentity>(entity =>
        {
            entity.ToTable("bridge_identities", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.RemoteSubject).HasMaxLength(120).IsRequired();
            entity.Property(x => x.DisplayName).HasMaxLength(80).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.BridgeId, x.RemoteSubject }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<BridgeEvent>(entity =>
        {
            entity.ToTable("bridge_events", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Direction).HasMaxLength(16).IsRequired();
            entity.Property(x => x.EventType).HasMaxLength(16).IsRequired();
            entity.Property(x => x.RemoteEventId).HasMaxLength(120).IsRequired();
            entity.Property(x => x.RemoteSubject).HasMaxLength(120).IsRequired();
            entity.Property(x => x.DisplayName).HasMaxLength(80).IsRequired();
            entity.Property(x => x.Link).HasMaxLength(300);
            entity.Property(x => x.Outcome).HasMaxLength(16).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.BridgeId, x.RemoteEventId }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.LocalMessageId });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<FederationTrust>(entity =>
        {
            entity.ToTable("federation_trusts", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Domain).HasMaxLength(80).IsRequired();
            entity.Property(x => x.RemoteInstanceId).HasMaxLength(64).IsRequired();
            entity.Property(x => x.Status).HasMaxLength(16).IsRequired();
            entity.Property(x => x.Capabilities).HasColumnType("text[]").IsRequired();
            entity.Property(x => x.CurrentKeyId).HasMaxLength(16).IsRequired();
            entity.Property(x => x.PreviousKeyId).HasMaxLength(16);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(120);
            entity.Property(x => x.RequestHash).HasMaxLength(64);
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.Domain, x.RemoteInstanceId }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.IdempotencyKey });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<FederationRoom>(entity =>
        {
            entity.ToTable("federation_rooms", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.RemoteRoom).HasMaxLength(80).IsRequired();
            entity.Property(x => x.IdempotencyKey).HasMaxLength(120);
            entity.Property(x => x.RequestHash).HasMaxLength(64);
            entity.HasIndex(x => new { x.TenantId, x.ChannelId }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.TrustId, x.RemoteRoom }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<FederationIdentity>(entity =>
        {
            entity.ToTable("federation_identities", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.RemoteSubject).HasMaxLength(120).IsRequired();
            entity.Property(x => x.DisplayName).HasMaxLength(80).IsRequired();
            entity.Property(x => x.RemoteInstanceId).HasMaxLength(64).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.TrustId, x.RemoteSubject }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<FederationEvent>(entity =>
        {
            entity.ToTable("federation_events", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Direction).HasMaxLength(16).IsRequired();
            entity.Property(x => x.EventType).HasMaxLength(16).IsRequired();
            entity.Property(x => x.RemoteEventId).HasMaxLength(120).IsRequired();
            entity.Property(x => x.RemoteSubject).HasMaxLength(120).IsRequired();
            entity.Property(x => x.DisplayName).HasMaxLength(80).IsRequired();
            entity.Property(x => x.Outcome).HasMaxLength(16).IsRequired();
            entity.HasIndex(x => new { x.TenantId, x.TrustId, x.RemoteEventId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<IntegrationBotChannelScope>(entity =>
        {
            entity.ToTable("bot_channel_scopes", "integrations");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.HasIndex(x => new { x.BotId, x.ChannelId }).IsUnique();
            entity.HasIndex(x => x.TenantId);
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<MessageRetentionSettings>(entity =>
        {
            entity.ToTable("message_retention_settings", "messaging");
            entity.HasKey(x => x.TenantId);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<MessageLifecyclePolicy>(entity =>
        {
            entity.ToTable("message_lifecycle_policies", "messaging");
            entity.HasKey(x => x.TenantId);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.EditRoles).HasColumnType("text[]");
            entity.Property(x => x.DeleteRoles).HasColumnType("text[]");
            entity.Property(x => x.HistoryEnabled).HasDefaultValue(true);
            entity.Property(x => x.LeaveTombstone).HasDefaultValue(true);
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<MessageVersion>(entity =>
        {
            entity.ToTable("message_versions", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.MessageId).HasConversion(v => v.Value, v => new MessageId(v));
            entity.Property(x => x.ActorUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Body).HasMaxLength(8000);
            entity.HasIndex(x => new { x.TenantId, x.MessageId, x.VersionNumber }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<MessageMove>(entity =>
        {
            entity.ToTable("message_moves", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.SourceMessageId).HasConversion(v => v.Value, v => new MessageId(v));
            entity.Property(x => x.SourceChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.DestinationMessageId).HasConversion(v => v.Value, v => new MessageId(v));
            entity.Property(x => x.DestinationChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.Property(x => x.ActorUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.IdempotencyKey).HasMaxLength(MessageHistoryPolicies.MaxIdempotencyKeyLength);
            entity.Property(x => x.Scope).HasMaxLength(16);
            entity.HasIndex(x => new { x.TenantId, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.SourceMessageId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<TenantFilesSettings>(entity =>
        {
            entity.ToTable("settings", "files");
            entity.HasKey(x => x.TenantId).HasName("PK_files_settings");
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.AllowedContentTypes).HasColumnType("text[]");
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<TenantRateLimitSettings>(entity =>
        {
            entity.ToTable("rate_limit_settings", "building_blocks");
            entity.HasKey(x => x.TenantId);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<ProcessSettings>(entity =>
        {
            entity.ToTable("process_settings", "administration");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Id).ValueGeneratedNever();
            entity.Property(x => x.OpenRouterBaseUrl).HasMaxLength(2048);
            entity.Property(x => x.VapidPublicKey).HasMaxLength(256);
            entity.Property(x => x.VapidSubject).HasMaxLength(256);
            MapEncryptedSecret(entity.OwnsOne(x => x.VapidPrivateKey), "VapidPrivateKey");
        });

        modelBuilder.Entity<LinkPreview>(entity =>
        {
            entity.ToTable("link_previews", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.UrlHash).HasMaxLength(64).IsRequired();
            entity.Property(x => x.Url).HasMaxLength(2048).IsRequired();
            entity.Property(x => x.Title).HasMaxLength(LinkPreviewPolicies.MaxTitleLength);
            entity.Property(x => x.Description).HasMaxLength(LinkPreviewPolicies.MaxDescriptionLength);
            entity.Property(x => x.SiteName).HasMaxLength(LinkPreviewPolicies.MaxSiteNameLength);
            entity.Property(x => x.ImageKey).HasMaxLength(512);
            entity.Property(x => x.ImageContentType).HasMaxLength(128);
            entity.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            entity.HasIndex(x => new { x.TenantId, x.UrlHash }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<MessageLinkPreview>(entity =>
        {
            entity.ToTable("message_link_previews", "messaging");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.MessageId).HasConversion(v => v.Value, v => new MessageId(v));
            entity.Property(x => x.ChannelId).HasConversion(v => v.Value, v => new ChannelId(v));
            entity.HasIndex(x => new { x.TenantId, x.MessageId });
            entity.HasIndex(x => x.LinkPreviewId);
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<TenantLinkPreviewSettings>(entity =>
        {
            entity.ToTable("link_preview_settings", "messaging");
            entity.HasKey(x => x.TenantId);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<ComplianceGrant>(entity =>
        {
            entity.ToTable("grants", "compliance");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.UserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.GrantedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Capability).HasMaxLength(32);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(LegalHoldLimits.MaxIdempotencyKeyLength);
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.UserId, x.Capability }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.GrantedBy, x.IdempotencyKey }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<LegalHold>(entity =>
        {
            entity.ToTable("legal_holds", "compliance");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.RequestedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.ApprovedBy).HasConversion(
                v => v.HasValue ? v.Value.Value : (Guid?)null,
                v => v.HasValue ? new UserId(v.Value) : null);
            entity.Property(x => x.ReleaseRequestedBy).HasConversion(
                v => v.HasValue ? v.Value.Value : (Guid?)null,
                v => v.HasValue ? new UserId(v.Value) : null);
            entity.Property(x => x.ReleaseApprovedBy).HasConversion(
                v => v.HasValue ? v.Value.Value : (Guid?)null,
                v => v.HasValue ? new UserId(v.Value) : null);
            entity.Property(x => x.ScopeKind).HasMaxLength(32);
            entity.Property(x => x.Status).HasMaxLength(32);
            entity.Property(x => x.Reason).HasMaxLength(LegalHoldLimits.MaxReasonLength);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(LegalHoldLimits.MaxIdempotencyKeyLength);
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.Status });
            entity.HasIndex(x => new { x.TenantId, x.RequestedBy, x.IdempotencyKey }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<DiscoveryCase>(entity =>
        {
            entity.ToTable("discovery_cases", "compliance");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.CreatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Title).HasMaxLength(LegalHoldLimits.MaxTitleLength);
            entity.Property(x => x.Reason).HasMaxLength(LegalHoldLimits.MaxReasonLength);
            entity.Property(x => x.Status).HasMaxLength(16);
            entity.Property(x => x.QueryJson).HasColumnType("jsonb");
            entity.Property(x => x.IdempotencyKey).HasMaxLength(LegalHoldLimits.MaxIdempotencyKeyLength);
            entity.HasIndex(x => new { x.TenantId, x.CreatedBy, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.CreatedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<DiscoveryExportRecord>(entity =>
        {
            entity.ToTable("discovery_exports", "compliance");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.CreatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Status).HasMaxLength(16);
            entity.Property(x => x.ManifestJson).HasColumnType("text");
            entity.Property(x => x.Checksum).HasMaxLength(64);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(LegalHoldLimits.MaxIdempotencyKeyLength);
            entity.HasIndex(x => new { x.TenantId, x.CreatedBy, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.CaseId, x.CreatedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<CustodyEvent>(entity =>
        {
            entity.ToTable("custody_events", "compliance");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ActorUserId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Action).HasMaxLength(64);
            entity.Property(x => x.Reason).HasMaxLength(LegalHoldLimits.MaxReasonLength);
            entity.Property(x => x.PayloadHash).HasMaxLength(64);
            entity.Property(x => x.PreviousHash).HasMaxLength(64);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(LegalHoldLimits.MaxIdempotencyKeyLength);
            entity.HasIndex(x => new { x.TenantId, x.ActorUserId, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.OccurredAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<DlpPolicy>(entity =>
        {
            entity.ToTable("dlp_policies", "compliance");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<DataLabel>(entity =>
        {
            entity.ToTable("data_labels", "compliance");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.CreatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Key).HasMaxLength(DlpLimits.MaxKeyLength);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(DlpLimits.MaxIdempotencyKeyLength);
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.Key }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.CreatedBy, x.IdempotencyKey }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<LabelAssignment>(entity =>
        {
            entity.ToTable("label_assignments", "compliance");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.UpdatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.ScopeKind).HasMaxLength(32);
            entity.Property(x => x.LabelKey).HasMaxLength(DlpLimits.MaxKeyLength);
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.ScopeKind, x.ScopeId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<DlpRule>(entity =>
        {
            entity.ToTable("dlp_rules", "compliance");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Action).HasMaxLength(32);
            entity.Property(x => x.Effect).HasMaxLength(32);
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.Action }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<DlpDetector>(entity =>
        {
            entity.ToTable("dlp_detectors", "compliance");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.CreatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Name).HasMaxLength(DlpLimits.MaxNameLength);
            entity.Property(x => x.Pattern).HasMaxLength(DlpLimits.MaxPatternLength);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(DlpLimits.MaxIdempotencyKeyLength);
            entity.HasIndex(x => new { x.TenantId, x.CreatedBy, x.IdempotencyKey }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<DlpException>(entity =>
        {
            entity.ToTable("dlp_exceptions", "compliance");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.CreatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Action).HasMaxLength(32);
            entity.Property(x => x.ScopeKind).HasMaxLength(32);
            entity.Property(x => x.Reason).HasMaxLength(DlpLimits.MaxReasonLength);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(DlpLimits.MaxIdempotencyKeyLength);
            entity.HasIndex(x => new { x.TenantId, x.CreatedBy, x.IdempotencyKey }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<DlpFalsePositive>(entity =>
        {
            entity.ToTable("dlp_false_positives", "compliance");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.ReviewedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Reason).HasMaxLength(DlpLimits.MaxReasonLength);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(DlpLimits.MaxIdempotencyKeyLength);
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.DetectorId, x.SubjectId }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.ReviewedBy, x.IdempotencyKey }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<DlpDecisionRecord>(entity =>
        {
            entity.ToTable("dlp_decisions", "compliance");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Action).HasMaxLength(32);
            entity.Property(x => x.Effect).HasMaxLength(32);
            entity.Property(x => x.ReasonCode).HasMaxLength(32);
            entity.Property(x => x.LabelKey).HasMaxLength(DlpLimits.MaxKeyLength);
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.CreatedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<SiemDestination>(entity =>
        {
            entity.ToTable("siem_destinations", "compliance");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Name).HasMaxLength(SiemLimits.MaxNameLength);
            entity.Property(x => x.Transport).HasMaxLength(32);
            entity.Property(x => x.Url).HasMaxLength(SiemLimits.MaxUrlLength);
            entity.Property(x => x.CategoriesJson).HasMaxLength(400);
            entity.Property(x => x.MinSeverity).HasMaxLength(16);
            entity.Property(x => x.Status).HasMaxLength(16);
            entity.Property(x => x.Circuit).HasMaxLength(16);
            entity.Property(x => x.LastError).HasMaxLength(64);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(SiemLimits.MaxIdempotencyKeyLength);
            entity.Property(x => x.RotateKey).HasMaxLength(SiemLimits.MaxIdempotencyKeyLength);
            entity.Property(x => x.TestKey).HasMaxLength(SiemLimits.MaxIdempotencyKeyLength);
            entity.Property(x => x.BackfillKey).HasMaxLength(SiemLimits.MaxIdempotencyKeyLength);
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.IdempotencyKey }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
            MapEncryptedSecret(entity.OwnsOne(x => x.SigningSecret), "SigningSecret");
        });

        modelBuilder.Entity<SiemDelivery>(entity =>
        {
            entity.ToTable("siem_deliveries", "compliance");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Status).HasMaxLength(16);
            entity.Property(x => x.ErrorCode).HasMaxLength(64);
            entity.HasIndex(x => new { x.DestinationId, x.EventId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<PolicyPackAssignment>(entity =>
        {
            entity.ToTable("policy_assignments", "compliance");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.AppliedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.PackId).HasMaxLength(64);
            entity.Property(x => x.OverridesJson).HasMaxLength(4000);
            entity.Property(x => x.EffectiveJson).HasMaxLength(12000);
            entity.Property(x => x.PreviousPackId).HasMaxLength(64);
            entity.Property(x => x.PreviousOverridesJson).HasMaxLength(4000);
            entity.Property(x => x.PreviousEffectiveJson).HasMaxLength(12000);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(PolicyPackLimits.MaxIdempotencyKeyLength);
            entity.Property(x => x.RequestHash).HasMaxLength(64);
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<ScopedRoleAssignment>(entity =>
        {
            entity.ToTable("scoped_role_assignments", "compliance");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.GranteeId).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.GrantedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Scope).HasMaxLength(32);
            entity.Property(x => x.Reason).HasMaxLength(DelegatedAdminLimits.MaxReasonLength);
            entity.Property(x => x.IdempotencyKey).HasMaxLength(DelegatedAdminLimits.MaxIdempotencyKeyLength);
            entity.Property(x => x.RequestHash).HasMaxLength(64);
            entity.Property(x => x.ResultJson).HasMaxLength(4000);
            entity.HasIndex(x => new { x.TenantId, x.GrantedBy, x.IdempotencyKey }).IsUnique();
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.GranteeId, x.Scope, x.SpaceKey })
                .IsUnique()
                .HasFilter("\"RevokedAt\" IS NULL");
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<ResourceQuota>(entity =>
        {
            entity.ToTable("quotas", "compliance");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.UpdatedBy).HasConversion(v => v.Value, v => new UserId(v));
            entity.Property(x => x.Resource).HasMaxLength(32);
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.Resource }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<QuotaCounter>(entity =>
        {
            entity.ToTable("quota_counters", "compliance");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Resource).HasMaxLength(32);
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.Resource }).IsUnique();
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });

        modelBuilder.Entity<QuotaAlert>(entity =>
        {
            entity.ToTable("quota_alerts", "compliance");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.TenantId).HasConversion(v => v.Value, v => new TenantId(v));
            entity.Property(x => x.WorkspaceId).HasConversion(v => v.Value, v => new WorkspaceId(v));
            entity.Property(x => x.Resource).HasMaxLength(32);
            entity.Property(x => x.Kind).HasMaxLength(32);
            entity.HasIndex(x => new { x.TenantId, x.WorkspaceId, x.CreatedAt });
            entity.HasQueryFilter(x => !tenantContext.HasTenant || x.TenantId == tenantContext.TenantId);
        });
    }

    private static void MapEncryptedSecret<TEntity>(
        OwnedNavigationBuilder<TEntity, EncryptedSecretEnvelope> owned,
        string prefix)
        where TEntity : class
    {
        owned.Property(x => x.Ciphertext).HasColumnName($"{prefix}Ciphertext");
        owned.Property(x => x.Nonce).HasColumnName($"{prefix}Nonce");
        owned.Property(x => x.Tag).HasColumnName($"{prefix}Tag");
        owned.Property(x => x.KeyVersion).HasColumnName($"{prefix}KeyVersion");
        owned.Property(x => x.FormatVersion).HasColumnName($"{prefix}FormatVersion");
        owned.Property(x => x.MaskSuffix).HasColumnName($"{prefix}MaskSuffix").HasMaxLength(8);
        owned.Property(x => x.RotatedAt).HasColumnName($"{prefix}RotatedAt");
    }

    private static void ConfigureShared(ModelBuilder modelBuilder)
    {
        foreach (var entityType in modelBuilder.Model.GetEntityTypes())
        {
            var clrType = entityType.ClrType;
            if (typeof(Entity).IsAssignableFrom(clrType))
            {
                modelBuilder.Entity(clrType).Ignore(nameof(Entity.DomainEvents));
            }
        }
    }
}

public sealed class VibeChatDbContextFactory : IDesignTimeDbContextFactory<VibeChatDbContext>
{
    public VibeChatDbContext CreateDbContext(string[] args)
    {
        var connection =
            Environment.GetEnvironmentVariable("ConnectionStrings__DatabaseMigrator")
            ?? Environment.GetEnvironmentVariable("DATABASE_MIGRATOR_URL")
            ?? Environment.GetEnvironmentVariable("ConnectionStrings__Database")
            ?? "Host=localhost;Port=5432;Database=vibechat;Username=vibechat_migrator;Password=vibechat_migrator_password_change_me";

        var options = new DbContextOptionsBuilder<VibeChatDbContext>()
            .UseNpgsql(connection)
            .Options;

        return new VibeChatDbContext(options, new TenantContext());
    }
}
