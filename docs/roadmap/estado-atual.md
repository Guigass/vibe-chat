# Estado Atual do VibeChat

Snapshot factual para orientação rápida. Não substitui o
[roadmap executável](roadmap.md), o [backlog](backlog.md) nem evidência de testes.

- **Data de corte:** 2026-12-28
- **Fase:** W18 em andamento — B-155, B-156, B-157, B-158, B-159, B-160, B-161 e B-162 Done (todos com flag off); a Wave 18 está concluída. W15 concluída. B-063 Done (clientes mobile, ADR-057). B-143 Done (sync offline, ADR-059). B-170 Done (performance e escalabilidade, ADR-058). B-141 Done (cliente desktop, ADR-056). B-140 Done (white-label governado, ADR-055). B-138 Done (framework de bridges, flag off). B-137 Done (registry assinado, flag off). B-136 Done (SDK e contract-test kit, flag off). B-111 Done (interações governadas de plugin, flag off). B-066 Done (plataforma de plugins, flag off). B-135 Done (portal do desenvolvedor, flag off). B-146 Done (benchmarks, capacity model e SLOs, flag off). B-134 Done (administração delegada e quotas, flag off). B-133 Done (policy packs, flag off). B-132 Done (export de audit para SIEM, flag off). B-130 Done (classificação de dados e DLP, flag off). B-169 Done (auditoria de conteúdo por tenant, default ligada). B-129 Done (legal hold e eDiscovery, flag off). B-139 permanece Done. B-131 permanece Done. B-128 permanece Done. B-164 permanece Done. B-127 permanece Done. B-126 permanece Done. Wave 19 permanece Done (W19-6 / B-183). Wave 10 permanece Done (W10-15 / B-186, W10-16 / B-188). B-065 Done (federação allowlisted, ADR-063).
- **Safety lane obrigatória:** OPS-INT-AUTO-MISS Resolved (CI do #234 em `d6e26f8`: a corrida de automação não commitava o run e a página de 20 do outbox escondia a mensagem); OPS-INT-AUTO-DUP Resolved (CI de `main` em `6a8aa0e`: corrida no insert de `automation.runs` estourava `23505` e o loop de automação contava ecos a mais); OPS-INT-B125 Resolved (CI de `main` pós-#199: retry de automação contava o eco depth-1 como segundo run live); OPS-E2E-B100 Resolved (Playwright `locale: pt-BR` + isolamento i18n E2E + foco paleta + select Settings); OPS-E2E-B099 Resolved (#154); OPS-E2E-B098 Resolved (#148); OPS-E2E-B097 Resolved (#145+#149); BUG-042 Done (Alta — cota do hub esgotada interrompe o tempo real até recarregar; web repete as entradas recusadas); BUG-050 Done (Alta — conflito na base de conhecimento não apaga mais o texto de quem escreveu); BUG-006 Done; BUG-002 Done (B-094 — cursor de leitura persistente); BUG-020 Done (B-186 / W10-15); BUG-021 Aberto (Média — convidado para DM em grupo não atualiza o front até F5); BUG-022 Aberto (Média — busca do header desalinhada na 1ª abertura e fecha ao selecionar opção); BUG-023 Done (Média, B-188 / W10-16 — busca versátil); BUG-024 Aberto (Média — comandos slash não acompanham o idioma da UI); BUG-025 Aberto (Baixa — TypeError no filtro da rail); BUG-026 Aberto (Baixa — painel de busca mantém resultado antigo ao trocar de conversa); BUG-027 Aberto (Média — Settings + My profile empilham painéis e o overlay não some); BUG-028 Aberto (Média — painel My profile corta o formulário); BUG-029 Aberto (Baixa — hífen no meio da palavra vira exclusão na busca); BUG-030 Aberto (Média — volume novo do Keycloak com id de client duplicado); BUG-031 Done (#245); BUG-032 Done (#245); BUG-038, BUG-039, BUG-041, BUG-043, BUG-044, BUG-046…BUG-049, BUG-051 e BUG-052 Abertos (Média), registrados em 2026-12-28; BUG-053 Done (Média — mesma chave de idempotência com outro conteúdo responde 409 no envio, no encaminhamento e na enquete); UX Alta do caminho principal: nenhuma; UX-001/#74, UX-002/#82, UX-003/#80 Done; UX-007 Done (B-165); UX-008 Done (B-173)
- **Próximo item elegível:** nenhum `Planned` nos roadmaps executáveis; W18 / B-162 está Done (avaliação, canary/rollback e templates de bots, flag `Features:BotEval:Enabled` off, ADR-073); B-161 está Done (runtime conversacional, flag `Features:BotRuntime:Enabled` off, ADR-072). Sem item novo, o Build entra em manutenção: `BUG-*` Média (sem `BUG-*` Alta aberto)
- **Override humano concluído:** W19-1 / B-178 — decomposição da API em maps por fronteira; `Program.cs` com 220 linhas; build e 241 testes verdes. A fila W10 permanece na ordem acima.
- **Escopo deste snapshot:** documentação e estrutura versionada do repositório

## Resumo executivo

O VibeChat já possui uma fatia vertical funcional e uma base self-hosted ampla:
autenticação OIDC/DevAuth, isolamento multi-tenant, channels, DMs, mensagens,
threads, anexos, reações, busca, presença, tempo real, administração, export,
webhooks, IA opcional, e-mail opcional, retenção e observabilidade. Waves 0–6,
W7-1, W7-3 e W7-6 estão marcadas como entregues. `SEC-RLS-RUNTIME` fechou via #72/#73
(roles separadas, FORCE+WITH CHECK, `RlsSession` SET LOCAL). UX-003 fechou via
#80 (sidebar colapsa em viewport ≤960px). B-104 / UX-002 fechou via #82
(`primeng` removido; spartan/ui no `/admin`). B-076 fechou via #84 (Dependabot
+ política em `dependencias.md`; bumps já abertos em #85…).

O trabalho aberto concentra-se em:

1. safety lane sem `BUG-*` Alta aberto (BUG-050 Done). Restam vinte `BUG-*` Média/Baixa, em timeline, paleta, anexos,
   contadores, API, painéis laterais e busca do header;
2. Wave 10 concluída (W10-1…W10-16 Done, inclusive B-186 e B-188);
3. consumir o roadmap autorizado W11–W18 (Wave 19 concluída: B-178…B-183).

## Runtime e fronteiras

| Área | Estado observado | Fonte principal |
|------|-----------------|-----------------|
| API | ASP.NET Core .NET 10; composition root em `apps/api` | `apps/api/Program.cs` |
| Worker | Outbox/jobs e purge de retenção | `apps/worker/Program.cs` |
| Web | Angular 22 standalone, Signals, CDK, PWA | `apps/web/package.json`, `apps/web/src/` |
| Dados | PostgreSQL 16 + migrations + RLS | `compose.yaml`, `src/VibeChat.Infrastructure/Persistence/` |
| Tempo real | SignalR + Redis backplane | módulo Realtime + infraestrutura |
| Arquivos | MinIO/S3-compatible | módulo Files + Compose |
| Identidade | Keycloak OIDC; DevAuth apenas em Development; SSO OIDC/SAML via brokering (B-164, flag off) | realm versionado + API |
| Deploy fase 1 | Docker Compose, profile `apps`; proxy/obs opcionais | `compose.yaml`, ADR-017 |

## Módulos existentes

| Assembly | Responsabilidade atual |
|----------|------------------------|
| Administration | Dashboard, settings sensíveis, export e consultas administrativas |
| AI | Portas e políticas para resumo/sugestão; provider opcional |
| Audit | Eventos de auditoria |
| BuildingBlocks | Contratos e tipos compartilhados de base |
| Conversations | Conversations, channels, threads e ordenação |
| Directory | Workspaces, spaces, memberships e papéis |
| Files | Metadados e políticas de anexos |
| Identity | Perfis e integração de identidade (ficha pública B-167 em `identity.member_profiles`) |
| Integrations | Webhooks outbound, bot/token e plugin local por manifesto |
| Messaging | Mensagens, reações, idempotência, sequência e outbox |
| Moderation | Fronteira reservada; sem domínio material observado no snapshot |
| Notifications | E-mail e configurações de notificação |
| Realtime | Hub, presence, typing e fan-out |
| Search | Busca PostgreSQL FTS |
| Tenancy | TenantContext e isolamento lógico |

## Capacidades entregues

| Capacidade | Referências |
|------------|-------------|
| Login OIDC, tenant context e memberships | W1, B-002/B-003 |
| Mensagem com `seq`, idempotência, outbox e gap-fill | W2, B-004…B-007, B-070 |
| Policies RLS e testes cross-tenant | W3, B-009, GAPs de RLS/hub; `SEC-RLS-RUNTIME` Done (#72/#73) — roles app/migrator, FORCE+WITH CHECK, SET LOCAL |
| Threads, DMs, edit/delete, anexos e reações | W4, B-021…B-025 |
| Presence, typing, busca FTS e PWA | W4, B-026/B-027/B-029 |
| Backup, proxy TLS, load smoke e runbooks | W5 |
| Papéis, e-mail, IA, export, webhooks e retenção | P2/W6, B-041…B-048 |
| Admin, auditoria de conversas e settings mascarados | W6, B-067…B-069 |
| Apps containerizados e E2E na CI | B-074/B-075 |

## Fila aberta e ordem recomendada

| Ordem | Item | Motivo |
|-------|------|--------|
| 1 | Safety lane `BUG-*` Alta | nenhum aberto (BUG-050 Done) |
| 2 | Manutenção | Wave 18 concluída (B-162 Done, flag off); sem linha `Planned` nos roadmaps executáveis |
| 3 | `BUG-*` Média | BUG-021, BUG-022, BUG-024, BUG-027, BUG-028, BUG-030, BUG-038, BUG-039, BUG-041, BUG-043, BUG-044, BUG-046…BUG-049, BUG-051 e BUG-052; dezessete dos vinte achados em aberto |

W7-5 / B-078 **Done** (limite de body 8000). W7-7 / B-105 **Done** (catálogo config).
W7-9 / B-165 **Done** (versão/cache do cliente web; fecha UX-007).
W7-10 / B-174 **Done** (filtro `RequirePermission` na API Minimal).
W7-11 / B-175 **Done** (matriz authZ + gaps admin/typing).
W7-12 / B-176 **Done** (fonte de verdade de roles — DB vs Keycloak).
W7-13 / B-177 **Done** (DevAuth fail-closed).
W7-14 / B-187 **Done** (instalação configurável no admin; catálogo permanece em
`configuracao-env.md`; D-04/ADR-020 intactos — infra no env).
W8-9 / B-087 **Done** (slash commands + discovery + topic).
W10-1 / B-095 **Done** (Web Push VAPID, opt-in, outbox/worker, kill switch off default).
W10-2 / B-096 **Done** (enquetes: mensagem + `polls`/`votes`, `/enquete`, worker de prazo).
W10-3 / B-097 **Done** (preferências/DND).
W10-4 / B-098 **Done** (busca com filtros, chips, paginação e ordenação).
W10-5 / B-099 **Done** (paleta Ctrl/Cmd+K, atalhos de canal/menção/lido e folha `?`).
W10-6 / B-100 **Done** (i18n `@angular/localize`; `pt-BR` + `en`; `locale` em GET/PUT `/me`).
W10-7 / B-101 **Done** (DM em grupo: `ChannelType.GroupDm`, janela `JoinedSeq`, kill switch off default).
W10-8 / B-102 **Done** (seguir thread: auto-follow autor/resposta/menção na mesma
transação de `MessageWriter.SendAsync`/criação de thread; `thread_subscriptions`
com não lidas derivadas de `ConversationSequences - LastReadSeq`; `followAllThreads`
por canal em `notifications.channel_preferences`; push de resposta em thread
seguida trata o seguidor como menção, respeitando DND/mute/read-cursor;
compartilhar resposta no canal via `IMessageWriter.ForwardAsync`).
W10-9 / B-103 **Done** (acessibilidade WCAG 2.2 AA: skip link, landmarks, foco
contido/restaurado em overlays, contraste AA nos dois temas, anunciador resumido
sem copiar o corpo da mensagem; axe-core como gate na CI nas telas de login,
shell, thread e admin).
W10-10 / B-040 **Done** (guest por convite: `directory.channel_invites`, token
hashed de uso único, `ChannelMember` sem workspace, flag
`Directory:Invites:Enabled` off default; ADR-024).
W10-11 / B-107 **Done** (política de edição/apagar por tenant: janela, papéis,
override; `message.edit.any` off até o admin ligar; ADR-025).
W10-12 / B-108 **Done** (webhooks: até 5 endpoints, eventos de edição/exclusão/reação,
filtro de canal, ping `WebhookTest`; ADR-026).
W10-13 / B-109 **Done** (bot `Role.Bot`, token `vc_int_` só como hash, send no
`MessageWriter`, escopo de canal, `allowDms`, flag `Integrations:Bots:Enabled`
off default; ADR-027).
W10-14 / B-110 **Done** (plugin local: manifesto v1, built-in Incoming Messages,
enable/disable/uninstall com revogação do token, teto de 20 por workspace;
ADR-028). Mesma flag de B-109.
W10-15 / B-186 **Done** (roster de canal no painel direito; add/remove/sair em
privado; PV via DM existente; fecha BUG-020).
W10-16 / B-188 **Done** (busca versátil: prefixo, acento, websearch e hits de
canal/pessoa/anexo no FTS; fecha BUG-023).

O horizonte pós-Wave 10 já foi promovido a roadmap executável W11–W19. Wave 19
(organização do código, B-178…B-183) está Done, inclusive o gate de linhas
B-183. O Build concluiu a Wave 14; B-146 está Done. B-135 (portal do desenvolvedor) está Done. B-066 (capabilities de plugin) está Done. B-111 (interações governadas) está Done. B-136 (SDK e contract-test kit) está Done. B-137 (registry assinado) está Done. B-170 está Done. B-143 está Done (ADR-059). B-145 está Done (ADR-060). B-172 está Done (ADR-061). B-144 está Done (ADR-062). B-065 está Done (ADR-063). B-064 está Done (ADR-064). B-147 está Done (ADR-065, flag `Features:Live:Enabled` off). B-148 está Done (ADR-066, share e gravação off). B-149 está Done (ADR-067, transcrição e notas off). A próxima linha `Planned` é W18 / B-162. B-161 está Done (runtime conversacional, flag off, ADR-072). B-160 está Done (guardrails de bots, flag off, ADR-071). B-159 está Done (auditoria de bots, flag off, ADR-070). B-158 está Done (servidores MCP, flag off, ADR-069). B-157 está Done (fontes de conhecimento, flag off). B-156 está Done (skills declarativas, manifesto `vibechat.bot.skill.v1`, mesma flag off). B-155 está Done (catálogo de bots, flag `Features:AiBots:Enabled` off). B-152 está Done (ADR-068, canvas colaborativo off por default).

## Baseline de planejamento

- 76 itens `Planned` entre W8–W19 (B-137/W15 Done — registry assinado; B-136/W15 Done — SDK e contract-test kit; B-111/W15 Done — interações governadas de plugin; B-134/W14 Done — administração delegada e quotas; B-129/W14 Done — legal hold e eDiscovery; B-139/W13 Done — schema de eventos públicos; B-131/W13 Done — malware e quarentena; B-127/W13 Done — conectores bidirecionais; B-126/W13 Done — incident rooms; B-125/W13 Done — automation builder; B-124/W12 Done — formulários e aprovações; B-123/W12 Done — tarefas derivadas de mensagens; B-121/W12 Done — RAG opt-in; B-110/W10-14 Done; B-103/W10-9 Done; B-188/W10-16 Done — busca versátil, fecha BUG-023; B-186/W10-15 Done; B-178…B-183
  catalogados em W19 — organização do código; B-104/W7-6 Done via #82;
  B-076/W7-3 Done via #84; B-165/W7-9 Done 2026-08-10; B-088/W9-1 Done;
  B-171/W9-9 Done via #129; B-173/W9-10 Done; B-177/W7-13 Done;
  B-184 catalogado em W9-11 — nav esquerda; B-095/W10-1 Done; B-096/W10-2 Done; B-099/W10-5 Done; B-167/B-185 catalogados em W11 —
  perfil e personalização visual; B-169 Done em W14 — gate auditoria↔E2EE, ADR-043;
  B-170 Done em W16 — performance/escalabilidade, ADR-058, gatilhos 015–017 confirmados;
  B-172 catalogado em W16 — backup de chat com tarefas e destinos remotos);
- specs em correspondência 1:1 com itens Planned;
- classes R0–R3 declaradas nas specs;
- nenhuma decisão D-* aberta;
- pacotes R3, release/support, catálogo de contratos/flags, manuais e métricas
  documentados no programa DOC-009…DOC-015;
- identidade, sync, projeções, lifecycle, anexos e SignalR HA formalizados em
  DOC-016…DOC-021;
- enforcement automático de DOC-006 ainda exige implementação na fase de código;
- B-153/B-154 adicionam migração/importação e diagnóstico seguro à Wave 11;
- safety lane Alta sem `BUG-*` aberto; BUG-050 e BUG-042 Done; BUG-006 e BUG-002 Done;
- três ações R4 do GitHub permanecem em `operational-findings.md`.

## Gaps documentais e operacionais conhecidos

| Gap | Situação em 2026-07-27 | Tratamento |
|-----|-------------------------|------------|
| `.env.example` contém chaves não injetadas pelo `compose.yaml` | **Fechado** (B-105) — EMAIL__* no api; retenção no worker; aliases documentados | B-105 Done |
| `.env.example` mistura infra com detalhe de integração (SMTP/IA) | **Fechado** — B-187: integração no `/admin` + DB; pins/portas/infra no template | B-187 Done |
| CSP ausente no proxy/web | **Fechado** — `infra/nginx/security-headers.conf` (B-077) | B-077 Done |
| Limite de mensagem só no banco | Registrado no roadmap | B-078 |
| Dependências sem bot de atualização | **Fechado** (#84) — Dependabot ativo; triagem em `dependencias.md` | B-076 Done |
| Cliente web preso em cache/PWA stale pós-deploy | **Fechado** — UX-007 / B-165 | W7-9 Done |
| `Moderation` é fronteira vazia | Assembly existe sem domínio material | Manter explícito; preencher só com feature autorizada |

## Decisões e limites vigentes

- Apache-2.0 e marca VibeChat estão decididas.
- Fase 1 permanece Compose; não adicionar K8s, bus externo ou OpenSearch sem os
  gatilhos dos ADRs 015–017.
- IA externa é opt-in e não entra no hot path de envio.
- E2EE opt-in (após B-169 / `contentAuditEnabled=false`), registry governado,
  voz/vídeo e documento colaborativo estão autorizados apenas nas Waves 15–17,
  com defaults restritivos e gates R3.
- Plugins locais seguem B-109 → B-110 → B-066 → B-111 (Done) → B-136 (Done) → B-137 (Done) → B-138.
- Guests entram apenas pelo modelo restrito de D-07/B-040.
- Decisões técnicas reversíveis são autônomas; somente ações R4 externas param
  a etapa afetada.

## Como manter este snapshot

Atualizar ao fechar uma wave, mudar uma decisão D-*, aceitar/superseder um ADR
ou descobrir divergência material entre documentação e runtime. Toda afirmação
de entrega deve apontar para testes, código, migration, configuração ou artefato
operacional verificável.
