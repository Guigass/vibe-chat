# Findings Operacionais — VibeChat

Fila canônica de problemas observados por Watchdog, QA, Security e UX quando não
são uma feature de produto. Build consulta esta fila antes do roadmap somente
para `Critical`, `High` de segurança/dados ou UX `Alta` no caminho principal.

## Regras

- evidência reproduzível obrigatória;
- um ID estável: `HOTFIX-*`, `SEC-*` ou `OPS-*`;
- não duplicar finding existente;
- `Open` exige ação no repositório;
- `External action` é R4 e não bloqueia trabalho independente;
- `Resolved` cita PR/check que resolveu;
- severidade não sobe por opinião; precisa de impacto demonstrável.

## Abertos

| ID | Categoria | Evidência | Severidade | Status | Próxima ação |
|----|-----------|-----------|------------|--------|--------------|
| OPS-E2E-KNOWLEDGE-RACE | CI / E2E | `knowledge.spec.ts` não espera a segunda gravação da Alice: em `main` (`937930df`, run 51699754056) a do Bob entrou primeiro, e o teste só passou na 2ª tentativa; primeira falha em 40 rodadas | Medium | **Resolved** — o spec espera cada versão da Alice no histórico antes de o Bob salvar (#268) | — |
| OPS-E2E-KNOWLEDGE | CI / E2E | `main` RED em `90f936c` (#227): `knowledge.spec.ts:38` não acha `knowledge-conflict`; PATCH concorrente devolve 500 no índice `IX_page_versions_TenantId_PageId_Version` | Critical | **Resolved** — corrida de versão vira 409 `KnowledgeVersionConflict` sem gravar | — |
| OPS-QA-AUDIT | Permissão da automação | Token QA recebe 403 em comment/approve | High | External action | Conceder `pull-requests: write`; `actions:write` apenas se re-run for desejado |
| SEC-REVIEW-TEMPLATE | Cobertura de segurança | `privacy_guard` do template usa caminho interno inexistente e heurísticas de outro stack | High | External action | Substituir pelo prompt versionado `05-security-review.prompt.md` |
| OPS-REQUIRED-CHECK | Branch protection | O check de segurança ainda depende de disciplina do prompt | Critical | External action | Tornar `VibeChat Security Review` um required check |
| OPS-DOC-CHECKER | Integridade documental | Contrato e baseline DOC-006 existem, mas a CI ainda não executa checker offline | Medium | Open | Implementar as regras de `qualidade-documental.md` sem alterar prioridade das waves |
| OPS-PR-DRAFT | Tooling de PR | `open_git_pr` pode criar draft | Medium | Mitigated | Prompts convertem imediatamente para ready; monitorar |
| OPS-DOCS-RACE | Corrida Docs | Merges #72+#73 (~20s) abriram Docs #76+#77; #77 foi re-draftado e ficou CONFLICTING | High | External action | Colar prompts 03/06 atualizados no dashboard (repo já em #78) |
| OPS-E2E-NAV | CI / E2E | `main` vermelho desde #131 (B-184): `timeline-anchor.spec.ts` (botão Bob ausente) + `timeline-history-scroll.spec.ts` (scrollTop ~3200 vs &lt;120) | Critical | **Resolved** — specs alinhadas à nav B-184 (`Mensagem para …`) + dispatch de scroll para latch `nearBottom` |
| OPS-E2E-REALTIME | CI / E2E | `realtime-events.spec.ts` + `reply-citing.spec.ts` — helper E2E desatualizado após toolbar compacta (bdaf0d8); #123 corrigiu `reactionAriaLabel` | Critical | **Resolved** — #124 alinhou `clickMessageToolbarButton`; CI verde em `bdef969` |
| OPS-E2E-B097 | CI / E2E | `main` RED pós-#142 (B-097): `timeline-anchor.spec.ts:53` (scrollTop ~2780 vs &lt;5) + `timeline-history-scroll.spec.ts:41` (scrollTop ~3200 vs &lt;120) | Critical | **Resolved** — #145 cache/pin + #149 `releaseBottom()` cancela âncora bottom no scroll sintético |
| OPS-E2E-B098 | CI / E2E | `main` RED pós-#146 (B-098): 15 specs falham em `auth.ts:118` — timeout 20s aguardando `heading` `/geral/i`; h1 `#geral` existe mas está hidden (largura 0) | Critical | **Resolved** — título do canal com `min-width: 6.5rem`; busca encolhe (`flex: 0 1`) em vez de espremer o h1 |
| OPS-INT-B125 | CI / integração | `main` RED pós-#199 (B-125): `AutomationIntegrationTests.Retry_does_not_duplicate_disable_blocks_and_logs_omit_secrets` espera 1 run live e encontra 2 | Critical | **Resolved** — asserção por `eventId`; o eco depth-1 do post do bot não conta como retry duplicado |
| OPS-INT-AUTO-DUP | CI / integração | `main` RED em `6a8aa0e` (#230): `Retry_does_not_duplicate_disable_blocks_and_logs_omit_secrets` estoura `23505` em `IX_runs_TenantId_IdempotencyKey`; `Loop_is_stopped_and_missing_capability_does_not_post` acha 8 ecos (teto 3) | Critical | **Resolved** — insert do run é idempotente; outbox usa `FOR UPDATE SKIP LOCKED`; teste isola automações ligadas |
| OPS-INT-AUTO-MISS | CI / integração | PR #234 `d6e26f8`: `Two_processors_do_not_duplicate_the_live_run` espera 1 run e acha 0 | Critical | **Resolved** — o enqueue de teste commita a transação de RLS; a fila é drenada antes do lote único de 20 |

## Resolvidos

| ID | Categoria | Evidência | Severidade | Status | Resolução |
|----|-----------|-----------|------------|--------|----------|
| OPS-E2E-HOVER | CI / E2E | `realtime-events.spec.ts:64` estoura 90 s no menu da mensagem: falhou na 1ª tentativa em `main` (`6f77e7e`, run 50141343297) e passou na 2ª | Medium | Resolved | [#249](https://github.com/Guigass/vibe-chat/pull/249) — mouse e clique se repetem juntos até o menu abrir, e o clique não rola a lista |
| OPS-E2E-CATCHUP | CI / E2E | `catch-up.spec.ts` exige `catch-up-ai` mesmo com o resumo vazio; em banco novo falha 2 de 2 | Medium | Resolved | [#249](https://github.com/Guigass/vibe-chat/pull/249) — o spec limita o resumo a um canal próprio e cobre o vazio e o com itens |
| OPS-E2E-HISTORY | CI / E2E | `timeline-history-scroll.spec.ts` sobe a lista antes de o histórico chegar; falhou 1 de 2 rodadas locais, com `scrollTop` em 2661 (esperado &lt;80) | Medium | Resolved | [#254](https://github.com/Guigass/vibe-chat/pull/254) — o spec usa um canal próprio e espera a última mensagem aparecer antes de subir |
| OPS-E2E-TOOLBAR | CI / E2E | `timeline-toolbar-layout.spec.ts` falha com exatos 8 px de diferença no `y` da bolha: 1 de 8 repetições em `main` (`55776d4`), escondido na CI pelo `retries: 1` | Medium | Resolved | [#256](https://github.com/Guigass/vibe-chat/pull/256) — a lista parava antes do fim depois do envio, defeito do produto (BUG-036); e o spec passou a esperar o histórico antes de enviar |
| OPS-E2E-KNOWLEDGE | CI / E2E | `main` RED em `90f936c`: save concorrente de página estoura unique de `page_versions` e vira HTTP 500 | Critical | Resolved | `SaveChanges` mapeia a corrida para 409 `KnowledgeVersionConflict`; o perdedor não grava |
| OPS-INT-B125 | CI / integração | `main` RED pós-#199: retry de automação conta o eco depth-1 como segundo run live | Critical | Resolved | Asserção por `eventId` + drain explícito do eco antes do disable |
| OPS-INT-MULTIHOST | CI / integração | CI do PR #242: dois testes de `LiveNotesIntegrationTests` falham por sorteio porque outro host vivo da suíte pega o evento do teste | High | Resolved | [#253](https://github.com/Guigass/vibe-chat/pull/253) — segura o processador do host da coleção, encerra o host `local` antes do `failing` e não deixa host vivo depois do teste |
| OPS-INT-AUTO-DUP | CI / integração | `main` RED em `6a8aa0e`: corrida no insert de `automation.runs` vira 23505 no lote do outbox; o loop conta ecos a mais | Critical | Resolved | Perdedor adota o run vencedor; outbox trava a linha com `SKIP LOCKED`; drain esvazia a fila e desliga automações anteriores |
| OPS-INT-AUTO-MISS | CI / integração | PR #234 `d6e26f8`: `Two_processors_do_not_duplicate_the_live_run` espera 1 run e acha 0 | Critical | Resolved | O teste commita a transação de RLS e drena o backlog antes do lote de 20 |
| OPS-UNIT-CLAMAV | CI / unidade | `main` RED em `f71c960` (run 51677042504, 1ª tentativa): `Clamav_found_response_quarantines` espera `Quarantined` e recebe `ScanFailed`; repetido, falha 38 de 3.000 | Medium | Resolved | [#259](https://github.com/Guigass/vibe-chat/pull/259) — o servidor falso lê o envio inteiro antes de responder, como o clamd |
| OPS-OUTBOX-CRASH | Outbox / API e worker | O evento que derruba o processo não conta tentativa: em teste, depois de 21 quedas `Attempts` ainda é 0, e a linha seguinte nunca sai (BUG-045) | High | Resolved | [#261](https://github.com/Guigass/vibe-chat/pull/261) — a tentativa é gravada antes do trabalho; na vigésima a linha sai da fila e as outras seguem |
| OPS-E2E-AXE-FADE | CI / E2E | `accessibility.spec.ts` (escuro) acusa `color-contrast` na mensagem pai da thread: 1 falha no #246 (17/12) e 2 no #248, com contraste diferente a cada tentativa | Medium | Resolved | [#248](https://github.com/Guigass/vibe-chat/pull/248) — o axe media no meio do fade de entrada; `scan()` espera a mensagem carregar e as animações finitas |
| SEC-DEPS-AUDIT | Dependências | Job `Dependency audit notes` lista vulnerabilidades altas em NuGet e npm e termina verde; ninguém era avisado | High | Resolved | [#248](https://github.com/Guigass/vibe-chat/pull/248) — bumps sem major; o ImageSharp saiu depois, em `SEC-IMAGESHARP-KEY` |
| SEC-DEPS-DEV | Dependências | `npm audit` de `apps/web` contando desenvolvimento: 4 críticas e 18 altas, que o job `Dependency audit notes` não mostra porque usa `--omit=dev` | High | Resolved | [#251](https://github.com/Guigass/vibe-chat/pull/251) — sai o `@spartan-ng/cli`; `@angular/build` 22.3.2, `undici` 7.30.5 e `vitest` 4.1.12. Auditoria zerada |
| SEC-RLS-RUNTIME | Isolamento multi-tenant | Roles `vibechat_migrator`/`vibechat_app`/`vibechat_backup`, FORCE+WITH CHECK, `RlsSession` SET LOCAL, testes runtime | Critical | Resolved | PR #72 + #73 — roles/FORCE + SET LOCAL na txn + validação de role app |
| SEC-IMAGESHARP-KEY | Dependências | `SixLabors.ImageSharp` 3.1.11 tem 4 advisories High; a versão corrigida (3.2.0) exige chave de licença no build Release | High | Resolved | [#252](https://github.com/Guigass/vibe-chat/pull/252) — o ImageSharp saiu e as miniaturas usam o SkiaSharp (MIT). Por decisão do dono, nada que exija chave entra no projeto |
| SEC-THUMBNAIL-MEMORY | Anexos / worker | A miniatura decodifica o anexo inteiro antes de checar o limite: um GIF de 0,5 KB leva o worker a 1,93 GB | High | Resolved | [#252](https://github.com/Guigass/vibe-chat/pull/252) — formato e tamanho conferidos antes de decodificar; só o primeiro quadro é lido; texto comprimido do PNG é descartado; PDF desenhado no tamanho da miniatura |
| SEC-EGRESS-ADDRESS | Prévia de link e integrações | O filtro de endereço interno deixa passar formatos de IPv6 e faixas reservadas: com um nome que aponta para `::`, a prévia mostra o título de uma página do próprio servidor | High | Resolved | [#266](https://github.com/Guigass/vibe-chat/pull/266) — uma regra só, pelos registros da IANA; conectores, SIEM, MCP, fontes de bot e callback de plugin conferem também o endereço usado na conexão; nenhum guarda cookies nem baixa o emissor do certificado |
| OPS-E2E-B097 | CI / E2E | `main` RED pós-#142: timeline-anchor (distância ~2780) + history-scroll (scrollTop ~3200) | Critical | Resolved | #145 lista com cache; #149 `releaseBottom()` no scroll sintético |
| OPS-E2E-B098 | CI / E2E | `main` RED pós-#146: 15 specs — `heading` `#geral` hidden (caixa 0×n) | Critical | Resolved | Título `min-width: 6.5rem`; `.shell__search` com `flex: 0 1` + `min-width: 10rem` |
| OPS-E2E-B099 | CI / E2E | `main` RED pós-#151: paleta sem foco + gitleaks `keys:` no histórico | Critical | Resolved | [#154](https://github.com/Guigass/vibe-chat/pull/154) — foco no input; E2E sem omnibox; `combo` + allowlist `.gitleaks.toml` |
| OPS-E2E-B100 | CI / E2E | `main` RED pós-#156 (B-100 i18n): Chrome `en-US` + poluição de perfil Alice + paleta/settings i18n | Critical | Resolved | [#158](https://github.com/Guigass/vibe-chat/pull/158) — pin Playwright `locale: pt-BR`; reset de perfil; locators bilíngues; `cdkFocusInitial`; option ativa no `vc-locale-control` |

## Formato de detalhe

### OPS-E2E-HOVER

- Status: **Resolved** — [#249](https://github.com/Guigass/vibe-chat/pull/249).
- Observado em: CI `E2E (Playwright)` de `main` em `6f77e7e` (run
  [50141343297](https://github.com/Guigass/vibe-chat/actions/runs/50141343297)),
  `realtime-events.spec.ts:64`, no helper `clickMessageToolbarButton`. Voltou a
  acontecer localmente em 2026-12-24, também em `openMessageMoreMenu`.
- Base/head SHA: `6f77e7eeb5616b220c619f65021cc151a25a3d87` (#246).
- Reprodução: a barra de ações da mensagem só existe com o mouse em cima e tem uma
  transição de 120 ms. Os helpers passavam o mouse uma vez e depois só clicavam.
  Se o clique pega a barra em movimento, o Playwright tenta de novo e, por padrão,
  rola a lista (`scrollIntoView`). A bolha sai de baixo do mouse, a barra some e
  ninguém passa o mouse outra vez: `timeline__list intercepts pointer events` e
  depois `element is not visible` até os 90 s. Só ocorre com o canal cheio, porque
  a lista precisa ter para onde rolar.
- Resultado esperado: o menu abre mesmo que a lista role no meio do caminho.
- Resultado atual: `openMessageMoreMenu` repete mouse e clique como uma unidade,
  com 2 s por passo e 15 s no total, e clica com `scroll: "none"`.
  `clickMessageToolbarButton` passou a usá-lo. Nenhum limite nem número de
  tentativas aumentou.
- Impacto: cada ocorrência gasta a única nova tentativa do CI. Duas seguidas deixam
  a `main` vermelha e param o build diário. O produto não é afetado.
- Risk class: R1 (só teste).
- Owner automático: Build + QA.
- Critério de resolução:
  1. `timeline-toolbar-layout.spec.ts` abre o menu com a lista rolando logo depois
     do hover; com o helper antigo esse teste falha;
  2. `realtime-events.spec.ts` passa 20 vezes seguidas com `--retries=0` e o canal
     cheio;
  3. `E2E (Playwright)` verde, sem skip, limite maior ou tentativa extra.
- Rollback: reverter o PR; ele só muda testes.

### OPS-E2E-CATCHUP

- Status: **Resolved** — [#249](https://github.com/Guigass/vibe-chat/pull/249).
- Observado em: rodada local com banco novo em 2026-12-24; `catch-up.spec.ts:18`
  falhou 2 de 2. No CI passava, porque os specs anteriores deixam itens para a Alice.
- Base/head SHA: `6f77e7eeb5616b220c619f65021cc151a25a3d87` (#246).
- Reprodução: rodar só `specs/catch-up.spec.ts` em banco novo. O spec sempre exigia
  `catch-up-ai`, mas desde o #246 a página só o desenha quando o resumo tem itens.
  No vazio, o mesmo texto é a descrição de `catch-up-empty`.
- Resultado esperado: o spec passa em qualquer ordem e confere cada estado.
- Resultado atual: o spec cria um canal e limita o resumo da Alice a ele
  (`channelIds`). Confere o vazio, o Bob escreve no canal, e confere a lista com um
  item. No fim, devolve as preferências da Alice.
- Impacto: o resultado dependia do que os outros specs deixavam no banco. O produto
  não é afetado.
- Risk class: R1 (só teste).
- Owner automático: Build + QA.
- Critério de resolução:
  1. `catch-up.spec.ts` passa sozinho em banco novo e dentro da suíte completa;
  2. os dois estados são conferidos na mesma rodada.
- Rollback: reverter o PR; ele só muda testes.

### OPS-E2E-HISTORY

- Status: **Resolved** — [#254](https://github.com/Guigass/vibe-chat/pull/254).
- Observado em: rodadas locais do [#249](https://github.com/Guigass/vibe-chat/pull/249)
  em 2026-12-24, com a máquina carregada; `timeline-history-scroll.spec.ts` falhou
  1 de 2, com `scrollTop` em 2661 (esperado < 80).
- Base/head SHA: `cda41d6d9a0d22b71f0993e20d779ae2011e7638` (#248).
- Reprodução: o spec esperava só o título do canal, que aparece antes do
  histórico, e já subia a lista. Quando o histórico chega, a timeline vai para a
  mensagem mais recente. Isso é o certo ao abrir uma conversa, mas desfaz a
  subida. O `networkidle` do login costuma esconder a corrida, porque espera o
  histórico do canal inicial. Sem ele, o spec antigo falhou 2 de 2.
- Resultado esperado: o spec só sobe a lista com a conversa já carregada, e não
  depende do que há no banco.
- Resultado atual: o spec cria um canal com uma mensagem do Bob e espera essa
  mensagem aparecer na tela antes de subir. O canal próprio evita dois casos do
  `#geral`: vazio em banco novo; e com mais de 50 mensagens, em que chegar ao topo
  carrega a página anterior e muda o `scrollTop` de propósito.
- Impacto: falha intermitente na CI. O produto não é afetado.
- Risk class: R1 (só teste).
- Owner automático: Build + QA.
- Critério de resolução:
  1. o spec passa com o histórico atrasado em 1 s e sem o `networkidle`;
  2. sem a espera pela mensagem, a mesma rodada falha.
- Rollback: reverter a mudança do spec; o produto não depende dela.

### OPS-E2E-TOOLBAR

- Status: **Resolved** — [#256](https://github.com/Guigass/vibe-chat/pull/256).
  Eram duas causas: a lista, corrigida no BUG-036 (`docs/product/bug-findings.md`),
  e o spec, que agora espera o histórico antes de enviar.
- Observado em: rodada completa local do
  [#255](https://github.com/Guigass/vibe-chat/pull/255) em 2026-12-24 (39 de 40).
  Em `main`, sem aquele PR, o spec falhou em 1 de 8 repetições, em
  `expectMessageMenuStable`: o `y` da bolha mudou 8 px entre duas medidas.
- Base/head SHA: `55776d4b295b3808d35d276887718acf6fa983ee` (#252).
- Reprodução: a primeira mensagem longa de uma página nova.
  1. Lista: depois do envio, ela parava antes do fim e deixava a bolha quase toda
     escondida. Para passar o mouse, o Playwright trazia a bolha até a borda da
     janela, a 8 px do fim: o `padding-bottom` da lista. A lista ainda rolava
     esses 8 px, às vezes depois da primeira medida.
  2. Spec: o título do canal aparece antes do histórico. Enviada antes dele, a
     bolha fica sozinha na lista, com nome e hora. Quando ele chega, ela entra no
     grupo da mensagem anterior, é recriada e encolhe 33,5 px. Com a lista já
     corrigida, derrubou 5 de 20 repetições numa máquina carregada. Com o
     histórico solto entre as duas medidas, o spec falhava sempre, também em
     `main`.

  A CI repete o teste uma vez (`retries: 1`) e escondia os dois casos.
- Resultado esperado: a lista já está no fim quando a mensagem aparece, e a bolha
  não se move entre as medidas.
- Resultado atual: a mensagem entra no fim, inteira na tela, e a lista não rola
  mais depois disso. O spec só envia com o histórico na tela.
- Impacto: falha intermitente na CI. O produto também era afetado: ver BUG-036.
- Risk class: R1.
- Owner automático: Build + QA.
- Critério de resolução:
  1. o spec passa 30 vezes seguidas com `--retries=0`;
  2. passa também com o histórico 1,5 s atrasado e sem o `networkidle` do login;
  3. `timeline-send.spec.ts` falha se uma das partes da correção for desfeita.
- Rollback: reverter o PR; volta a falha intermitente, e com ela o BUG-036.

### OPS-E2E-KNOWLEDGE

- Status: **Resolved** — o PATCH e o restore de página que perdem a corrida
  devolvem **409** `KnowledgeVersionConflict` e não gravam. O índice único de
  `knowledge.page_versions` deixa de virar HTTP 500.
- Observado em: CI `E2E (Playwright)` de `main` em `90f936c` (run
  [40250589730](https://github.com/Guigass/vibe-chat/actions/runs/40250589730)),
  `specs/knowledge.spec.ts:7` nas duas tentativas. Build & test, Secret scan e
  Dependency audit passaram. Os quatro pushes anteriores, até `a0f56d6`,
  estavam verdes. O PR #227 também estava verde antes do squash.
- Base/head SHA: `90f936c30aaf53a39d74e1cf05f63f3a24a41bef` (#227, B-145).
  O diff desse squash não altera knowledge; só alarga a janela em que o teste
  já disparava dois PATCH com a mesma versão.
- Reprodução: Alice grava a página e Bob abre o mesmo rascunho. O spec não
  espera o PATCH da segunda gravação da Alice (a prévia é o body local) e o
  Bob salva em seguida. Os dois requests leem a mesma `Version`. O batch do
  `SaveChanges` insere `page_versions` antes do `UPDATE … WHERE Version = @original`.
  O perdedor estoura `23505` em `IX_page_versions_TenantId_PageId_Version`
  (`DbUpdateException`, não `DbUpdateConcurrencyException`). O cliente mostra
  «Não foi possível salvar.» e o `knowledge-conflict` não aparece. Trace do
  retry: Alice PATCH 200, Bob PATCH 500, body `{"version":2,…}`, traceId
  `00-7403fe97c0efe863ff8d49bed76bacde-dc7d1dd05e0b02d2-01`.
- Resultado esperado: uma gravação vence; a outra recebe 409
  `KnowledgeVersionConflict` com `currentVersion` e a página permanece na
  versão vencedora. O painel do Bob mostra o conflito.
- Resultado atual: o `catch` trata a violação desse índice como a mesma
  corrida do concurrency token. Contrato em `docs/architecture/contratos.md`.
- Impacto: `main` vermelho e auto-merge parado. Sem vazamento cross-tenant;
  a transação do perdedor faz rollback (auditoria e outbox não ficam pela metade).
- Risk class: R1 (mapeamento de erro no save de página; sem schema, authZ ou contrato novo).
- Owner automático: Build.
- Critério de resolução:
  1. dois ou mais PATCH com a mesma versão deixam exatamente uma gravação e o
     resto em 409, nunca 500;
  2. `knowledge.spec.ts` passa sem skip, timeout maior ou retry extra;
  3. finding marcado Resolved.
- Rollback: reverter o `catch`; o token de concorrência e o índice único permanecem.

### OPS-E2E-KNOWLEDGE-RACE

- Status: **Resolved** — [#268](https://github.com/Guigass/vibe-chat/pull/268).
  O spec espera a versão nova aparecer no histórico da Alice antes de o Bob salvar, sem
  skip, timeout maior nem retry extra. Com o `PATCH` dela atrasado 400 ms, o spec antigo
  falha sempre, com o sintoma da CI, e o novo passa.
- Observado em: CI `E2E (Playwright)` de `main` em `937930df` (run
  [51699754056](https://github.com/Guigass/vibe-chat/actions/runs/51699754056)),
  `tests/e2e/specs/knowledge.spec.ts`. Falhou na 1ª tentativa e passou na 2ª, então
  a rodada ficou verde. Foi a primeira falha em 40 rodadas.
- Base/head SHA: `937930dfe262ed8190fa2cbe2bf70420b63dac69` (#260).
- Reprodução: a Alice salva pela segunda vez, e o spec confere `knowledge-preview`,
  que é só o texto local, e não a gravação. O Bob salva em seguida. Na tentativa que
  passou, os dois `PATCH` saíram com 103 ms de diferença. Para forçar a falha,
  segurar o `PATCH` da Alice por 400 ms com `page.route`.
- Resultado esperado: o Bob só salva depois de as duas gravações da Alice estarem no
  servidor, vistas por exemplo na versão nova do histórico.
- Resultado atual: a gravação do Bob entra primeiro. A tela dele mostra a v3, a da
  Alice fica com "Rascunho local" sobre a v2, e o teste espera em vão o
  `knowledge-conflict` no painel do Bob.
- Impacto: rodada instável. O servidor está certo: `SaveOrConflictAsync` aceita uma
  gravação e responde 409 `KnowledgeVersionConflict` à outra. O que a pessoa vê e
  perde nesse conflito é o BUG-050 de
  [bug-findings.md](../product/bug-findings.md).
- Risk class: R1 (só teste).
- Owner automático: Build.
- Critério de resolução:
  1. o spec passa com o `PATCH` da Alice atrasado e, sem a mudança, falha do mesmo
     jeito;
  2. sem skip, timeout maior ou retry extra;
  3. finding marcado Resolved.
- Rollback: reverter o spec.

### OPS-INT-MULTIHOST

- Status: **Resolved** — [#253](https://github.com/Guigass/vibe-chat/pull/253).
  Cada teste encerra os hosts que cria, e os que dependem de quem processa o
  evento seguram o processador do host da coleção.
- Observado em: CI `Build & test` do PR #242, head `9afc68d9` (run
  [46416560785](https://github.com/Guigass/vibe-chat/actions/runs/46416560785)),
  em `LiveNotesIntegrationTests`:
  `Local_provider_does_not_egress_and_failure_keeps_the_recording` com o resumo
  vazio e `Review_confirms_a_cited_note_and_delete_keeps_the_recording` com a
  nota ainda em `queued`. O mesmo run teve duas falhas de `Automation`, que não
  foram reproduzidas com hosts concorrentes e ficam fora deste finding.
- Base/head SHA: `6f77e7eeb5616b220c619f65021cc151a25a3d87` (#246).
- Reprodução: a suíte divide um Postgres, e cada host vivo roda o próprio
  `OutboxDispatcher` (750 ms). Com `Task.Delay(3000)` antes de
  `DrainAsync(failing)`, `Local_provider…` falha 5 de 5. Em 4 delas o host da
  coleção, sem provider, grava `LiveTranscriptionUnavailable`; em 1 o host
  `local`, ainda vivo, termina a nota em `ready`. Há um segundo modo: enquanto
  outro host está com o lote aberto, o dreno do teste pula a linha
  (`SKIP LOCKED`) e lê o estado antigo.
- Resultado esperado: o desfecho vem do host que o teste configurou.
- Resultado atual: `LiveNotes`, o rescan de `MalwareScan` e o grant de leitura
  de `McpServer` seguram o host da coleção com `HoldBatchAsync`.
  `Local_provider…` encerra o `local` antes de criar o `failing`. Três hosts de
  `ChatBackup` e `StorageLifecycle`, que ficavam vivos até o fim da suíte, são
  encerrados com o teste.
- Regra para teste novo: um host vivo é um despachante vivo. Guarde o host em
  `using`; descartar só o cliente não encerra o host. Se o resultado depende de
  quem processa a fila, segure também o host da coleção.
- Impacto: falso vermelho no CI. Com o lote de outro host aberto, o laboratório
  repete a mensagem de mais duas falhas: a miniatura de `MessageFlow` (`main` em
  `00894411`, run
  [49356793287](https://github.com/Guigass/vibe-chat/actions/runs/49356793287))
  e `OutboxNaoPrendeAFila` (PR #246, run
  [50108400820](https://github.com/Guigass/vibe-chat/actions/runs/50108400820)).
  O log do CI não diz qual host estava com o evento, então nessas duas a causa é
  provável, não provada.
- Risk class: R1 (testes de integração; sem schema, authZ ou contrato novo).
- Owner automático: Build.
- Critério de resolução:
  1. com 3 s de atraso antes do dreno, os testes afetados passam em todas as
     rodadas;
  2. nenhum host criado por teste continua vivo depois dele;
  3. finding marcado Resolved.
- Rollback: reverter os testes; o código de produção não mudou.

### OPS-INT-AUTO-DUP

- Status: **Resolved** — dois processadores não inserem o mesmo run live; o
  lote do outbox não repropaga `23505`; o loop da automação de teste para no
  teto de profundidade.
- Observado em: CI `Build & test` de `main` em `6a8aa0e` (run
  [40426865500](https://github.com/Guigass/vibe-chat/actions/runs/40426865500)),
  job `Build & test`. Unit 388, arquitetura 24 e segurança 132 passaram.
  Integração: 2 falhas de 246.
- Base/head SHA: `7202931` verde; `6a8aa0e` (#230, B-144) vermelho.
- Reprodução: `TryEnqueueAsync` faz lookup e depois `INSERT`. API e worker
  (e um segundo host de teste) processam o mesmo outbox sem lock de linha.
  Os dois passam no lookup. O perdedor toma `23505` em
  `IX_runs_TenantId_IdempotencyKey`. O `catch` do outbox engolia a exceção e
  deixava o run `Added`; o `SaveChanges` do lote estourava de novo
  (`Retry_…` em `DrainAsync`). Com outra automação ainda ligada na fixture
  compartilhada, o mesmo canal gerava ecos além de `MaxDepth` (`Loop_…`, 8).
- Resultado esperado: um evento live gera um run; o lote do outbox segue;
  a cadeia de um disparo para em `MaxDepth`.
- Resultado atual: o perdedor solta a entidade e relê o run vencedor. O
  claim do outbox usa `FOR UPDATE SKIP LOCKED` na tabela que já existe
  (sem migration; o lease de ADR-062 continua valendo com `Ha:Enabled`).
  O teste desliga automações anteriores e drena a fila antes de ligar a nova.
- Impacto: `main` vermelho e auto-merge parado. Sem vazamento cross-tenant;
  a unique key continua sendo a barreira.
- Risk class: R1 (idempotência do run e claim do outbox; sem schema, authZ
  ou contrato novo).
- Owner automático: Build.
- Critério de resolução:
  1. dois `TryEnqueueAsync` concorrentes no mesmo evento deixam um run;
  2. `Retry_…` e `Loop_…` passam sem skip;
  3. finding marcado Resolved.
- Rollback: reverter o `catch` e o `SKIP LOCKED`. O índice único permanece.

### OPS-INT-AUTO-MISS

- Status: **Resolved** — a corrida concorrente de `TryEnqueueAsync` deixa o run
  gravado; um backlog maior que uma página do outbox não zera a contagem.
- Observado em: CI `Build & test` do PR #234 em `d6e26f8` (run
  [40606934478](https://github.com/Guigass/vibe-chat/actions/runs/40606934478)).
  Unit, arquitetura, segurança, secret scan e dependency audit passaram.
  Integração: 1 falha de 252. E2E ficou skipped.
- Base/head SHA: `main` `e8091ab` verde; head `d6e26f8` (#234, B-064) vermelho.
  A branch já continha `bb6312c` (OPS-INT-AUTO-DUP).
- Reprodução: `EnqueueOnceAsync` chama `RlsSession.EnsureAppliedAsync`, que
  abre a transação, e `TryEnqueueAsync` só faz `SaveChanges`. O escopo fecha
  sem `CommitAsync` e o Postgres desfaz o insert. O run que a asserção via
  vinha só do `ProcessBatch` seguinte (página de 20, as mais antigas). Com a
  fila da fixture acima de 20, a mensagem nova não entra no lote e a contagem
  fica 0. Os testes irmãos drenam a fila antes de ligar a automação; este não
  drenava.
- Resultado esperado: dois `TryEnqueueAsync` no mesmo evento deixam um run
  persistido; os dois processadores não duplicam a chave.
- Resultado atual: o teste commita a transação de RLS, como o middleware HTTP
  em `Program.cs`, e drena o backlog antes de segurar os processadores.
- Impacto: CI do PR #234 vermelho e E2E skipped. Sem vazamento cross-tenant;
  o índice único continua sendo a barreira.
- Risk class: R1 (teste de integração; sem schema, authZ ou contrato novo).
- Owner automático: Build.
- Critério de resolução:
  1. o teste passa com a fila previamente cheia e com os dois inserts
     concorrentes commitados;
  2. a chave de idempotência não duplica;
  3. finding marcado Resolved.
- Rollback: tirar o `CommitAsync` e o `DrainBacklogAsync` do teste.

### OPS-INT-B125

- Status: **Resolved** — o teste de retry deixa de contar todo run live da
  automação. O evento de origem continua com exatamente um run; o trigger
  depois do disable continua sem run.
- Observado em: CI `Build & test` de `main` em `e905ff7` (run
  [38983431779](https://github.com/Guigass/vibe-chat/actions/runs/38983431779)),
  `AutomationIntegrationTests.Retry_does_not_duplicate_disable_blocks_and_logs_omit_secrets`
  linha 85. Esperado 1 run `Live`, encontrado 2. Unit, architecture e security
  passaram; E2E foi skipped.
- Base/head SHA: `e905ff7b559d698a97a2a158bafe4b928f8b0f71` (#199, B-125).
- Reprodução: suíte de integração com o `OutboxDispatcher` do host de teste.
  O post do bot gera `MessageCreatedEvent`; o dispatcher (750 ms) enfileira o
  eco depth-1 enquanto a automação ainda está ligada. Um drain explícito nesse
  intervalo produz o segundo run (`Depth = 1`, `CausationRunId` do run original).
  Isolado e rápido, o disable ganha a corrida e o teste passa.
- Resultado esperado: retry do mesmo `eventId` não duplica run, step nem
  mensagem; disable rejeita evento novo com `AutomationDisabled`; o eco do
  loop (B-125) não entra nessa contagem.
- Resultado atual: asserções filtradas por `eventId`; o teste drena o eco
  antes do disable para não depender do tick.
- Impacto: `main` vermelho e auto-merge parado. Sem vazamento de secret nem
  falha de idempotência do evento de origem.
- Risk class: R1 (teste de integração; sem mudança de schema, contrato ou authZ).
- Owner automático: Build.
- Critério de resolução:
  1. o teste passa com o eco depth-1 já drenado;
  2. o evento bloqueado não gera run;
  3. finding marcado Resolved.
- Rollback: reverter o teste; o comportamento de loop/depth permanece o de B-125.

### OPS-UNIT-CLAMAV

- Status: **Resolved** — [#259](https://github.com/Guigass/vibe-chat/pull/259).
  O servidor falso do teste lê o envio inteiro antes de responder.
- Observado em: CI `Build & test` de `main` em `f71c960` (run
  [51677042504](https://github.com/Guigass/vibe-chat/actions/runs/51677042504),
  1ª tentativa), `MalwareScanPolicyTests.Clamav_found_response_quarantines`.
  Esperado `Quarantined`, encontrado `ScanFailed`. Os outros 482 testes de
  unidade passaram; E2E foi skipped.
- Base/head SHA: `f71c960e0ab5d8ddf07e2a7f2e31e7fd21cece24` (#255), que não mexe
  no antivírus.
- Reprodução: o scanner envia 23 bytes em quatro escritas, e o servidor falso
  respondia e fechava a conexão depois de 12. Quando ele fechava antes de o envio
  terminar, a conexão podia cair no scanner, e o resultado virava
  `EngineUnavailable`. Repetido 3.000 vezes, o teste falhou 38; com a correção,
  nenhuma.
- Resultado esperado: a resposta `FOUND` sempre vira `Quarantined`.
- Resultado atual: o servidor falso lê até o bloco de tamanho zero, que encerra o
  envio no protocolo `INSTREAM`, e só então responde.
- Impacto: falso vermelho no CI. O scanner não mudou.
- Risk class: R1 (teste de unidade).
- Owner automático: Build.
- Critério de resolução:
  1. o teste passa 3.000 vezes seguidas;
  2. finding marcado Resolved.
- Rollback: reverter o teste; volta a falha intermitente.

### OPS-OUTBOX-CRASH

- Status: **Resolved** — [#261](https://github.com/Guigass/vibe-chat/pull/261).
  A tentativa é gravada antes do trabalho, então conta mesmo quando o processo morre
  ou quando a gravação do fim falha. É o BUG-045 (`docs/product/bug-findings.md`).
- Observado em: leitura do código depois do
  [#252](https://github.com/Guigass/vibe-chat/pull/252), reproduzida em teste de
  integração com Postgres real em 2026-12-24.
- Base/head SHA: `937930dfe262ed8190fa2cbe2bf70420b63dac69` (#260).
- Reprodução: `OutboxUnfinishedAttemptTests` contra o código desse SHA. A fila tem três
  linhas, e a do meio nunca chega ao fim:

  | Linha do meio | Rodadas | `Attempts` | Linha de antes | Linha de depois |
  |---|---|---|---|---|
  | derruba o processo | 21 quedas | 0 | sai 21 vezes, nunca gravada | nunca sai |
  | derruba o processo, e é tarefa de arquivo | 21 quedas | 0 | nunca sai | nunca sai |
  | não consegue ser gravada | 25 ciclos | 0 | sai 25 vezes, nunca gravada | sai 25 vezes, nunca gravada |

  `Attempts` era gravado na mesma transação do trabalho. Quando ela era desfeita, a
  tentativa sumia junto, e o teto de 20 nunca chegava. O `compose.yaml` religa o
  processo, que pegava de novo a mesma linha, a mais antiga. Em ensaio com a API e o
  worker de verdade, religados pelo Docker, foram 40 quedas em pouco mais de 4 min, e
  `Attempts` ainda era 0.
- Resultado esperado: a linha conta a tentativa, sai da fila na vigésima, e as outras
  são entregues.
- Resultado atual: nos três casos a linha do meio chega a 20 e sai da fila, e as outras
  são entregues. No mesmo ensaio foram 20 quedas em pouco mais de 2 min, 7 da API e 13 do
  worker, e depois tudo voltou ao normal.
  - Uma transação curta reserva as linhas, soma a tentativa, grava `AttemptNotFinished`
    em `Error` e faz commit. A seguinte trava as mesmas linhas e faz o trabalho. É uma
    depois da outra, nunca uma dentro da outra (BUG-040).
  - A linha que já deixou duas tentativas pela metade passa a ir sozinha, e o log avisa.
    As vizinhas saem até 3 vezes, e não mais a cada volta.
  - Entre as duas transações outro processo pode pegar as linhas. Só um deles faz o
    trabalho, mas os dois contam a tentativa. Com dois processos no ritmo de produção,
    27 de 1.430 linhas contaram duas, e nenhuma saiu duas vezes.
- Impacto: uma linha assim derrubava a API e o worker em sequência e segurava as
  mensagens de todos os tenants, e reiniciar não resolvia. Hoje não se conhece evento que
  derrube o processo: o último, um anexo que esgotava a memória, foi fechado no
  `SEC-THUMBNAIL-MEMORY`.
- Fora da correção: até a linha sair da fila são 20 quedas, somadas as da API e as do
  worker, e as mensagens atrasam nesse tempo. O anexo cuja tarefa derruba o processo
  fica sem miniatura, ou em "Verificando arquivo".
- Risk class: R2 (entrega de eventos; sem schema, authZ ou contrato novo).
- Owner automático: Build.
- Critério de resolução:
  1. `OutboxUnfinishedAttemptTests` passa, e falha no SHA de origem;
  2. dois processos na mesma fila não fazem o mesmo trabalho duas vezes;
  3. finding marcado Resolved.
- Rollback: reverter o PR. Não há migration, e a versão anterior lê
  `AttemptNotFinished` como um erro qualquer.

### SEC-DEPS-AUDIT

- Status: **Resolved** — [#248](https://github.com/Guigass/vibe-chat/pull/248).
  O ImageSharp ficou de fora e saiu do projeto em `SEC-IMAGESHARP-KEY`.
- Observado em: job `Dependency audit notes` do CI de `main`. Ele roda com
  `|| true`: lista as vulnerabilidades e termina verde.
- Base/head SHA: `6f77e7eeb5616b220c619f65021cc151a25a3d87` (#246).
- Reprodução: `dotnet list VibeChat.slnx package --vulnerable --include-transitive`
  e, em `apps/web`, `npm audit --omit=dev`. Nesse SHA, em 2026-12-24, há alta em
  4 pacotes NuGet (ImageSharp, `SignalR.Common`, `SignalR.StackExchangeRedis` e
  `Microsoft.Bcl.Cryptography`) e em 5 npm (`@angular/router`, `fast-uri`,
  `parse5`, `ws` e `zod`).
- Resultado esperado: nenhuma alta nas dependências de produção.
- Resultado atual: corrigido sem major e sem `npm audit fix --force`.
  - `Microsoft.AspNetCore.SignalR.*` 10.0.10 → 10.0.16; o `MessagePack` corrigido
    vem junto.
  - `Microsoft.Bcl.Cryptography` 10.0.2 → 10.0.16, por referência direta em
    `VibeChat.Infrastructure`. Ele chega pelo JwtBearer, e mesmo o
    `Microsoft.IdentityModel.Tokens` mais novo ainda pede a 10.0.2.
  - Angular 22.1.0 → 22.2.7, com CLI e build em 22.2.8. A CLI fixa a versão do
    `zod`, por isso subiu junto (`zod` 4.6.6).
  - `fast-uri` 3.1.9, `parse5` 8.1.1 e `ws` 7.5.16.
  - Resta uma moderada no npm: `semver` 7.8.5 (GHSA-rfgr-cjwv-66j6), fixado pela
    CLI 22.2.x. É ferramenta de build.
- Impacto: os advisories da Microsoft são de negação de serviço. No npm o risco era
  menor: as altas do `@angular/router` só valem com SSR, que o projeto não usa, e
  `fast-uri`, `parse5`, `ws` e `zod` não entram no bundle do navegador.
- Risk class: R2.
- Owner automático: Security + Build.
- Critério de resolução:
  1. as duas auditorias sem alta; a do ImageSharp fica para `SEC-IMAGESHARP-KEY`;
  2. CI verde, incluindo E2E.
- Rollback: revert do PR; os lockfiles e csproj voltam juntos.

### SEC-DEPS-DEV

- Status: **Resolved** — [#251](https://github.com/Guigass/vibe-chat/pull/251),
  em cima do [#248](https://github.com/Guigass/vibe-chat/pull/248).
- Observado em: `npm audit` de `apps/web` contando desenvolvimento. O job
  `Dependency audit notes` roda com `--omit=dev` e não mostra nenhuma delas.
- Base/head SHA: `922ac59a1a12438c209d01d77a8b875038a2babb` (#248).
- Reprodução: `npm audit --package-lock-only` em `apps/web`. Nesse SHA, em
  2026-12-24: 4 críticas, 18 altas, 23 moderadas e 1 baixa.
- Resultado esperado: nenhuma crítica nem alta, contando desenvolvimento.
- Resultado atual: 0 vulnerabilidades, com e sem `--omit=dev`. Nenhum alerta do
  Dependabot aberto na `main` para o lockfile da web continua com este. Sem major em
  dependência direta, sem `overrides` e sem `--force`.
  - O `@spartan-ng/cli` saiu do `package.json`; 19 dos 22 pacotes com crítica ou
    alta vinham dele. O `npm uninstall` deixa 25 pacotes do Nx presos por peer
    opcional do `vite` (`less`, `terser`, `probe-image-size`), que saíram do lockfile
    também. Como rodar o gerador sem instalar:
    [`dependencias.md`](../operations/dependencias.md).
  - `@angular/build` e `@angular/cli` 22.2.8 → 22.3.2. A 22.2.x fixa o `vite` 8.3.5;
    a 22.3.2 traz o 8.3.8 (GHSA-p4f5-76q4-ffq7) e o `semver` 7.8.6, a moderada que
    faltava em `SEC-DEPS-AUDIT`. O Angular de produção continua em 22.2.7.
  - `undici` 7.28.0 → 7.30.5, na faixa do `jsdom`, e `vitest` 4.1.10 → 4.1.12.
- Impacto: nada disso vai para a imagem final, que é nginx com arquivos estáticos. O
  risco era de quem desenvolve: a falha do `vite` exige dev server exposto na rede, e
  o `npm start` escuta em `0.0.0.0`. Em contêiner isolado, o `npm start` desse SHA
  entregou um arquivo de fora do projeto; com o `vite` 8.3.8, a mesma requisição
  recebe 403.
- Risk class: R1 (ferramentas de build da web).
- Owner automático: Security + Build.
- Critério de resolução:
  1. `npm audit` sem crítica nem alta, contando desenvolvimento;
  2. os pacotes que entram no bundle do navegador nas mesmas versões;
  3. CI verde, incluindo E2E.
- Rollback: revert do PR; `package.json` e lockfile voltam juntos.

### SEC-IMAGESHARP-KEY

- Status: **Resolved** — [#252](https://github.com/Guigass/vibe-chat/pull/252). O
  ImageSharp saiu do projeto e as miniaturas usam o SkiaSharp (MIT).
- Observado em: mesma auditoria de `SEC-DEPS-AUDIT`.
- Base/head SHA: `6f77e7eeb5616b220c619f65021cc151a25a3d87` (#246).
- Reprodução: nesse SHA,
  `dotnet list VibeChat.slnx package --vulnerable --include-transitive` mostra o
  ImageSharp 3.1.11 com 4 altas (GHSA-v76p-62qx-wwq2, GHSA-j9gm-c75j-xc9q,
  GHSA-jjfr-hcj7-qf5w e GHSA-j3p4-wp97-rph4) e 2 moderadas (GHSA-wmxv-xphr-5c9g e
  GHSA-gwg2-r3hj-4w44). Subir para a versão corrigida não resolvia: a partir da
  3.2.0, `dotnet build -c Release` falha com `No Six Labors license found`.
- Resultado esperado: ImageSharp corrigido ou fora do projeto.
- Resultado atual: a mesma auditoria não mostra nenhum pacote.
  - O dono decidiu em 2026-12-24 que nada que exija chave de licença entra no
    projeto, nem com chave gratuita. A regra está em
    [`dependencias.md`](../operations/dependencias.md).
  - O SkiaSharp já vinha com o PDFtoImage. Agora é referência direta, junto com a
    biblioteca nativa de Linux, as duas na 3.119.4.
  - A lista de formatos continua fechada em PNG, JPEG, WebP e GIF. O Skia passa ao
    leitor de RAW de câmera tudo o que não reconhece, então os primeiros bytes são
    conferidos antes de o arquivo chegar a ele.
- Impacto: o ImageSharp escolhia o decoder pelos bytes, e nada confere os bytes com
  `Files:MalwareScan` desligado, que é o padrão. Um TIFF enviado como `image/png`
  chegava ao decoder de TIFF do worker, onde estão GHSA-v76p (escrita fora do
  buffer) e GHSA-wmxv. O [#248](https://github.com/Guigass/vibe-chat/pull/248) fechou
  esse caminho, e o #252 tirou a biblioteca. As outras quatro dependiam de APIs que o
  código não chamava.
- Risk class: R2.
- Owner automático: Security + Backend.
- Critério de resolução:
  1. a auditoria do NuGet sem nenhum pacote;
  2. nenhuma referência ao ImageSharp em código, teste ou `.csproj`;
  3. TIFF, BMP, WBMP, TGA, PBM, QOI e DNG declarados como PNG recusados em teste;
  4. CI verde.
- Rollback: o revert do PR traz de volta o ImageSharp 3.1.11, com as vulnerabilidades
  e a restrição de decoders do #248.

### SEC-THUMBNAIL-MEMORY

- Status: **Resolved** — [#252](https://github.com/Guigass/vibe-chat/pull/252).
- Observado em: `AttachmentThumbnailCodec`, no worker, durante o teste do #248. Já
  existia desde a entrega da miniatura (B-090).
- Base/head SHA: `922ac59a1a12438c209d01d77a8b875038a2babb` (#248).
- Reprodução: `AttachmentThumbnailCodecTests` contra o gerador desse SHA; falham os
  testes de tamanho, de quadros, de texto comprimido e de página de PDF. Pico de
  memória do processo, com um arquivo por vez, e o "Depois" já na imagem final do
  worker:

  | Arquivo | Antes | Depois |
  |---|---|---|
  | PNG de 64×64 com 1000 blocos de texto comprimido, 7,4 MB | 4,59 GB | 61 MB |
  | PNG de 24000×24000, 2,1 MB | 2,25 GB | 47 MB |
  | GIF de 4000×4000 com 30 quadros, 0,5 KB | 1,93 GB | 125 MB |
  | WebP de 16×16 com um quadro que declara 12000×12000, 0,1 KB | 1,70 GB | 39 MB |
  | PDF com página de 3840 pt, 0,2 KB | 1,03 GB | 48 MB |

- Resultado esperado: a imagem acima do limite é recusada sem ser decodificada, e
  nem quadros nem texto multiplicam a memória.
- Resultado atual: a última coluna da tabela. Entre as imagens aceitas, o pior caso
  medido é um PNG entrelaçado de 16 bits com 5000×5000: 362 MB.
  - O tamanho sai do cabeçalho (`SKCodec.Info`), antes de decodificar.
  - Só o primeiro quadro é decodificado, em um único bitmap.
  - Do PNG só passam os blocos que mudam a aparência. O decoder descompacta cada
    bloco de texto, de até 8 MB, ao abrir o arquivo.
  - A página do PDF é desenhada direto no tamanho da miniatura. Antes era desenhada a
    300 DPI e reduzida.
- Impacto: quem pode enviar anexo conseguia derrubar o worker. Em um contêiner de
  1 GB, o GIF de 0,5 KB mata o processo. A API também processa a fila do outbox e
  gera miniaturas: no aplicativo completo, ela foi ao teto de 2 GB do contêiner. O
  `compose.yaml` não limita a memória de nenhum dos dois, então ali o consumo só
  para no limite do host. O limite de 8192 px e 25 milhões de pixels existia, mas só
  valia depois de decodificar, e não havia limite de quadros.
- Risk class: R2.
- Owner automático: Security + Backend.
- Critério de resolução:
  1. testes de tamanho, de quadros, de texto comprimido e de página de PDF verdes;
  2. miniaturas de imagens paradas dentro do limite sem mudança visível, fora a foto
     com rotação no EXIF, que passa a sair em pé;
  3. CI verde.
- Rollback: revert do PR; não há migration nem configuração nova.

### SEC-EGRESS-ADDRESS

- Status: **Resolved** — [#266](https://github.com/Guigass/vibe-chat/pull/266).
- Observado em: `LinkPreviewPolicies`, `ConnectorPolicies` e `OpenRouterBaseUrlPolicies`,
  cada uma com a sua cópia da regra de endereço. Na prévia de link, desde a entrega
  (B-091).
- Base/head SHA: `209a9d62179138f752c3607d08e8ec96b03e13f8` (#264).
- Reprodução: `EgressAddressTests` e `EgressHttpHandlerTests` contra esse SHA.
  - 27 dos 42 endereços não públicos testados passam em pelo menos uma das entradas.
  - 5 dos 6 clientes HTTP conectam em um endereço local, porque resolvem o nome de novo
    sem conferir.
  - Com um nome que resolve para `::` e um servidor na mesma máquina, a prévia volta
    `Ready` com o título da página interna.
  - Nos 6 clientes, um site que não envia o emissor do seu certificado faz o servidor
    pedi-lo no endereço escrito no certificado, sem conferência.
  - Em 5 deles, o cookie que um site devolve num pedido vai no pedido seguinte ao mesmo
    site, também quando é de outro tenant.
- Resultado esperado: a prévia e essas integrações só alcançam endereço público, qualquer
  que seja o formato do endereço e mesmo que o nome mude de resposta depois da
  conferência. Nada que um site devolve a um tenant segue no pedido de outro.
- Resultado atual: a prévia do mesmo nome volta `Blocked` sem abrir conexão.
  - `EgressAddress` é a única regra. Em IPv6 ela lista o que é aceito.
  - `EgressHttpHandler` confere o endereço que o socket vai usar, não guarda cookies e não
    baixa certificado nem lista de revogação.
  - Nada que era recusado passou a ser aceito: as três regras antigas e a nova foram
    comparadas em todos os /24 do IPv4 e em 2,5 milhões de endereços IPv6.
- Impacto: a prévia vem ligada, e quem publica um link escolhe para onde o nome aponta.
  Título, descrição e imagem de uma página que só o servidor alcança apareciam no canal.
  Nas integrações o alcance era menor: o destino é de administrador, as flags vêm
  desligadas e o HTTPS exige certificado válido para o nome. Pelo certificado, o servidor
  só dispara o pedido: a resposta não aparece para ninguém.
- Efeito: site com o certificado mal montado, sem o intermediário, deixa de ter cartão, e
  uma integração com um destino assim falha até ele enviar a cadeia completa.
- Risk class: R3.
- Owner automático: Security + Backend.
- Critério de resolução:
  1. uma regra só, com teste por faixa em todas as entradas;
  2. prévia, conectores, SIEM, MCP, fontes de bot e callback de plugin recusam endereço
     não público na conexão, não guardam cookies e não baixam o emissor, com teste;
  3. laboratório de plugin em `localhost` e proxy do operador preservados, com teste por
     cliente;
  4. CI verde.
- Rollback: revert do PR; não há migration nem configuração nova.

### SEC-RLS-RUNTIME

- Status: **Resolved** — [#72](https://github.com/Guigass/vibe-chat/pull/72)
  (roles/FORCE/WITH CHECK) + [#73](https://github.com/Guigass/vibe-chat/pull/73)
  (`RlsSession` SET LOCAL + commit/rollback da txn + validação de role app).
- Observado em: `compose.yaml`, `.env.example`,
  `infra/compose/postgres/03-rls.sql` e `security/multi-tenant.md`.
- Base/head SHA: baseline documental de 2026-07-27; fechamento 2026-08-05.
- Reprodução (pré-fix): API e Worker recebiam `POSTGRES_USER`; o mesmo usuário
  inicializava o banco/tabelas. O catálogo executava `ENABLE ROW LEVEL SECURITY`,
  mas não `FORCE ROW LEVEL SECURITY`, e não criava role runtime separada.
- Resultado esperado: processos de aplicação usam role sem ownership,
  `SUPERUSER` ou `BYPASSRLS`; tabelas tenant-aware forçam RLS inclusive ao owner;
  GUCs `app.*` via `SET LOCAL` dentro da transação.
- Resultado atual: entregue — `vibechat_app` / `vibechat_migrator` /
  `vibechat_backup`; catálogo FORCE+WITH CHECK; `RlsSession` + testes runtime.
- Impacto (pré-fix): defesa em profundidade cross-tenant podia ser ignorada por
  configuração privilegiada mesmo com policies presentes.
- Risk class: R3.
- Owner automático: Security + Infra + Backend.
- Critério de resolução:
  1. ADR-009 e configuração declaram `migration_owner`, `app_runtime` e, se
     necessário, `backup_operator`;
  2. API/Worker conectam como runtime sem ownership/`BYPASSRLS`/superuser;
  3. tabelas tenant-aware usam `ENABLE` + `FORCE ROW LEVEL SECURITY`;
  4. policy possui `USING` e `WITH CHECK`;
  5. contexto usa `SET LOCAL` dentro da transação e ausência falha fechado;
  6. migrations continuam possíveis por fluxo separado;
  7. integration/security tests usam a connection string real de runtime e
     tentam SELECT/INSERT/UPDATE/DELETE cross-tenant;
  8. backup/restore e seed não entregam credencial privilegiada à aplicação;
  9. threat model, catálogo de configuração e runbook de rotação são atualizados.
- Rollback: reverter roles/policies apenas em ambiente de teste; com dados,
  preferir roll-forward de grants sem desabilitar RLS.

### OPS-E2E-NAV

- Status: **Resolved** — specs E2E alinhadas à nav B-184: seletor `Mensagem para Bob`
  (aria-label do membro) e `#geral`; `timeline-history-scroll` dispara evento `scroll`
  após posicionar o leitor no topo para sincronizar o latch `nearBottom`.
- Observado em: CI `E2E (Playwright)` —
  [`timeline-anchor.spec.ts`](../../tests/e2e/specs/timeline-anchor.spec.ts) linha 61
  (`getByRole('button', { name: /^Bob$/i })` não encontrado) e
  [`timeline-history-scroll.spec.ts`](../../tests/e2e/specs/timeline-history-scroll.spec.ts)
  linha 40 (`scrollTop` ~3200 vs esperado &lt;120; `timeline-jump` ausente).
- Base/head SHA: último green `e109fb19` (2026-08-13T12:08Z); incident tip
  `6cfff162093f52162bd1926c7a0ec0d82234f01d` (#131 B-184, run
  [#31700054154](https://github.com/Guigass/vibe-chat/actions/runs/31700054154));
  HEAD incidente `33f77f92eed4a2c96fb42d8f4dc6493c43641325` (run
  [#31797011938](https://github.com/Guigass/vibe-chat/actions/runs/31797011938),
  2026-08-14T11:38Z).
- Reprodução: CI em `main` — 13 passed, 2 failed; regressão contínua em ≥6 pushes
  consecutivos desde #131.
- Causa raiz: B-184 refatorou a sidebar esquerda (modo compacto, blocos,
  filtro); specs ainda assumiam botão DM “Bob” visível na rail. O scroll em
  histórico falhava porque o `TimelineStickyBottomPin` ainda estava ativo quando
  a lista crescia (ResizeObserver antes do microtask) — corrigido em `timeline.ts`.
- Resultado esperado: DM acessível na nova nav; leitor em histórico não é
  arrastado; E2E passa em ambas as specs.
- Resultado atual: specs corrigidas; validação via `task test:e2e:ci`.
- Impacto: bloqueava auto-merge e violava invariante “main verde”.
- Risk class: R1 (teste/UI); severidade Critical por bloqueio de pipeline.
- Owner automático: Build + QA.
- Critério de resolução:
  1. `E2E (Playwright)` verde em `main` por ≥2 runs consecutivos;
  2. `timeline-anchor.spec.ts` e `timeline-history-scroll.spec.ts` passam via
     `task test:e2e:ci`;
  3. finding marcado Resolved citando PR de fix.

### OPS-E2E-REALTIME

- Status: **Resolved** — [#124](https://github.com/Guigass/vibe-chat/pull/124)
  alinhou `clickMessageToolbarButton` ao menu CDK; CI verde em `bdef969`.
- Observado em: CI `E2E (Playwright)` —
  [`realtime-events.spec.ts`](../../tests/e2e/specs/realtime-events.spec.ts) linha 61
  (`Reagir com 👍` no hover) e
  [`reply-citing.spec.ts`](../../tests/e2e/specs/reply-citing.spec.ts) linha 41
  (`Responder` no hover).
- Base/head SHA: último green `ecb147c9` (2026-08-10T17:07Z); incident tip
  `654f68dc4fc8b6714b751a58c37cc5e975e0396d` (run
  [#31488977720](https://github.com/Guigass/vibe-chat/actions/runs/31488977720));
  pós-`bdaf0d8` run
  [#31547493734](https://github.com/Guigass/vibe-chat/actions/runs/31547493734).
- Reprodução: CI em `main` — 12 passed, 2 failed; falha em
  `clickMessageToolbarButton` (`message-actions.ts:33`) ao não encontrar botões
  que agora vivem no menu “Ações da mensagem”.
- Causa raiz (parcial, #123): `aria-label` da chip usava tooltip-only após hover.
- Causa raiz (residual, bdaf0d8): ações primárias migraram para menu CDK; helper
  E2E não abria o menu antes de clicar.
- Resultado esperado: reação/resposta via menu compacto; E2E passa em ambas as specs.
- Resultado atual: helper alinhado ao fluxo de `timeline-toolbar-layout.spec.ts`;
  critérios 1–2 abaixo ainda pendentes em `main`.
- Impacto: `main` vermelho bloqueia auto-merge e viola invariante operacional.
- Risk class: R1 (teste/a11y); severidade Critical por bloqueio de pipeline.
- Owner automático: Build + QA.
- Critério de resolução:
  1. `E2E (Playwright)` verde em `main` por ≥2 runs consecutivos;
  2. `realtime-events.spec.ts` passa localmente via `task test:e2e:ci`;
  3. finding marcado Resolved citando PR de fix.

### OPS-E2E-B097

- Status: **Resolved** — [#145](https://github.com/Guigass/vibe-chat/pull/145)
  (`loadChannel` não desmonta lista com cache; pin reobserva `.timeline__list`)
  + [#149](https://github.com/Guigass/vibe-chat/pull/149) (`releaseBottom()` no
  `onScroll` ao sair do fim cancela a âncora `bottom` de 1200ms no resize).
- Observado em: CI `E2E (Playwright)` run
  [#32965658072](https://github.com/Guigass/vibe-chat/actions/runs/32965658072)
  (2026-08-26T11:53Z) —
  [`timeline-anchor.spec.ts`](../../tests/e2e/specs/timeline-anchor.spec.ts) linha 79
  (scrollTop ~2780 vs esperado &lt;5; timeout 15s) e
  [`timeline-history-scroll.spec.ts`](../../tests/e2e/specs/timeline-history-scroll.spec.ts)
  linha 41 (scrollTop ~3200 vs esperado &lt;120; `timeline-jump` ausente).
- Base/head SHA: último green `b73e685` (2026-08-26T00:40Z, pós-#141); incident tip
  `944e22786a5bdee0c6b251334dd22ede5c07d282` (#142, 2026-08-26T11:53Z).
- Reprodução: CI em `main` — 13 passed, 2 failed; Build/gitleaks/dep-audit verdes;
  regressão imediata após squash de #142 (não flaky — falha estável em retry).
- Causa raiz: `loadChannel` sempre ligava `loading=true`. O template da timeline
  destruía `.timeline__list` no skeleton; o pin ficava no nó morto e
  `afterChannelOpen` âncorava o skeleton. #142 piorou o timing (prefs +
  `selectChannelGeral` refetch). Com cache, a lista permanece montada.
- Resultado esperado: timeline ancora no conteúdo mais recente; leitor em histórico
  não é arrastado; E2E passa em ambas as specs.
- Resultado atual: fix forward no store/pin (#145); residual em
  `timeline-history-scroll` — âncora `bottom` de 1200ms ainda reaplicava no
  resize quando o E2E só disparava `scroll` (sem `wheel`). `releaseBottom()` no
  `onScroll` ao sair do fim cancela só essa âncora; prepend/element seguem.
- Impacto: bloqueia auto-merge e viola invariante “main verde”.
- Risk class: R1 (teste/UI); severidade Critical por bloqueio de pipeline.
- Owner automático: Build + QA.
- Critério de resolução:
  1. `E2E (Playwright)` verde em `main` por ≥2 runs consecutivos;
  2. `timeline-anchor.spec.ts` e `timeline-history-scroll.spec.ts` passam via
     `task test:e2e:ci`;
  3. finding marcado Resolved citando PR de fix.
- Rollback: revert de #142 restauraria CI mas descarta B-097 — não seguro; preferir
  fix forward.

### OPS-E2E-B098

- Status: **Resolved** — título do canal deixa de colapsar a largura 0 quando a
  busca B-098 (`22rem` / `42vw`) e os botões rotulados de IA ocupam o header.
- Observado em: CI `E2E (Playwright)` run
  [#33026732374](https://github.com/Guigass/vibe-chat/actions/runs/33026732374)
  (2026-08-27T00:24Z) — 15 failed, 0 passed (retry incluído). Screenshot: header
  sem `#geral`; busca + “Resumir mensagens recentes” / “Sugerir resposta” no lugar.
- Base/head SHA: último green `2eb1271` (2026-08-26T12:33Z, pós-#145); incident tip
  `55b6cb7dc39e73697fa5e8d913c6c33b077aa976` (#146, 2026-08-27T00:24Z).
- Reprodução: CI em `main` — todas as falhas em `tests/e2e/helpers/auth.ts:118`
  (`getByRole('heading', { name: /geral/i }).waitFor` timeout 20s; locator resolve
  para `<h1> #geral </h1>` hidden). Snapshot a11y inclui o heading sem `ref`.
  Specs afetadas: `persistent-draft`, `realtime-events`, `reply-citing`,
  `shell-responsive`, `shell-scroll`, `theme-tokens`, `timeline-anchor`,
  `timeline-history-scroll`, `timeline-toolbar-layout`, `two-sessions-chat`,
  `web-push-opt-in`.
- Causa raiz: B-098 alargou `.shell__search` de `min(18rem, 34vw)` para
  `min(22rem, 42vw)`. `.shell__title` tinha `min-width: 0` + `h1 { overflow: hidden }`.
  No viewport Desktop Chrome (1280) com sidebar 280px e botões de IA rotulados, o
  flex deixa o título em 0px — Playwright trata caixa 0×n como hidden.
- Resultado esperado: canal `#geral` visível no header após DevAuth; E2E passa.
- Resultado atual: título com `min-width: 6.5rem`; busca `flex: 0 1` e
  `min-width: 10rem` encolhe antes de espremer o h1.
- Impacto: bloqueava auto-merge e violava invariante “main verde”.
- Risk class: R1 (teste/UI); severidade Critical por bloqueio de pipeline.
- Owner automático: Build + QA.
- Critério de resolução:
  1. `E2E (Playwright)` verde em `main` por ≥2 runs consecutivos;
  2. specs acima passam via `task test:e2e:ci`;
  3. finding marcado Resolved citando PR de fix.
- Rollback: revert de #146 restauraria CI mas descarta B-098 — não seguro sem QA;
  preferir fix forward (este PR).

### OPS-E2E-B099

- Status: **Resolved** — [#154](https://github.com/Guigass/vibe-chat/pull/154)
  (paleta foca o campo de busca ao abrir; E2E dispara `keydown` em `window` —
  Ctrl+K do Chromium não rouba o foco; `SHORTCUT_SHEET` usa `combo` em vez de
  `keys`; `.gitleaks.toml` allowlista `palette.ts` porque o scan de histórico
  ainda vê `keys:` em `98ed933`).
- Observado em: CI `E2E (Playwright)` —
  [`command-palette.spec.ts`](../../tests/e2e/specs/command-palette.spec.ts)
  linha 33 (`command-palette-query` visível, `toBeFocused` falha) e
  `Secret scan (gitleaks)` em `palette.ts` (`keys: 'Ctrl/Cmd+Shift+M'` /
  `Alt+Shift+↓`).
- Base/head SHA: último green `12fcffa` (2026-08-28); incident tip `98ed933`
  (#151, B-099).
- Reprodução: CI em `main` após o merge de #151 — paleta abre, input sem foco;
  gitleaks vermelho no mesmo commit.
- Causa raiz: `cdkTrapFocusAutoCapture` não garante foco no input após o
  `@if`; `page.keyboard.press('Control+k')` compete com o omnibox do
  Chromium; gitleaks trata a propriedade `keys:` como segredo.
- Resultado esperado: Ctrl/Cmd+K foca o filtro; E2E passa; secret scan verde.
- Resultado atual: `viewChild` + `queueMicrotask(focus)`; E2E via
  `window.dispatchEvent`; sheet com `combo`; path allowlist no gitleaks
  (padrão #138 / `ProcessSettings.cs`) para o FP histórico.
- Impacto: bloqueava auto-merge e violava invariante “main verde”.
- Risk class: R1 (teste/UI); severidade Critical por bloqueio de pipeline.
- Owner automático: Build + QA.
- Critério de resolução:
  1. `E2E (Playwright)` verde em `main`;
  2. `command-palette.spec.ts` passa via `task test:e2e:ci`;
  3. gitleaks verde no histórico (allowlist do `palette.ts`);
  4. finding marcado Resolved citando PR de fix.
- Rollback: revert deste PR; paleta volta ao estado de #151.

### OPS-E2E-B100

- Status: **Resolved** — [#158](https://github.com/Guigass/vibe-chat/pull/158)
  (pin Playwright `locale: 'pt-BR'` depois de `devices['Desktop Chrome']`;
  `vc.locale` + `PUT /me` pt-BR em `openUserSession`; spec i18n troca idioma
  no login e restaura Alice; locators aceitam chrome PT/EN; paleta marca
  `cdkFocusInitial`; `vc-locale-control` marca a option ativa — o painel
  Settings criava um segundo `<select>` que caía na primeira option `pt-BR`).
- Observado em: CI `E2E (Playwright)` em `main` pós-#156 (run
  [#33933674819](https://github.com/Guigass/vibe-chat/actions/runs/33933674819))
  — 13 specs aguardando literais pt-BR; run de #158
  [#34224235379](https://github.com/Guigass/vibe-chat/actions/runs/34224235379)
  — `i18n-locale` ficou com `locale-select=pt-BR` após PUT `en`, e os specs
  seguintes não acharam `Enviar` / `Mostrar barra`.
- Base/head SHA: último green `edf5a49` (2026-09-04); incident tip `98c5836`
  (#157, docs B-100).
- Reprodução: runner Playwright `en-US` → `resolveBootstrapLocale()` carrega
  `messages.en.json`; specs com `Enviar`. PUT `/me` locale=`en` no spec i18n
  persiste no perfil Alice e `syncFromProfile` traduz o shell dos testes
  posteriores. Paleta abre com input visível sem foco (`cdkTrapFocus` no
  dialog).
- Resultado esperado: E2E verde em `main`; troca para `en` cobre login/shell/
  settings; Alice volta a `pt-BR` no fim do spec i18n; Ctrl/Cmd+K foca o filtro.
- Impacto: bloqueia auto-merge e a safety lane (hotfix antes de B-101).
- Risk class: R1 (teste/UI); severidade Critical por bloqueio de pipeline.
- Owner automático: Watchdog + Frontend.
- Critério de resolução:
  1. `E2E (Playwright)` verde no PR #158 e depois em `main`;
  2. `i18n-locale.spec.ts` e `command-palette.spec.ts` passam via
     `task test:e2e:ci`;
  3. finding marcado Resolved citando o merge.
- Rollback: revert de #158; i18n B-100 permanece, E2E volta a falhar no Chrome
  `en-US`.

### OPS-DOCS-RACE

- Status: **External action** — fix no repositório em
  [#78](https://github.com/Guigass/vibe-chat/pull/78); #77 fechado como
  supersedido. Resta R4: colar prompts 03/06 atualizados no dashboard.
- Observado em: PRs Docs #76 (merged) e #77 (draft → CONFLICTING → closed);
  merges #72+#73 do mesmo `SEC-RLS-RUNTIME` (~20s).
- Reprodução: dois feature PRs do mesmo ID mergeiam em sequência → dois triggers
  Docs → um survivor mergeia → o outro, se draft/órfão, fica `DIRTY`.
- Resultado esperado: um único Docs close ready; extras fechados com
  `superseded by #<n>`; nunca `convert_to_draft` para “pausar”.
- Resultado atual: prompts 03/06 + `operacao-24x7` no repo exigem dedup pré-PR,
  orphan sweep e proíbem re-draft (#78); Watchdog fecha draft/CONFLICTING
  supersedidos. Comportamento no dashboard só muda após colar os prompts.
- Impacto (pré-fix): PR draft bloqueia QA; órfão conflitado exige intervenção
  humana.
- Risk class: R1 (processo/automação).
- Owner automático: Docs + Watchdog.
- Critério de resolução:
  1. prompts 03/06 no dashboard exigem dedup pré-PR, orphan sweep e proíbem
     re-draft;
  2. Watchdog fecha Docs draft/CONFLICTING supersedidos;
  3. um ciclo Docs com merge paralelo do mesmo ID não deixa PR aberto órfão.

```markdown
### OPS-exemplo

- Observado em:
- Base/head SHA:
- Reprodução:
- Resultado esperado:
- Resultado atual:
- Impacto:
- Logs/artefatos:
- Risk class:
- Owner automático:
- Critério de resolução:
```
