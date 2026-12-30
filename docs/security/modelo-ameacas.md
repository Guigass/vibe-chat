# Modelo de Ameaças — VibeChat

## Objetivo

Identificar ameaças relevantes ao chat corporativo self-hosted e controles mínimos. Não é um threat model STRIDE completo certificado — é a base para design e testes.

## Ativos críticos

| Ativo | Por quê |
|-------|---------|
| Conteúdo de mensagens | Confidencialidade / compliance |
| Anexos | Dados sensíveis, malware |
| Tokens OIDC / sessões | Impersonation |
| Memberships e papéis | Autorização |
| Outbox / eventos | Integridade de entrega |
| Credenciais infra (DB, Redis, MinIO, Keycloak) | Comprometimento total |
| Logs/traces | Podem vazar PII |

## Atores

- Colaborador legítimo (insider limitado)
- Admin de workspace / tenant admin
- Operador de infra (acesso elevado)
- Atacante externo (rede / internet)
- Tenant malicioso em instância multi-tenant
- Dependência/fornecedor de IA (quando habilitado)

## STRIDE (resumo)

| Categoria | Exemplos | Controles |
|-----------|----------|-----------|
| **Spoofing** | Roubo de token; JWT forjado; IdP broker mal configurado; linking por e-mail | OIDC Keycloak; validar issuer/aud/exp; HTTPS; rotação de chaves; app rejeita tokens do IdP externo; linking só com política explícita (B-164) |
| **Tampering** | Alterar messageId/seq; forjar tenant_id | Constraints DB; tenant só do contexto; assinatura não necessária se SoT é DB |
| **Repudiation** | Negar ação admin | Audit log; correlation ids |
| **Information Disclosure** | Cross-tenant read; IDOR channel; Member em `/admin/*`; wallpaper/accent de outro usuário | RLS + membership + `RequirePermission`; preferência visual só do caller (B-185); matriz [`authz-matriz.md`](authz-matriz.md); testes security |
| **Denial of Service** | Flood de mensagens/hubs | Rate-limit Redis; limites de payload; timeouts |
| **Elevation of Privilege** | Guest→admin; bypass membership; typing sem `message.send` | AuthZ centralizada; least privilege; reviews |

## Superfícies de ataque

1. **HTTP API** — IDOR, mass assignment, injection
2. **SignalR hub** — join em grupos sem authZ; message spoofing
3. **Uploads MinIO** — MIME spoofing, zip bombs, URLs pré-assinadas vazadas,
   imagem pequena em bytes e enorme em pixels, quadros ou texto comprimido. A
   miniatura confere formato e tamanho antes de decodificar, lê só o primeiro
   quadro e descarta os blocos de texto do PNG. Os decoders são nativos (C e C++),
   dentro do SkiaSharp e do PDFtoImage: uma falha neles atinge o worker e a API,
   que também gera miniaturas.
   Com `Files:MalwareScan:Enabled` (B-131 / ADR-040, off por default) o download
   espera `Clean`; EICAR, MIME divergente e ZIP hostil vão para quarentena do
   tenant. Release exige `file.quarantine.manage` e audit. Scanner ausente não
   marca `Clean`.
4. **Keycloak** — realm misconfig, clients públicos mal configurados;
   Identity Brokering OIDC/SAML (ACS/redirect, audience, certificado,
   account linking) — B-164
5. **Postgres** — conexão sem RLS context; app como owner/superuser/`BYPASSRLS`;
   policy sem `FORCE`/`WITH CHECK`
6. **Redis** — sem AUTH em rede exposta; flush
7. **AI provider** — exfiltração de contexto de prompts
8. **Supply chain** — deps npm/nuget, e as bibliotecas nativas dentro dos pacotes
   NuGet, que a auditoria não enxerga
   ([`dependencias.md`](../operations/dependencias.md))
9. **Admin settings / integrações** — leitura de secrets por membro; escrita de tokens via API (R-17)
10. **Auditoria de conversa** — leitura privilegiada de DMs/soft-deletes por quem não é membro do canal (R-18)
11. **Export de workspace** — download ZIP com conteúdo (incl. soft-delete) por quem não é `workspace.admin` ou cross-tenant
12. **Retenção / purge** — hard-delete prematuro ou cross-tenant via settings/job; bypass do kill switch de processo
13. **Importação** — archive hostil, mass assignment, autoria/papel falso e
    exaustão de storage
14. **Support bundle/repair** — exfiltração de secret/PII e ação administrativa
    destrutiva
15. **Link preview / egress HTTP** — SSRF via URL em mensagem (B-091 / ADR-021) ou via
    destino de integração (SEC-EGRESS-ADDRESS)
16. **Web Push** — prévia em tela bloqueada; chave VAPID vazada; push após sair do canal (B-095 / ADR-022)
17. **Group DM** — vazamento de histórico ao adicionar participante; peer de outro tenant/workspace; hub após sair (B-101 / ADR-023)
18. **Membros de canal privado** — add de usuário de outro workspace/tenant; membro removido continua lendo histórico ou no hub (B-186)
19. **Grupo de contatos** — departamento criado por membro; leitura de grupo pessoal alheio; tratar o grupo como ACL de canal/DM (B-166)
20. **Schema de eventos** — documento de check grande, payload de webhook em log,
    ou versão desconhecida seguindo para URL externa (B-139 / ADR-041).
    `Integrations:EventSchemas:Enabled` nasce off. Ligada, tipo/versão
    desconhecidos não fazem POST; o catálogo é sintético e só `workspace.admin`
    lê; o check para em 16 KiB e não grava o documento.

## Controles mínimos obrigatórios (fase 1)

- [x] TLS em trânsito (terminação no proxy ou HTTPS direto) — referência Compose profile `proxy` (W5-2)
- [x] Secrets de AI/SMTP só via env/secret store; API admin devolve máscara (`••••last4` / `configured`) — B-069
- [x] `TenantContext` + catálogo inicial RLS — W3-1/B-009
- [x] Role runtime separada + FORCE/WITH CHECK + teste com credencial real —
  `SEC-RLS-RUNTIME`
- [x] AuthZ nas entradas de hub/API existentes — W3-2; toda entrada nova reabre a obrigação de teste
- [x] Idempotency no envio — B-004
- [x] Limite de tamanho de body validado antes do banco — B-078 / W7-5
- [x] Rate limiting por usuário/IP nos caminhos de send/hub — B-028
- [x] Headers de segurança completos — CSP compartilhada em `infra/nginx/security-headers.conf`
  (proxy profile `proxy` + container web); lab inclui localhost Keycloak/MinIO; B-077 / W7-4 Done
- [x] Dependabot/Renovate ou equivalente — B-076 / W7-3
  (`.github/dependabot.yml` + [`dependencias.md`](../operations/dependencias.md))
- [x] Testes em `tests/security` para cross-tenant (API + hub T3 `JoinChannel`/`SendTyping`)

### R-17 — Secrets/webhooks expostos a membros

| Item | Controle |
|------|----------|
| Leitura | `GET /admin/settings` exige `workspace.admin`; membro/Auditor → 403 |
| Escrita | `PUT /admin/settings` mesma authZ; rejeita secrets no body (`SecretsNotWritable`) |
| Rotação | `POST /admin/settings/credentials/{openrouter\|smtp\|webhook}/rotate` — `workspace.admin`; body `{ value }`; resposta só máscara/versão |
| Re-encrypt | `POST /admin/settings/encryption/reencrypt` — regrava envelopes para `ActiveKeyVersion` |
| Resposta | Nunca retorna secret em claro; só máscara / `*Configured` / `keyVersion` / `rotatedAt` |
| SoT | Infra (Postgres, IdP, MinIO, keyring) em env; produto (kill switches, VAPID, OpenRouter, SMTP, webhook) no DB quando `RuntimeSettings:DatabaseOverridesEnabled` (B-187 / ADR-020); chave mestra só no env |
| Em repouso | AES-256-GCM + AAD tenant/workspace/kind; dual-read temporário do webhook plaintext legado |
| Audit | `settings.change`, `settings.credential.rotate`, `settings.encryption.reencrypt` — sem valor/ciphertext/nonce/tag |
| Webhooks | Delivery via outbox + HMAC depois do realtime (B-048 / B-108 / ADR-026). Eventos assináveis: `MessageCreated` (default), `MessageEdited`, `MessageDeleted`, `ReactionChanged`. Até 5 endpoints. Filtro de canal só aceita id do tenant. Ping `WebhookTest` não grava mensagem. URL `https` ou localhost de lab; sem redirect; timeout 5s. Falha HTTP não reprocessa o outbox da mensagem. Secret só máscara |
| Flag | Sem endpoint = sem fan-out. Eventos novos só se o admin assinar. Sem kill switch global (preserva B-048) |

### R-18 — Auditoria de conversa (break-glass de leitura)

| Item | Controle |
|------|----------|
| AuthZ | `GET /admin/conversations*` e `/admin/threads/*/messages` exigem `admin.dashboard` |
| Escopo | Só canais/threads do `tenant_id` do actor; cross-tenant → 403 |
| Membership | Bypass de `channel_members` **apenas** nesses endpoints admin |
| Membro | Sem `admin.dashboard` → 403 (não vê body soft-deleted nem DMs alheias) |
| Histórico normal | Continua redigindo body deletado + ACL de canal |
| Dashboard/health/version | `GET /admin/dashboard`, `/admin/health-summary`, `/admin/version` também exigem `admin.dashboard` (B-175); membership sozinha → 403 |

### Legal hold e eDiscovery (B-129 / ADR-042)

| Item | Controle |
|------|----------|
| AuthZ | `compliance.hold` e `compliance.discovery` não estão em `workspace.admin`. O admin só nomeia outra pessoa |
| Segregação | Quem pede o hold ou a remoção não aprova. Auto-nomeação → 409 `ComplianceSelfGrant` |
| Escopo | Purge só preserva o escopo do hold ativo e não expirado. Fora dele a retenção segue |
| Export | `vibechat.ediscovery.export.v1`, SHA-256 do manifesto, sem snapshot parcial acima de 200 itens |
| Audit | `compliance.custody_events` é append-only. Ação também vai para `audit.audit_events`, sem body |
| Cross-tenant | RLS FORCE em `compliance.*`. Outro tenant não lê hold nem export |
| Flag | `Features:LegalHold:Enabled` off → 404 `LegalHoldDisabled`. Hold já ativo continua no purge |

### Auditoria de conteúdo (B-169 / ADR-043)

| Item | Controle |
|------|----------|
| Setting | `contentAuditEnabled` por tenant, default `true` (sem linha). Só `workspace.admin` grava |
| Leitura privilegiada | Com `false`, B-067 e o export de workspace não devolvem body. O membro da conversa continua lendo a própria mensagem |
| Delete | Snapshot de body em `message.delete` só com a flag ligada no momento do soft-delete. Purge não apaga o evento |
| E2EE | `ConfidentialE2EE` → `ContentAuditBlocksE2ee` com a auditoria ligada. Com auditoria desligada e `Messaging:E2ee:Enabled=false`, `ConfidentialE2eeUnavailable`. Com a flag ligada, o body é envelope HPKE e não volta em busca, IA, push, backup nem legal hold (ADR-064) |
| Hold | Hold ativo bloqueia desligar a flag (409). A recusa é auditada, sem body |
| Cross-tenant | RLS FORCE em `audit.content_audit_settings` |

### Canais confidenciais (B-064 / ADR-064)

| Item | Controle |
|------|----------|
| Flag | `Messaging:E2ee:Enabled` off. Sem revisão criptográfica independente não liga em produção |
| Protocolo | HPKE base P-256 via `hpke-js` (RFC 9180). MLS fica de fora até existir biblioteca no toolchain |
| Servidor | Valida envelope e `kid`. Não decifra. Outbox, busca, push, IA, backup e legal hold não levam o texto claro |
| Membership | Chave não substitui membership. Dispositivo revogado sai dos epochs seguintes |
| Backup | Blob cifrado no cliente. Sem escrow |
| Cross-tenant | RLS FORCE em `messaging.e2ee_devices`, `e2ee_backups`, `e2ee_verifications` |

### Classificação e DLP (B-130 / ADR-044)

| Item | Controle |
|------|----------|
| AuthZ | `compliance.dlp` não está em `workspace.admin`. O admin só nomeia outra pessoa |
| Flag | `Features:Dlp:Enabled` off → 404 `DlpDisabled` e nenhum efeito é alterado |
| Simulação | Sem política, ou `simulation: true`, a decisão é medida e o efeito segue |
| Efeito | `block` e `quarantine` param encaminhamento, guest, export, webhook, IA e download antes do efeito externo |
| Detector | Regex local, timeout 100 ms, sem trecho na decisão. Falso positivo é por detector e assunto |
| E2EE | `ConfidentialE2EE` não é inspecionado (`NotInspectable`). Auditoria desligada também não lê body |
| Cross-tenant | RLS FORCE nas tabelas `compliance.dlp_*` e `compliance.data_labels` |

### Export de audit para SIEM (B-132 / ADR-045)

| Item | Controle |
|------|----------|
| AuthZ | `security.audit.export` não está em `workspace.admin`. O admin só nomeia outra pessoa |
| Flag | `Features:Siem:Enabled` off → 404 `SiemDisabled` e nenhum POST |
| Payload | Envelope `audit.event.recorded` v1. Body de mensagem não sai. Minimização é o default |
| Segredo | HMAC só no envelope AES-GCM. A API mostra o valor uma vez |
| Egress | HTTPS, sem redirect, DNS duas vezes, só endereço público, conferido de novo na conexão (SEC-EGRESS-ADDRESS) |
| Retry | Um `eventId` por destino. 4xx abre o circuito; 5xx abre na terceira falha |
| Backfill | No máximo 24 h e 100 eventos do tenant do destino |
| Cross-tenant | RLS FORCE em `compliance.siem_destinations` e `compliance.siem_deliveries`. O claim `siem` só lê destinos |

### Policy packs (B-133 / ADR-046)

| Item | Controle |
|------|----------|
| AuthZ | `compliance.policy` não está em `workspace.admin`. O admin só nomeia outra pessoa |
| Flag | `Features:PolicyPacks:Enabled` off → 404 `PolicyPackDisabled` e o convite ignora o pack |
| Baseline | Manifesto `policy-pack.v1` sem id de tenant e sem segredo. `certification` é false |
| Lock | Override mais fraco, inclusive desligar auditoria de conteúdo, → 409 `PolicyPackOverrideForbidden` |
| Import | `tenantId`, segredo ou código executável → 400 `PolicyPackImportRejected` e nada é gravado |
| Export | A resposta remove chave de segredo. A auditoria guarda before/after sem segredo |
| Efeito | IA, retenção, teto de upload, simulação de DLP e auditoria (só ligar) são escritos. Guest novo para com `guests.enabled=false` |
| Drift | Compara o documento com o valor vivo. Versão nova do catálogo não se aplica sozinha |
| Cross-tenant | RLS FORCE em `compliance.policy_assignments` |

### Capacidade e SLOs (B-146 / ADR-048)

| Item | Controle |
|------|----------|
| AuthZ | `workspace.admin` no workspace do ator. Member e Auditor não leem o catálogo |
| Flag | `Features:CapacitySlo:Enabled` off → 404 `CapacitySloDisabled`. O chat não consulta o modelo |
| SLA | `isSla: true` → 400 `CapacitySloSlaRejected`. O objetivo não vira promessa comercial |
| PII | E-mail, nome, body, token ou segredo no envelope → 400 `CapacitySloEnvelopeRejected`. Nada é gravado |
| Cross-tenant | O catálogo não carrega id de outro tenant. Workspace fora do ator → 403, sem o corpo |
| Carga | O workload `isolation` espera 403/404 no canal estrangeiro. Não usa tenant real de cliente |

### Performance (B-170 / ADR-058)

| Item | Controle |
|------|----------|
| Superfície | Sem endpoint e sem flag. O envio não consulta o catálogo |
| Carga | Tenant sintético. O JSON de lab não leva e-mail, corpo, token nem `isSla: true` |
| Isolamento | Amostra curta não autoriza desligar RLS, cache sem tenant nem segunda réplica sem `SKIP LOCKED` |
| Gatilho | ADR-015/016/017 só fecham com a janela de 15 minutos do ADR-048 |

### Sync offline (B-143 / ADR-059)

| Item | Controle |
|------|----------|
| Flag | `Features:OfflineWrite:Enabled` off, ou chave vazia/`CHANGE_ME`, → 404 `OfflineWriteDisabled`. O envio online não consulta a flag |
| AuthZ | `message.read`. Membership revalidada em cada sync. Canal abandonado não entra na janela |
| Cursor | HMAC por tenant, usuário e `deviceId`. Cursor de outro principal → `FullResyncRequired` só com dados do caller. Sem corpo de outro tenant |
| Tombstone | Delete não devolve `body`. Edição com `expectedVersion` velho → 409 `MessageVersionConflict` e não grava |
| Cliente | AES-GCM no IndexedDB, chave não exportável, partição por conta e tenant. Logout e `ScopeRevoked` apagam o banco local |
| Retry | Reação `intent=add` não desfaz no segundo envio. A mesma idempotency key não cria outra mensagem |

### Lifecycle de storage (B-145 / ADR-060)

| Item | Controle |
|------|----------|
| Flag | `Features:StorageLifecycle:Enabled` off → 404 `StorageLifecycleDisabled`. O upload não consulta o ledger |
| AuthZ | Limites, reconciliação, GC, arquivo e purge exigem `workspace.admin`. Member → 403 |
| Quota | `UPDATE` só quando `Used + Reserved + delta <= HardLimit`. Sem linha, o upload não bloqueia |
| Hold | Hold ativo no escopo impede purge e GC. Objeto referenciado não entra no GC |
| CDN | HMAC de tenant, id e expiração. A URL não contém a object key. Membership é revalidada. Token vencido → 410. Chave vazia/`CHANGE_ME` → 404 `StorageCdnDisabled` |
| Restore | Tombstone impede ressuscitar o objeto. O ledger não volta a contar esses bytes |
| Cross-tenant | RLS `FORCE` em `files.storage_ledgers`, `files.storage_objects`, `files.storage_tombstones` e `files.storage_jobs` |

### Backup de chat (B-172 / ADR-061)

| Item | Controle |
|------|----------|
| Flag | `Features:ChatBackup:Enabled` off → 404 `ChatBackupDisabled`. O envio de mensagem não consulta a flag. Drive exige `DriveEnabled` e um endpoint local; a instalação não chama Google |
| AuthZ | Destino, tarefa, export e import exigem `workspace.admin`. Member → 403 |
| Segredo | AES-GCM (ADR-020). A API devolve só máscara. Rotate não precisa de redeploy. Log e erro não levam a senha |
| Pacote | `vibechat.chat.backup.v1`. Checksum por entrada. Nome com `..` é recusado. Acima de 8 MiB → `ChatBackupTooLarge` |
| Auditoria de conteúdo | Com `contentAuditEnabled=false` o pacote sai sem corpo e sem bytes de anexo |
| Import | Dry-run não grava. Execute exige `confirm=true`. Id de mensagem de outro tenant → 403 `ChatBackupCrossTenant` e nada é gravado no workspace |
| Destino | Falha vira run `failed` auditado. Três falhas abrem o circuito por 60 s. O chat segue |
| Cross-tenant | RLS `FORCE` em `administration.chat_backup_destinations`, `chat_backup_jobs` e `chat_backup_runs`. O worker só lê a fila com `app.job_role=chatbackup` |

### HA e drain (B-144 / ADR-062)

| Item | Controle |
|------|----------|
| Flag | `Ha:Enabled` off → 404 `HaDisabled`. O envio não consulta a flag. Standard segue um worker, sem lock |
| AuthZ | Runtime exige `support.read`. Drain exige `support.repair`. Member → 403. Anônimo → 401 |
| Escopo | O drain vale só para o processo que atendeu. Não lê mensagem e não aceita tenant no body |
| Realtime | WebSocket quando a flag está ligada. Sem sticky. Principal ausente, drain ou teto de conexão recusa o hub. Reconnect chama `JoinChannel` e relê membership |
| Backpressure | Buffer limitado por nó. Efêmero é descartado. Durável vira `ResyncRequired` e não acumula fila |
| Lease | `pg_try_advisory_lock` na role de runtime. Não há tabela nova e não há `BYPASSRLS` |
| Resposta | Sem senha, sem body de mensagem, sem connection string |
| Rollback | Flag off. Fase `expand` (sem migration) aceita o binário anterior. Fase `contract` não mistura versões |

### Administração delegada (B-134 / ADR-047)

| Item | Controle |
|------|----------|
| AuthZ | Catálogo fixo. Owner concede, mas não vira compliance/security só por ser owner. Auto-atribuição → 403 `DelegationSelfGrant`. Acima do grantor → 403 `DelegationScopeExceeded` |
| Flag | `Features:DelegatedAdmin:Enabled` off → 404 `DelegatedAdminDisabled` e o chat não consulta quota |
| Space | O escopo `space` só administra o `spaceId` concedido |
| Break-glass | No máximo 4 horas. Alerta na abertura e ao expirar. A leitura revoga |
| Quota | `UPDATE` só quando `Used + delta <= HardLimit`. Sem linha, não bloqueia. Falha do contador não derruba o envio |
| Cross-tenant | RLS FORCE em `compliance.scoped_role_assignments`, `compliance.quotas`, `compliance.quota_counters` e `compliance.quota_alerts` |

### Export de workspace (B-046)

| Item | Controle |
|------|----------|
| AuthZ | `GET /admin/workspaces/{id}/export` exige `workspace.admin` (não só `admin.dashboard`) |
| Escopo | Workspace do `tenant_id` do actor + membership; cross-tenant → 403 |
| Conteúdo | Com `contentAuditEnabled=true`, soft-deleted bodies incluídos; com `false`, body redigido. Anexos só metadados (sem `storageKey`/bytes MinIO) |
| Audit | `workspace.export` em `audit.audit_events` |
| Membro/Auditor | 403 |

### Importação assistida (B-153 / ADR-030)

| Item | Controle |
|------|----------|
| Flag | `Features:Import:Enabled` off default; rotas → 404 `ImportDisabled` |
| AuthZ | `workspace.import` (mesmo conjunto de `workspace.admin`); Member/Auditor/Moderator → 403 |
| Tenant | `tenantId` do arquivo é ignorado; o job usa o tenant do workspace do ator |
| Papel | Fora de Member/Moderator/Auditor/Admin → 422 `ImportRoleForbidden`, sem gravar |
| Staging | `plan` não cria canal nem mensagem; `execute` só escreve `import.*` |
| Conteúdo | Autor externo sem membership; anexo hostil em quarentena, sem objeto MinIO |
| Fan-out | Publicação não emite `MessageCreated` (sem push, webhook ou fetch de URL do histórico) |
| Relatório | Contagens e códigos; sem body, e-mail, payload ou segredo |
| RLS | `import.jobs`, `import.id_map`, `import.historical_principals` com FORCE + WITH CHECK |
| Rollback | Pós-publicação exige `confirm`; só apaga o que este job criou |

### Diagnóstico e support bundle (B-154)

| Item | Controle |
|------|----------|
| Flag | `Features:SupportBundle:Enabled` off default; criar bundle → 404 `SupportBundleDisabled`. Preflight permanece |
| AuthZ | `support.read` para Admin/Auditor; `support.bundle` e `support.repair` só para admin de workspace. Member → 403 |
| Audience | `PlatformOwner` vê endpoint; admin de workspace recebe evidência mascarada |
| Conteúdo | Manifesto allowlisted. Scrub de body, e-mail, token, connection string e senha. Checksum `sha256` |
| TTL | 15 minutos e no máximo 3 downloads; depois 410 `SupportBundleExpired` |
| Probe | E-mail e push sintéticos, sem rede. Storage grava e apaga objeto `diagnostics/probe-*` |
| Repair | Allowlist `search.reindex` e `membership.reconcile`. `target` arbitrário → 400. Dry-run não escreve `search_vector` |
| Tenant | Tabelas `support.bundles` e `support.repair_jobs` com FORCE RLS. Bundle de outro tenant → 404 |
| Audit | `support.bundle.create`, `support.probe`, `support.repair*` sem body nem secret |

### Templates de workspace (B-115)

| Item | Controle |
|------|----------|
| AuthZ | validate/preview/apply/import/export/onboarding exigem `workspace.admin` |
| Tenant | O manifesto não traz `TenantId`; o recurso criado usa o tenant do contexto |
| Conteúdo | Allowlist declarativa (spaces, canais, tópico, política de mensagem). Campo extra, membro, secret ou schema desconhecido → 400 |
| Dry-run | Preview e `dryRun` não gravam. Conflito no apply → 409 e rollback da transação |
| Export | Sem membros, e-mails, tokens ou tenant. DM/GroupDm ficam de fora |
| Audit | `space.create` / `channel.create` por recurso, mais `template.apply` / `template.import` / `template.export` |
| RLS | `directory.workspace_templates`, `workspace_onboarding`, `template_applications` com FORCE |

### Retenção / purge (B-047)

| Item | Controle |
|------|----------|
| AuthZ | `retention.*` via `GET/PUT /admin/settings` exige `workspace.admin` (membro/Auditor → 403) |
| Kill switch | Processo `MessageRetention:Enabled` off default (SoT DB de instância com overrides — B-187); sem ele o worker não hard-deleta |
| Escopo | Purge só mensagens do tenant da política; `TenantContext` no job |
| Cascata | Remove reactions. O arquivo sai do MinIO se nenhuma outra linha o usa, e a linha perde o `MessageId`; se outra usa, só a linha é removida. A linha solta passa a `Failed`, para o arquivo não voltar a abrir como rascunho do canal (BUG-054) |
| Audit | `message.purge` em `audit.audit_events` |

### B-114 / ADR-029 — Histórico de edição e movimentação

| Item | Controle |
|------|----------|
| Flag | `Messaging:History:Enabled` off default; history/move → 404 `HistoryDisabled` |
| Versão | Body anterior em `messaging.message_versions` com RLS FORCE; o vivo fica na mensagem |
| Leitura | `message.history.read`; política `historyEnabled=false` → 403 `HistoryHidden`; admin break-glass auditado, sem body no audit |
| Move | `message.move` + membership nos dois canais do mesmo workspace; outro tenant não resolve o destino |
| Tombstone | Corpo `<system:moved>` sem id de destino. Quem não é membro não recebe id, seq nem body do destino |
| Conteúdo na origem | Movida ou apagada, a mensagem não entrega arquivo, miniatura, prévia de link, cartão de plugin nem versões na origem, também pelo id; não encaminha, não transcreve, não entra em formulário, não se edita e não se fixa (BUG-054). A regra está em `Message.ContentGone` e `ChannelContent`. As versões seguem a mensagem até o canal onde ela está |
| Residual | URL pré-assinada entregue antes de mover ou apagar vale até o prazo dela (`Files:PresignDownloadTtlSeconds`, 5 minutos). Quem já baixou o arquivo fica com ele, e o que push, webhook, plugin e ponte já receberam não volta |
| Encaminhar | A chave de idempotência vale só para quem encaminha: o banco guarda o SHA-256 do usuário com a chave. Repetir o pedido devolve só as cópias que a pessoa ainda abre. A recusa do DLP só vai para quem lê a origem (BUG-054) |
| Seq | Origem conserva o seq; destino recebe identidade e seq novos |
| Export / purge | Versões entram no ZIP; soft-delete as preserva; purge de retenção remove versões e moves |
| Hold | Hold ativo (B-129) suspende o purge do escopo; versão e move da mensagem preservada permanecem |

### B-107 / ADR-025 — Política de edição e exclusão

| Item | Controle |
|------|----------|
| AuthZ | Avaliação no servidor (permissão + papel + janela). UI só esconde a ação |
| Escrita | `PUT /admin/settings` exige `workspace.admin`; membro/Auditor → 403 |
| Leitura | `GET /channels/{id}/messaging-policy` é não secreta e exige `message.read` no canal; outro tenant → 403 |
| Override de edição | `message.edit.any` só com `allowModeratorOverride` default **false** |
| Override de exclusão | `message.delete.any` com default **true** (preserva moderação atual) |
| Janela | `0` e valores fora de 1…525600 rejeitados (`InvalidMessagingPolicy`) |
| Soft-delete | Body, versões e arquivos permanecem no banco (ADR-018) e só saem por auditoria, export, e-discovery e backup; no canal, valem as linhas “Conteúdo na origem” e “Residual” de B-114. O snapshot em `message.delete` é B-169 / ADR-043, só com `contentAuditEnabled=true` |
| Rollback | Sem linha na tabela = default atual; sem kill switch que ignore a checagem |

### B-117 — Inbox unificada

| Item | Controle |
|------|----------|
| Leitura | A inbox não grava read state. Marcar lido/não lido escreve o cursor do canal ou da assinatura da thread |
| Snooze | Linha pessoal em `messaging.inbox_snoozes`, unique por usuário e `itemKey`. Outro usuário não a vê. Janela máxima de 30 dias |
| ACL | Cada item revalida membership. Canal revogado omite a linha, o nome e a prévia |
| Isolamento | FORCE RLS em `inbox_snoozes`. Workspace de outro tenant → 403 |
| Prévia | Corpo truncado só quando o caller ainda pode ler a origem |

### B-112 — Anúncios e confirmação de leitura

| Item | Controle |
|------|----------|
| Publicação | Canal `Announcement`: `message.send` não basta; exige `announcement.publish`. Membro/Auditor/Guest/Bot → 403 |
| Leitura | Mesma ACL do canal. Relatório de confirmações exige `announcement.publish` ou `workspace.admin` |
| Isolamento | `messaging.announcements` e `messaging.announcement_acknowledgements` com FORCE RLS. Outro tenant ou outro canal não entra na lista |
| Idempotência | Unique `(TenantId, MessageId, UserId)` — confirmação repetida não duplica a contagem |
| Prova | Confirmação não é assinatura legal; o texto da UI deixa isso explícito |
| Fan-out | Relatório e inbox paginam (máx. 50). Contagem é agregada |

### B-091 / ADR-021 — Link preview / SSRF

| Item | Controle |
|------|----------|
| Egress | Só `http`/`https`; só endereço público, conferido após DNS, em cada redirect e na conexão (SEC-EGRESS-ADDRESS) |
| Redirect | Máx. 3; `AllowAutoRedirect=false` + revalidação; `ConnectCallback` só a IPs públicos |
| Limites | Timeout `LinkPreview:TimeoutMs` (default 8s); HTML ≤ 1,5 MB / imagem ≤ 512 KB; sem cookies/creds |
| Isolamento | Cache por `TenantId`+`UrlHash`; imagem no MinIO do tenant; kill switch processo + admin |
| AuthZ remoção | Autor ou `workspace.admin`; alheio → 403 |
| Hot path | Fetch só no worker via outbox `MessageCreated` |

### SEC-EGRESS-ADDRESS — Destino escolhido por pessoa ou tenant

Vale para prévia de link, conectores, export SIEM, servidores MCP, fontes de bot por
URL e callback de plugin.

| Item | Controle |
|------|----------|
| Regra | Uma só, `EgressAddress.IsPublic` em `modules/BuildingBlocks`, pelos registros de uso especial da IANA. IPv4: recusa as faixas sem alcance público, multicast e `168.63.129.16`, o serviço interno da Azure. IPv6: aceita só `2000::/3`, menos Teredo, 6to4, documentação e as outras atribuições de protocolo. A URL base do OpenRouter usa a mesma regra para endereço literal |
| IPv4 dentro de IPv6 | Mapeado (`::ffff:0:0/96`) e NAT64 (`64:ff9b::/96`) valem pelo IPv4 que carregam |
| Antes do pedido | O nome é resolvido. Um endereço não público recusa o destino; a prévia segue só com os públicos, se houver |
| Na conexão | `EgressHttpHandler` confere o endereço que o socket vai usar. Um nome que muda de resposta entre a conferência e a conexão não conecta |
| Certificado do destino | O emissor que falta na cadeia não é baixado, nem a lista de revogação: os dois endereços vêm escritos no certificado, e o .NET os pediria por fora desta conferência. Site que não envia o certificado intermediário não abre |
| Cookies | Nenhum é guardado: o mesmo cliente HTTP atende todos os tenants |
| Exceção: lab de plugin | `localhost`, `127.0.0.1` e `::1`, só no callback de plugin |
| Exceção: proxy do operador | Com um proxy HTTP em `HTTPS_PROXY`, a conexão até o proxy pode ser privada, e é ele que resolve o nome do destino. A conferência antes do pedido continua. A prévia não tem essa exceção: só usa proxy em endereço público, e aí também é ele que resolve o nome |
| Residual | Prefixo NAT64 próprio da rede, fora de `64:ff9b::/96`, não é reconhecido. Proxy SOCKS em endereço privado é recusado. Endereço público que só o servidor alcança, como o dele mesmo ou um IPv6 global da rede interna, é aceito: isso é do firewall de saída. O cartão gerado antes desta regra continua na mensagem até alguém o remover, e o mesmo link publicado de novo em até 7 dias o repete |

### B-095 / ADR-022 — Web Push / VAPID

| Item | Controle |
|------|----------|
| Kill switch | `Push:Enabled` off default (SoT DB de instância com overrides — B-187); sem chaves VAPID o sender é no-op |
| Secrets | Privada em envelope no DB; API devolve só a pública; nunca logar `auth`/`p256dh`/privada |
| Destinatários | Membership **no envio**; DM ou menção direta; autor excluído |
| Cursor | `read_cursors.lastReadSeq >= sequence` suprime (já lido noutro dispositivo) |
| Payload | Remetente + canal + prévia truncada; clique abre `/app?channel=&message=&seq=` |
| Revogação | 410/404 remove a assinatura; DELETE só do actor; sair do canal não recebe |
| Hot path | Worker via outbox `MessageCreated`; falha não reprocessa outbox |
| Opt-in | Permissão só após ação do usuário (primeiro envio); “agora não” persiste |

### B-101 / ADR-023 — Group DM

| Item | Controle |
|------|----------|
| Kill switch | `Directory:GroupDm:Enabled` off default; create/add/leave/rename → 404 se off |
| Membership | Só participante ativo (`LeftAt == null`); não-membro → 403 no history e no `JoinChannel` |
| Histórico | `seq > JoinedSeq`; quem entra depois não lê o que veio antes |
| Saída | `LeftAt`/`LeftSeq`; evict do grupo SignalR; history/hub 403 dali em diante |
| Peers | Mesmo workspace/tenant; peer de outro tenant → 403 |
| Limite | 3–`MaxParticipants` (default 9); 10 → 400 `GroupDmTooManyParticipants` |
| Get-or-create | `ParticipantSetKey` ordenado + índice único; add em DM 1:1 cria **outra** conversa |
| Rollback | Flag off no mesmo binário; migration só em lab |

### B-186 — Membros do canal

| Item | Controle |
|------|----------|
| Superfície | Só canal `Private`; público/DM/GroupDm → 400 `ChannelMembershipNotPrivate` |
| Quem gere | Criador ainda membro ou `channel.manage` (admin/owner). Member comum → 403 |
| Alvo | `workspace_members` do mesmo workspace; outro tenant/workspace → 403 |
| Último gestor | Não sai nem é removido (`409 LastChannelManager`) enquanto for o único criador ou holder de `channel.manage` |
| Saída | `LeftAt`; history e `JoinChannel` 403; evict do grupo SignalR |
| Quem entra | `JoinedSeq = 0` (vê o histórico). Reentrada limpa `LeftAt` na mesma linha |
| Audit | `channel.member.add` / `channel.member.remove` / `channel.member.leave` |

### B-040 / ADR-024 — Guests por convite

| Item | Controle |
|------|----------|
| Kill switch | `Directory:Invites:Enabled` off default; create/list/revoke/accept → 404 se off |
| Membership | Só `ChannelMember`; **nunca** `WorkspaceMember`. Workspace endpoints → 403 |
| Token | SHA-256; valor cru uma vez; gasto/expirado/revogado/ausente → 410 idêntico. Aceite seta `app.invite_token_hash` (SET LOCAL) só para revelar a linha do hash; escrita continua exigindo `TenantId` |
| E-mail | Opcional; mismatch → mesmo 410 (não revela o canal) |
| Revogação | `LeftAt` + evict SignalR + `AccessRevoked` |
| Escala | Guest sem `workspace.read`, busca, DM, admin, convite, criar canal |
| Rollback | Flag off no mesmo binário; migration só em lab |

### B-109 / ADR-027 — Token de integração

| Item | Controle |
|------|----------|
| Kill switch | `Integrations:Bots:Enabled` off default; admin e send → 404 `IntegrationDisabled` |
| Segredo | SHA-256; valor cru só em create/rotate; GET não devolve; bearer `vc_int_` não passa pelo parser JWT |
| Lookup | `app.integration_token_hash` (SET LOCAL) revela só a linha do hash; WITH CHECK continua no tenant |
| Escopo | Lista explícita de canais; fora do escopo, DM sem `allowDms` ou canal de outro tenant → 403 |
| Revogação | `RevokedAt` → 401 na hora. `Enabled=false` → 403 com token ainda válido |
| Escrita | Reusa `SendMessage` (idempotência prefixada por bot, `seq`, outbox). Sem leitura de histórico |
| Rate-limit | Chave Redis própria por bot, mesmo teto de send do tenant |
| Rollback | Flag off no mesmo binário. `Down` remove só as tabelas do bot; mensagens ficam |

### B-135 — Portal do desenvolvedor

| Item | Controle |
|------|----------|
| Flag | `Integrations:DeveloperPortal:Enabled` off → 404 `DeveloperPortalDisabled`. O send de mensagem não passa pelo portal |
| AuthZ | `integration.read` lista catálogo, OpenAPI, kit, credenciais e usage. `integration.manage` cria, rotaciona, revoga, explora e inspeciona. Member → 403 sem corpo do catálogo |
| Segredo | SHA-256 no bot token. Valor cru só no create/rotate. Replay da idempotência e GET não devolvem `vc_int_`. `Cache-Control: no-store`. Sem token na URL |
| Revogação | `RevokedAt` na mesma transação. O próximo send autenticado com o token é 401 |
| Explorador | Decisão pelo escopo de canal / `allowDms`. Fora do escopo → 403 `ExplorerScopeDenied`. Não grava mensagem nem chama URL |
| Webhook | Inspector devolve exemplo do catálogo com `delivered: false`. Não há cliente HTTP |
| Usage | Auditoria `developer.*` sem token. Outro workspace/tenant não aparece na lista |
| Rollback | Flag off no mesmo binário. Não há migration; as credenciais continuam nas tabelas do bot |

### B-136 / ADR-051 — SDK e contract-test kit

| Item | Controle |
|------|----------|
| Flag | `Integrations:PluginSdk:Enabled` off → 404 `PluginSdkDisabled`. Chat e send não passam pelo SDK |
| AuthZ | `integration.read` nas quatro rotas. Member e workspace sem membership → 403, sem catálogo |
| Assinatura | HMAC `sha256=` igual ao webhook. Janela de 5 minutos. Replay só com os delivery ids enviados pelo caller |
| Segredo | `sandbox-not-a-secret` não é credencial e não volta no catálogo. `vc_int_` / `vc_cb_` / `Bearer` saem do texto de log |
| Sandbox | Não grava mensagem e não chama URL. `tenantId` no body é ignorado. Auditoria sem corpo |
| Pacotes | Apache-2.0 no repositório. Sem publicação em feed |
| Rollback | Flag off no mesmo binário. Sem migration |

### B-110 / ADR-028 — Plugin local

| Item | Controle |
|------|----------|
| Kill switch | Mesma flag `Integrations:Bots:Enabled`; admin de plugin e send → 404 se off |
| Código | Manifesto é JSON. Campo extra, schema errado ou capability fora de `messages.send` → 400. Nenhum DLL/JS é carregado |
| Identidade | 1:1 com bot de B-109. O instalador não empresta o próprio papel |
| Segredo | Token só na install/rotação. GET não devolve. Uninstall revoga na mesma transação |
| Isolamento | RLS FORCE em `integrations.plugins`. Id de outro workspace → 404. Member → 403 |
| Disable | `enabled=false` bloqueia send novo (403) e preserva histórico |
| Capacidade | Máximo 20 plugins por workspace |
| Rollback | Flag off no mesmo binário. `Down` remove só `integrations.plugins`; bots e mensagens ficam |

### B-066 / ADR-049 — Capabilities de plugin

| Item | Controle |
|------|----------|
| Kill switch | `Features:Plugins:Enabled` default false. Off não apaga `messages.send`. Capability extra, slash e callback → 404 `PluginPlatformDisabled` |
| Código | Manifesto continua JSON. `entry`, script e hook desconhecido não instalam. Nenhum JS/DLL entra no processo ou no browser |
| Loja | Não existe rota de marketplace, registry ou download. Built-ins saem do binário |
| Slash | Namespace `plugin/comando`. Sem capability ou canal fora do escopo → 403. Idempotência por chave |
| Callback | HTTPS + HMAC. Segredo só no create, envelope AES-GCM. SSRF bloqueia redirect e endereço não público, também na conexão (SEC-EGRESS-ADDRESS). Evento filtrado por tenant, capability e escopo |
| Ganchos | Allowlist `message.badge.bot` e `message.menu` |
| Rollback | Flag off no mesmo binário. `Down` remove colunas de callback; bots e mensagens ficam |

### B-111 / ADR-050 — Interações governadas

| Item | Controle |
|------|----------|
| Kill switch | Mesma flag de B-066. Off bloqueia interact, history e attachment; `messages.send` segue |
| Código | Botão é dado no cartão. `entry`/script continua 400. Nomes `.js`/`.dll`/`.exe`/`.html` e content-type de script são recusados antes do objeto |
| Histórico | Grant de canal + janela, separado do escopo do bot. Sem grant ou canal alheio → 404 idêntico. Revogação é imediata |
| Ação | Membership do ator + capability + canal no escopo. Idempotência por chave. Callback HMAC com o mesmo SSRF de B-066 |
| Anexo | Tipo, tamanho, quota de storage, tenant e scan do pipeline existente. `attachmentIds` sem capability → 403 |
| Quota | Teto diário por plugin e capability. Estouro → 429 |
| Isolamento | RLS FORCE nas quatro tabelas novas. Member não concede grant |
| Rollback | Flag off. `Down` remove grant, oferta, recibo, quota e `LastUsedAt`. Mensagens e anexos ficam |

## Ameaças priorizadas para a fatia vertical

1. Leitura/escrita cross-tenant
2. Join SignalR em canal (`JoinChannel`) sem membership / grupo sem namespace de tenant
3. Replay/duplicação abusiva sem rate-limit
4. Token leak no frontend (storage inseguro / logs)
5. Exposição de AI/SMTP secrets a membros (R-17 / B-069)
6. Abuso de auditoria de conversa fora do tenant / por membro (R-18 / B-067)
7. Abuso de export ZIP fora do tenant / por não-admin (B-046)
8. Purge hard-delete sem authZ / kill switch / isolamento de tenant (B-047)
9. SSRF via link preview (B-091 / ADR-021)
10. Prévia de push em tela bloqueada / VAPID vazada / push pós-saída (B-095 / ADR-022)
11. Vazamento de histórico de Group DM / peer cross-tenant / hub após sair (B-101 / ADR-023)
12. Add cross-workspace ou leitura/hub após sair de canal privado (B-186)
13. Guest escalando para o workspace / enumeração de convite (B-040 / ADR-024)

### B-167 — Perfil público do membro

| Item | Controle |
|------|----------|
| AuthZ | Leitura exige membership no workspace. Escrita só em `/me/profile` e `/me/profile/avatar`. Outro workspace, guest ou quem não está no diretório → 403. Alvo fora do workspace → 404 |
| Dados | Cargo, sobre, destaque e avatar em `identity.member_profiles` com FORCE RLS. `DisplayName` permanece na identidade global |
| Avatar | Allowlist PNG/JPEG/WEBP/GIF, 2 MiB, magic bytes, object key `{tenant}/profiles/{user}/`. Leitura só se a key pertence ao par tenant+usuário |
| Audit | `profile.update` e `profile.avatar` sem o texto nem o binário |
| PII | Conteúdo controlado pelo usuário. Não segue para provedor de IA nesta fatia |

### B-116 — Status personalizado

| Item | Controle |
|------|----------|
| AuthZ | Leitura no workspace exige membership + `message.read`. Escrita só do próprio. Outro workspace/tenant → 403 |
| Conteúdo | Texto e emoji são PII controlada pelo usuário. Máx. 80 / 16. Sem inferência de produtividade |
| Agenda | Flag `Features:AvailabilityCalendar:Enabled` default false. Resposta não traz eventos nem janela de DND |
| Notificação | DND de B-097 continua suprimindo push. Status “disponível” não fura o DND |
| Abuso | `POST .../status/report` audita sem o texto. `DELETE` admin audita `user_status.clear` sem o texto |
| Realtime | `UserStatusChanged` só no grupo do tenant, sem dado de agenda |

### B-113 — Agendamento e lembretes

- Claim cross-tenant só com `app.job_role = schedule` (FORCE RLS). API de usuário não seta esse GUC.
- Disparo revalida membership e `message.send`. Sem acesso, não cria mensagem e a notificação ao autor não inclui canal nem corpo.
- Lembrete e evento `scheduled_message.due` vão ao grupo SignalR do usuário, não ao grupo do canal.
- Web Push do lembrete/falha respeita preferência, DND e ocultar prévia.
- Retry do worker reusa a idempotency key do envio; cancelamento compete com o claim na linha `Pending`.

### B-118 / ADR-031 — Canais por tópicos

- O tópico herda a ACL do canal pai. Listar, ler, seguir e postar exigem o mesmo acesso que o canal. Canal privado sem membership → 403, sem título, tags ou preview.
- RLS `FORCE` em `conversations.channel_topics` e `messaging.topic_subscriptions`. Tenant vem da sessão. Tópico de outro tenant não aparece (404), mesmo com o id.
- Mover o tópico troca a ACL para o canal de destino. Quem saiu do canal de origem deixa de ler as mensagens, que continuam na conversa do tópico.
- `conversation.topic.manage` é distinta de `message.send`. Tópico fechado recusa post de quem só tem create/send.
- Busca resolve o canal pelo tópico (como pela thread) e reaplica a ACL do canal. Flag `Conversations:Topics:Enabled` off por default; desligada, não há gravação.
- Audit e outbox levam ids e estado, sem título.

## O que está fora (por ora)

- E2EE client-side (mensagens são legíveis ao servidor por design self-host)
- Formal verification
- Bug bounty

## Superfícies do horizonte (ainda não implementadas)

As superfícies abaixo não descrevem o runtime atual. São controles obrigatórios
dos itens `Planned` W11–W17 antes de merge, conforme a classe R3.

| Superfície | Ameaça dominante | Controle mínimo decidido |
|------------|------------------|----------------------|
| RAG/embeddings | Conteúdo revogado continuar recuperável; ACL desatualizada | B-121 entregue — ver seção abaixo |
| Digest/catch-up | Resumo com body ou fonte revogada | B-122 entregue — ver seção abaixo |
| Workflows | Loop, replay, privilégio transitivo e ação sem owner | Idempotência, depth/rate limits, identidade e capability por ação |
| Conectores/bridges | SSRF, secret leak, impersonation e cópia fora do tenant | D-21; egress policy, scopes, HMAC/OAuth, consentimento e audit |
| Registry de plugins | Supply-chain — ver seção B-137 abaixo | ADR-053 entregue |
| Legal hold/DLP | Preservação indevida, abuso de busca e conflito com exclusão | D-23; authZ separada, cadeia de custódia e parecer legal |
| Offline/mobile | Token e conteúdo persistidos no dispositivo; revogação tardia | B-141 cobre o desktop e B-063 o mobile (sem token no servidor, logout remoto, push sem body); sync offline segue em B-143 |
| Federação | Perda de soberania, retenção e controle de identidade | B-065 / ADR-063 entregue; flag off, allowlist, HMAC, consentimento e revogação |
| Bridge | Cópia silenciosa, loop, impersonation e SSRF | B-138 / ADR-054 entregue; flag off, pin, consentimento, bot escopado |
| Live media | Gravação ou transcrição sem consentimento, abuso e exaustão de SFU/TURN | B-147 / ADR-065, B-148 / ADR-066 e B-149 / ADR-067 entregues. Flags de share, gravação e `Features:MeetingAi:Enabled` off. A gravação e a transcrição ficam em consentimento até todos aceitarem; recusa não grava e não envia áudio. O objeto fica no bucket privado. A nota não entra no RAG. Falha da nota não apaga a gravação. Legal hold impede o purge. |
| E2EE | Recuperação de conta, moderação e compliance incompatíveis | D-26; modelo formal antes de qualquer implementação persistente |
| Canvas colaborativo | AuthZ por bloco, conflito, histórico e export incompletos | D-17; modelo de permissão e retenção antes de CRDT/OT |
| Migração/import | Archive hostil, duplicação, papel falso e cross-tenant | B-153; staging, dry-run, adapters versionados, quarentena local e quotas |
| Backup de chat / destinos | Credencial de destino vazada; exfiltração; import hostil; confusão com dump de infra | B-172 entregue — ver seção abaixo |

## Registry de plugins (B-137 / ADR-053)

- Flag `Integrations:PluginRegistry:Enabled` off por default. Desligada, as rotas de registry respondem 404 e o install local continua.
- Assinatura RSA-PSS/SHA-256 e checksum são conferidos antes de persistir. Pacote adulterado não ativa plugin.
- Não há fetch. `http`/`https` responde `RegistryEgressBlocked`. O mirror é `mirror://`, `official://` ou `private://`.
- Capability nova exige confirmação. Sem grant explícito nada é instalado. Revogação desliga plugin e bot e quarentena a versão.
- RLS FORCE em `integrations.plugin_registry_installs` e `plugin_registry_quarantine`. Outro tenant não lê a linha. Member → 403.
- Auditoria não leva manifesto, assinatura crua nem token. Rollback da flag não apaga mensagens. O `Down` remove só as duas tabelas novas.

## Federação (B-065 / ADR-063)

Superfície implementada, R3. A ameaça principal é copiar canal para outra
instância sem allowlist, aceitar evento sem assinatura ou apagar a cópia local
prometendo retenção remota. O controle é: flag off por default; domínio só se
estiver em `AllowedDomains`; a API não abre conexão; tráfego só com trust
`active`; a identidade remota é um bot no canal ligado e o mapping não vira
usuário local; assinatura inválida não grava mensagem; o mesmo `eventId` não
duplica; revogar desliga o bot; delete remoto permanece não garantido; DLP
`federation` omite o corpo; RLS FORCE nas quatro tabelas; member recebe 403;
outro tenant não lê a linha. A auditoria não leva corpo nem token.

## Bridges (B-138 / ADR-054)

Superfície implementada, R3. A ameaça principal é copiar conteúdo para fora sem
consentimento, personificar um usuário local ou abrir SSRF no destino. O
controle é: flag off por default; host só se estiver em `PinnedHosts`; `http`/
`https` não abre conexão; tráfego só depois de `acknowledgeCopy`; a identidade
da ponte é um bot de um canal; o mapping remoto é opaco e não vira usuário
local; loop pelo `InstanceId` ou pelo id já emitido não grava mensagem; o
mesmo `eventId` não duplica; delete remoto permanece não garantido e a recusa
é auditada; DLP `federation` omite o corpo; RLS FORCE nas três tabelas; member
recebe 403; outro tenant não lê a linha. A auditoria não leva corpo nem token.

## Busca semântica (B-121)

Superfície implementada, R3. A ameaça principal é um embedding ou trecho sobreviver à exclusão, à revogação de membership ou atravessar tenant. O controle é: `SemanticSearch:Enabled` off por default e opt-in por workspace; RLS `FORCE` em `search.semantic_chunks`, `search.semantic_settings` e `search.semantic_usage`; a query filtra `tenant_id` + `workspace_id` e revalida a ACL atual da mensagem ou da página antes de citar; o hash do chunk tem de existir no texto atual; delete/purge limpa o texto da projeção; desligar o workspace apaga a projeção; a resposta só repete trechos citados; audit de uso não grava a pergunta; Qdrant (profile `ai`) guarda vetor e ids, nunca o texto, e a falha dele cai na projeção Postgres sem tocar o FTS. Conteúdo de canal privado ou DM só volta para membro atual.

## Digests e catch-up (B-122)

Superfície implementada, R3. A ameaça principal é o resumo virar cópia do body
(e-mail, push, audit ou provider de IA) ou uma fonte revogada continuar
aparecendo. O controle é: flag off por default; RLS `FORCE` nas três tabelas;
snapshot só de ids; leitura revalida membership e omite mensagem apagada;
entrega externa só com contagens; IA só com B-121 ligado e prompt de contagens;
falha da IA não apaga a lista; `app.job_role=digest` só reivindica a agenda;
outro usuário recebe 404 e outro tenant 403. O cursor de leitura não anda.

## Base de conhecimento (B-120)

Superfície implementada, R3. A ameaça principal é página ou versão sobreviver fora da ACL, HTML no Markdown virar XSS, ou uma referência revogada continuar mostrando título. O controle é: flag off por default; RLS `FORCE` em `knowledge.collections`, `knowledge.pages` e `knowledge.page_versions`; busca e export filtram a coleção na leitura; canal privado exige membership atual; body rejeita tag HTML e schemes `javascript:`/`data:`/`vbscript:`; referência inacessível volta `redacted` sem label; outbox sem título nem body; conflito de versão não grava.

O texto ainda não salvo fica no `localStorage`, sem cifra e só nesse navegador, inclusive a cópia do que a coedição ainda não entregou. A chave leva a pessoa e a página: outra conta no mesmo navegador não o vê, e "Sair" o apaga, mesmo quando o token não traz o tenant. Se outra conta entra em outra aba, o painel fecha na antiga assim que ela percebe a troca. Resíduo aceito: quem abre o armazenamento do navegador lê o rascunho de quem não saiu.

## Catálogo de bots com IA (B-155)

Superfície implementada, R2. A ameaça principal é a chave do provedor entrar na definição, o bot herdar `workspace.admin`, ou o rollback reescrever uma versão já publicada. O controle é: flag off por default; RLS `FORCE` em `ai.bot_definitions`, `ai.bot_versions`, `ai.bot_channel_scopes` e `ai.model_bindings`; `ai.bot.manage` só no papel de workspace admin; `Role.Bot` não recebe essa permissão; propriedade de segredo responde 400 e não é persistida; outbox e audit levam o hash do prompt, não o texto; rollback só muda o ponteiro da versão ativa.

## Guardrails de bots (B-160)

Superfície implementada, R3. Ameaças: instrução escondida em fonte, argumento ou
resultado; escrita no ERP sem intenção do usuário; aprovação repetida, trocada
(TOCTOU) ou sobrevivendo a revoke; loop de custo; aprovador agindo fora do
escopo; falsa sensação de segurança. Controles: flag off; deny por default;
avaliador que falha fechado; escrita exige flag própria e aprovação de uso único
presa ao hash dos argumentos, alvo, schema e versão; permissão e acesso ao canal
revalidados na execução; limites com reason code; kill switch; RLS `FORCE` nas
três tabelas; audit sem corpo nem argumento. Resíduo aceito: a detecção de
injection é heurística, e queda do processo entre a chamada remota e o commit
deixa a aprovação utilizável de novo. ADR-071.

## Auditoria de bots (B-159)

Superfície implementada, R3. A ameaça principal é o audit virar cópia do
prompt, o SIEM levar o transcript ou um tenant ler o run de outro. O controle
é: flag `Features:BotAudit:Enabled` off; transcript em flag e tabela separadas;
RLS `FORCE` nas sete tabelas `ai.bot_runs`, `bot_run_steps`, `bot_tool_calls`,
`bot_approvals`, `bot_policy_decisions`, `bot_run_transcripts` e
`bot_run_reports`; `ai.audit.read` não sai de `ai.bot.manage`; redação de
segredo antes de gravar e falha fechada se o canário permanecer; outbox e
export sem corpo; purge não apaga o metadata; hold ativo preserva o
transcript. Outro tenant não recebe o id. ADR-070.

## Servidores MCP (B-158)

Superfície implementada, R3. A ameaça principal é o modelo virar confused
deputy, um workspace lançar `stdio`, ou o token do ERP vazar na resposta, no
audit ou num resultado de tool. O controle é: flag `Features:Mcp:Enabled` off;
RLS `FORCE` em `integrations.mcp_servers`, `mcp_auth_references`, `mcp_tools`,
`mcp_tool_versions` e `bot_mcp_grants`; `integration.mcp.manage` registra e
`ai.bot.manage` só concede tool já aprovada; transporte diferente de
Streamable HTTP responde `StdioRejected` e não há subprocesso; allowlist, DNS
em duas leituras, endereço conferido de novo na conexão (SEC-EGRESS-ADDRESS) e
bloqueio de redirect; audience e resource iguais ao endpoint; segredo só no
envelope ADR-020; schema novo fica bloqueado; chamada exige a interseção do
grant; alto impacto e comunicação externa ficam 403 até B-160; resultado grande
ou com instrução injetada volta 422 sem o texto. Outro tenant recebe 404 sem o
token. ADR-069.

## Fontes de conhecimento para bots (B-157)

Superfície implementada, R3. A ameaça principal é um vetor sobreviver à
revogação, uma URL alcançar a rede interna ou um chunk de outro tenant voltar
na pergunta. O controle é: flag `Features:BotKnowledge:Enabled` off; RLS
`FORCE` nas cinco tabelas `ai.knowledge_*` e `ai.bot_knowledge_grants`;
`ai.knowledge.manage` só no admin do workspace; allowlist, DNS em duas
leituras e só endereço público, em cada redirect e na conexão
(SEC-EGRESS-ADDRESS); scan B-131 antes de gravar arquivo ou URL; E2EE recusado; o Qdrant
não leva o texto e a leitura revalida o grant no Postgres; delete zera o
trecho e devolve checksum. Outro tenant recebe 404 sem o texto. ADR-019.

## Skills de bots (B-156)

Superfície implementada, R2. A ameaça principal é uma skill esconder código, segredo ou capability, ou um rascunho alterar bots já publicados. O controle é: a mesma flag off de B-155; RLS `FORCE` em `ai.skill_definitions` e `ai.skill_versions`; `ai.skill.manage` só no papel de workspace admin; manifesto estrito `vibechat.bot.skill.v1`; código, segredo, link e instrução que remove guardrail respondem 400 e não são gravados; grant desconhecido falha fechado; a composição coloca a policy da plataforma antes da skill; outbox e audit levam o hash, não o texto; rollback e depreciação não apagam a versão imutável. Outro tenant recebe 404 sem o texto.

## Canvas colaborativo (B-152)

Superfície implementada, R3. A ameaça principal é update de quem perdeu a página, snapshot cliente que apaga edição alheia, ou HTML no texto colaborativo. O controle é: flag off por default; RLS `FORCE` em `knowledge.canvas_documents`, `canvas_updates` e `canvas_snapshots`; o servidor aplica o CRDT e recusa o texto inseguro antes de gravar; snapshot e restore saem do estado do servidor; epoch novo rejeita update antigo; membership é revalidada em toda rota; outbox sem título nem body; hold ativo no workspace impede apagar updates e snapshots. ADR-068.

## Automation builder (B-125)

Superfície implementada, R3. A ameaça principal é confused deputy (a automação agir com mais poder que o publicador), loop sem limite ou segredo no log do run. O controle é: flag off por default; RLS `FORCE` em `automation.definitions`, `versions`, `runs` e `steps`; definição allowlisted `automation.definition.v1`; capability revalidada na execução contra o papel atual de quem publicou; identidade técnica `Role.Bot` com escopo de canal; profundidade máxima 3 auditada em `automation.loop_stopped`; conector só para webhook HTTPS já cadastrado; token de webhook só como hash; run log sem body e com redação de `vc_auto_`/`vc_int_`. Member recebe 403. Outro tenant recebe 403. ADR-035.

## SSO corporativo (B-164)

Superfície implementada, R3. A ameaça principal é o token do IdP externo ser
aceito pela API, o e-mail vincular um admin, ou o mesmo par `(issuer, subject)`
mudar de usuário e copiar membership de outro tenant. O controle é: flag
`Identity:Sso:Enabled` off por default; a API só aceita `iss` igual ao
Authority do Keycloak; `identity.external_identities` guarda o par sem
`tenant_id` e sem papel; e-mail não escolhe perfil que não seja `pending:`;
rebind responde 409 `IdentityLinkConflict` e não altera `workspace_members`;
claims de papel do broker não são lidas; a lista de IdPs não devolve segredo;
falha do diretório não derruba o login. SLO externo é best-effort.
Deprovisionamento de sessão está em B-128 / ADR-039. ADR-038.

## SCIM 2.0 (B-128)

Superfície implementada, R3. A ameaça principal é um token de tenant enumerar
outro tenant, o mapeamento elevar a `PlatformOwner`/`Admin`, o e-mail adotar
um admin, ou o segredo voltar na listagem. O controle é: flag
`Identity:Scim:Enabled` off por default; RLS `FORCE` nas tabelas `identity.scim_*`
e `identity.access_revocations`; o bearer só existe como hash e a leitura antes
do tenant usa `app.scim_token_hash`; `externalId` é único por tenant; e-mail não
escolhe perfil que não seja `pending:`; papéis mapeáveis são Member, Moderator,
Auditor e Guest; conflito de papel não rebaixa; desativar remove membership e
grava revogação local sem apagar mensagem; adapter Keycloak off não bloqueia o
comando. Member recebe 403. Outro tenant recebe lista vazia / 404. ADR-039.

## Conectores bidirecionais (B-127)

Superfície implementada, R3. A ameaça principal é SSRF (URL privada ou metadata),
exfiltração do token, evento repetido duplicando efeito, ou falha do fornecedor
travando a outbox de mensagens. O controle é: flag off por default; RLS `FORCE`
em `connectors.installations`, `effects`, `deliveries` e `checkpoints`; inbound
resolve o tenant pela chave opaca e pela assinatura, nunca pelo JSON; escopos
mínimos vêm do catálogo; segredo só no envelope AES-GCM e a resposta só tem
máscara; egress exige HTTPS, allowlist do provedor e duas resoluções só com
endereço público, conferido de novo na conexão (SEC-EGRESS-ADDRESS); revogação
limpa o envelope e não chama a rede; falha externa grava `deliveries` e não a
outbox geral. Member recebe 403. Outro tenant recebe 403. ADR-037.

## Incident rooms (B-126)

Superfície implementada, R3. A ameaça principal é a sala vazar título ou severidade para quem não responde, o papel de responder virar admin do workspace, ou a timeline copiar o body. O controle é: flag off por default; RLS `FORCE` em `incident.rooms`, `responders`, `steps` e `timeline`; canal privado; 404 `IncidentNotFound` sem título nem severidade para quem não está em `responders`; `incident.manage` e `incident.export` só em Owner/Admin e não alteram o papel do membro; evidência fora do canal da sala devolve `EvidenceNotFound` sem body; postmortem cita ids e não a nota; automação ausente falha o passo e não o chat. Outro tenant recebe 403. ADR-036.

## Formulários e aprovações (B-124)

Superfície implementada, R3. A ameaça principal é mass assignment de campo oculto, aprovar como outro actor, ou a resposta sobreviver à retenção e ao tenant. O controle é: flag off por default; RLS `FORCE` em `messaging.forms`, `form_versions`, `form_submissions` e `form_decisions`; schema allowlisted `form.schema.v1`; campo oculto ou desconhecido devolve 400 e não grava; `actorUserId` alheio devolve `ActorNotAllowed`; revisor fora da versão recebe 403; outro tenant recebe 403; outbox e audit sem respostas; retenção zera o JSON e mantém a decisão; o resultado automático não copia respostas. ADR-034.

## Tarefas derivadas de mensagens (B-123)

Superfície implementada, R2. A ameaça principal é copiar o body, manter um ex-membro atribuído ou perder uma atualização concorrente. O controle é: só campos curados + hash de excerpt; leitura revalida o canal; `restricted` fica no criador e nos assignees; saída do canal privado desatribui; RLS `FORCE` em `messaging.tasks`, `messaging.task_assignees` e `messaging.task_checklist_items`; `Version` recusa escrita obsoleta; outbox sem título nem body; `task.overdue` uma vez via `app.job_role=tasks`.

## Decisões e action items (B-119)

Superfície implementada, R2. A ameaça principal é uma segunda cópia do body sobreviver a delete/purge ou a ACL revogada. O controle é: persistir só campos curados + hash de excerpt; revalidar leitura do canal em toda lista; visibilidade `restricted` limitada a criador e owner; RLS `FORCE` em `messaging.commitments` e `messaging.commitment_changes`; eventos de outbox sem título nem body.

## Cliente desktop (B-141 / ADR-056)

Superfície implementada, R3, flag off. A ameaça principal é token em arquivo
ou log, deep link aberto e update adulterado. O controle é: nenhuma coluna de
token; body com `access_token` / `Bearer` responde `DesktopTokenRejected`;
scheme `vibechat://v1` só para host da lista; manifesto RSA-PSS rejeitado
quando a assinatura ou o host divergem; feed ausente deixa o update off sem
fetch; RLS `FORCE` em `identity.desktop_devices`; logout remoto pede wipe do
secure storage. Certificado e chave privada não entram no repositório.

## Cliente mobile (B-063 / ADR-057)

Superfície implementada, R3, flag off. A ameaça principal é token ou conteúdo
no aparelho, share enviado ao tenant errado e push com o body da mensagem. O
controle é: nenhuma coluna de token; body com `access_token`, `fcmToken`,
`tenantId` ou `text` responde `MobileTokenRejected`; scheme `vibechat://v1` e
share só para host da lista; share exige `confirm: true` e não cria mensagem;
preview de push aceita só `message`/`mention` + `conversationId`; sem FCM/APNs
no servidor; RLS `FORCE` em `identity.mobile_devices`; logout remoto pede wipe
do secure storage. Conta de loja não entra no repositório; sem ela o artefato
é sideload.

## White-label (B-140)

Superfície implementada, R2. A ameaça principal é phishing entre tenants (brand
de outro host), CSS/JS no logo ou cor ilegível. O controle é: host só no mapa
do operador; query `tenantId` ignorada; RLS `FORCE` em
`directory.brand_settings`; escrita só com `admin.brand`; PNG/JPEG com magic
byte e scan; contraste ≥ 3:1 nas duas superfícies; `productName` fixo
`VibeChat`. ADR-055.

Ver também: [`multi-tenant.md`](multi-tenant.md) e
[`ciclo-vida-dados.md`](ciclo-vida-dados.md),
[`horizonte-ambicioso.md`](../roadmap/horizonte-ambicioso.md).

## Runtime conversacional de bots (B-161)

Superfície implementada, R3. Ameaças: resposta duplicada ou efeito de tool repetido
numa queda; autoridade que sobrevive à saída do canal, ao desligamento do bot ou
à revogação de grant; bot lendo o canal por ter sido mencionado; loop bot↔bot e
custo descontrolado; run de outro usuário ou tenant lido ou cancelado; prompt
injection por fonte, contexto ou resultado de tool; falha de provedor derrubando o
chat; proteção ligada só na API, longe do Worker que responde; pergunta ou trecho de
fonte guardado além do necessário. Controles: flag off; run durável com RLS `FORCE`;
criação só grava e o Worker executa; versão congelada; autoridade, política, fontes e
tools relidas a cada passo e antes de publicar; tentativa e lease gravados antes do
trabalho; mensagem final com id e chave fixos; tool só por `CallAsync` (grant, schema,
política, aprovação por escrita e por pergunta, idempotência por passo); escrita sem
confirmação encerra e não se repete, e depois que uma escrita sai ninguém é convidado
a perguntar de novo; contexto limitado ao que quem perguntou vê, até a pergunta e sem nomes;
texto de fora entra delimitado, e menção escrita pelo modelo vira texto; DLP e policy
pack em tudo que entra e sai, com guardrails ligados ou não; profundidade,
concorrência e gasto diário com código estável; leitura do run só do autor ou de
`ai.audit.read`; citação sem o texto da fonte e run apagado depois de
`RetentionDays`; teste de arquitetura que exige no Worker toda chave que a API
recebe. Resíduo aceito: a detecção de injection segue heurística (B-160); o provedor
de IA recebe a pergunta e o contexto escolhido, pela flag e pela política do
workspace; uma escrita pode terminar sem confirmação e pedir conferência humana.
ADR-072.

## Avaliação, canary e templates de bots (B-162)

Superfície implementada, R2. Ameaças: versão publicada sem prova de recusa, grounding ou
isolamento; métrica enganada (caso fácil, suite emagrecida entre a avaliação e a
publicação, caso de segurança que não espera nada da resposta); aprovar um modelo testando
outro; avaliação usada para ler dado do workspace, executar tool ou gastar sem teto; dado
real em dataset de teste que sobrevive à sua validade ou excede a classe do bot; aprovação
de tool de alto impacto "porque passou"; canary que serve versão não avaliada, deixa uma
pessoa alternar entre versões, derruba uma versão mais nova ou religa um bot desligado;
rollback que apaga trilha; template que chega ativo, com credencial ou ligado a provedor;
resposta ou prompt expostos em scorecard, lista ou feedback; suite, run ou rollout de outro
tenant. Controles: flag off e 404; permissão `ai.bot.manage`; quatro tabelas com RLS
`FORCE`; gate que exige avaliação aprovada do **mesmo** `CandidateHash` e da mesma suite,
com validade; casos bloqueantes por construção nas categorias de segurança; avaliação sem
tool e sem leitura do workspace, com o modelo, a política e o DLP do próprio bot, sem gasto
por padrão e, quando pago, dentro do orçamento diário e da cota; evidência guarda só hash da
resposta e pode ser conferida; caso com dado real expira e o Worker o apaga, com a flag
ligada ou não, lendo entre tenants só com `app.job_role = 'boteval'`; canary por pessoa
estável (`SHA-256`), um por bot, só de versão avaliada, encerrado por qualquer publicação ou
desligamento; mudanças de um bot uma por vez; versões e audit preservados; template só cria
rascunho. Resíduo aceito: a avaliação mede propriedades de texto num dataset pequeno e não
prova segurança total; com o mock ela prova só o caminho; o detector de recusa é por
marcadores; `shouldHalt` é um aviso, a decisão é humana. ADR-073.
