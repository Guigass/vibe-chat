using System.Data;
using System.Diagnostics.Metrics;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Microsoft.EntityFrameworkCore.Storage;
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
using VibeChat.Infrastructure.Compliance;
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

public sealed class OutboxProcessor(IServiceScopeFactory scopeFactory, ILogger<OutboxProcessor> logger)
{
    /* Quantas vezes uma linha do outbox tenta antes de deixar de ocupar a
       pagina. Nao e uma desistencia: ela fica pendente, com o erro gravado,
       para quem a for investigar. E o que impede uma linha envenenada de
       calar a fila inteira -- ver ClaimPendingAsync. */
    private const int MaxAttempts = 20;

    // A large photo takes most of a second, and the messages wait for all of these.
    private const int ThumbnailsPerBatch = 5;

    // Hosted OutboxDispatcher and an explicit drain share this singleton.
    // A second process (worker, or another test host) does not. The batch also
    // takes FOR UPDATE SKIP LOCKED so those hosts skip rows already claimed.
    private readonly SemaphoreSlim _batchGate = new(1, 1);

    public async Task<int> ProcessBatchAsync(CancellationToken cancellationToken)
    {
        await _batchGate.WaitAsync(cancellationToken);
        try
        {
            // BUG-034: clients ask for the thumbnail as soon as they hear that it is ready, and a
            // batch commits only after its last row. So thumbnails commit first, and the messages
            // batch announces them.
            var thumbnails = await ProcessThumbnailsAsync(cancellationToken);
            return thumbnails + await ProcessBatchCoreAsync(triedThumbnails: null, cancellationToken);
        }
        finally
        {
            _batchGate.Release();
        }
    }

    /// <summary>
    /// One transaction for each: a saved thumbnail locks its attachment until the commit, and
    /// sending that file waits for the lock. One that fails holds neither the others nor the
    /// messages.
    /// </summary>
    private async Task<int> ProcessThumbnailsAsync(CancellationToken cancellationToken)
    {
        var tried = new List<Guid>();
        for (var i = 0; i < ThumbnailsPerBatch; i++)
        {
            try
            {
                if (await ProcessBatchCoreAsync(tried, cancellationToken) == 0)
                {
                    break;
                }
            }
            catch (Exception ex) when (!cancellationToken.IsCancellationRequested)
            {
                logger.LogWarning(ex, "Thumbnail could not be saved; it stays in the outbox");
            }
        }

        return tried.Count;
    }

    /// <summary>
    /// Keeps this processor from taking a batch until the returned hold is disposed.
    /// Waits out an in-flight batch first. A second host that shares the database
    /// and uses different scan settings holds the other processor so it cannot
    /// claim <c>attachment.scan.requested</c>.
    /// </summary>
    public async Task<IAsyncDisposable> HoldBatchAsync(CancellationToken cancellationToken)
    {
        await _batchGate.WaitAsync(cancellationToken);
        return new BatchGateHold(_batchGate);
    }

    private sealed class BatchGateHold(SemaphoreSlim gate) : IAsyncDisposable
    {
        private int _released;

        public ValueTask DisposeAsync()
        {
            if (Interlocked.Exchange(ref _released, 1) == 0)
            {
                gate.Release();
            }

            return ValueTask.CompletedTask;
        }
    }

    /// <summary>
    /// Without a list, takes a page of everything but thumbnails. With one, takes the next
    /// thumbnail that is not in it.
    /// </summary>
    private async Task<int> ProcessBatchCoreAsync(List<Guid>? triedThumbnails, CancellationToken cancellationToken)
    {
        using var scope = scopeFactory.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<VibeChatDbContext>();
        var publisher = scope.ServiceProvider.GetRequiredService<IChatPublisher>();
        var searchIndexer = scope.ServiceProvider.GetRequiredService<ISearchIndexer>();
        var emailSender = scope.ServiceProvider.GetRequiredService<IEmailSender>();
        var webhooks = scope.ServiceProvider.GetRequiredService<IOutboundWebhookDispatcher>();
        var pluginCallbacks = scope.ServiceProvider.GetRequiredService<IPluginCallbackDispatcher>();
        var now = scope.ServiceProvider.GetRequiredService<IClock>().UtcNow;

        var tenant = scope.ServiceProvider.GetRequiredService<ITenantContext>();
        tenant.SetJobRole("outbox");
        await RlsSession.EnsureAppliedAsync(dbContext, tenant, cancellationToken);

        var messages = await ClaimPendingAsync(dbContext, triedThumbnails, cancellationToken);
        triedThumbnails?.AddRange(messages.Select(x => x.Id));

        foreach (var outbox in messages)
        {
            try
            {
                tenant.SetTenant(outbox.TenantId);
                await RlsSession.EnsureAppliedAsync(dbContext, tenant, cancellationToken);

                try
                {
                    var automations = scope.ServiceProvider.GetRequiredService<AutomationService>();
                    await automations.ObserveOutboxAsync(outbox.Type, outbox.Payload, cancellationToken);
                }
                catch (Exception automationEx)
                {
                    DetachAddedAutomations(dbContext);
                    logger.LogWarning(
                        automationEx,
                        "Automation trigger skipped for outbox {OutboxMessageId}",
                        outbox.Id);
                }

                if (outbox.Type is nameof(MemberRoleChangedEmailEvent) or nameof(MemberInvitedEmailEvent))
                {
                    var to = "";
                    var subject = "";
                    var body = "";
                    Guid? emailTenantId = null;
                    if (outbox.Type == nameof(MemberRoleChangedEmailEvent))
                    {
                        var emailEvent = JsonSerializer.Deserialize<MemberRoleChangedEmailEvent>(outbox.Payload)
                            ?? throw new InvalidOperationException("Invalid MemberRoleChangedEmailEvent payload");
                        to = emailEvent.To;
                        subject = emailEvent.Subject;
                        body = emailEvent.BodyText;
                        emailTenantId = emailEvent.TenantId;
                    }
                    else
                    {
                        var emailEvent = JsonSerializer.Deserialize<MemberInvitedEmailEvent>(outbox.Payload)
                            ?? throw new InvalidOperationException("Invalid MemberInvitedEmailEvent payload");
                        to = emailEvent.To;
                        subject = emailEvent.Subject;
                        body = emailEvent.BodyText;
                        emailTenantId = emailEvent.TenantId;
                    }

                    await emailSender.SendAsync(
                        new EmailMessage(to, subject, body, From: null, TenantId: emailTenantId ?? outbox.TenantId.Value),
                        cancellationToken);

                    outbox.ProcessedAt = now;
                    outbox.Error = null;
                    continue;
                }

                if (outbox.Type is ScheduleEventTypes.ScheduledMessageDue or ScheduleEventTypes.ReminderDue)
                {
                    try
                    {
                        await ScheduleNoticeFanout.DispatchAsync(scope.ServiceProvider, outbox, cancellationToken);
                    }
                    catch (Exception noticeEx)
                    {
                        logger.LogWarning(
                            noticeEx,
                            "Schedule notice failed for outbox {OutboxMessageId}",
                            outbox.Id);
                    }

                    outbox.ProcessedAt = now;
                    outbox.Error = null;
                    continue;
                }

                if (outbox.Type == StorageLifecycleRules.ChangedEvent)
                {
                    outbox.ProcessedAt = now;
                    outbox.Error = null;
                    continue;
                }

                // B-155 / B-158: catalog events are durable and have no channel fan-out yet.
                if (outbox.Type is PublicEventCatalog.BotPublished
                    or PublicEventCatalog.BotDisabled
                    or PublicEventCatalog.BotRolledBack
                    or PublicEventCatalog.SkillPublished
                    or PublicEventCatalog.SkillDeprecated
                    or PublicEventCatalog.McpAudited)
                {
                    outbox.ProcessedAt = now;
                    outbox.Error = null;
                    continue;
                }

                if (outbox.Type is LiveRules.EventType or LiveRules.RecordingEvent)
                {
                    var liveNode = JsonNode.Parse(outbox.Payload)?.AsObject();
                    if (liveNode?["channelId"] is JsonNode liveChannel)
                    {
                        var liveEventName = outbox.Type == LiveRules.RecordingEvent
                            ? "LiveRecordingChanged"
                            : "LiveSessionChanged";
                        await publisher.PublishAsync(
                            new RealtimeMessage(liveEventName, outbox.TenantId, new ChannelId(liveChannel.GetValue<Guid>()), liveNode),
                            cancellationToken);
                    }

                    outbox.ProcessedAt = now;
                    outbox.Error = null;
                    continue;
                }

                if (outbox.Type == MeetingAiRules.RequestedEvent)
                {
                    var requested = JsonNode.Parse(outbox.Payload)?.AsObject();
                    if (requested?["transcriptId"] is JsonNode transcriptNode && requested["channelId"] is JsonNode noteChannel)
                    {
                        var job = scope.ServiceProvider.GetRequiredService<LiveTranscriptionJob>();
                        var notice = await job.CompleteAsync(dbContext, transcriptNode.GetValue<Guid>(), cancellationToken);
                        if (notice is not null)
                        {
                            await publisher.PublishAsync(
                                new RealtimeMessage(
                                    "LiveTranscriptionChanged",
                                    outbox.TenantId,
                                    new ChannelId(noteChannel.GetValue<Guid>()),
                                    new
                                    {
                                        schemaVersion = MeetingAiRules.SchemaVersion,
                                        tenantId = outbox.TenantId.Value,
                                        transcriptId = notice.TranscriptId,
                                        sessionId = notice.SessionId,
                                        channelId = notice.ChannelId.Value,
                                        state = notice.State,
                                        actorId = notice.ActorId
                                    }),
                                cancellationToken);
                        }
                    }

                    outbox.ProcessedAt = now;
                    outbox.Error = null;
                    continue;
                }

                if (outbox.Type == "files.attachment.ready")
                {
                    await ProcessAttachmentReadyAsync(
                        scope.ServiceProvider,
                        dbContext,
                        publisher,
                        outbox,
                        now,
                        cancellationToken);
                    continue;
                }

                if (outbox.Type == AttachmentScanRunner.RequestedEvent)
                {
                    var completed = await AttachmentScanRunner.TryCompleteAsync(
                        scope.ServiceProvider,
                        dbContext,
                        publisher,
                        outbox,
                        cancellationToken);
                    if (completed)
                    {
                        outbox.ProcessedAt = now;
                        outbox.Error = null;
                    }
                    else
                    {
                        outbox.Attempts++;
                        outbox.Error = "ScanRetry";
                    }

                    continue;
                }

                if (CommitmentPolicies.IsCommitmentEvent(outbox.Type))
                {
                    await VibeChat.Infrastructure.Messaging.CommitmentEventFanout.DispatchAsync(
                        scope.ServiceProvider, publisher, outbox, cancellationToken);
                    outbox.ProcessedAt = now;
                    outbox.Error = null;
                    continue;
                }

                if (TaskPolicies.IsTaskEvent(outbox.Type))
                {
                    await VibeChat.Infrastructure.Messaging.TaskEventFanout.DispatchAsync(
                        scope.ServiceProvider, publisher, outbox, cancellationToken);
                    outbox.ProcessedAt = now;
                    outbox.Error = null;
                    continue;
                }

                if (outbox.Type == DigestEventTypes.Generated)
                {
                    await DigestNoticeFanout.DispatchAsync(scope.ServiceProvider, outbox, cancellationToken);
                    outbox.ProcessedAt = now;
                    outbox.Error = null;
                    continue;
                }

                if (KnowledgePolicies.IsKnowledgeEvent(outbox.Type) || CanvasPolicies.IsCanvasEvent(outbox.Type))
                {
                    await VibeChat.Infrastructure.Messaging.KnowledgeEventFanout.DispatchAsync(
                        publisher, outbox, cancellationToken);
                    try
                    {
                        var knowledgeRoot = JsonNode.Parse(outbox.Payload)?.AsObject();
                        if (knowledgeRoot?["pageId"] is JsonNode pageNode)
                        {
                            var semantic = scope.ServiceProvider.GetRequiredService<ISemanticIndex>();
                            await semantic.SyncPageAsync(outbox.TenantId, pageNode.GetValue<Guid>(), cancellationToken);
                        }
                    }
                    catch (Exception semanticEx)
                    {
                        logger.LogWarning(
                            semanticEx,
                            "Semantic page index failed for outbox {OutboxMessageId}",
                            outbox.Id);
                    }

                    outbox.ProcessedAt = now;
                    outbox.Error = null;
                    continue;
                }

                // Bot catalog events have no channel. Leaving them pending fills the
                // outbox page and hides later message triggers.
                if (outbox.Type is PublicEventCatalog.KnowledgeAccepted
                    or PublicEventCatalog.KnowledgeChanged
                    or PublicEventCatalog.KnowledgeRemoved
                    or PublicEventCatalog.KnowledgeIndexed
                    or PublicEventCatalog.SkillPublished
                    or PublicEventCatalog.SkillDeprecated
                    or PublicEventCatalog.BotPublished
                    or PublicEventCatalog.BotDisabled
                    or PublicEventCatalog.BotRolledBack
                    or PublicEventCatalog.McpAudited)
                {
                    outbox.ProcessedAt = now;
                    outbox.Error = null;
                    continue;
                }

                var payloadNode = JsonNode.Parse(outbox.Payload)
                    ?? throw new InvalidOperationException("Invalid outbox payload JSON");
                var root = payloadNode.AsObject();

                // A lista acima cresceu nome a nome, e ficou atras duas vezes:
                // primeiro os eventos de bot -- que e o que o comentario conta --
                // e agora os de incidente e de formulario, que tambem nao tem
                // canal nenhum. Quem nao traz channelId nao tem para onde emitir
                // por este caminho; os seus ouvintes sao outros, e sao servidos
                // antes daqui. Ficar pendente e o pior dos desfechos: o lote sao
                // 20 linhas por ciclo, ordenadas pela mais antiga, e um punhado
                // de envenenadas ocupa a pagina inteira para sempre. Medido numa
                // base de desenvolvimento: 25 eventos presos com 9.684 tentativas
                // cada, e 32 MessageCreatedEvent atras deles com zero -- durante
                // esse tempo, ninguem recebeu mensagem nenhuma em tempo real.
                //
                // Os eventos de mensagem continuam a exigir os dois campos: ali,
                // um payload sem tenantId ou sem channelId e um defeito que tem
                // mesmo de gritar, e nao um evento de outra familia.
                var eventoDeMensagem = outbox.Type is nameof(MessageCreatedEvent)
                    or nameof(MessageEditedEvent)
                    or nameof(MessageMovedEvent)
                    or nameof(MessageDeletedEvent)
                    or nameof(ReactionChangedEvent)
                    or nameof(PinChangedEvent)
                    or nameof(PollChangedEvent);
                if (!eventoDeMensagem && root["channelId"] is null)
                {
                    outbox.ProcessedAt = now;
                    outbox.Error = null;
                    continue;
                }

                var tenantId = new TenantId(root["tenantId"]?.GetValue<Guid>()
                    ?? throw new InvalidOperationException("Outbox payload missing tenantId"));
                var channelId = new ChannelId(root["channelId"]?.GetValue<Guid>()
                    ?? throw new InvalidOperationException("Outbox payload missing channelId"));
                var eventName = outbox.Type switch
                {
                    nameof(MessageCreatedEvent) => "MessageCreated",
                    nameof(MessageEditedEvent) => "MessageEdited",
                    nameof(MessageMovedEvent) => "MessageMoved",
                    nameof(MessageDeletedEvent) => "MessageDeleted",
                    nameof(ReactionChangedEvent) => "ReactionChanged",
                    nameof(PinChangedEvent) => "PinChanged",
                    nameof(PollChangedEvent) => "PollChanged",
                    _ => outbox.Type
                };

                if (outbox.Type is nameof(MessageCreatedEvent) or nameof(MessageMovedEvent))
                {
                    await RefreshThumbnailsAsync(dbContext, root, tenantId, channelId, cancellationToken);
                }

                // Fan-out realtime first — search reindex must not block MessageCreated/edit/delete (B-070).
                // Publish JsonNode so SignalR emits a JSON object the JS client can ingest.
                await publisher.PublishAsync(new RealtimeMessage(eventName, tenantId, channelId, payloadNode), cancellationToken);

                if (outbox.Type is nameof(MessageCreatedEvent) or nameof(MessageEditedEvent) or nameof(MessageDeletedEvent)
                    && root["messageId"] is JsonNode messageIdNode)
                {
                    try
                    {
                        var messageId = new MessageId(messageIdNode.GetValue<Guid>());
                        var e2ee = root["e2ee"] is JsonValue e2eeNode && e2eeNode.TryGetValue<bool>(out var sealedBody) && sealedBody;
                        var body = e2ee ? string.Empty : root["body"]?.GetValue<string>() ?? string.Empty;
                        var isDeleted = outbox.Type == nameof(MessageDeletedEvent);
                        await searchIndexer.IndexMessageAsync(
                            new MessageIndexed(messageId, tenantId, channelId, body, isDeleted, now),
                            cancellationToken);
                    }
                    catch (Exception indexEx)
                    {
                        // Trigger on messaging.messages already maintains search_vector; log and continue.
                        logger.LogWarning(
                            indexEx,
                            "Search reindex failed for outbox {OutboxMessageId}; realtime already published",
                            outbox.Id);
                    }

                    try
                    {
                        var dlp = scope.ServiceProvider.GetRequiredService<DlpService>();
                        var index = true;
                        if (dlp.Enabled)
                        {
                            var channelRow = await dbContext.Channels.AsNoTracking()
                                .FirstOrDefaultAsync(x => x.TenantId == tenantId && x.Id == channelId, cancellationToken);
                            if (channelRow is null)
                            {
                                index = false;
                            }
                            else
                            {
                                var ai = await dlp.EvaluateAsync(
                                    tenantId,
                                    channelRow.WorkspaceId,
                                    channelRow.SpaceId,
                                    channelId.Value,
                                    channelRow.Type.ToString(),
                                    DlpActions.Ai,
                                    null,
                                    messageIdNode.GetValue<Guid>(),
                                    save: false,
                                    cancellationToken);
                                index = ai.Proceed;
                            }
                        }

                        if (index && root["e2ee"] is JsonValue semanticE2ee && semanticE2ee.TryGetValue<bool>(out var skipSemantic) && skipSemantic)
                        {
                            index = false;
                        }

                        if (index)
                        {
                            var semantic = scope.ServiceProvider.GetRequiredService<ISemanticIndex>();
                            await semantic.SyncMessageAsync(tenantId, new MessageId(messageIdNode.GetValue<Guid>()), cancellationToken);
                        }
                    }
                    catch (Exception semanticEx)
                    {
                        logger.LogWarning(
                            semanticEx,
                            "Semantic index failed for outbox {OutboxMessageId}; FTS and realtime already published",
                            outbox.Id);
                    }
                }

                // B-048 / B-108: best-effort outbound webhook after realtime.
                // HTTP failure must not throw — the outbox row is still marked processed.
                if (outbox.Type is nameof(MessageCreatedEvent)
                    or nameof(MessageEditedEvent)
                    or nameof(MessageDeletedEvent)
                    or nameof(ReactionChangedEvent))
                {
                    await webhooks.TryDispatchAsync(
                        tenantId,
                        eventName,
                        outbox.Id,
                        outbox.Payload,
                        channelId.Value,
                        cancellationToken);
                    try
                    {
                        await pluginCallbacks.TryDispatchEventAsync(
                            tenantId,
                            eventName,
                            outbox.Id,
                            outbox.Payload,
                            channelId.Value,
                            cancellationToken);
                    }
                    catch (Exception pluginEx)
                    {
                        logger.LogWarning(
                            pluginEx,
                            "Plugin callback failed for outbox {OutboxMessageId}; realtime already published",
                            outbox.Id);
                    }
                }

                // B-091: link preview after realtime — never on SendMessage hot path.
                if (outbox.Type == nameof(MessageCreatedEvent)
                    && root["messageId"] is JsonNode linkPreviewMessageIdNode)
                {
                    try
                    {
                        var messageId = new MessageId(linkPreviewMessageIdNode.GetValue<Guid>());
                        var body = root["body"]?.GetValue<string>() ?? string.Empty;
                        var generator = scope.ServiceProvider.GetRequiredService<LinkPreviewGenerator>();
                        await generator.TryProcessMessageCreatedAsync(
                            tenantId,
                            channelId,
                            messageId,
                            body,
                            publisher,
                            cancellationToken);
                    }
                    catch (Exception linkEx)
                    {
                        logger.LogWarning(
                            linkEx,
                            "Link preview failed for outbox {OutboxMessageId}; realtime already published",
                            outbox.Id);
                    }
                }

                // B-095: web push after realtime — never on SendMessage hot path.
                if (outbox.Type == nameof(MessageCreatedEvent))
                {
                    try
                    {
                        var push = scope.ServiceProvider.GetRequiredService<PushDispatcher>();
                        await push.TryDispatchMessageCreatedAsync(root, cancellationToken);
                    }
                    catch (Exception pushEx)
                    {
                        logger.LogWarning(
                            pushEx,
                            "Web push failed for outbox {OutboxMessageId}; realtime already published",
                            outbox.Id);
                    }
                }

                outbox.ProcessedAt = now;
                outbox.Error = null;
            }
            catch (Exception ex)
            {
                outbox.Attempts++;
                outbox.Error = ex.Message.Length > 500 ? ex.Message[..500] : ex.Message;
                logger.LogWarning(ex, "Outbox message {OutboxMessageId} processing failed", outbox.Id);
            }
        }

        await dbContext.SaveChangesAsync(cancellationToken);
        await RlsSession.CommitAsync(dbContext, cancellationToken);
        if (triedThumbnails is null && !SiemTestDoubles.PauseBackgroundDrain)
        {
            try
            {
                using var siemScope = scopeFactory.CreateScope();
                var siem = siemScope.ServiceProvider.GetRequiredService<SiemExportService>();
                await siem.DrainAsync(cancellationToken);
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "SIEM drain failed after the outbox batch was committed");
            }
        }

        return messages.Length;
    }

    private static async Task<OutboxMessage[]> ClaimPendingAsync(
        VibeChatDbContext dbContext,
        List<Guid>? triedThumbnails,
        CancellationToken cancellationToken)
    {
        var ids = new List<Guid>(20);
        var connection = dbContext.Database.GetDbConnection();
        await using (var command = connection.CreateCommand())
        {
            command.Transaction = dbContext.Database.CurrentTransaction?.GetDbTransaction();
            command.CommandText =
                """
                SELECT "Id"
                FROM building_blocks.outbox_messages
                WHERE "ProcessedAt" IS NULL
                  AND "Attempts" < @maxAttempts
                  AND ("Type" = 'files.attachment.ready') = @thumbnails
                  AND "Id" <> ALL (@tried)
                ORDER BY "OccurredAt"
                LIMIT @limit
                FOR UPDATE SKIP LOCKED
                """;
            // Sem este teto, uma linha que falha sempre nunca sai da pagina: o
            // lote vem ordenado pela mais antiga, e vinte dessas bastam para
            // calar a fila toda enquanto o processo viver. Com ele, a linha
            // tenta, desiste e deixa passar quem vem atras -- fica pendente com
            // o erro registado, a espera de quem a venha ler.
            var limite = command.CreateParameter();
            limite.ParameterName = "maxAttempts";
            limite.Value = MaxAttempts;
            command.Parameters.Add(limite);
            var type = command.CreateParameter();
            type.ParameterName = "thumbnails";
            type.Value = triedThumbnails is not null;
            command.Parameters.Add(type);
            var tried = command.CreateParameter();
            tried.ParameterName = "tried";
            tried.Value = triedThumbnails?.ToArray() ?? [];
            command.Parameters.Add(tried);
            var size = command.CreateParameter();
            size.ParameterName = "limit";
            size.Value = triedThumbnails is null ? 20 : 1;
            command.Parameters.Add(size);
            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            while (await reader.ReadAsync(cancellationToken))
            {
                ids.Add(reader.GetGuid(0));
            }
        }

        if (ids.Count == 0)
        {
            return [];
        }

        return await dbContext.OutboxMessages.IgnoreQueryFilters()
            .Where(x => ids.Contains(x.Id))
            .OrderBy(x => x.OccurredAt)
            .ToArrayAsync(cancellationToken);
    }

    private static void DetachAddedAutomations(VibeChatDbContext dbContext)
    {
        foreach (var entry in dbContext.ChangeTracker.Entries<AutomationRun>()
            .Where(row => row.State == EntityState.Added)
            .ToArray())
        {
            entry.State = EntityState.Detached;
        }

        foreach (var entry in dbContext.ChangeTracker.Entries<AutomationStep>()
            .Where(row => row.State == EntityState.Added)
            .ToArray())
        {
            entry.State = EntityState.Detached;
        }
    }

    /// <summary>
    /// BUG-034: the payload is written when the message is sent or moved, and
    /// AttachmentThumbnailReady may go out before it. Publishes the state of now; the stored
    /// payload (webhooks, plugins) stays.
    /// </summary>
    private static async Task RefreshThumbnailsAsync(
        VibeChatDbContext dbContext,
        JsonObject root,
        TenantId tenantId,
        ChannelId channelId,
        CancellationToken cancellationToken)
    {
        if (root["attachments"] is not JsonArray { Count: > 0 } items)
        {
            return;
        }

        var byId = items.OfType<JsonObject>().ToDictionary(x => x["id"]!.GetValue<Guid>());
        var ids = byId.Keys.ToArray();
        var attachments = await dbContext.Attachments.AsNoTracking().IgnoreQueryFilters()
            .Where(x => x.TenantId == tenantId && x.ChannelId == channelId && ids.Contains(x.Id))
            .ToListAsync(cancellationToken);
        foreach (var attachment in attachments)
        {
            var item = byId[attachment.Id];
            item["thumbnailStatus"] = attachment.ThumbnailStatus?.ToString();
            item["width"] = attachment.Width;
            item["height"] = attachment.Height;
            item["pageCount"] = attachment.PageCount;
        }
    }

    private static async Task ProcessAttachmentReadyAsync(
        IServiceProvider services,
        VibeChatDbContext dbContext,
        IChatPublisher publisher,
        OutboxMessage outbox,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var payloadNode = JsonNode.Parse(outbox.Payload)
            ?? throw new InvalidOperationException("Invalid outbox payload JSON");
        var root = payloadNode.AsObject();
        var tenantId = new TenantId(root["tenantId"]?.GetValue<Guid>()
            ?? throw new InvalidOperationException("Outbox payload missing tenantId"));
        var channelId = new ChannelId(root["channelId"]?.GetValue<Guid>()
            ?? throw new InvalidOperationException("Outbox payload missing channelId"));
        var attachmentId = root["attachmentId"]?.GetValue<Guid>()
            ?? throw new InvalidOperationException("Outbox payload missing attachmentId");

        // Fan-out legacy ready event for any listeners.
        await publisher.PublishAsync(
            new RealtimeMessage("files.attachment.ready", tenantId, channelId, payloadNode),
            cancellationToken);

        var attachment = await dbContext.Attachments.IgnoreQueryFilters()
            .FirstOrDefaultAsync(
                x => x.Id == attachmentId && x.TenantId == tenantId && x.ChannelId == channelId,
                cancellationToken);

        if (attachment is not null
            && AttachmentPolicies.IsThumbnailEligible(attachment.ContentType)
            && attachment.ThumbnailStatus is ThumbnailStatus.Pending or null)
        {
            var generator = services.GetRequiredService<AttachmentThumbnailGenerator>();
            await generator.TryGenerateAsync(attachment, cancellationToken);

            dbContext.OutboxMessages.Add(new OutboxMessage
            {
                TenantId = tenantId,
                Type = "AttachmentThumbnailReady",
                // The place of the upload in the queue: ahead of the message that carries it.
                OccurredAt = outbox.OccurredAt,
                Payload = JsonSerializer.Serialize(new
                {
                    tenantId = tenantId.Value,
                    channelId = channelId.Value,
                    attachmentId = attachment.Id,
                    thumbnailStatus = attachment.ThumbnailStatus?.ToString(),
                    width = attachment.Width,
                    height = attachment.Height,
                    pageCount = attachment.PageCount,
                    thumbnailKey = attachment.ThumbnailKey
                })
            });
        }

        outbox.ProcessedAt = now;
        outbox.Error = null;
    }
}

public sealed class OutboxDispatcher(
    OutboxProcessor processor,
    HaJobGate jobs,
    ILogger<OutboxDispatcher> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            if (!await jobs.WaitTurnAsync(stoppingToken))
            {
                continue;
            }

            try
            {
                await processor.ProcessBatchAsync(stoppingToken);
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Outbox dispatcher loop failed");
            }

            await Task.Delay(TimeSpan.FromMilliseconds(750), stoppingToken);
        }
    }
}
