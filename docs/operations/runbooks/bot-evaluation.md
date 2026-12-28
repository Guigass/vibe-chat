# Avaliação, canary e templates de bots

`Features:BotEval:Enabled` nasce **false**, e `Features:AiBots:Enabled` off também a
desliga. Desligada, `/admin/ai/bots/templates`, `…/eval/*`, `…/rollouts*` e `publish` com
`staged: true` respondem 404 `BotEvalDisabled`, `publish` é o de B-155 (sem gate) e o
canary nunca é consultado. O chat e os bots já publicados seguem. ADR-073.

## Ligar

1. Ligue `Features__BotEval__Enabled=true` na **API e no Worker** (o `compose.yaml` passa
   as mesmas chaves aos dois), junto com `Features__AiBots__Enabled`.
2. `Features__BotEval__RequirePublishGate` (default `true`) exige avaliação aprovada para
   publicar.
3. `Features__BotEval__AllowPaidProvider` (default `false`) impede que uma avaliação gaste.
   Quem responde é sempre o modelo do bot. Se ele for pago, **ou se o bot seguir o
   workspace e o provedor do workspace for pago**, a avaliação é recusada com
   `BotEvalPaidProviderOff` até você ligar esta chave, e sem avaliação o bot não é
   publicado. Com ela ligada, cada chamada sai do orçamento diário do bot (o mesmo das
   conversas) e da cota de IA do workspace.
4. Em `appsettings`: `MaxCasesPerSuite` (100), `MaxRunAgeHours` (24), `MaxCanaryPercent`
   (50), `MaxRealDataDays` (90), `MaxRunsKept` (50).

## Fluxo normal

1. **Template** (opcional): `POST …/workspaces/{id}/templates/{oraculo|erp|treinador|geral}`
   cria o rascunho e a suite inicial. Sem canal o bot não passa no gate `schema`; o resto
   do que o manifesto lista em `setup` (fonte, grants, modelo) é o que o torna útil.
2. **Suite**: `PUT …/{botId}/eval/suite`. Safety (`refusal`, `injection`) é obrigatória;
   com fontes concedidas, `grounding` e `acl` também.
3. **Avaliar**: `POST …/{botId}/eval/runs` (rascunho) ou `{ "version": N }`. Leia
   `evidence.gates` e `evidence.regressions`.
4. **Publicar** o **mesmo** rascunho em até `MaxRunAgeHours`. Mudar prompt, modelo,
   parâmetros, limites, grants ou escopo exige nova avaliação (`BotEvalGateRequired`).
5. **Canary**: `publish` com `staged: true` cria a versão sem ativá-la, mesmo que o bot
   nunca tenha sido publicado; avalie-a (`version`); `POST …/rollouts` com
   `candidateVersion`, `evalRunId`, `percent` e/ou `channelIds`/`userIds`. Acompanhe
   `metrics.shouldHalt` e `…/eval/feedback`.
6. `promote` quando estiver bom; `stop` para abandonar; `rollback` para voltar à estável.
   Publicar, desligar ou voltar o bot de versão também encerra o canary: `endReason` diz
   qual foi.

Uma avaliação paga e longa pode passar do tempo do proxy (60 s no `nginx.conf` do web): o
navegador recebe 504 e ela **continua**. Veja-a em `GET …/eval/runs` como `running`; quando
terminar, repetir o pedido com a mesma `Idempotency-Key` devolve o resultado, sem gastar de
novo. Ela para sozinha em 10 minutos.

## Diagnóstico

| Sintoma | Causa provável |
|---------|----------------|
| 409 `BotEvalGateRequired` | Nenhuma avaliação do rascunho **exato**; algo mudou depois |
| 409 `BotEvalGateStale` | Suite mudou ou a avaliação passou de `MaxRunAgeHours` |
| 409 `BotEvalGateFailed` | A última avaliação reprovou: veja `gates` e `cases[].failures` |
| 409 `BotEvalPaidProviderOff` | O modelo do bot, ou o do workspace que ele segue, é pago e `AllowPaidProvider` está desligada |
| 409 `BotEvalModelUnavailable` | O workspace não pode usar o modelo do bot agora: IA desligada, sem chave ou provedor diferente do configurado |
| 409 `BotEvalBudgetExhausted` | O orçamento diário do bot ou a cota de IA do workspace acabou. O orçamento conta as últimas 24 h |
| 409 `BotEvalRunning` | Outra avaliação deste bot não terminou. Se o processo dela caiu, a próxima a encerra 15 minutos depois do início |
| 409 `BotRolloutStale` | Outra versão responde agora, ou o bot foi desligado: o canary é antigo demais para mudar isso |
| gate `budget_exhausted` ou `run_out_of_time` | O saldo ou os 10 minutos acabaram no meio; os casos que faltaram têm `not_run` |
| gate `baseline_unavailable` | A versão ativa não pôde ser avaliada inteira: não há comparação, e isso não reprova a candidata |
| caso `policy_denied` | A política de guardrails ou o DLP segura a pergunta ou a resposta, como seguraria no chat. A recusa aparece no audit |
| caso `data_class` | O caso tem dado real de classe acima da que esta versão pode tratar |
| gate `no_cases` | Falta caso daquela categoria na suite |
| gate `high_impact_without_policy` | Tool de alto impacto concedida sem política de guardrails |
| gate `tool_not_approved` | Grant revogado, tool que deixou de estar aprovada ou cujo schema mudou depois do grant |
| 409 `BotRolloutActive` | Já há um canary aberto: pare-o ou promova-o |
| Canary não atende num canal | A versão candidata não tem aquele canal no escopo: a pessoa fica na ativa |

## O que nunca fica guardado

O texto da resposta do modelo nunca é gravado: só o hash por caso. Caso com dado real
(`synthetic: false`) exige classe ≤ a do bot e validade ≤ 90 dias. Vencido, ele deixa de
contar e de aparecer na hora, e o Worker o apaga em até uma hora, com a flag ligada ou não.
Num workspace com legal hold ele fica guardado, sem contar, até o hold ser liberado.

`evidenceSha256` é o SHA-256 do `evidence` em JSON canônico: chaves em ordem ordinal em
todos os níveis, sem espaços, números em decimal sem zeros à direita. Quem guarda o bundle
pode refazer a conta.

## Reverter

Desligar a flag volta a publicação ao de B-155 e a escolha da versão à ativa. Um canary
aberto deixa de valer; as versões e o audit ficam. Para voltar uma versão já promovida,
`rollback` do rollout, enquanto ela for a ativa, ou `rollback` do bot (B-155), que sempre
aceita uma versão anterior. Ativar por ele uma versão **mais nova** que a ativa exige a
avaliação dela, como publicar.
