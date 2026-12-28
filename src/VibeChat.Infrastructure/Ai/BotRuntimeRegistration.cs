using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using VibeChat.AI;

namespace VibeChat.Infrastructure.Ai;

/// <summary>Conversational bot runtime (B-161). The worker adds <see cref="BotRuntimeDispatcher"/> on top.</summary>
internal static class BotRuntimeRegistration
{
    public static IServiceCollection AddBotRuntime(this IServiceCollection services, IConfiguration configuration)
    {
        services.Configure<BotRuntimeOptions>(configuration.GetSection(BotRuntimeOptions.SectionName));

        // Switching the bots off (B-155) also silences the ones already published.
        services.AddOptions<BotRuntimeOptions>()
            .PostConfigure<IOptions<AiBotOptions>>((runtime, bots) => runtime.Enabled &= bots.Value.Enabled);
        services.AddScoped<IBotModelSelector, DefaultBotModelSelector>();
        services.AddScoped<BotRuntimeAccess>();
        services.AddScoped<BotRuntimeGates>();
        services.AddScoped<BotRuntimeSources>();
        services.AddScoped<BotRuntimeTools>();
        services.AddScoped<BotRuntimeModel>();
        services.AddScoped<BotRuntimeMessenger>();
        services.AddScoped<BotRuntimeTrail>();
        services.AddScoped<BotRunLedger>();
        services.AddScoped<BotRunQueue>();
        services.AddScoped<BotRuntimeRunner>();
        services.AddScoped<BotRuntimeService>();
        services.AddScoped<BotRuntimeIntake>();
        services.Configure<BotEvalOptions>(configuration.GetSection(BotEvalOptions.SectionName));

        // Without the bots (B-155) there is nothing to evaluate.
        services.AddOptions<BotEvalOptions>()
            .PostConfigure<IOptions<AiBotOptions>>((eval, bots) => eval.Enabled &= bots.Value.Enabled);
        services.AddScoped<IBotPublishGate, BotPublishGate>();
        services.AddScoped<BotRolloutResolver>();
        services.AddScoped<BotEvalRunner>();
        services.AddScoped<BotEvalRetention>();
        services.AddScoped<BotEvaluationService>();
        return services;
    }
}
