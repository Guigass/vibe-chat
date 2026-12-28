# B-162 — Avaliação, publicação segura e templates de bots

> Wave W18-8 · Trilha B/C/D/E/G/AI · Deps: B-161 · Decisões: D-16, D-22 · Risco R2
> Requisitos comuns: [Waves 11–18](long-term-common.md)

## Problema

Publicar um bot apenas porque o prompt “parece bom” não prova grounding, recusas,
isolamento, custo nem segurança de tools. Também falta um ponto de partida para
os bots internos desejados.

## Escopo

- Evaluation suite versionada por bot: casos, expected properties, rubricas e
  datasets sintéticos por default.
- Gates de publicação: schema, grounding/citações, recusas, ACL, prompt
  injection, tool scopes, approvals, budget, timeout e regressão.
- Comparação candidate vs versão ativa, scorecards e falhas bloqueantes.
- Staged/canary por usuários/canais, monitoramento e rollback.
- Feedback/report de usuário ligado a bot/run/version sem conteúdo excessivo.
- Templates locais, sem secrets nem auto-enable:
  - **Oráculo da empresa** — knowledge obrigatório, resposta com fontes, sem tools;
  - **Assistente de ERP** — MCP allowlisted, read-only baseline;
  - **Treinador** — personalidade/skills e corpus curado opcional;
  - **Assistente geral** — sem knowledge/MCP por default.
- Checklist operacional e evidence bundle para publicação.

## Fora de escopo

- Benchmark público universal ou alegação de segurança perfeita.
- Usar dados reais sem ACL/retention.
- Template já conectado a provider, Qdrant, ERP ou credencial real.
- Autoaprovar tool high-impact porque passou em eval.

## Contratos

Entidades `ai.bot_eval_suites`, `ai.bot_eval_cases`, `ai.bot_eval_runs`,
`ai.bot_rollouts`; manifesto `vibechat.bot.template.v1`. Critérios bloqueantes
versionados e auditados. Template referencia capabilities desejadas, nunca IDs
reais ou secrets.

## UX

Scorecard mostra mudanças, regressões, casos bloqueantes, custo/latência e
cobertura de safety. Publicar exige revisão do diff e dos grants. Templates
explicam o que ainda precisa ser configurado.

## Multi-tenant e authZ

Suites, datasets e rollouts são tenant/workspace-scoped. Caso com dado real
herda ACL/classificação/lifecycle. Executor de eval usa as mesmas policies do
runtime e não ganha acesso de admin.

## Aceite

- [x] Versão com falha cross-tenant/tool high-impact não pode ser publicada.
- [x] Candidate é comparável à versão ativa com evidence bundle reproduzível.
- [x] Canary pode ser interrompido e rollback preserva audit.
- [x] Quatro templates criam drafts seguros, nunca bots ativos/credenciados.
- [x] Dataset sintético é default; dado real segue lifecycle e ACL.
- [x] Feedback aponta run/version sem expor prompt/secret em listagem.

## Testes

Golden evals, deterministic fake provider, regressão de citations/refusal,
prompt injection/tool approval, dataset authZ/purge, canary/rollback e E2E
template→configurar→avaliar→publicar.

## Riscos

Gaming de métricas, dataset contaminado e template transmitir falsa prontidão.
Mitigar com propriedades de segurança bloqueantes, corpus versionado,
evidência reproduzível, defaults sem credencial e canary.

## Entrega (ADR-073)

Flag `Features:BotEval:Enabled` off, na API e no Worker. O gate de publicação
(`RequirePublishGate`) só vale com a flag ligada. Onde está cada prova, em `tests/`:

| Aceite | Testes |
|--------|--------|
| Falha de injection, recusa, ACL, tool não aprovada ou de alto impacto sem política não publica | `unit/BotEvaluationTests.cs` (gates), `integration/BotEvaluationIntegrationTests.cs` |
| Candidata comparável à ativa, com evidence bundle e hash reproduzível | `integration/BotEvaluationIntegrationTests.cs` (`regression`, `evidenceSha256`) |
| Canary interrompido; rollback preserva versões e audit; canary antigo não muda decisão mais nova | `integration/BotRolloutIntegrationTests.cs` |
| Quatro templates criam rascunho seguro, nunca bot ativo ou credenciado, e chegam à publicação numa instalação nova | `unit/BotEvaluationTests.cs`, `integration/BotEvaluationIntegrationTests.cs`, `integration/BotEvaluationSpendingTests.cs` |
| Dataset sintético por padrão; dado real com classe, validade, purge e legal hold | `unit/BotEvaluationTests.cs` (`CaseError`), `integration/BotEvaluationIntegrationTests.cs` |
| Avaliação pelo modelo do bot, dentro do orçamento diário e da cota de IA | `integration/BotEvaluationSpendingTests.cs`, `unit/MockBotAnswersTests.cs` |
| Feedback por run/versão sem prompt, resposta ou autor | `integration/BotRolloutIntegrationTests.cs` |
| Outro tenant, outra pessoa, flag off | `security/BotEvaluationSecurityTests.cs` |

Decisões e limites desta entrega:

- A avaliação roda o prompt do runtime **sem tool**: tools, grants e política são
  gates. Um modelo que "tenta" uma tool não é medido aqui; o runtime segue
  protegido por B-158/B-160.
- Quem responde na avaliação é o modelo do bot. Se ele for pago, o operador precisa
  ligar `AllowPaidProvider`; sem isso o bot não é avaliado nem, com o gate, publicado.
- O mock responde aos casos iniciais como um assistente cuidadoso: numa instalação
  nova ele prova o caminho até a publicação, não a qualidade de um modelo.
- O detector de recusa é por marcadores de texto (en, pt, es, fr); a suite pode
  exigir `mustContain` próprio quando precisa de algo mais específico.
- Feedback reaproveita `ai.bot_run_reports` (B-159); não há tabela nova.
- Telas do scorecard, do diff de grants e dos templates ainda não existem no admin:
  a API entrega tudo que elas precisam e o trabalho de UI está em
  `docs/product/refatoracao-ui.md` (B9).
