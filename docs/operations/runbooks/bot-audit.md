# Auditoria de bots

A flag `Features:BotAudit:Enabled` nasce **false**. Com ela desligada, listar,
gravar, exportar e purgar respondem 404 `BotAuditDisabled`. O chat segue.
`Features:BotTranscript:Enabled` também nasce false: o corpo opcional não é
gravado e a resposta marca `transcript` como omitido.

## Investigar

1. Quem tem `ai.audit.read` (Auditor ou Admin) abre **Auditoria de bots**.
2. O painel mostra volume, erro, latência p95, custo estimado e negativas.
   A janela é a das últimas execuções (`Features:BotAudit:MetricsWindow`,
   default 1000). Não há prompt nem e-mail.
3. O detalhe lista tools e aprovações pelo mesmo `correlationId` /
   `causationId`. Texto omitido por política aparece como aviso, não como
   corpo.

## Purge

`POST /api/v1/admin/ai/audit/workspaces/{workspaceId}/purge` com
`ai.bot.manage` e `Idempotency-Key`. Apaga transcript com `ExpiresAt` no
passado. Não apaga `ai.bot_runs` nem `audit.audit_events`. Hold ativo no
workspace responde `reason: legal_hold` e não apaga.

## Falha

- 400 `BotAuditCorrelationRequired`: tool ou aprovação sem o par
  correlation/causation. Nada foi gravado.
- 400 `BotAuditSecretRejected`: a redação ainda via um segredo. Nada foi gravado.
- 400 `BotAuditInvalid` com `Idempotency-Key` que começa por `botrun:`: o prefixo é
  do runtime dos bots (B-161). Use outra chave.
- 409 `BotAuditQuotaExceeded`: o workspace passou de
  `MaxRunsPerWorkspace` (default 5000). O teto conta só o que chega por esta
  API; o que os bots respondem (B-161) é sempre registrado e não ocupa lugar nele.
- Resposta de bot que não aparece na trilha: a flag está ligada só na API. Quem
  registra é o Worker. Se ele caiu logo depois de responder, a rotina de hora em
  hora grava o que faltou nas últimas 24 h.
- 403 para Member na lista. Outro tenant não vê o id.

## Rollback

Desligue `Features:BotAudit:Enabled`. As tabelas `ai.bot_runs`,
`ai.bot_run_steps`, `ai.bot_tool_calls`, `ai.bot_approvals`,
`ai.bot_policy_decisions`, `ai.bot_run_transcripts` e `ai.bot_run_reports`
permanecem. O envio de mensagem não muda.
