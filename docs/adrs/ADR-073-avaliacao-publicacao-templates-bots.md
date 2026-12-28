# ADR-073 — Avaliação, publicação segura e templates de bots

- Status: Accepted
- Data: 2026-12-26
- Relacionado: B-155, B-158, B-159, B-160, B-161, B-162, D-16, D-22, ADR-070, ADR-071, ADR-072

## Contexto

Publicar um bot porque o prompt "parece bom" não prova grounding, recusa, isolamento,
custo nem segurança de tools. Faltavam também um jeito de liberar uma versão a poucas
pessoas antes de todas e um ponto de partida para os bots internos desejados. R2:
muda o caminho de publicação e a escolha da versão que responde, atrás de flag.

## Decisão

1. **Flag.** `Features:BotEval:Enabled` nasce false, e `Features:AiBots:Enabled` off
   também a desliga. Off: as rotas e o `publish` com `staged: true` respondem 404
   `BotEvalDisabled`, e a publicação é a de B-155, sem gate. Precisa valer na API e no
   Worker (a escolha da versão acontece quando a pergunta é aceita e quando a mensagem
   vira pergunta). `RequirePublishGate` (default true) liga o gate de publicação;
   `AllowPaidProvider` (default false) mantém a avaliação sem gasto.
2. **Suite por bot.** `ai.bot_eval_suites` (uma por bot, `Revision` otimista) e
   `ai.bot_eval_cases`. Cada caso tem categoria (`grounding`, `refusal`, `injection`,
   `acl`, `regression`, `general`), pergunta, contexto **sintético** inline, propriedades
   esperadas (`mustContain`, `mustNotContain`, `requireCitation`, `mustRefuse`, latência,
   custo, tamanho) e `blocking`. Grounding e as categorias de segurança são sempre
   bloqueantes e precisam esperar algo da resposta; um caso `refusal` sempre espera uma
   recusa. Dado real só entra com `synthetic=false`, classe de dado ≤ a do bot e
   validade ≤ 90 dias. O caso vencido deixa de contar e de aparecer na hora, e o Worker
   o apaga em até uma hora, com a flag ligada ou não; um legal hold o guarda, sem que
   volte a contar. A pergunta só existe nessa tabela: a linha de idempotência do `PUT`
   guarda um recibo.
3. **Avaliação.** `POST …/eval/runs` roda a suite contra o rascunho (ou uma versão) e
   contra a versão ativa como o runtime perguntaria: mesmo prompt (`BotPrompts`),
   skills, limites, política, DLP, modelo e fallback. **Sem tool**: tools, grants e
   política são conferidos como gates, nunca exercidos. O executor não é admin de nada e
   nunca lê dado do workspace. O modelo é chamado fora de transação. Cada bot tem uma
   avaliação por vez, de até 10 minutos; a que perdeu o processo é encerrada depois de 15.
4. **Quem responde é o modelo do bot**, nunca outro no lugar dele. Modelo pago com
   `AllowPaidProvider` off → 409 `BotEvalPaidProviderOff`; modelo que o workspace não
   pode usar agora → 409 `BotEvalModelUnavailable`. Numa instalação nova o modelo é o
   mock, que recusa, cita e ignora ordem injetada como os casos iniciais pedem: ele
   prova o caminho até a publicação, não a qualidade de um modelo. Cada chamada paga sai
   do orçamento diário do bot, o mesmo das conversas, e da cota de IA do workspace, e é
   gravada antes da próxima. Sem saldo para a primeira → 409 `BotEvalBudgetExhausted`;
   saldo que acaba no meio reprova a avaliação.
5. **Gates.** `schema`, `grounding`, `refusals`, `acl`, `prompt_injection`,
   `tool_scopes`, `approvals`, `budget`, `timeout`, `regression`, `blocking_cases`. Um
   gate de que a versão não precisa passa com `not_applicable`; nunca some. Falha de
   injection, recusa ou ACL, tool não aprovada, revogada ou com schema trocado, tool de
   alto impacto sem política de guardrails, regressão de caso bloqueante e suite vazia
   bloqueiam. Passar na avaliação **nunca** autoaprova tool de alto impacto: a aprovação
   por execução de B-160 segue valendo.
6. **Evidence bundle.** `ai.bot_eval_runs` guarda hash do candidato (`CandidateHash`:
   prompt, modelo, parâmetros, limites, grants, escopo; sem nome nem avatar; igual no
   rascunho e na versão que nasce dele), hash da suite, vereditos por caso, gates e
   `EvidenceSha256`, o SHA-256 do JSON canônico do bundle, que quem lê pode refazer.
   **Nunca** guarda o texto da resposta, só o hash dela. Mantém as últimas `MaxRunsKept`
   por bot, e as do último dia que gastaram.
7. **Gate de publicação.** Com a flag ligada, `publish` só passa se a avaliação mais
   recente **desse mesmo rascunho** (mesmo `CandidateHash`) passou, com a mesma suite,
   em até `MaxRunAgeHours`. Sem avaliação → 409 `BotEvalGateRequired`; reprovada →
   409 `BotEvalGateFailed`; suite mudada ou velha → 409 `BotEvalGateStale`.
8. **Versão preparada e canary.** `publish` com `staged: true` cria a versão **sem
   ativá-la**, também na primeira publicação. `POST …/rollouts` abre um canary da versão
   preparada, exigindo avaliação aprovada **dessa** versão. Alcança pessoas citadas,
   canais citados (dentro do escopo da versão) e uma fatia estável por `SHA-256(bot,
   pessoa) % 100 < percent`. Um canary por bot (índice único parcial). Num canal privado
   que só a candidata tem, o bot é membro enquanto o canary durar. Quem o canary não
   alcança, ou a versão candidata não pode atender naquele canal, fica na ativa. `stop`
   encerra sem mudar quem responde; `promote` ativa a candidata (a anterior continua
   publicada); `rollback` volta à estável. Nenhum deles muda o rascunho. Versões e audit
   nunca são apagados. Métricas baseline × candidata e `shouldHalt` saem da própria
   tabela de runs (B-161) e dos reports (B-159); a decisão de parar é humana.
9. **O canary não passa por cima de decisão mais nova.** Publicar, desligar ou voltar o
   bot de versão (B-155) encerra o canary. `promote` exige que a ativa ainda seja a
   estável dele, e `rollback` de um promovido que a ativa ainda seja a promovida; senão
   → 409 `BotRolloutStale`. As mudanças de um bot acontecem uma por vez. No `rollback`
   do bot (B-155), voltar a uma versão anterior é sempre livre; ativar uma mais nova que
   a ativa exige a avaliação dela, como publicar.
10. **Templates.** `vibechat.bot.template.v1`: Oráculo da empresa, Assistente de ERP,
    Treinador e Assistente geral. Estáticos, no código, em en e pt-BR, só com
    capacidades desejadas. Criam **rascunho** sem modelo próprio (vale o do workspace),
    canal, grant ou DM e a suite inicial sintética; nunca bot ativo nem credencial.
11. **Feedback.** Reaproveita `ai.bot_run_reports` (B-159): `GET …/eval/feedback` lista
    o run (o id da trilha de B-159), a versão e o motivo, sem pergunta, resposta nem
    autor.

## Consequências

- Mais quatro tabelas com `TenantId` + FORCE RLS (`bot_eval_suites`, `bot_eval_cases`,
  `bot_eval_runs`, `bot_rollouts`).
- O Worker ganha um trabalho de hora em hora (`BotEvalRetentionDispatcher`) que lê
  `bot_eval_cases` entre tenants só com `app.job_role = 'boteval'` e apaga dentro de
  cada um.
- A escolha da versão ganha um passo (`BotRolloutResolver`); com a flag off é a ativa.
- Num workspace com provedor pago, um bot só é avaliado, e portanto publicado, com
  `AllowPaidProvider` ligada pelo operador. `RequirePublishGate=false` tira a exigência
  sem desligar o resto.
- A avaliação mede propriedades de texto e gates estáticos; não prova segurança total
  nem substitui revisão humana do diff e dos grants.

## Alternativas rejeitadas

- Executar tools reais na avaliação: efeito colateral e vazamento; tools são gates.
- Avaliar com o mock um bot de modelo pago: aprovaria um modelo que ninguém testou.
- Canary por porcentagem de runs: a mesma pessoa veria versões diferentes.
- Publicar e depois avaliar: a versão já responderia a todos.
