using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace VibeChat.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddVibeChatInfrastructure(this IServiceCollection services, IConfiguration configuration, bool useSignalRPublisher = true)
    {
        services.AddPersistenceInfrastructure(configuration);
        services.AddMessagingInfrastructure();
        services.AddPollsInfrastructure();
        services.AddAnnouncementsInfrastructure();
        services.AddPollCloseInfrastructure();
        services.AddSingleton<VibeChat.Infrastructure.Messaging.TaskOverdueProcessor>();
        services.AddSchedulingInfrastructure();
        services.AddSearchInfrastructure();
        services.AddRateLimitingInfrastructure();
        services.AddAccessInfrastructure();
        services.AddAiFeaturesInfrastructure();
        services.AddRedisInfrastructure(useSignalRPublisher);
        services.AddOutboxInfrastructure();
        services.AddRuntimeSettingsInfrastructure(configuration);
        services.AddMessageRetentionInfrastructure();
        services.AddWorkspaceSeedInfrastructure();
        services.AddFilesInfrastructure();
        services.AddAiProvidersInfrastructure();
        services.AddEmailInfrastructure();
        services.AddPushInfrastructure();
        services.AddDigestInfrastructure(configuration);
        services.AddIntegrationsInfrastructure(configuration);
        services.AddBrandingInfrastructure(configuration);
        services.AddDesktopInfrastructure(configuration);
        services.AddMobileInfrastructure(configuration);
        services.AddHaCoordination(configuration);
        services.Configure<VibeChat.Messaging.E2eeOptions>(configuration.GetSection(VibeChat.Messaging.E2eeOptions.SectionName));
        services.AddLiveInfrastructure(configuration);
        services.Configure<VibeChat.Messaging.CanvasOptions>(configuration.GetSection(VibeChat.Messaging.CanvasOptions.SectionName));
        services.AddSingleton<VibeChat.Infrastructure.Messaging.CanvasPresence>();
        services.Configure<VibeChat.AI.AiBotOptions>(configuration.GetSection(VibeChat.AI.AiBotOptions.SectionName));
        services.Configure<VibeChat.AI.BotKnowledgeOptions>(configuration.GetSection(VibeChat.AI.BotKnowledgeOptions.SectionName));
        services.AddScoped<VibeChat.Infrastructure.Ai.AiBotCatalogService>();
        services.AddScoped<VibeChat.Infrastructure.Ai.AiSkillCatalogService>();
        services.AddSingleton<VibeChat.Infrastructure.Ai.BotKnowledgeVectorIndex>();
        services.AddScoped<VibeChat.Infrastructure.Ai.IBotKnowledgeDirectory, VibeChat.Infrastructure.Ai.HttpBotKnowledgeDirectory>();
        services.AddScoped<VibeChat.Infrastructure.Ai.BotKnowledgeService>();
        services.Configure<VibeChat.AI.BotAuditOptions>(configuration.GetSection(VibeChat.AI.BotAuditOptions.SectionName));
        services.Configure<VibeChat.AI.BotTranscriptOptions>(configuration.GetSection(VibeChat.AI.BotTranscriptOptions.SectionName));
        services.Configure<VibeChat.Integrations.McpOptions>(configuration.GetSection(VibeChat.Integrations.McpOptions.SectionName));
        services.Configure<VibeChat.Integrations.BotToolWriteOptions>(configuration.GetSection(VibeChat.Integrations.BotToolWriteOptions.SectionName));
        services.AddHttpClient(HttpMcpTransport.HttpClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(15);
            client.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent", "VibeChat-MCP/1.0");
        })
        .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler
        {
            AllowAutoRedirect = false
        });
        services.AddSingleton<VibeChat.Integrations.IMcpTransport, HttpMcpTransport>();
        services.AddScoped<McpServerService>();
        services.Configure<VibeChat.AI.BotGuardrailOptions>(configuration.GetSection(VibeChat.AI.BotGuardrailOptions.SectionName));
        services.AddScoped<VibeChat.Infrastructure.Ai.BotGuardrailService>();
        services.Configure<VibeChat.AI.BotRuntimeOptions>(configuration.GetSection(VibeChat.AI.BotRuntimeOptions.SectionName));
        services.AddScoped<VibeChat.Infrastructure.Ai.IBotModelSelector, VibeChat.Infrastructure.Ai.DefaultBotModelSelector>();
        services.AddScoped<VibeChat.Infrastructure.Ai.BotRuntimeService>();
        services.AddScoped<VibeChat.AI.IBotPolicyEvaluator>(sp => sp.GetRequiredService<VibeChat.Infrastructure.Ai.BotGuardrailService>());
        services.AddScoped<VibeChat.Infrastructure.Ai.BotAuditService>();
        services.AddInfrastructureHealthChecks();
        return services;
    }
}
