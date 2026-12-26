# Backlog Priorizado — VibeChat

Prioridade: **P0** (fatia vertical) → **P1** (MVP usável) → **P2** (diferenciação) → **P3** (depois).

## P0 — Bloqueadores da fatia vertical

| ID | Item | Notas |
|----|------|-------|
| B-001 | Compose + seeds Keycloak/Postgres | **Done** |
| B-002 | OIDC login web + API JWT | **Done** |
| B-003 | TenantContext + Directory mínimo | **Done** |
| B-004 | Send message + seq + idempotency | **Done** |
| B-005 | Outbox + Worker | **Done** |
| B-006 | SignalR deliver message.created | **Done** |
| B-007 | History API | **Done** |
| B-008 | UI channel + composer | **Done** |
| B-009 | RLS + testes security | **Done** |
| B-010 | Health/ready + CI básica | **Done** |

## P1 — MVP usável em empresa pequena

| ID | Item | Notas |
|----|------|-------|
| B-020 | Spaces na UI + criar channel | **Done (Wave 4)** — `Channel.SpaceId`, API spaces + create channel, sidebar agrupada, membership/`channel.create`, testes |
| B-021 | DMs 1:1 | **Done (Wave 4)** — Directory members + get-or-create DM + UI |
| B-022 | Threads | **Done (Wave 4)** — API get-or-create + replies com seq próprio, authZ membership, outbox/hub `threadId`, UI painel + testes |
| B-023 | Editar / soft-delete mensagem | **Done (Wave 4)** — API authZ + hub + UI + testes |
| B-024 | Reações | **Done (Wave 4)** — toggle API + outbox/hub `ReactionChanged`, UI na bubble, authZ `message.react`, testes |
| B-025 | Anexos MinIO | **Done (Wave 4)** — presign upload/download, authZ, UI composer + bubble, testes |
| B-026 | Presence + typing | **Done (Wave 4)** — typing + reconnect rejoin; presence online/away Redis TTL + hub Heartbeat/SetAway + UI indicadores |
| B-027 | Busca FTS | **Done (Wave 4)** — tsvector/GIN, API Search, membership ACL, UI shell, testes |
| B-028 | Rate-limit | **Done (Wave 4)** — Redis INCR send/hub |
| B-029 | PWA | **Done (Wave 4)** — manifest/icons + SW (ngsw) installability + offline shell/banner |
| B-030 | Dashboards Grafana | **Done** — overview (requests, outbox, SignalR) provisionado |
| B-031 | Backup scripts | **Done (Wave 4)** — `backup.sh` + `restore-drill.sh` + doc drill |

## P1.5 — Polish pós-MVP (bugs / UX reportados)

Itens B-070…B-072 da Wave 6 estão **Done**. Bugs funcionais abertos do caminho
principal ficam em [`docs/product/bug-findings.md`](../product/bug-findings.md)
e entram na **safety lane** do Build (antes de novas features de wave).

| ID | Item | Notas |
|----|------|-------|
| B-070 | Realtime: mensagens/eventos ao vivo | **Done (Wave 6)** — ingest hub `MessageCreated`/edit/delete/`ReactionChanged` (payload JsonNode) + gap-fill por `seq` no reconnect/overlap; E2E dois usuários |
| B-071 | Typing: ocultar indicador do próprio usuário | **Done (Wave 6)** — filtro no client + E2E; autor não vê o próprio “digitando…” |
| B-072 | Scroll só no bloco da conversa | **Done (Wave 6)** — shell sem scroll da página; timeline com overflow interno + composer fixo |
| BUG-001 | Mensagens duplicadas no envio | **Done** — lock composer + dedupe store + `clientMessageId` no hub |
| BUG-002 | Unread/badges após reload | **Done** — B-094 (W9-7); cursor de leitura persistente |
| BUG-020 | Sem painel de membros / add no canal / PV | **Done** — B-186 (W10-15) |
| BUG-021 | Convidado para DM em grupo: front não atualiza | Aberto (Média) — sidebar/hub do convidado só após F5 |
| BUG-022 | Busca do header: painel desalinhado / fecha ao selecionar | Aberto (Média) — 1ª abertura fora do campo; opção fecha a barra |
| BUG-023 | Busca rígida / resultados insatisfatórios | **Done** (Média) — B-188 (prefixo, acento, canal/pessoa/anexo) |
| BUG-024 | Comandos slash não traduzem com o locale | Aberto (Média) — `/topico` `/ajuda` `/convidar` e usage ficam em PT-BR |
| BUG-003 | Upload de arquivo com erro | **Done** — presign no PublicEndpoint + CORS fail-closed + resolveContentType |
| BUG-004 | Áudio do microfone não envia | **Done** — MIME base + erros visíveis + discard/onstop + regressão Vitest |
| BUG-005 | `/admin` não entra (Member) | **Done** — shell com empty-state; Demo/Owner intactos |
| BUG-006 | Realtime caindo com frequência | **Done** — timeouts SignalR + retry pós-start/`onclose` + jitter |
| BUG-007 | Modo escuro não funciona | **Done** — seletores `:root[data-theme]` + apply síncrono + Vitest |

## P2 — Diferenciação e admin

**B-040** (guests) saiu desta seção: D-07 foi revisado em 2026-07-25 e o item virou
W10-10, com spec — ver *Paridade de mensageria*.

| ID | Item | Notas |
|----|------|-------|
| B-041 | Papéis granulares | **Done (P2)** — admin list/altera papel (`workspace.admin`); UI admin; Guest fora (D-07); testes security/integration |
| B-042 | Audit log (ações sensíveis) | **Done (Wave 5)** — eventos + `GET /admin/audit-events` + UI admin (`admin.dashboard`); **não** substitui auditoria de conversa (B-067) |
| B-043 | Notificações email (opcional) | **Done (P2)** — `IEmailSender` Null/SMTP genérico; Mailpit/env; off default; e-mail em mudança de papel via outbox (D-10) |
| B-044 | AI: resumo de thread (flag) | **Done (Wave 5)** — summarize canal + Mock/OpenRouter; off default; testes security/integration |
| B-045 | AI: sugerir resposta | **Done** — `POST .../ai/suggest-reply` + UI prefill; Mock/OpenRouter; off default; authZ `ai.suggest_reply`; testes security/integration |
| B-046 | Export de workspace | **Done** — `GET .../admin/workspaces/{id}/export` ZIP JSON (`vibechat.workspace.export.v1`); soft-delete incluído; metadados de anexos; authZ `workspace.admin`; audit `workspace.export`; UI admin |
| B-047 | Políticas de retenção configuráveis | **Done** — `messaging.message_retention_settings` + `retention.*` em admin settings; kill switch `MessageRetention:Enabled` (off default); worker purge soft-deletes; audit `message.purge`; UI admin (ADR-018 / D-03) |
| B-048 | Webhooks outbound | **Done** — `integrations.webhook_endpoints` + admin settings; delivery `MessageCreated` HMAC via outbox; secret mascarado; só `workspace.admin`. **Estender em B-108** |
| B-049 | Temas light/dark polish | **Done (Wave 5)** — `color-scheme`, segue OS até pin do usuário, transição sutil |
| B-067 | Auditoria completa de conversas (ADMIN) | **Done (Wave 6)** — `GET /admin/conversations*` + threads; body soft-delete visível; authZ `admin.dashboard`; distinto de `audit_events` (B-042) |
| B-068 | Cadastro de usuário + diretivas (clareza + fluxo) | **Done (Wave 6)** — invite admin + claim pending no login; glossário Cadastro/Diretiva; sem self-signup |
| B-069 | Configurações sensíveis só admin | **Done (Wave 6)** + **ADR-020** — `GET/PUT /admin/settings` tipado (AI/SMTP/webhook/retenção/Files/RateLimit); secrets só via `credentials/*/rotate` (AES-GCM); exige `workspace.admin` |
| B-073 | UI polish com PrimeNG | **Done (Wave 6)** — histórico; emenda ADR-002 da época Accepted; PrimeNG 22 no `/admin`. **Superseded por D-15 / B-104** (sair do PrimeNG) |
| B-074 | API + Web (+ Worker) no Compose | **Done (Wave 6)** — profile `apps` caminho oficial (`task apps`); healthchecks api/web/worker; OIDC Authority + MetadataAddress; `GET /ready`; ops/README/`.env.example`; `task dev` só DX hot-reload |

## Sustentação — Wave 7

Itens de manutenção e hardening pós-Wave 6. B-077…B-078 saem dos **controles mínimos**
ainda em aberto em `docs/security/modelo-ameacas.md`. Lacunas fechadas fora de item de
backlog ficam no **Registro de GAPs** (`roadmap.md`).

| ID | Item | Notas |
|----|------|-------|
| B-075 | E2E Playwright na CI | **Done (W7-1)** — job **E2E (Playwright)** na CI com DevAuth; `infra/scripts/ci-e2e.sh` / `task test:e2e:ci` (#45) |
| B-104 | Remover PrimeNG (spartan/ui + CDK) | **Done (W7-6)** — [#82](https://github.com/Guigass/vibe-chat/pull/82); D-15 (c) + D-27; `primeng` removido; `@spartan-ng/brain` + Helm select; fecha UX-002 |
| B-076 | Atualização automatizada de dependências | **Done (W7-3)** — [#84](https://github.com/Guigass/vibe-chat/pull/84); `.github/dependabot.yml` (nuget/npm/actions/docker/compose) + [`dependencias.md`](../operations/dependencias.md); PRs de bump já abertos pós-merge (#85…) |
| B-077 | CSP no web | **Done (W7-4)** — `infra/nginx/security-headers.conf` no proxy + web; [spec](../product/specs/B-077-csp-web.md) |
| B-078 | Limite de tamanho de body no envio | **Done (W7-5)** — `MessageBodyPolicies` (8000 UTF-16); 400 `MessageBodyTooLong`; contador no composer/thread/edit |
| B-105 | Catálogo de configuração admin mínima no `.env` | **Done (W7-7)** — EMAIL__* injetado no api; retenção no worker; alias OpenRouter unificado; testes `ComposeConfigCatalogTests`; [spec](../product/specs/B-105-catalogo-configuracao.md). Follow-up: **B-187** (integração no admin; infra no env) |
| B-187 | Instalação configurável no admin (integração no DB) | **Done (W7-14)** — `.env` só infra; produto (SMTP/IA/webhook/retenção/Files/RateLimit/link preview/VAPID/kill switches) na UI quando overrides on (D-04 / ADR-020); [spec](../product/specs/B-187-env-enxuto.md) |
| B-106 | Admin shell (nav, toolbars, listagens, filtros, visibilidade por papel) | Done (W7-8) — shell `/admin/*`, hide por claim (UX-005); matriz Admin/Auditor/Member; spec `docs/product/specs/B-106-admin-shell.md` |
| B-165 | Controle de versão do cliente web (cache / PWA) | **Done** (W7-9) — buildId + `version.json` + SwUpdate/CTA + headers anti-cache; fecha UX-007; [spec](../product/specs/B-165-controle-versao-cliente-web.md) |
| B-174 | Filtro centralizado `RequirePermission` na API | **Done** (W7-10) — filtro de grupo `/api/v1` + `RequirePermission`; gate CI; [spec](../product/specs/B-174-filtro-centralizado-permissoes.md) |
| B-175 | Auditoria cobertura authZ (membership vs permission) | **Done** (W7-11) — [authz-matriz](../security/authz-matriz.md); admin dashboard/health/version + hub typing; [spec](../product/specs/B-175-auditoria-cobertura-authz.md) |
| B-176 | Fonte de verdade de roles — DB vs Keycloak | **Done** (W7-12) — docs contratos/glossário/multi-tenant; JWT = identidade; membership = authZ; [spec](../product/specs/B-176-fonte-verdade-roles.md) |
| B-177 | DevAuth fail-closed (sem fallback demo) | **Done** (W7-13) — `X-Dev-User` inválido → 401; alice/bob/demo + `X-Dev-Email` intactos; [spec](../product/specs/B-177-devauth-fail-closed.md) |

## Paridade de mensageria — Waves 8 a 10

Escopo autorizado por **D-11**; base em `docs/product/benchmark-mensageria.md`. Cada
item tem spec em `docs/product/specs/` — **sem spec, não é elegível para o Build**.

### Wave 8 — Composição de mensagem

| ID | Item | Notas |
|----|------|-------|
| B-079 | Anexos múltiplos, drag & drop, colar, progresso | **Done (W8-1)** — múltiplos anexos; drag/colar enhancement (WCAG 2.2 · 2.5.7); nunca caminho único |
| B-080 | Mensagem de áudio | Done (W8-2) — MIME negociado no cliente, waveform nos metadados, transcrição opt-in (D-12 / D-06) |
| B-081 | Formatação de texto | Done (W8-3) — Markdown restrito; `body` continua Markdown no banco |
| B-082 | Menções | Done (W8-4) — token `<@userId>`, `message_mentions`, badge separado |
| B-083 | Emoji picker e reações livres | Done (W8-5) — picker compartilhado, validação Unicode no servidor, tooltip de quem reagiu |
| B-084 | Responder citando | **Done (W8-6)** — `replyTo` no history/hub; UI composer + bolha; Responder ≠ Abrir thread; BUG-009 realtime thread |
| B-085 | Encaminhar mensagem | **Done (W8-7)** — `POST .../messages/{id}/forward`; anexos por referência + `ReferenceCount`; UI seletor ≤5; audit `message.forward` |
| B-086 | Rascunho persistente | Done (W8-8) — só cliente, por implicação de retenção (D-03) |
| B-087 | Comandos slash | **Done (W8-9)** — discovery `GET …/commands`; `/topico` + campo Topic; autocomplete no composer |

### Wave 9 — Leitura da timeline

| ID | Item | Notas |
|----|------|-------|
| B-163 | Message bubble moderno (layout tipado + ações + preview) | **Done** (W9-0) — alinhamento mine/theirs p/ todos os tipos; preview Image/PDF/Audio/Video; toolbar só no hover/focus + context menu; base antes de pin/salvos; [spec](../product/specs/B-163-message-bubble-context-menu.md) |
| B-088 | Agrupamento, separadores e não lidas | **Done (W9-1)** — agrupamento 5 min, sticky de data, divisor local, jump + auto-scroll só no fim |
| B-089 | Histórico paginado e pular para a mensagem | Done (W9-2) |
| B-090 | Preview de anexos | Done (W9-3) — miniatura no worker; UI tipada em B-163; purge remove junto |
| B-091 | Link preview | **Done** (W9-4) — outbox + guarda SSRF (ADR-021) |
| B-092 | Fixar mensagem | **Done (W9-5)** — limite 20, permissão `message.pin`, barra/painel, hub `PinChanged` |
| B-093 | Salvos | **Done** (W9-6) — revalida membership na leitura |
| B-094 | Recibos de leitura e não lidas | **Done** (W9-7) — cursor persistente; batch unread; mark-unread; hub `ReadCursorChanged` |
| B-168 | Anexo de vídeo | Done (W9-8) — `video/mp4`/`webm`; limites 25 MB / 60 s; prévia no composer; player tipado na bolha (B-163); poster via B-090 quando Ready |
| B-171 | Painéis de contexto (sidebar direita) | **Done** (W9-9) — trilho direito 372px; thread/pins/salvos/contexto unificados em `shell__context`; só UI/tokens; [spec](../product/specs/B-171-paineis-contexto-direita.md) |
| B-173 | Editar mensagem no composer | **Done** (W9-10) — modo edição no composer (padrão B-084); bolha sem textarea inline; fecha UX-008; [spec](../product/specs/B-173-editar-mensagem-no-composer.md) |
| B-184 | Barra de navegação (sidebar esquerda) | **Done** (W9-11) — modo compacto desktop, filtro local, blocos visuais; preferência `vc.navCompact` em localStorage; [spec](../product/specs/B-184-barra-navegacao-esquerda.md) |

### Wave 10 — Notificações, organização e acesso

| ID | Item | Notas |
|----|------|-------|
| B-095 | Web Push | **Done** (W10-1) — VAPID próprio, opt-in, payload mínimo (D-13) |
| B-096 | Enquetes | **Done** (W10-2) — mensagem + `messaging.polls`; voto/anônima/prazo; `/enquete` |
| B-097 | Preferências de notificação e DND | **Done** (W10-3) — nível global/canal; silenciar com expiração; DND fuso IANA; contato prioritário; ocultar prévia; `DigestEnabled` liga a agenda do B-122 |
| B-098 | Busca com filtros | **Done** (W10-4) — filtro só restringe; membership no servidor |
| B-099 | Paleta de comandos e atalhos | **Done** (W10-5) — Ctrl/Cmd+K paleta; atalhos documentados; `/ajuda` abre a folha |
| B-100 | Internacionalização | **Done** (W10-6) — pt-BR + en; catálogo incompleto reprova na CI (D-14) |
| B-101 | DM em grupo | **Done** (W10-7) — `ChannelType.GroupDm`; janela por `JoinedSeq`; flag `Directory:GroupDm:Enabled` off default |
| B-102 | Seguir thread | **Done** (W10-8) — auto-inscrição (autor/resposta/menção) na mesma transação; não lidas via `ConversationSequences - LastReadSeq`; `followAllThreads` por canal; compartilhar resposta no canal |
| B-103 | Acessibilidade WCAG 2.2 AA | **Done** (W10-9) — skip link, landmarks, foco em overlays, contraste AA, anunciador resumido; axe-core como gate na CI |
| B-040 | Guests por convite | **Done** (W10-10) — `directory.channel_invites`; ChannelMember sem workspace; flag `Directory:Invites:Enabled` off default |
| B-107 | Políticas de edição/apagar mensagem | **Done** (W10-11) — janela, papéis e override em `messaging.message_lifecycle_policies`; settings admin; menu respeita a política; body do soft-delete permanece na linha (snapshot de audit → B-169); ADR-025; [spec](../product/specs/B-107-politicas-edicao-mensagem.md) |
| B-108 | Extender webhooks outbound | **Done** (W10-12) — até 5 endpoints, eventos edit/delete/reação, filtro de canal, ping; ADR-026 |
| B-109 | Núcleo plugin — bot/token + envio msgs | **Done** (W10-13) — `Role.Bot` + token hash + send no `MessageWriter`; flag `Integrations:Bots:Enabled` off default; ADR-027 |
| B-110 | Instalar/gerir plugins na instância | **Done** (W10-14) — `integrations.plugins` + manifesto v1 + built-in Incoming Messages; flag de B-109; ADR-028 |
| B-186 | Membros do canal (lista + gestão) | **Done** (W10-15) — painel direito (B-171); roster paginado; add/remove em privado (criador ou `channel.manage`); enviar PV (B-021); fecha **BUG-020**; distinto de guest B-040 e GroupDm B-101; [spec](../product/specs/B-186-membros-do-canal.md) |
| B-188 | Busca versátil (relevância e matching) | **Done** (W10-16) — prefixo, acento, websearch, hits de canal/pessoa/anexo; fecha **BUG-023**; sem RAG (B-121) nem OpenSearch (B-060); [spec](../product/specs/B-188-busca-versatil.md) |

## P3 — Capacidades condicionais e itens promovidos

| ID | Item | Estado / destino |
|----|------|------------------|
| B-060 | OpenSearch | Conditional — somente gatilho ADR-016 medido |
| B-061 | Bus externo | Conditional — somente gatilho ADR-015 medido |
| B-062 | Helm/K8s | Conditional — somente gatilho ADR-017 medido |
| B-063 | Clientes mobile nativos | **Done** (W15) — flag `Mobile:Enabled` off; ADR-057; [spec](../product/specs/B-063-clientes-mobile.md) |
| B-170 | Performance e escalabilidade | **Done** (W16) — catálogo de hot paths, gatilhos ADR-015/016/017 confirmados, amostra de lab; ADR-058; [spec](../product/specs/B-170-performance-escalabilidade.md) |
| B-172 | Backup de chat (export/import, tarefas, destinos remotos) | **Done** — W16; pacote `vibechat.chat.backup.v1`, flag `Features:ChatBackup:Enabled` off; ADR-061; [spec](../product/specs/B-172-backup-chat-destinos.md) |
| B-144 | HA, rolling upgrade e drain | **Done** — W16; flag `Ha:Enabled` off; lease, readiness e fase expand; ADR-062; [spec](../product/specs/B-144-ha-rolling-upgrade.md) |
| B-064 | Canais confidenciais E2EE | **Done** — W16; flag `Messaging:E2ee:Enabled` off; ADR-064; [spec](../product/specs/B-064-canais-e2ee.md) |
| B-065 | Federação entre instâncias | **Done** — W16; flag `Integrations:Federation:Enabled` off; ADR-063; [spec](../product/specs/B-065-federacao.md) |
| B-066 | Plugins — capabilities avançadas | **Done** (W15) — capabilities `commands.slash` / `events.subscribe` / `ui.hooks`, built-in `slash-note`, callback HMAC, flag off; ADR-049 |
| B-111 | Interações governadas para plugins | **Done** (W15) — `messages.interact` / `history.read` / `attachments.send`, grant de janela, quota, revogação imediata; ADR-050 |

## Wave 19 — Organização e decomposição do código

Wave separada de refatoração estrutural (sem feature de produto). Reduz arquivos
monolíticos e clarifica responsabilidades por fronteira de módulo. Elegível após
Waves 7–10; **recomendada antes da Wave 11**.

| ID | Item | Notas |
|----|------|-------|
| B-178 | Decompor `Program.cs` da API | **Done** (W19-1) — 220 linhas; maps/helpers por fronteira; snapshot de 85 rotas; override humano W10; [evidência](../product/specs/B-178-decompor-api-program.md) |
| B-179 | Decompor `Infrastructure.cs` | **Done** (W19-2) — registradores DI/adapters por área; `Infrastructure.cs` só orquestra; deps W19-1 satisfeita |
| B-180 | Decompor `api.service.ts` | **Done** (W19-3) — fachada de 160 linhas; `tsc` + 323 testes + `ng build` verdes; [evidência](../product/specs/B-180-decompor-api-service-web.md) |
| B-181 | Decompor stores e hub do web | **Done** (W19-4) — `message.store` 316, `chat-hub` 363, `channel.store` 398, `thread.store` 341; `tsc` + 334 testes; [evidência](../product/specs/B-181-decompor-stores-web.md) |
| B-182 | Decompor `composer` e `message-bubble` | **Done** (W19-5) — shells de 351 e 297 linhas; subcomponentes de anexos, formatação, reply, áudio, link e reações; `tsc` + 339 testes + `ng build`; [evidência](../product/specs/B-182-decompor-componentes-chat.md) |
| B-183 | Arch test: limite de linhas por arquivo | **Done** (W19-6) — gate em `SourceLineLimitTests`; exclusões migrations/gerados; teto congelado para arquivos já acima de 400 |

## Waves 11–17 — Horizonte promovido (produto)

Os itens abaixo estão catalogados e ordenados no roadmap executável
[`horizonte-ambicioso.md`](horizonte-ambicioso.md). Eles não competem com Waves
7–10 porque a conclusão destas é um gate de sequência.

| Faixa | Tema | Estado |
|-------|------|--------|
| B-112…B-118, B-166, B-185 | Organização, onboarding, contatos, personalização visual, inbox e tópicos | Planned — W11 (B-117, B-118, B-153, B-154 e B-167 Done). B-118 Done: modo `Topics` |
| B-117 | Inbox unificada | **Done** (W11) — menções, DMs, threads, anúncios e salvos; snooze pessoal; cursor canônico; [spec](../product/specs/B-117-inbox-unificada.md) |
| B-153 | Importação assistida | **Done** (W11) — dry-run, staging, publish/rollback; [spec](../product/specs/B-153-migracao-importacao.md) |
| B-154 | Diagnóstico e support bundle | **Done** (W11) — preflight, probes sintéticos, bundle sanitizado e repair allowlisted; [spec](../product/specs/B-154-diagnostico-support-bundle.md) |
| B-167 | Perfil público do membro | **Done** (W11) — cargo, sobre, destaque e avatar no workspace; [spec](../product/specs/B-167-perfil-publico-membro.md) |
| B-119…B-124 | Conhecimento, decisões, RAG, tarefas e formulários | Planned — W12 (B-119 Done; B-120 Done; B-121 Done; B-122 Done: digest/catch-up sem cópia do body; B-123 Done: tarefas com origem, checklist e concorrência; B-124 Done: formulários e aprovações) |
| B-125 | Automation builder | **Done** (W13) — triggers, condições, ações allowlisted, identidade e flag off; [spec](../product/specs/B-125-automation-builder.md) |
| B-126 | Incident rooms e playbooks | **Done** (W13) — sala privada, transições, timeline por referência, postmortem e flag off; [spec](../product/specs/B-126-incident-rooms-playbooks.md) |
| B-127 | Conectores bidirecionais | **Done** (W13) — catálogo, dedupe, revoke, egress e flag off; [spec](../product/specs/B-127-conectores-bidirecionais.md) |
| B-164 | SSO corporativo OIDC/SAML | **Done** (W13) — brokering Keycloak, vínculo sem elevar papel, flag off; [spec](../product/specs/B-164-sso-oidc-saml.md) |
| B-131 | Malware, quarentena e política de download | **Done** (W13) — flag off, scan no worker, quarentena por tenant; [spec](../product/specs/B-131-malware-quarentena.md) |
| B-139 | Versionamento de eventos | **Done** (W13) — catálogo no repo, compatibilidade e flag off; [spec](../product/specs/B-139-eventos-versionados.md) |
| B-129 | Legal hold e eDiscovery | **Done** — W14; flag `Features:LegalHold:Enabled` off; ADR-042; [spec](../product/specs/B-129-legal-hold-ediscovery.md) |
| B-169 | Modo auditoria de conteúdo por tenant | **Done** — W14; `contentAuditEnabled` default true; ADR-043; [spec](../product/specs/B-169-modo-auditoria-conteudo-tenant.md) |
| B-130 | Classificação de dados e DLP | **Done** — W14; flag `Features:Dlp:Enabled` off; ADR-044; [spec](../product/specs/B-130-classificacao-dlp.md) |
| B-132 | Audit streaming/export para SIEM | **Done** — W14; flag `Features:Siem:Enabled` off; ADR-045; [spec](../product/specs/B-132-audit-siem.md) |
| B-133 | Policy packs por tipo de organização | **Done** — W14; flag `Features:PolicyPacks:Enabled` off; ADR-046; [spec](../product/specs/B-133-policy-packs.md) |
| B-134 | Administração delegada, escopos e quotas | **Done** — W14; flag `Features:DelegatedAdmin:Enabled` off; ADR-047; [spec](../product/specs/B-134-admin-delegada-quotas.md) |
| B-146 | Benchmarks, capacity model e SLOs | **Done** — W14; flag `Features:CapacitySlo:Enabled` off; ADR-048; [spec](../product/specs/B-146-capacity-slos.md) |
| B-135 | Developer portal, credenciais e documentação de API | **Done** — W15; flag `Integrations:DeveloperPortal:Enabled` off; [spec](../product/specs/B-135-developer-portal.md) |
| B-136 | SDK e contract-test kit | **Done** (W15) — flag `Integrations:PluginSdk:Enabled` off; ADR-051; [spec](../product/specs/B-136-sdk-contract-kit.md) |
| B-137 | Registry assinado e catálogos governados | **Done** (W15) — flag `Integrations:PluginRegistry:Enabled` off; ADR-053; [spec](../product/specs/B-137-registry-plugins.md) |
| B-138 | Framework de bridges | **Done** (W15) — flag `Integrations:Bridges:Enabled` off; ADR-054; [spec](../product/specs/B-138-framework-bridges.md) |
| B-140 | White-label e branding por tenant | **Done** (W15) — ADR-055; [spec](../product/specs/B-140-white-label.md) |
| B-141 | Cliente desktop empacotado | **Done** (W15) — flag `Desktop:Enabled` off; ADR-056; [spec](../product/specs/B-141-cliente-desktop.md) |
| B-063 | Clientes mobile nativos | **Done** (W15) — flag `Mobile:Enabled` off; ADR-057; [spec](../product/specs/B-063-clientes-mobile.md) |
| B-143 | Offline sync e fila local | **Done** — W16; flag `Features:OfflineWrite:Enabled` off; ADR-059; [spec](../product/specs/B-143-offline-sync.md) |
| B-145 | Lifecycle de objetos, quotas de storage e CDN opcional | **Done** — W16; flag `Features:StorageLifecycle:Enabled` off; ADR-060; [spec](../product/specs/B-145-lifecycle-storage.md) |
| B-064 | Canais confidenciais E2EE | **Done** — W16 (ADR-064) |
| B-147 | Huddles de áudio/vídeo | **Done** — W17; flag `Features:Live:Enabled` off; ADR-065; [spec](../product/specs/B-147-huddles-live.md) |
| B-148 | Screen share e gravação | **Done** — W17; flags off; consentimento antes do objeto; ADR-066; [spec](../product/specs/B-148-screen-share-gravacao.md) |
| B-149 | Transcrição e notas de reunião | **Done** — W17; flag `Features:MeetingAi:Enabled` off; ADR-067; [spec](../product/specs/B-149-notas-reuniao-ia.md) |
| B-152 | Canvas colaborativo | **Done** — W17; flag `Features:CanvasRealtime:Enabled` off; ADR-068; [spec](../product/specs/B-152-canvas-colaborativo.md) |
| B-155 | Catálogo e versionamento de bots com IA | **Done** — W18; flag `Features:AiBots:Enabled` off; versão imutável e rollback; [spec](../product/specs/B-155-catalogo-versionamento-bots-ia.md) |
| B-156 | Skills personalizadas e declarativas para bots | **Done** — W18; mesma flag off; manifesto `vibechat.bot.skill.v1`; [spec](../product/specs/B-156-skills-personalizadas-bots.md) |
| B-157 | Fontes de conhecimento para bots | **Done** — W18; flag `Features:BotKnowledge:Enabled` off; Qdrant opcional (ADR-019); [spec](../product/specs/B-157-fontes-conhecimento-qdrant.md) |
| B-158 | Servidores MCP e grants de tools | **Done** — W18; flag `Features:Mcp:Enabled` off; ADR-069; [spec](../product/specs/B-158-servidores-mcp-grants.md) |
| B-159 | Auditoria, custos e observabilidade de bots | **Done** — W18; flag `Features:BotAudit:Enabled` off; ADR-070; [spec](../product/specs/B-159-auditoria-observabilidade-bots.md) |
| B-160 | Guardrails, políticas e aprovação de ações de bots | **Done** — W18; flag `Features:BotGuardrails:Enabled` off; ADR-071; [spec](../product/specs/B-160-guardrails-politicas-bots.md) |
| B-161 | Runtime conversacional e orquestração de bots | **Done** — W18; flag `Features:BotRuntime:Enabled` off; ADR-072; [spec](../product/specs/B-161-runtime-conversacional-bots.md) |
| B-162 | Avaliação, canary/rollback e templates de bots | **Done** — W18; flag `Features:BotEval:Enabled` off; ADR-073; [spec](../product/specs/B-162-avaliacao-publicacao-templates-bots.md) |

Todos possuem decisão e spec. A elegibilidade concreta continua dependendo de
deps `Done`, ausência de PR concorrente e gates R0–R3 de
`docs/agents/autonomia.md`.

## Ordem de consumo sugerida

Sempre esvaziar **P0** antes de P1. Em P1, preferir: editar/delete → DMs → anexos → busca → threads → rate-limit → dashboards → backup → spaces → presence → reações → PWA. (B-020…B-031 já Done na Wave 4.)

Pós-MVP: **P1.5** (B-070…B-072 Done; safety lane: BUG-006 Done; BUG-002 Done em B-094 —
ver `docs/product/bug-findings.md`), Wave 6, B-048, B-045, B-046, B-047 e B-075 Done.

Ordem daqui para frente: **safety lane** (`BUG-*` Alta) antes de inventar ou
avançar feature de wave; depois **paridade de mensageria** na ordem das
waves — 8 (composição; W8-9 / B-087 Done), 9 (leitura; W9-0 / B-163 Done; W9-1 / B-088 Done; B-094 fecha
BUG-002 / não lidas persistentes; W9-11 / B-184 nav esquerda), 10 (notificações, organização, acesso e
núcleo de plugins: B-109 → B-108 → B-110; membros do canal B-186 / W10-15 Done; busca versátil B-188 / W10-16 Done, fecha BUG-023). Depois **Wave 19** (organização do
código — recomendada antes de W11) ou seguir W11–W17; a trilha avançada de
plugins continua em W15 com B-066 e B-111 Done → B-136 Done → B-137 Done. Dentro de cada wave, seguir a
ordem da tabela; itens sem dependência entre si podem ir em paralelo por trilhas
diferentes.

Depois disso, usar a sequência de validação do horizonte ambicioso: comunicação
organizada → conhecimento/ações → automação/governança (W13: B-164 e B-128
Done; B-131 Done; B-139 Done; B-129 Done; B-169 Done; B-130 Done; B-132 Done; B-133 Done; B-134 Done; B-146 Done; B-135 Done; B-066 Done; B-111 Done; B-136 Done; B-137 Done; B-138 Done; próximo B-140) → plataforma → apostas arquiteturais. Abrir no máximo uma aposta
arquitetural por vez.

## Itens explicitamente rejeitados na fase 1

- Microserviços por módulo
- Clonar UI Slack/Discord
- Kubernetes obrigatório
- Elasticsearch obrigatório
- IA ligada por default
