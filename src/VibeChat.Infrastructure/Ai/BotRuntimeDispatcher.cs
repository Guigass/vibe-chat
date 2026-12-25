using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using VibeChat.AI;
using VibeChat.SharedKernel;

namespace VibeChat.Infrastructure.Ai;

/// <summary>
/// Worker host. Advances a few runs side by side, each in its own scope, so one slow model never holds everyone's questions.
/// </summary>
public sealed class BotRuntimeDispatcher(
    IServiceScopeFactory scopes,
    HaJobGate jobs,
    IOptions<BotRuntimeOptions> options,
    IClock clock,
    ILogger<BotRuntimeDispatcher> logger) : BackgroundService
{
    private static readonly TimeSpan Pause = TimeSpan.FromSeconds(3);
    private static readonly TimeSpan TidyEvery = TimeSpan.FromHours(1);

    private readonly Dictionary<Guid, Task> _working = [];
    private DateTimeOffset _nextTidy = DateTimeOffset.MinValue;

    /// <summary>One round: starts what is due and waits for it. Returns how many runs it started.</summary>
    public async Task<int> RunOnceAsync(CancellationToken ct)
    {
        var started = await StartDueAsync(ct);
        await Task.WhenAll(_working.Values);
        return started;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!options.Value.Enabled)
        {
            return;
        }

        try
        {
            while (!stoppingToken.IsCancellationRequested)
            {
                if (await jobs.WaitTurnAsync(stoppingToken))
                {
                    await StartDueAsync(stoppingToken);
                    await Task.Delay(Pause, stoppingToken);
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Stopping: the passes below give their runs back before leaving.
        }

        await Task.WhenAll(_working.Values);
    }

    private async Task<int> StartDueAsync(CancellationToken ct)
    {
        foreach (var id in _working.Where(x => x.Value.IsCompleted).Select(x => x.Key).ToArray())
        {
            _working.Remove(id);
        }

        IReadOnlyList<BotRunRef> due = [];
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var queue = scope.ServiceProvider.GetRequiredService<BotRunQueue>();
            if (clock.UtcNow >= _nextTidy)
            {
                _nextTidy = clock.UtcNow + TidyEvery;
                await TidyAsync(queue, scope.ServiceProvider.GetRequiredService<BotRuntimeTrail>(), ct);
            }

            due = await queue.NextAsync(Math.Max(1, options.Value.MaxParallelRuns) - _working.Count, _working.Keys, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "Bot runtime could not read its queue");
        }

        foreach (var item in due)
        {
            _working[item.Id] = Task.Run(() => AdvanceAsync(item, ct), CancellationToken.None);
        }

        return due.Count;
    }

    private static async Task TidyAsync(BotRunQueue queue, BotRuntimeTrail trail, CancellationToken ct)
    {
        await queue.PurgeAsync(ct);
        if (!trail.Enabled)
        {
            return;
        }

        foreach (var run in await queue.UnrecordedAsync(ct))
        {
            await trail.RecordAsync(run, ct);
        }
    }

    private async Task AdvanceAsync(BotRunRef item, CancellationToken ct)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<BotRuntimeRunner>().AdvanceAsync(item, ct);
        }
        catch (Exception ex)
        {
            // The lease runs out and another pass takes the run.
            logger.LogWarning(ex, "Bot run {RunId} could not be advanced", item.Id);
        }
    }
}
