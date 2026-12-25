# ADR-070 — Auditoria e observabilidade de bots

- Status: Accepted
- Data: 2026-12-07
- Relacionado: B-159, B-132, B-139, B-155, B-157, B-158, D-22, D-23, ADR-020, ADR-041, ADR-069

## Contexto

B-159 precisa explicar uma execução de bot por ids, versões, ator, tools e
decisões sem guardar o prompt, o raciocínio ou o resultado integral. O runtime
conversacional ainda é B-161. Esta fatia entrega o registro, a consulta e a
retenção que esse runtime vai usar. R3 exige flag off, RLS, evento versionado
e rollback que não apaga o chat.

## Decisão

1. `Features:BotAudit:Enabled` nasce false. Off responde 404 `BotAuditDisabled`
   e não grava run. `Features:BotTranscript:Enabled` também nasce false.
2. O run, o passo, a tool, a aprovação e a decisão de policy ficam em tabelas
   `ai.bot_*` com `TenantId` e FORCE RLS. O transcript, se a segunda flag
   estiver ligada, fica só em `ai.bot_run_transcripts`, com TTL próprio.
3. A gravação é idempotente. Tool e aprovação sem o mesmo `correlationId` do
   run e sem `causationId` compartilhado respondem 400
   `BotAuditCorrelationRequired` e não gravam nada.
4. Segredo, prompt, saída e chain-of-thought não entram no audit, no outbox
   nem na resposta. Argumento de tool com nome de segredo vira `[redacted]`.
   Se a redação não limpar o valor, a gravação falha fechada com
   `BotAuditSecretRejected`.
5. `ai.audit.read` é de Auditor e Admin. `ai.bot.manage` grava e faz purge.
   Member não lista. Member pode reportar uma execução que já existe, só com
   reason code. A nota livre não é persistida.
6. Métricas e export levam contagens, custo estimado e latência. Não levam
   ator em texto, prompt nem transcript. O evento público segue o catálogo
   B-139. O `audit.audit_events` minimizado continua alimentando o SIEM de
   B-132.
7. Purge apaga transcript vencido e não apaga run, tool, aprovação nem audit.
   Hold ativo no workspace preserva o transcript.
8. `MaxRunsPerWorkspace` limita o que outros sistemas enviam. O que o runtime de
   B-161 registra não conta nele, e as chaves `botrun:` são só do runtime.

Create, publish, disable, grant e revoke de bot, skill, fonte e MCP continuam
no `audit.audit_events` já gravado por B-155…B-158. O detalhe da execução
mostra essas ações pelo id do bot, sem o metadata livre.

## Alternativas

- Guardar o prompt para “replay”: rejeitado. A spec proíbe chain-of-thought e
  corpo integral no audit default.
- Uma tabela só com JSON livre: rejeitado. Não dá para agregar custo e latência
  sem reler conteúdo.
- Ligar o audit junto com `Features:AiBots:Enabled`: rejeitado. O catálogo pode
  existir sem trilha de execução.

## Rollback

Desligar `Features:BotAudit:Enabled` volta as rotas a 404. As tabelas ficam
inertes. Desligar `Features:BotTranscript:Enabled` para de gravar corpo e não
apaga o metadata. Não há mudança no envio de mensagem. A migration só cria
tabelas; o down as remove.

## Consequências

B-160 e B-161 passam a apontar para um run já explicável. O purge é comando
admin, não um hosted service novo. A janela de métricas é a das últimas
execuções do workspace (`MetricsWindow`, default 1000).
