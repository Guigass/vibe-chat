# ADR-071 — Guardrails e políticas para bots

- Status: Accepted
- Data: 2026-12-19
- Relacionado: B-130, B-133, B-155, B-158, B-159, B-160, D-22, D-23, ADR-069, ADR-070

## Contexto

Grant técnico e prompt não impedem prompt injection, custo descontrolado nem uma
tool de ERP executar o que o usuário não pediu. O runtime conversacional ainda é
B-161. Esta fatia entrega o avaliador que ele vai chamar e já protege o único
caminho de execução que existe, a chamada de tool MCP (B-158). R3 exige flag
off, RLS, threat model e rollback.

## Decisão

1. `Features:BotGuardrails:Enabled` nasce false. Off responde 404
   `BotGuardrailsDisabled` e o caminho MCP mantém o comportamento de B-158.
2. `IBotPolicyEvaluator` é a porta única, com seis gates: `input`, `context`,
   `pre_tool`, `post_tool`, `output` e `post_run`. A decisão é `allow`, `deny` ou
   `require_approval`, com reason code, versão e limites efetivos.
3. Deny por default: sem política publicada, valor fora da allow-list, pedido
   incompleto ou falha do avaliador negam. `*` não vale para tools.
4. Política por workspace e por bot, em versões imutáveis. A do bot substitui a
   padrão do workspace. Rollback move o ponteiro; publicar exige a versão que o
   admin leu (`expectedVersion`).
5. Com a flag ligada, toda escrita (reversível, alto impacto ou comunicação
   externa) exige `Features:BotToolWrites:Enabled` **e** uma aprovação por
   execução. O campo `confirmed` deixa de executar escrita.
6. A aprovação fixa bot, server, tool, hash do schema, efeito, versão da
   política, alvo, hash canônico dos argumentos e solicitante; pedida pelo runtime
   (B-161), fixa também a pergunta. É de uso único, expira, e na execução revalida a
   permissão `ai.bot.approve` e o acesso do aprovador ao canal. Grant revogado
   bloqueia antes de consumir. A permissão vale só com o papel no próprio workspace,
   e a mesma regra se aplica ao decidir. Em escrita, o consumo é confirmado no banco
   **antes** da chamada remota.
7. Kill switch de workspace, bot, server e tool fica na linha padrão da política
   e vale sem publicar. Instância e tenant são do operador
   (`InstanceKill`, `KilledTenantIds`), para um admin de workspace não agir fora
   do próprio escopo.
8. Instruções em argumento, fonte ou resultado são detectadas por heurística e
   negadas. A garantia não é a heurística: grant, política e aprovação são
   decididos fora do modelo, e `BotUntrustedContent.Compose` mantém o system
   prompt sozinho na frente, com o resto delimitado como dado.
9. DLP (B-130, ação `ai`) roda sobre o texto avaliado. Um policy pack (B-133) com
   `ai.enabled=false` nega tudo. Nada disso é certificação.
10. Negativas e aprovações vão a `audit.audit_events` só com ids e reason code.

## Limites conhecidos

- Os gates `input`, `context`, `output` e `post_run` não têm chamador até B-161.
  Contadores de turno e profundidade são informados por esse runtime;
  concorrência e gasto das últimas 24 h vêm de `ai.bot_runs` (B-159) e só
  existem se a auditoria estiver ligada.
- Se o processo cair ou o envio falhar depois do consumo, a aprovação fica gasta
  mesmo sem resultado gravado; é preciso pedir outra.
- Se o `post_tool` retiver a resposta de uma escrita, a chamada responde 200 com
  `outputWithheld` (reason code) e sem o texto: a ação já aconteceu.
- A heurística de injection não promete pegar todo ataque.

## Alternativas

- Guardrail por texto no system prompt: rejeitado pela spec.
- Aprovação permanente por tool: rejeitado; approval fatigue vira bypass.
- Motor de políticas externo (OPA ou similar): serviço novo sem necessidade
  medida.

## Rollback

Desligar `Features:BotGuardrails:Enabled`. As rotas voltam a 404, o MCP volta à
regra de B-158 e as tabelas `ai.bot_policies`, `ai.bot_policy_versions` e
`ai.bot_approval_requests` ficam inertes. **Atenção:** na regra de B-158, escrita
reversível executa com `confirmed` se `BotToolWrites` estiver ligada; desligue
também essa flag se o objetivo for conter escrita. O `down` da migration remove
as três tabelas. O envio de mensagem não muda.
