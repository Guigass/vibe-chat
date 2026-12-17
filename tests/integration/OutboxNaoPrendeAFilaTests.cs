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
        // Um evento de incidente como o modulo o escreve: sem tenantId e sem
        // channelId no payload, porque os seus ouvintes sao outros.
        var id = await GravarAsync(outbox =>
        {
            outbox.Type = "incident.declared";
            outbox.Payload = $"{{\"incidentId\":\"{Guid.NewGuid()}\",\"status\":\"declared\"}}";
            outbox.OccurredAt = DateTimeOffset.UtcNow.AddMinutes(-10);
        });

        await EscoarAsync();

        var depois = await LerAsync(id);
        depois.ProcessedAt.Should().NotBeNull("um evento sem canal nao tem para onde ser emitido aqui, e ficar pendente cala a fila");
        depois.Error.Should().BeNull();
    }

    [Fact]
    public async Task Uma_linha_que_falhou_de_mais_deixa_de_ocupar_a_pagina()
    {
        // Um MessageCreatedEvent sem channelId e um defeito a serio, e por isso
        // continua a falhar -- mas com as tentativas ja gastas nao pode voltar
        // a ser reivindicado, ou leva a fila consigo.
        var id = await GravarAsync(outbox =>
        {
            outbox.Type = nameof(MessageCreatedEvent);
            outbox.Payload = "{\"messageId\":\"" + Guid.NewGuid() + "\"}";
            outbox.OccurredAt = DateTimeOffset.UtcNow.AddHours(-2);
            outbox.Attempts = 20;
            outbox.Error = "Outbox payload missing tenantId";
        });

        await EscoarAsync();

        var depois = await LerAsync(id);
        depois.Attempts.Should().Be(20, "passado o teto ela nem chega a ser reivindicada");
        depois.ProcessedAt.Should().BeNull("nao se marca como entregue o que nunca foi entregue");
        depois.Error.Should().NotBeNull("o erro fica gravado para quem a for investigar");
    }

    /* outbox_messages tem FORCE ROW LEVEL SECURITY, e o SET LOCAL que poe o
       app.tenant_id na sessao exige uma transacao -- EnsureAppliedAsync abre-a
       se nao houver. Sem o commit explicito, o SaveChangesAsync nao fecha nada:
       a linha fica por confirmar e bloqueada, e a ligacao do processador, que e
       outra, nao a chega a ver. O primeiro teste nasceu a falhar exatamente
       assim, a dizer que a linha nao foi processada quando ela nem existia
       ainda para quem a devia processar. */
    private async Task<Guid> GravarAsync(Action<OutboxMessage> encher)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VibeChatDbContext>();
        var contexto = scope.ServiceProvider.GetRequiredService<ITenantContext>();
        contexto.SetTenant(SeedData.DemoTenantId);
        await RlsSession.EnsureAppliedAsync(db, contexto, CancellationToken.None);

        var linha = new OutboxMessage
        {
            Id = Guid.NewGuid(),
            TenantId = SeedData.DemoTenantId,
            Type = string.Empty,
            Payload = "{}",
            OccurredAt = DateTimeOffset.UtcNow,
        };
        encher(linha);
        db.OutboxMessages.Add(linha);
        await db.SaveChangesAsync();
        await db.Database.CommitTransactionAsync();
        return linha.Id;
    }

    private async Task<OutboxMessage> LerAsync(Guid id)
    {
        // Scope novo: depois do COMMIT os valores LOCAL desaparecem e a sessao
        // fica vazia de proposito, logo a leitura precisa do seu proprio SET.
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VibeChatDbContext>();
        var contexto = scope.ServiceProvider.GetRequiredService<ITenantContext>();
        contexto.SetTenant(SeedData.DemoTenantId);
        await RlsSession.EnsureAppliedAsync(db, contexto, CancellationToken.None);

        return await db.OutboxMessages.IgnoreQueryFilters()
            .AsNoTracking()
            .FirstAsync(x => x.Id == id);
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
