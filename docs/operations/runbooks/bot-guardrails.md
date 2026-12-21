# Guardrails de bots

`Features:BotGuardrails:Enabled` nasce **false**. Desligada, as rotas
`/admin/ai/guardrails` respondem 404 `BotGuardrailsDisabled`. O chat segue.

## Ligar

1. Ligue a flag. Sem política publicada, toda chamada de tool é negada
   (`NoPolicy`).
2. Em **Guardrails de bots**, preencha as listas, simule e publique.
3. Para escrita, ligue também `Features:BotToolWrites:Enabled`.

## Aprovar uma escrita

A primeira chamada responde 403 `McpApprovalRequired` com `approvalRequestId`.
Quem tem `ai.bot.approve` (Admin) vê tool, efeito, canal e argumentos redigidos e
aprova ou recusa. Repita **a mesma chamada** com `approvalId`. Vale uma vez,
inclusive quando a chamada remota falha ou a conexão cai: peça outra aprovação.
Resposta 200 com `outputWithheld` quer dizer que a escrita **foi executada**; não
repita.
`BotApprovalMismatch` indica argumentos, alvo, schema ou política diferentes.

## Parar agora

- Workspace ou bot: botão de interrupção na tela.
- Server ou tool: `POST …/kill-switches`
  `{ "kind": "server" | "tool", "serverId": "…", "toolName": "…", "active": true }`.
- Instância: `Features__BotGuardrails__InstanceKill=true`. Tenant:
  `Features__BotGuardrails__KilledTenantIds__0=<tenantId>`. Os dois exigem
  restart da API.

## Investigar

`GET …/findings` (`ai.audit.read`) lista as negativas recentes com gate e reason
code. `EvaluatorUnavailable` indica falha do avaliador ou política ilegível: o
efeito é negar; veja o log da API.

## Rollback

Desligue a flag. Se precisar conter escrita, desligue **também**
`Features:BotToolWrites:Enabled` (ver ADR-071). As tabelas permanecem.
