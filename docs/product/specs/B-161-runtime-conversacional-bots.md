# B-161 — Runtime conversacional e orquestração de bots

> Wave W18-7 · Trilha B/C/D/E/AI · Deps: B-156, B-157, B-158, B-159, B-160 · Decisões: D-16, D-22 · Risco R3
> Requisitos comuns: [Waves 11–18](long-term-common.md)

## Problema

As definições, fontes e tools só geram valor quando um usuário pode conversar
com o bot com estado, cancelamento, citações e efeitos seguros, sem colocar IA no
hot path de `SendMessage`.

## Escopo

- Invocação por DM, menção explícita e ação “Perguntar a um bot”.
- Snapshot imutável de `BotVersion` e autoridade efetiva no início de cada run.
- Job assíncrono/idempotente no Worker; estados queued/running/waiting approval/
  completed/failed/cancelled/expired.
- Composição de prompt por precedência fixa; skills, retrieval e tools sob policy.
- Loop de tool limitado por turnos/depth/time/tokens/budget e cancelável.
- Streaming/progresso sem publicar mensagem parcial como verdade durável.
- Resposta final por Messaging com idempotência + `seq` + outbox, identidade Bot,
  citações e disclosure de tools.
- Timeout/fallback seguro, retry classificado e zero resposta duplicada.
- Causation/depth impede loops bot↔bot/automation.
- Rate-limit e concorrência por bot/workspace/user.

## Fora de escopo

- Responder automaticamente a toda mensagem por default.
- Run síncrono dentro do comando `SendMessage`.
- Background autonomy sem owner/trigger/capabilities.
- Persistir chain-of-thought.
- Executar tool high-impact sem B-160.

## Contratos

Endpoints `POST /api/v1/bots/{botId}/runs`, `GET .../runs/{id}`,
`POST .../cancel`; menção e mensagem direta criam o run após o commit, pelo
outbox. Progresso é o estado do `GET`, sem evento de hub; conclusão produz mensagem
durável no pipeline canônico. Idempotency key deriva de invocation + bot version.

State machine usa entidades B-159. Erros públicos são estáveis e não revelam
server/tool/fonte fora do escopo.

## UX

Timeline mostra bot, status, cancelar, tool em uso/aguardando aprovação,
citações e falha recuperável. Usuário escolhe quanto contexto da conversa anexar.
Offline/reconnect consulta estado canônico; reduced motion e screen reader.

## Multi-tenant e authZ

Cada etapa revalida usuário, membership, bot, fonte e tool atuais. Revogação
durante o run cancela/nega a próxima etapa. Bot não lê o canal inteiro por estar
mencionado; recebe janela/contexto explicitamente autorizado.

## Aceite

- [x] Usuário pergunta por DM/menção e recebe uma única resposta durável.
- [x] Oráculo responde com citações apenas das fontes autorizadas.
- [x] Assistente ERP usa somente tool concedida e respeita approval.
- [x] Assistente geral funciona sem knowledge/MCP e não afirma acesso interno.
- [x] Cancel/timeout/retry não duplica tool effect nem mensagem.
- [x] Revogar grant/membership no meio do run impede continuidade.
- [x] Qdrant/MCP/provider indisponível degrada sem quebrar chat.
- [x] Bot↔bot loop e budget runaway são interrompidos.

## Testes

State-machine/property, idempotência/outbox/seq, worker crash/retry, fake
provider/Qdrant/MCP, approval pause/resume, revocation race, security
cross-tenant, load/concurrency e E2E com duas sessões + quatro perfis de bot.

## Riscos

Efeito duplicado, autoridade stale, loops, custo e UX enganosa. Mitigar com
snapshot + revalidação, step idempotency, limites, estados explícitos, audit e
mensagem final somente após conclusão.

## Entrega (ADR-072)

Flag `Features:BotRuntime:Enabled` off, na API e no Worker. Onde está cada prova,
em `tests/`:

| Aceite | Testes |
|--------|--------|
| DM, menção e painel; uma resposta só; contexto autorizado | `integration/BotRuntimeConversationTests.cs`, `integration/BotRuntimeIntegrationTests.cs` |
| Citações, fonte revogada, flags de fontes e MCP | `integration/BotRuntimeSourceTests.cs` |
| Tools, aprovação, escrita sem confirmação | `integration/BotRuntimeToolTests.cs` |
| Custo, orçamento diário, modelo escolhido, trilha | `integration/BotRuntimeCostTests.cs` |
| Banco ou Worker que cai no meio de uma pergunta | `integration/BotRuntimeOutageTests.cs` |
| Outro tenant, outra pessoa, RLS, flags | `security/BotRuntimeSecurityTests.cs` |
| Estados, limites, prompt, textos do bot | `unit/BotRuntimeTests.cs`, `unit/BotPromptTests.cs`, `unit/BotMessageCopyTests.cs` |
| Painel no computador, tablet e celular | `apps/web`: `ask-bot-button.spec.ts`, `bot-run.store.spec.ts` |

- O painel chama `POST /api/v1/bots/{botId}/runs`. Menção e mensagem direta não
  chamam a API: viram run depois do commit, pelo outbox. Nenhuma outra mensagem de
  canal faz o bot falar.
- O botão "Perguntar a um bot" só aparece quando o servidor diz que algum bot pode
  responder naquela conversa. Não há flag no frontend.
- Fechar o painel não cancela: o acompanhamento segue no botão. Recarregar a página
  o perde; a resposta sai na conversa do mesmo jeito.
- O bot lê só as fontes da versão publicada que continuam concedidas e cita só as
  que a resposta usou.
- A resposta se lê igual em canal, conversa direta, thread e tópico: formatação,
  nome de quem perguntou e quebra de linha. O trecho citado mostra nomes, não ids.
- Resultados de tools e a resposta já paga ficam no run enquanto ele está ativo: uma
  aprovação ou uma queda não refaz o que já terminou. Só a rodada do modelo que estava
  em andamento na queda é pedida de novo, e a primeira não entra no gasto.
- Depois de uma ação feita, uma falha não convida a perguntar de novo: o aviso e o
  painel pedem para conferir o resultado, e a pergunta não volta ao campo.
