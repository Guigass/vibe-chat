# ADR-072 — Runtime conversacional de bots

- Status: Accepted
- Data: 2026-12-25
- Relacionado: B-155, B-156, B-157, B-158, B-159, B-160, B-161, D-16, D-22, ADR-069, ADR-070, ADR-071

## Contexto

Definições, fontes, tools, auditoria e guardrails só geram valor quando alguém
conversa com o bot. A conversa não pode colocar IA no hot path de `SendMessage`,
nem duplicar resposta ou efeito de tool numa queda, nem continuar depois que o
usuário saiu do canal. R3 exige flag off, RLS, threat model e rollback.

## Decisão

1. **Flag.** `Features:BotRuntime:Enabled` nasce false. Off responde 404
   `BotRuntimeDisabled` e o chat segue como antes. Quem responde é o Worker, então
   ela e as flags do que o bot usa ou obedece (`AiBots`, `BotKnowledge`, `Mcp`,
   `BotToolWrites`, `BotGuardrails`, `BotAudit`, DLP, policy packs) precisam valer na
   API **e** no Worker. Desligar `AiBots` desliga o runtime; desligar fontes ou MCP
   deixa o bot sem elas.
2. **Run durável.** Um run é uma linha em `ai.bot_conversation_runs` (`TenantId` +
   FORCE RLS). Estados: `queued → running → completed | failed | cancelled |
   expired`; `running → waiting_approval → queued` quando uma pessoa decide, e
   `running → queued` para tentar de novo. Só quem pega o run na fila trabalha nele.
   Estado terminal nunca sai.
3. **Três entradas, um caminho.** O painel "Perguntar a um bot" chama
   `POST /api/v1/bots/{botId}/runs`. Uma menção no canal e uma mensagem em conversa
   direta com o bot viram run depois do commit da mensagem, pelo outbox
   (`BotRuntimeIntake`), em dois passos: a linha da mensagem grava junto com ela uma
   linha interna por bot chamado, e cada uma dessas tem as 20 tentativas de qualquer
   linha do outbox, então uma queda não perde a pergunta. As três só gravam o run; o Worker
   (`BotRuntimeDispatcher`, sob o `HaJobGate`) executa. Nenhum modelo roda dentro da
   requisição. Mensagem de bot, encaminhada, importada, enquete ou cifrada nunca vira
   pergunta.
4. **Idempotência.** A chave do run deriva de invocação + versão do bot
   (`DeriveKey`): repetir devolve o mesmo run, reusar a chave com outro corpo é 409.
   Uma mensagem é uma pergunta só, qualquer que seja a versão publicada depois. As
   perguntas de um workspace são aceitas uma de cada vez, sob uma trava da transação:
   pedidos simultâneos não passam do limite nem criam dois runs.
5. **Versão congelada, autoridade relida.** O run guarda `BotVersionNumber` na
   criação; publicar outra versão não muda o que ele faz. A autoridade é lida antes de
   cada passo e de novo antes de publicar (`BotRuntimeAccess`): bot publicado, pessoa
   com acesso ao canal, canal no escopo da versão, bot podendo escrever ali. Política,
   fontes e tools concedidas também são relidas a cada passo. Quem perdeu o acesso
   encerra em `cancelled` com `BotRuntimeAccessRevoked`. Apagar a pergunta também
   cancela.
6. **Passos e tentativas.** Pegar o run grava a tentativa e um lease antes do
   trabalho; quem perde o run não escreve mais nele. Cada passo (uma rodada do
   modelo, uma tool, a resposta) é salvo antes do próximo, então uma queda continua
   do último passo salvo, sem refazer os anteriores. A rodada do modelo que estava em
   andamento é pedida de novo, e a primeira, que o provedor pode ter cobrado, não
   entra no gasto. `MaxAttempts` conta tentativas seguidas **sem avanço**. São
   retentáveis a queda do processo, do banco ou do avaliador de política e o provedor
   fora do ar: nenhuma delas é uma recusa.
7. **Prompt.** Precedência fixa: regras da plataforma, prompt do bot, skills, fontes,
   conversa, pergunta. As camadas baixas entram como dados delimitados. No painel a
   pessoa escolhe quantas mensagens anteriores anexar (0 a 20). A menção leva só a
   mensagem a que responde; a conversa direta leva as 10 últimas. Nunca entra o que
   foi escrito depois da pergunta nem, em grupo direto, o que veio antes de a pessoa
   entrar. As linhas vão sem nome de ninguém.
8. **Tools.** O modelo pede uma tool com um JSON estrito `{"tool","arguments"}`. Só
   entram as que têm grant ativo na versão. A chamada é gravada no run antes de sair
   e passa por `McpServerService.CallAsync`, que mantém grants, schema, política,
   aprovação e idempotência por passo (`runId:ordinal`). Escrita sem aprovação coloca
   o run em `waiting_approval`; cada escrita pede a sua, que vale só para aquela
   pergunta, e o tempo da pessoa não conta. Negada → `failed`; vencida → `expired`.
   Escrita que saiu e ficou sem resposta encerra em `BotRuntimeActionUnconfirmed` e
   nunca se repete. Desde que uma escrita sai, o run guarda `acted`: se ele falha,
   vence ou é cancelado, o aviso e o painel pedem para conferir o resultado, sem
   convidar a perguntar de novo. Um pedido de tool ilegível volta ao modelo como
   erro, nunca vai ao canal como resposta.
9. **Fontes.** Só as que a versão publicada trouxe e que continuam concedidas; o que
   foi dado ao rascunho espera a publicação. O run guarda id, versão e título do que
   a resposta citou, nunca o texto: apagar a fonte apaga as palavras dela.
10. **Resposta.** Uma mensagem por `IMessageWriter.SendAsync` com a identidade do
    bot, `MessageId` e `IdempotencyKey` fixos por run (`botrun:<runId>`), na mesma
    transação que conclui o run. Responde à mensagem que perguntou; pelo painel, ou
    dentro de um tópico, cita quem perguntou e a pergunta. No fim vêm as fontes
    citadas e as tools usadas. Menção escrita pelo modelo vira texto comum. Mensagem
    parcial nunca é durável. Pergunta escrita na conversa que falha ou espera
    aprovação recebe um aviso curto, salvo se a pessoa já desistiu dela; no painel o
    estado aparece ali.
11. **Limites.** Concorrência por pessoa, bot e workspace (429 `BotRuntimeConcurrency`);
    rodadas, chamadas de tool e tamanho do prompt (`BotRuntimeBudget`); tempo de
    trabalho, sem contar fila nem aprovação (`BotRuntimeTimeout`); gasto das últimas
    24 h somado do que o provedor cobrou e conferido antes de cada chamada
    (`BotRuntimeDailyBudget`). Orçamento zero impede provedor pago, não provedor
    gratuito. A política do workspace só pode baixar esses limites. Acima da
    concorrência dela o run espera a vez na fila, o que não é recusa nem entra nas
    negativas; com limite zero, é recusado. Uma ação já aprovada não espera, porque a
    aprovação tem prazo; o que vem depois dela, sim. A fila começa pelo run parado há mais
    tempo, então um bot cheio não segura os outros. Um run cujo gatilho é mensagem de
    bot tem `Depth + 1`; acima de `MaxDepth` é 409 `BotRuntimeLoop`.
12. **Gates.** Com guardrails ligados, `input`, `context` (por fonte) e `output`
    rodam no run; `pre_tool`/`post_tool` ficam dentro de `CallAsync`. Sem política,
    nega. DLP e policy pack valem com guardrails ligados ou não, também para cada
    linha da conversa e cada resultado de tool.
13. **Degradação.** Sem fontes a resposta segue sem citações. Provedor fora do ar:
    tenta o modelo reserva da versão e, se não der, volta à fila com
    `BotRuntimeProviderUnavailable`. IA desligada no workspace ou sem chave encerra na
    hora com o mesmo código. O chat nunca quebra.
14. **Progresso** é o estado canônico lido por `GET .../runs/{id}` (reconnect-safe).
    Não há evento de hub com verdade parcial.
15. **Trilha e retenção.** Todo run encerrado vai à trilha de B-159 com versão,
    hashes, custo e motivo de parada, sem texto, e não conta no teto de
    `MaxRunsPerWorkspace`. A limpeza de hora em hora grava o que uma queda deixou fora
    da trilha nas últimas 24 h. O run, que guarda a pergunta, é apagado depois de
    `RetentionDays` (30; mínimo 2, por causa da janela do orçamento), salvo legal hold.

## Consequências

- Toda a execução fica no Worker, escalável por réplica: o lease impede duas no mesmo
  run e cada uma avança até `MaxParallelRuns` lado a lado, para um modelo lento não
  segurar os outros. Com `Ha:Enabled`, só a réplica líder executa, e aí o que aumenta a
  vazão é `MaxParallelRuns`.
- O run guarda, só enquanto está ativo, os resultados de tools e a resposta já paga.
  É o preço de retomar sem refazer o que já terminou.
- O painel acompanha o run enquanto a página está aberta. Recarregar perde o
  acompanhamento, não a resposta, que sai na conversa.
- Uma escrita pode terminar sem confirmação. Preferimos pedir que alguém confira a
  repetir um efeito.

## Rollback

Desligar a flag. Runs em andamento param onde estão, sem publicar, e a limpeza de
runs antigos para junto; ao religar, os vencidos expiram. Nenhuma migração
destrutiva.
