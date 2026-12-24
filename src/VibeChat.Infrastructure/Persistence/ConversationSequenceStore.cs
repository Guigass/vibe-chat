using Microsoft.EntityFrameworkCore;
using VibeChat.Messaging;
using VibeChat.SharedKernel;

namespace VibeChat.Infrastructure;

/// <summary>
/// The row of the conversation is the lock (BUG-037). The increment stays in the tracked entity and goes out in
/// the caller's SaveChanges, together with the message: an increment written on its own would survive a refused
/// message, and a number without a message shows as an unread that never clears.
/// </summary>
public sealed class ConversationSequenceStore(VibeChatDbContext dbContext) : IConversationSequenceStore
{
    private readonly Dictionary<(TenantId, ChannelId), ConversationSequence> _locked = [];
    private Guid _transactionId;

    public async Task<long> NextAsync(TenantId tenantId, ChannelId conversationId, CancellationToken cancellationToken)
    {
        await LockAsync(tenantId, [conversationId], cancellationToken);
        return ++_locked[(tenantId, conversationId)].LastSequence;
    }

    public async Task LockAsync(
        TenantId tenantId,
        IReadOnlyCollection<ChannelId> conversationIds,
        CancellationToken cancellationToken)
    {
        var transaction = dbContext.Database.CurrentTransaction
            ?? throw new InvalidOperationException("Conversation sequences require an open transaction.");
        if (transaction.TransactionId != _transactionId)
        {
            _locked.Clear();
            _transactionId = transaction.TransactionId;
        }

        var missing = conversationIds
            .Where(id => !_locked.TryGetValue((tenantId, id), out var row)
                || dbContext.Entry(row).State == EntityState.Detached)
            .ToHashSet();
        if (missing.Count == 0)
        {
            return;
        }

        // Tracked since before the lock, so the number may be old.
        foreach (var stale in dbContext.ChangeTracker.Entries<ConversationSequence>()
            .Where(x => x.Entity.TenantId == tenantId && missing.Contains(x.Entity.ConversationId))
            .ToArray())
        {
            stale.State = EntityState.Detached;
        }

        var ids = missing.Select(x => x.Value).ToArray();
        // One statement creates or locks every row, in id order. The update changes nothing: it is what makes a
        // row that already exists wait for its current owner and come back with the committed number.
        // EF cannot put its tenant filter around an INSERT; the statement names the tenant and RLS enforces it.
        var rows = await dbContext.ConversationSequences
            .FromSql($"""
                INSERT INTO messaging.conversation_sequences ("TenantId", "ConversationId", "LastSequence")
                SELECT {tenantId.Value}, id, 0 FROM unnest({ids}) AS id ORDER BY id
                ON CONFLICT ("TenantId", "ConversationId")
                DO UPDATE SET "LastSequence" = conversation_sequences."LastSequence"
                RETURNING "TenantId", "ConversationId", "LastSequence"
                """)
            .IgnoreQueryFilters()
            .AsTracking()
            .ToListAsync(cancellationToken);
        foreach (var row in rows)
        {
            _locked[(tenantId, row.ConversationId)] = row;
        }
    }
}
