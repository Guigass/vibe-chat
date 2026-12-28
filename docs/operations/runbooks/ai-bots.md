# Bots de IA — catálogo

A flag `Features:AiBots:Enabled` nasce **false**. Com ela desligada, criar,
publicar e invocar respondem 404 `AiBotsDisabled`, e os bots já publicados deixam
de responder (B-161). O chat e as mensagens já enviadas por um principal `Role.Bot`
continuam.

## Publicar e voltar

1. O admin salva um rascunho e publica. A publicação grava uma
   `ai.bot_versions` nova e aponta `ActiveVersionNumber`.
2. Rollback escolhe um número já publicado. As versões posteriores permanecem. Com a
   avaliação ligada (B-162), voltar a uma versão anterior é livre e ativar uma mais nova
   que a ativa exige a avaliação dela.
3. Desativar impede invocação nova e não apaga o usuário do bot.

## Falha

- 409 `BotRevisionConflict`: outra gravação chegou antes. Recarregar o bot.
- 400 `ProviderKeyRejected`: a chave do provedor foi recusada e não foi gravada.
- 409 `BotQuotaExceeded` ou `BotBudgetExceeded`: o workspace passou do teto
  (20 bots, USD 50/dia por default).

Não há chamada de modelo nesta etapa. Se o catálogo precisar sair do ar,
basta desligar a flag. Isso não reescreve o histórico.

Skills (B-156) usam a mesma flag. O runbook está em `ai-skills.md`.
Fontes de conhecimento (B-157) usam `Features:BotKnowledge:Enabled` e o runbook `ai-knowledge.md`.
Servidores MCP (B-158) usam `Features:Mcp:Enabled` e o runbook `mcp-servers.md`.
Auditoria de execução (B-159) usa `Features:BotAudit:Enabled` e o runbook `bot-audit.md`.

Guardrails, políticas e aprovações (B-160) usam `Features:BotGuardrails:Enabled` e o runbook `bot-guardrails.md`.

Runtime conversacional (B-161) usa `Features:BotRuntime:Enabled` e o runbook `bot-runtime.md`.
Avaliação, canary e templates (B-162) usam `Features:BotEval:Enabled` e o runbook `bot-evaluation.md`.
