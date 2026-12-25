# ADR-069 — Servidores MCP e grants mínimos

- Status: Accepted
- Data: 2026-11-30
- Relacionado: B-158, B-066, B-111, B-127, B-139, B-155, D-18, D-22, ADR-020, ADR-041

## Contexto

B-158 deixa um bot consultar um sistema interno sem transformar o modelo em
autoridade e sem guardar a credencial desse sistema. A spec pede registro por
tenant, inventário `tools/list`, grant mínimo e falha fechada. R3 exige flag
off, RLS, audit sem segredo e rollback.

## Decisão

1. A flag `Features:Mcp:Enabled` nasce false. Off responde 404 `McpDisabled` e
   não grava servidor. `Features:BotToolWrites:Enabled` também nasce false.
2. O transporte da primeira entrega é só **Streamable HTTP** (revisão MCP
   2025-11-25, com 2025-06-18 e 2025-03-26 aceitos na negociação). Um corpo com
   `command` ou transporte diferente responde 400 `StdioRejected`. A API não
   lança processo.
3. O token enviado ao servidor MCP fica em `integrations.mcp_auth_references`,
   cifrado com o envelope de ADR-020. `audience` e `resource` têm de ser o
   endpoint canônico. A credencial do ERP não entra no pedido nem na resposta.
   Revogar zera o envelope.
4. Egress reutiliza a allowlist e a dupla resolução de DNS já usadas pelos
   conectores. Redirect é recusado. Loopback, rede privada e rebinding não
   disparam a chamada.
5. `tools/list` grava o schema e o hash. Tool nova ou com hash diferente fica
   bloqueada até um admin escolher a classe local (`read`,
   `write-reversible`, `write-high-impact`, `external-communication`). A
   descrição do servidor não escolhe a classe.
6. O grant é por bot, tool, operação, classificação e, quando preenchidos,
   canais e usuários. A chamada exige a interseção. `write-high-impact` e
   `external-communication` respondem 403 até B-160. Resultado grande ou com
   instrução injetada volta 422 sem o texto.
7. Audit e o evento `integrations.mcp.audited.v1` levam ids, ação, estado e
   hash. Não levam token nem resultado.
8. Uma chamada que falha não desliga o servidor: falhas seguidas, também de token
   recusado, abrem o circuito por um minuto. Trocar o token o fecha, e quem desliga o
   servidor é uma pessoa. O teto de chamadas por tool
   (`MaxCallsPerTool`) é por dia UTC. Revisto em B-161: antes, a primeira falha
   parava o servidor e o teto nunca zerava.

## Alternativas

- `stdio` gerenciado pelo workspace: rejeitado. Implica subprocesso com o
  privilégio da API.
- Confiar na annotation MCP para a classe: rejeitado. O servidor é não
  confiável.
- Token passthrough para o ERP: rejeitado. O VibeChat autenticaria o sistema
  downstream com um segredo que não é dele.

## Rollback

Desligar `Features:Mcp:Enabled` volta as rotas a 404. Servidores e grants
permanecem inertes. Não há mudança no envio de mensagem. A migration só cria
tabelas; o down as remove.

## Consequências

O runtime conversacional (B-161) passa a poder apontar para grants já
aprovados. Aprovação humana por execução continua em B-160.
