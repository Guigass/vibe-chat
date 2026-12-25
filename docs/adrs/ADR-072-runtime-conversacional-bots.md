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

1. `Features:BotRuntime:Enabled` nasce false. Off responde 404 `BotRuntimeDisabled`
   e o chat segue como antes. A flag precisa estar ligada na API **e** no Worker.
2. Um run é uma linha durável em `ai.bot_conversation_runs` (`TenantId` + FORCE RLS),
   com a máquina de estados `queued → running ⇄ waiting_approval → completed |
   failed | cancelled | expired`. Estado terminal nunca sai.
3. `POST /api/v1/bots/{botId}/runs` só grava o run e responde 202; o Worker
   (`BotRuntimeDispatcher`, sob o `HaJobGate`) executa. Nenhum modelo roda dentro
   da requisição. A chave de idempotência do run deriva de **invocation + versão
   do bot** (`DeriveKey`): repetir devolve o mesmo run, reusar a chave com outro
   corpo é 409.
4. O run congela `BotVersionNumber` na criação. Publicar outra versão depois não
   muda o que ele faz. A autoridade, ao contrário, é lida de novo em cada passo:
   bot publicado, usuário ainda membro do canal, canal ainda no escopo da versão.
   Falhou → `cancelled` com `BotRuntimeAccessRevoked`.
5. Cada passada registra a tentativa **antes** do trabalho (`Attempts`) e segura um
   lease. Queda do processo consome tentativa; ao passar de `MaxAttempts` o run vai
   a `failed` `BotRuntimeCrashed`. Erro de provedor é o único retentável.
6. Prompt com precedência fixa: regras da plataforma, prompt do bot, skills,
   fontes citadas, contexto da conversa, pergunta. As camadas baixas entram como
   dados delimitados. O usuário escolhe quantas mensagens anteriores anexar (0 a
   20), só as que ele próprio enxerga (`JoinedSeq`); o bot nunca lê o canal por ter
   sido mencionado.
7. Tools: o modelo pede uma tool com um JSON estrito `{"tool","arguments"}`. Só
   entram as tools com grant ativo na versão. A chamada passa por
   `McpServerService.CallAsync`, que mantém grants, schema, política, aprovação e
   idempotência por passo (`runId:ordinal`). Escrita sem aprovação coloca o run em
   `waiting_approval`; espera não gasta tentativa; aprovado, o run segue com o
   `approvalId`; negado ou vencido encerra.
8. Resposta final: **uma** mensagem por `IMessageWriter.SendAsync` com a identidade
   do bot, `MessageId` e `IdempotencyKey` fixos por run (`botrun:<runId>`). Um retry
   depois de queda devolve a mesma mensagem. Rodapé com fontes numeradas e as tools
   usadas. Mensagem parcial nunca é durável.
9. Loop: um run cujo gatilho é uma mensagem de bot (ou resposta de outro run) tem
   `Depth + 1`; acima de `MaxDepth` é 409 `BotRuntimeLoop`. Orçamento por turnos,
   chamadas de tool e tokens da versão interrompe com `BotRuntimeBudget`.
   Concorrência por usuário, bot e workspace é limitada (429).
10. Com guardrails ligados, os gates `input`, `context` (por fonte) e `output`
    rodam no run; o `pre_tool`/`post_tool` ficam dentro de `CallAsync`. Sem política,
    nega.
11. Provedor, Qdrant e MCP fora do ar degradam: sem fontes a resposta segue sem
    citações; provedor caído deixa o run em `queued` com `BotRuntimeProviderUnavailable`
    para nova tentativa. O chat nunca quebra.
12. Progresso é o estado canônico lido por `GET .../runs/{id}` (reconnect-safe).
    Não há evento de hub com verdade parcial.

## Consequências

- Toda a execução fica no Worker, escalável por réplica (lease + `SKIP`-style claim
  via lease/estado).
- O run é a unidade de audit do runtime; o B-159 continua sendo o contrato de
  auditoria exportável e não é duplicado aqui.
- Retomar depois de aprovação reconstrói o prompt: resultados de tools anteriores
  ao ponto de espera não são guardados. Aceito para esta fatia.

## Rollback

Desligar a flag. Os runs já gravados ficam legíveis em banco e expiram; nenhuma
migração destrutiva.
