using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VibeChat.BuildingBlocks;
using VibeChat.Messaging;

using VibeChat.Infrastructure;
using VibeChat.SharedKernel;
using VibeChat.TestHost;

namespace VibeChat.IntegrationTests;

/* O outbox reivindica 20 linhas por ciclo, ordenadas pela mais antiga, e nada
   limitava as tentativas. Bastava um punhado de linhas que falhassem sempre
   para ocuparem a pagina inteira enquanto o processo vivesse: tudo o que
   chegasse depois ficava por entregar, sem erro nenhum a apontar para a causa.

   Aconteceu numa base de desenvolvimento, e doeu: 25 eventos de incidente e de
   formulario presos com mais de 10.000 tentativas cada, e 32 MessageCreatedEvent
   atras deles com zero. Durante esse tempo ninguem recebia mensagem nenhuma em
   tempo real -- cinco testes de duas sessoes falhavam a dizer so "a segunda
   sessao nao ve o que a primeira escreveu", que e o sintoma mais longe da
   causa que se pode imaginar.

   Dois lados, dois testes: o evento que nao tem canal deixa de tentar entrar
   por um caminho que nao e o dele, e a linha que ja falhou de mais sai da
   pagina em vez de a ocupar. */
[Collection(IntegrationCollection.Name)]
public sealed class OutboxNaoPrendeAFilaTests(VibeChatApiFactory factory)
{
    [Fact]
    public async Task Um_evento_sem_canal_nao_segura_a_mensagem_que_vem_atras()
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VibeChatDbContext>();
        var tenant = SeedData.DemoTenantId;
        var agora = DateTimeOffset.UtcNow;

        // outbox_messages tem FORCE ROW LEVEL SECURITY: sem app.tenant_id na
        // sessao, o INSERT leva 42501 e nem chega a haver o que processar.
        var contexto = scope.ServiceProvider.GetRequiredService<ITenantContext>();
        contexto.SetTenant(tenant);
        await RlsSession.EnsureAppliedAsync(db, contexto, CancellationToken.None);

        // Um evento de incidente como o modulo o escreve: sem tenantId e sem
        // channelId no payload, porque os seus ouvintes sao outros.
        var semCanal = new OutboxMessage
        {
            Id = Guid.NewGuid(),
            TenantId = tenant,
            Type = "incident.declared",
            Payload = $"{{\"incidentId\":\"{Guid.NewGuid()}\",\"status\":\"declared\"}}",
            OccurredAt = agora.AddMinutes(-10),
        };
        db.OutboxMessages.Add(semCanal);
        await db.SaveChangesAsync();

        await EscoarAsync();

        var depois = await db.OutboxMessages.IgnoreQueryFilters()
            .AsNoTracking()
            .FirstAsync(x => x.Id == semCanal.Id);

        depois.ProcessedAt.Should().NotBeNull("um evento sem canal nao tem para onde ser emitido aqui, e ficar pendente cala a fila");
        depois.Error.Should().BeNull();
    }

    [Fact]
    public async Task Uma_linha_que_falhou_de_mais_deixa_de_ocupar_a_pagina()
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VibeChatDbContext>();
        var tenant = SeedData.DemoTenantId;
        var agora = DateTimeOffset.UtcNow;

        // outbox_messages tem FORCE ROW LEVEL SECURITY: sem app.tenant_id na
        // sessao, o INSERT leva 42501 e nem chega a haver o que processar.
        var contexto = scope.ServiceProvider.GetRequiredService<ITenantContext>();
        contexto.SetTenant(tenant);
        await RlsSession.EnsureAppliedAsync(db, contexto, CancellationToken.None);

        // Um MessageCreatedEvent sem channelId e um defeito a serio, e por isso
        // continua a falhar -- mas com as tentativas ja gastas nao pode voltar
        // a ser reivindicado, ou leva a fila consigo.
        var envenenada = new OutboxMessage
        {
            Id = Guid.NewGuid(),
            TenantId = tenant,
            Type = nameof(MessageCreatedEvent),
            Payload = "{\"messageId\":\"" + Guid.NewGuid() + "\"}",
            OccurredAt = agora.AddHours(-2),
            Attempts = 20,
            Error = "Outbox payload missing tenantId",
        };
        db.OutboxMessages.Add(envenenada);
        await db.SaveChangesAsync();

        await EscoarAsync();

        var depois = await db.OutboxMessages.IgnoreQueryFilters()
            .AsNoTracking()
            .FirstAsync(x => x.Id == envenenada.Id);

        depois.Attempts.Should().Be(20, "passado o teto ela nem chega a ser reivindicada");
        depois.ProcessedAt.Should().BeNull("nao se marca como entregue o que nunca foi entregue");
        depois.Error.Should().NotBeNull("o erro fica gravado para quem a for investigar");
    }

    /* Um ProcessBatchAsync so ve 20 linhas, e numa base partilhada entre
       testes as 20 mais antigas podem nem ser as nossas. Escoar ate a fila
       parar de andar e o que WebhookFanoutIntegrationTests ja faz. */
    private async Task EscoarAsync()
    {
        var processor = factory.Services.GetRequiredService<OutboxProcessor>();
        for (var i = 0; i < 12; i++)
        {
            if (await processor.ProcessBatchAsync(CancellationToken.None) == 0)
            {
                return;
            }
        }
    }
}
