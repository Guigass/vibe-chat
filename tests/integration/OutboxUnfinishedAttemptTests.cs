using System.Collections.Concurrent;
using System.Data.Common;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;
using VibeChat.BuildingBlocks;
using VibeChat.Infrastructure;
using VibeChat.Realtime;
using VibeChat.SharedKernel;
using VibeChat.TestHost;

namespace VibeChat.IntegrationTests;

/// <summary>
/// BUG-045 — a row that kills the process, or that cannot be saved, runs out of attempts like any
/// other, and the queue goes on without it.
/// </summary>
[Collection(IntegrationCollection.Name)]
public sealed class OutboxUnfinishedAttemptTests(VibeChatApiFactory factory) : IAsyncLifetime
{
    private const int MaxAttempts = 20;
    private const string FileJob = "files.attachment.ready";
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(10);

    private readonly ConcurrentQueue<Guid> _told = new();
    private readonly List<Guid> _rows = [];
    private readonly List<Task> _dead = [];
    private readonly CancellationTokenSource _end = new();
    private IAsyncDisposable _collectionHold = null!;

    // Only the processes of the test take from the queue, and it starts empty.
    public async Task InitializeAsync()
    {
        var collection = factory.Services.GetRequiredService<OutboxProcessor>();
        for (var i = 0; i < 80 && await collection.ProcessBatchAsync(CancellationToken.None) > 0; i++)
        {
        }

        _collectionHold = await collection.HoldBatchAsync(CancellationToken.None);
    }

    public async Task DisposeAsync()
    {
        await _end.CancelAsync();
        await Task.WhenAll(_dead).ContinueWith(_ => { }, TaskScheduler.Default);
        await using (var db = factory.CreateMigratorDbContext())
        {
            await db.OutboxMessages.IgnoreQueryFilters().Where(x => _rows.Contains(x.Id)).ExecuteDeleteAsync();
        }

        await _collectionHold.DisposeAsync();
    }

    // The file jobs go first. Any other row dies twice together with the ones before it, and then alone.
    [Theory]
    [InlineData(FileJob, 1)]
    [InlineData("any.other", 3)]
    public async Task Row_that_kills_the_process_runs_out_of_attempts_and_the_queue_goes_on(string type, int timesBefore)
    {
        var before = await EnqueueAsync();
        var killer = await EnqueueAsync(type);
        var after = await EnqueueAsync();

        var deaths = 0;
        while (deaths <= MaxAttempts && await DiesAsync(killer))
        {
            deaths++;
        }

        deaths.Should().Be(MaxAttempts);
        var left = await ReadAsync(killer);
        left.Attempts.Should().Be(MaxAttempts);
        left.ProcessedAt.Should().BeNull("it was never delivered");
        left.Error.Should().Be(OutboxProcessor.Unfinished);
        (await ReadAsync(before)).ProcessedAt.Should().NotBeNull();
        (await ReadAsync(after)).ProcessedAt.Should().NotBeNull();
        TimesTold(before).Should().Be(timesBefore);
        TimesTold(after).Should().Be(1);
    }

    [Fact]
    public async Task Row_that_cannot_be_saved_runs_out_of_attempts_and_the_queue_goes_on()
    {
        var before = await EnqueueAsync();
        var refused = await EnqueueAsync();
        var after = await EnqueueAsync();
        var process = StartProcess((row, db) =>
        {
            if (row == refused)
            {
                // The column takes 200 characters.
                db.OutboxMessages.Add(new OutboxMessage { TenantId = SeedData.DemoTenantId, Type = new string('x', 201) });
            }

            return Task.CompletedTask;
        });

        for (var cycle = 0; cycle < MaxAttempts + 5; cycle++)
        {
            await process.ProcessBatchAsync(CancellationToken.None);
        }

        var left = await ReadAsync(refused);
        left.Attempts.Should().Be(MaxAttempts);
        left.ProcessedAt.Should().BeNull("nothing it did was saved");
        left.Error.Should().Be(OutboxProcessor.Unfinished);
        TimesTold(refused).Should().Be(MaxAttempts);
        (await ReadAsync(before)).ProcessedAt.Should().NotBeNull();
        (await ReadAsync(after)).ProcessedAt.Should().NotBeNull();
        TimesTold(before).Should().Be(3, "it is undone twice together with the other, and then goes alone");
        TimesTold(after).Should().Be(3, "it is undone twice together with the other, and then goes alone");
    }

    // The web asks for the history again when a message comes out of order.
    [Fact]
    public async Task Row_that_goes_alone_keeps_its_place()
    {
        var first = await EnqueueAsync();
        var alone = await EnqueueAsync();
        var last = await EnqueueAsync();
        await using (var db = factory.CreateMigratorDbContext())
        {
            await db.OutboxMessages.IgnoreQueryFilters().Where(x => x.Id == alone).ExecuteUpdateAsync(
                x => x.SetProperty(row => row.Attempts, 2).SetProperty(row => row.Error, OutboxProcessor.Unfinished));
        }

        await StartProcess().ProcessBatchAsync(CancellationToken.None);

        _told.Should().Equal(first, alone, last);
    }

    /// <summary>The first process stops there while the second one runs a whole cycle.</summary>
    public enum Stop
    {
        AfterCounting,
        WhileHandling
    }

    [Theory]
    [InlineData(Stop.AfterCounting)]
    [InlineData(Stop.WhileHandling)]
    public async Task Two_processes_handle_a_row_once(Stop stop)
    {
        var row = await EnqueueAsync();
        var stopped = new TaskCompletionSource();
        var goOn = new TaskCompletionSource();
        Task StopOnce() => stopped.TrySetResult() ? goOn.Task : Task.CompletedTask;
        var first = stop == Stop.AfterCounting
            ? StartProcess(onCommit: StopOnce)
            : StartProcess((_, _) => StopOnce());

        var cycle = first.ProcessBatchAsync(CancellationToken.None);
        await stopped.Task.WaitAsync(Patience);
        await StartProcess().ProcessBatchAsync(CancellationToken.None).WaitAsync(Patience);
        goOn.SetResult();
        await cycle.WaitAsync(Patience);

        TimesTold(row).Should().Be(1);
        (await ReadAsync(row)).ProcessedAt.Should().NotBeNull();
    }

    [Fact]
    public async Task Dashboard_counts_as_a_failure_the_attempt_that_failed_and_not_the_one_in_progress()
    {
        using var admin = factory.CreateClient();
        admin.DefaultRequestHeaders.Add("X-Dev-User", "demo");
        var atFirst = await FailuresAsync();
        await EnqueueAsync();
        var inProgress = -1;
        var process = StartProcess(async (_, _) =>
        {
            inProgress = await FailuresAsync();
            throw new InvalidOperationException("nobody listens");
        });

        await process.ProcessBatchAsync(CancellationToken.None);

        inProgress.Should().Be(atFirst);
        (await FailuresAsync()).Should().Be(atFirst + 1);

        async Task<int> FailuresAsync() =>
            (await admin.GetFromJsonAsync<JsonNode>("/api/v1/admin/dashboard"))!["processingFailures"]!.GetValue<int>();
    }

    // Every process looks for rows more than once a second, all day long.
    [Fact]
    public async Task Empty_queue_writes_nothing_to_the_log()
    {
        var log = new ConcurrentQueue<string>();

        await StartProcess(onLog: log.Enqueue).ProcessBatchAsync(CancellationToken.None);

        log.Should().BeEmpty();
    }

    /// <summary>One cycle of a process that has just started. False when it gets to the end of it.</summary>
    private async Task<bool> DiesAsync(Guid killer)
    {
        var died = new TaskCompletionSource();
        var process = StartProcess(async (row, db) =>
        {
            if (row == killer)
            {
                await DropConnectionAsync(db);
                died.SetResult();
                await Task.Delay(Timeout.Infinite, _end.Token);
            }
        });

        var cycle = process.ProcessBatchAsync(_end.Token);
        if (await Task.WhenAny(cycle, died.Task).WaitAsync(Patience) == cycle)
        {
            await cycle;
            return false;
        }

        _dead.Add(cycle);
        return true;
    }

    /// <summary>All that Postgres sees of a process that dies: the open transaction is undone.</summary>
    private async Task DropConnectionAsync(VibeChatDbContext db)
    {
        await using var postgres = new NpgsqlConnection(factory.BootstrapDatabaseConnectionString);
        await postgres.OpenAsync();
        await using var command = new NpgsqlCommand("SELECT pg_terminate_backend(@pid, 5000)", postgres);
        command.Parameters.AddWithValue("pid", ((NpgsqlConnection)db.Database.GetDbConnection()).ProcessID);
        (await command.ExecuteScalarAsync()).Should().Be(true);
    }

    /// <summary>A process of its own: it shares the database with the others, and nothing else.</summary>
    private OutboxProcessor StartProcess(
        Func<Guid, VibeChatDbContext, Task>? onTelling = null,
        Func<Task>? onCommit = null,
        Action<string>? onLog = null) =>
        new(
            new ProcessScopes(
                factory.Services.GetRequiredService<IServiceScopeFactory>(),
                async (row, db) =>
                {
                    _told.Enqueue(row);
                    await (onTelling?.Invoke(row, db) ?? Task.CompletedTask);
                },
                onCommit ?? (() => Task.CompletedTask),
                onLog ?? (_ => { })),
            NullLogger<OutboxProcessor>.Instance);

    private int TimesTold(Guid row) => _told.Count(x => x == row);

    private async Task<Guid> EnqueueAsync(string type = "any.other")
    {
        var id = Guid.NewGuid();
        _rows.Add(id);
        await using var db = factory.CreateMigratorDbContext();
        db.OutboxMessages.Add(new OutboxMessage
        {
            Id = id,
            TenantId = SeedData.DemoTenantId,
            Type = type,
            OccurredAt = DateTimeOffset.UtcNow.AddSeconds(_rows.Count),
            Payload = $$"""
                {"row":"{{id}}","tenantId":"{{SeedData.DemoTenantId.Value}}","channelId":"{{SeedData.DemoChannelId.Value}}","attachmentId":"{{Guid.NewGuid()}}"}
                """
        });
        await db.SaveChangesAsync();
        return id;
    }

    private async Task<OutboxMessage> ReadAsync(Guid id)
    {
        await using var db = factory.CreateMigratorDbContext();
        return await db.OutboxMessages.IgnoreQueryFilters().SingleAsync(x => x.Id == id);
    }

    /// <summary>
    /// The services of the collection host, except for who hears the events, what a commit waits for
    /// and who reads what EF writes to the log.
    /// </summary>
    private sealed class ProcessScopes(
        IServiceScopeFactory services,
        Func<Guid, VibeChatDbContext, Task> onTelling,
        Func<Task> onCommit,
        Action<string> onLog) : IServiceScopeFactory
    {
        public IServiceScope CreateScope() => new Scope(services.CreateScope(), onTelling, onCommit, onLog);

        private sealed class Scope : IServiceScope, IServiceProvider, IChatPublisher
        {
            private readonly IServiceScope _scope;
            private readonly VibeChatDbContext _db;
            private readonly Func<Guid, VibeChatDbContext, Task> _onTelling;

            public Scope(
                IServiceScope scope,
                Func<Guid, VibeChatDbContext, Task> onTelling,
                Func<Task> onCommit,
                Action<string> onLog)
            {
                _scope = scope;
                _onTelling = onTelling;
                _db = new VibeChatDbContext(
                    new DbContextOptionsBuilder<VibeChatDbContext>(
                            scope.ServiceProvider.GetRequiredService<DbContextOptions<VibeChatDbContext>>())
                        .AddInterceptors(new CommitWatch(onCommit))
                        .LogTo(onLog, LogLevel.Information)
                        .Options,
                    scope.ServiceProvider.GetRequiredService<ITenantContext>());
            }

            public IServiceProvider ServiceProvider => this;

            public object? GetService(Type type) =>
                type == typeof(VibeChatDbContext) ? _db
                : type == typeof(IChatPublisher) ? this
                : _scope.ServiceProvider.GetService(type);

            public async Task PublishAsync(RealtimeMessage message, CancellationToken cancellationToken)
            {
                if ((message.Payload as JsonNode)?["row"] is { } row)
                {
                    await _onTelling(row.GetValue<Guid>(), _db);
                }
            }

            public void Dispose()
            {
                _db.Dispose();
                _scope.Dispose();
            }
        }
    }

    private sealed class CommitWatch(Func<Task> onCommit) : DbTransactionInterceptor
    {
        public override Task TransactionCommittedAsync(
            DbTransaction transaction,
            TransactionEndEventData eventData,
            CancellationToken cancellationToken = default) => onCommit();
    }
}
