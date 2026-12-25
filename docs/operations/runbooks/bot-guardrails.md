# Guardrails de bots

`Features:BotGuardrails:Enabled` nasce **false**. Desligada, as rotas
`/admin/ai/guardrails` respondem 404 `BotGuardrailsDisabled`. O chat segue.

## Ligar

1. Ligue a flag. Sem política publicada, toda chamada de tool é negada e
   nenhum bot responde (`NoPolicy`): publique a política antes de ligar em
   produção.
2. Em **Guardrails de bots**, preencha as listas, simule e publique. Um bot sem
   política própria usa a padrão do workspace: a tela mostra a versão herdada e
   abre o rascunho com ela.
3. Para escrita, ligue também `Features:BotToolWrites:Enabled`.

## Aprovar uma escrita

A primeira chamada responde 403 `McpApprovalRequired` com `approvalRequestId`.
Quem tem `ai.bot.approve` (Admin) vê tool, efeito, canal e argumentos redigidos e
aprova ou recusa. Aprovar não executa: repita **a mesma chamada** com
`approvalId`, dentro do prazo. Quem perdeu o id repete a chamada sem ele: a
resposta traz o mesmo pedido, com `approvalStatus`.

Pela tela, numa janela só: em **Servidores MCP**, teste a chamada; siga **Abrir
aprovações**, aprove e use **Voltar à chamada em espera**; teste de novo. A
chamada fica só na memória da aba: recarregar a página apaga.

A aprovação vale uma vez, inclusive quando a chamada remota falha ou a conexão
cai: peça outra. Pedida por um bot numa conversa (B-161), vale só para aquela
pergunta: a mesma ação em duas perguntas são dois pedidos. Resposta 200 com
`outputWithheld` quer dizer que a escrita **foi executada**; não repita.
`BotApprovalMismatch` indica argumentos, alvo, schema ou política diferentes.

## Parar agora

- Workspace ou bot: botão de interrupção na tela. Ela avisa quando o que está
  parado é o workspace inteiro ou a instalação, e não o bot escolhido.
- Server ou tool: `POST …/kill-switches`
  `{ "kind": "server" | "tool", "serverId": "…", "toolName": "…", "active": true }`.
- Instância: `Features__BotGuardrails__InstanceKill=true`. Tenant:
  `Features__BotGuardrails__KilledTenantIds__0=<tenantId>`. Os dois exigem
  restart da API e do Worker, que é quem responde pelos bots (B-161).

## Investigar

`GET …/findings` (`ai.audit.read`) lista as negativas recentes com gate e reason
code. `EvaluatorUnavailable` indica falha do avaliador ou política ilegível: o
efeito é negar; veja o log da API. Uma pergunta a um bot não é recusada por isso: o
Worker tenta de novo. Esperar a vez, quando o bot já responde o máximo que a política
deixa, não aparece aqui.

## Rollback

Desligue a flag. Se precisar conter escrita, desligue **também**
`Features:BotToolWrites:Enabled` (ver ADR-071). As tabelas permanecem.
