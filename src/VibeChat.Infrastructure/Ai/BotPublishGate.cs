using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using VibeChat.AI;
using VibeChat.SharedKernel;

namespace VibeChat.Infrastructure.Ai;

/// <summary>Asked before a version is published: has exactly this draft passed its evaluation (B-162)?</summary>
public interface IBotPublishGate
{
    /// <summary>Whether this install evaluates its bots at all. Without it a version cannot wait for a canary.</summary>
    bool Enabled { get; }

    /// <summary>Null when the publish may go on; otherwise a stable error code.</summary>
    Task<string?> CheckAsync(Guid botId, string candidateHash, CancellationToken ct);
}

public sealed class BotPublishGate(VibeChatDbContext db, IClock clock, IOptions<BotEvalOptions> options) : IBotPublishGate
{
    public bool Enabled => options.Value.Enabled;

    public async Task<string?> CheckAsync(Guid botId, string candidateHash, CancellationToken ct)
    {
        if (!Enabled || !options.Value.RequirePublishGate)
        {
            return null;
        }

        var run = await db.BotEvalRuns.AsNoTracking()
            .Where(x => x.BotId == botId && x.CandidateHash == candidateHash && x.Status != BotEvalRunStatuses.Running)
            .OrderByDescending(x => x.CreatedAt)
            .FirstOrDefaultAsync(ct);
        if (run is null)
        {
            return BotEvalErrors.GateRequired;
        }

        var cases = await db.BotEvalCases.AsNoTracking().Where(x => x.SuiteId == run.SuiteId).ToListAsync(ct);
        var now = clock.UtcNow;
        return BotEvalPolicies.GateError(run, candidateHash, BotEvalPolicies.SuiteHash(BotEvalPolicies.Live(cases, now)), now, options.Value);
    }
}
