# Servidores MCP

A flag `Features:Mcp:Enabled` nasce **false**. Com ela desligada, registrar,
descobrir e chamar respondem 404 `McpDisabled`. O chat não depende do servidor
MCP. `Features:BotToolWrites:Enabled` também nasce false e só libera a classe
`write-reversible` quando alguém a liga de propósito.

## Ligar em laboratório

1. Confirme a allowlist de hosts no cadastro do servidor. Vazia, toda chamada
   é recusada.
2. O endpoint é HTTPS, sem usuário, query ou fragmento. `audience` e `resource`
   são esse mesmo endpoint.
3. O token é o do servidor MCP. Não cole a credencial do ERP.
4. Rode descobrir, aprove a classe de cada tool e só então conceda ao bot.
5. Tool nova ou com schema diferente fica bloqueada até nova aprovação.

## Falha

- `EgressBlocked` ou `DnsRebinding`: o host saiu da allowlist ou resolveu para
  rede privada. A chamada não sai.
- `TokenRevoked` ou `AudienceMismatch`: o envelope foi limpo ou o vínculo de
  audiência não bate. A resposta não devolve o token.
- `TokenRejected`: o servidor MCP não aceitou o token. Troque-o.
- `McpSchemaDrift`: o `tools/list` mudou o hash. A tool antiga não executa.
- `McpHighImpactDenied` e `McpExternalCommunicationDenied`: negados até a
  confirmação humana de B-160.
- `McpResultQuarantined` ou `McpResultTooLarge`: o texto remoto não é gravado
  nem devolvido.
- `McpCallQuotaExceeded`: a tool passou de `Features__Mcp__MaxCallsPerTool` chamadas
  (1000) no dia. O dia é UTC e a contagem recomeça sozinha; para mais, aumente a
  chave na API e no Worker.
- `CircuitOpen`: três falhas seguidas pausaram o servidor por um minuto. Trocar o token
  encerra a pausa. Nenhuma falha o desliga; quem desliga é uma pessoa.

## Rollback

Desligue `Features:Mcp:Enabled`. As tabelas `integrations.mcp_*` e
`integrations.bot_mcp_grants` podem permanecer. Revogar o servidor zera o
segredo e os grants na hora. Não há subprocesso para encerrar.
