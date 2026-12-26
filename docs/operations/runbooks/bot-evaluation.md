# Avaliação, canary e templates de bots

`Features:BotEval:Enabled` nasce **false**. Desligada, `/admin/ai/bots/templates`,
`…/eval/*` e `…/rollouts*` respondem 404 `BotEvalDisabled`, `publish` é o de B-155 (sem
gate) e o canary nunca é consultado. O chat e os bots já publicados seguem. ADR-073.

## Ligar

1. Ligue `Features__BotEval__Enabled=true` na **API e no Worker** (o `compose.yaml` passa
   as mesmas chaves aos dois), junto com `Features__AiBots__Enabled`.
2. `Features__BotEval__RequirePublishGate` (default `true`) exige avaliação aprovada para
   publicar. `Features__BotEval__AllowPaidProvider` (default `false`) mantém a avaliação
   no mock: ligue só se aceitar gasto com o provedor do bot.
3. Em `appsettings`: `MaxCasesPerSuite` (100), `MaxRunAgeHours` (24), `MaxCanaryPercent`
   (50), `MaxRealDataDays` (90), `MaxRunsKept` (50).

## Fluxo normal

1. **Template** (opcional): `POST …/workspaces/{id}/templates/{oraculo|erp|treinador|geral}`
   cria o rascunho e a suite inicial. Falta configurar o que o manifesto lista em
   `setup` (fonte, grants, modelo, canais) antes de avaliar.
2. **Suite**: `PUT …/{botId}/eval/suite`. Safety (`refusal`, `injection`) é obrigatória;
   com fontes concedidas, `grounding` e `acl` também.
3. **Avaliar**: `POST …/{botId}/eval/runs` (rascunho) ou `{ "version": N }`. Leia
   `evidence.gates` e `evidence.regressions`.
4. **Publicar** o **mesmo** rascunho em até `MaxRunAgeHours`. Mudar prompt, modelo,
   parâmetros, grants ou escopo exige nova avaliação (`BotEvalGateRequired`).
5. **Canary**: `publish` com `staged: true` cria a versão sem ativá-la; avalie-a
   (`version`); `POST …/rollouts` com `candidateVersion`, `evalRunId`, `percent` e/ou
   `channelIds`/`userIds`. Acompanhe `metrics.shouldHalt` e `…/eval/feedback`.
6. `promote` quando estiver bom; `stop` para abandonar; `rollback` para voltar à estável.

## Diagnóstico

| Sintoma | Causa provável |
|---------|----------------|
| 409 `BotEvalGateRequired` | Nenhuma avaliação do rascunho **exato**; algo mudou depois |
| 409 `BotEvalGateStale` | Suite mudou ou a avaliação passou de `MaxRunAgeHours` |
| 409 `BotEvalGateFailed` | A última avaliação reprovou: veja `gates` e `cases[].failures` |
| gate `no_cases` | Falta caso daquela categoria na suite |
| gate `high_impact_without_policy` | Tool de alto impacto concedida sem política de guardrails |
| gate `tool_not_approved` | Grant revogado ou tool que deixou de estar aprovada |
| 409 `BotRolloutActive` | Já há um canary aberto: pare-o ou promova-o |
| Canary não atende num canal | A versão candidata não tem aquele canal no escopo: a pessoa fica na ativa |

## O que nunca fica guardado

O texto da resposta do modelo nunca é gravado: só o hash por caso. Caso com dado real
(`synthetic: false`) exige classe ≤ a do bot e validade ≤ 90 dias, e é apagado na
próxima avaliação depois de vencer.

## Reverter

Desligar a flag volta a publicação ao de B-155 e a escolha da versão à ativa. Um canary
aberto deixa de valer; as versões e o audit ficam. Para voltar uma versão já promovida,
`rollback` do rollout (ou `rollback` do bot, B-155).
