# Architecture Decision Records

Índice canônico das decisões arquiteturais do VibeChat. Todos os ADRs atuais
estão `Accepted`; emendas e substituições parciais são registradas dentro do ADR
original.

| ADR | Decisão | Status |
|-----|---------|--------|
| [001](ADR-001-monolito-modular.md) | Monólito modular | Accepted |
| [002](ADR-002-angular.md) | Angular 22 + CDK + UI própria | Accepted; adoção PrimeNG superseded |
| [003](ADR-003-aspnet-core.md) | ASP.NET Core / .NET 10 | Accepted |
| [004](ADR-004-signalr.md) | SignalR para realtime | Accepted |
| [005](ADR-005-postgresql.md) | PostgreSQL como source of truth | Accepted |
| [006](ADR-006-redis.md) | Redis para estado efêmero/backplane | Accepted |
| [007](ADR-007-keycloak.md) | Keycloak OIDC | Accepted |
| [008](ADR-008-minio-s3.md) | MinIO/S3-compatible | Accepted |
| [009](ADR-009-multi-tenancy-rls.md) | Shared schema + RLS | Accepted |
| [010](ADR-010-outbox.md) | Transactional outbox | Accepted |
| [011](ADR-011-busca-postgresql.md) | Busca inicial no PostgreSQL | Accepted |
| [012](ADR-012-integracao-ia.md) | IA opcional atrás de portas | Accepted |
| [013](ADR-013-observabilidade.md) | OpenTelemetry e stack OSS | Accepted |
| [014](ADR-014-estrategia-testes.md) | Estratégia de testes | Accepted |
| [015](ADR-015-quando-justificar-bus-mensagens.md) | Gatilhos para bus externo | Accepted |
| [016](ADR-016-quando-justificar-opensearch.md) | Gatilhos para OpenSearch | Accepted |
| [017](ADR-017-quando-justificar-kubernetes.md) | Gatilhos para Kubernetes | Accepted |
| [018](ADR-018-retencao-mensagens.md) | Retenção e exclusão | Accepted |
| [019](ADR-019-qdrant-para-vetores-de-conhecimento.md) | Qdrant para vetores de conhecimento e bots | Accepted; B-121 e B-157 implementados, flag off |
| [020](ADR-020-runtime-settings-credenciais-criptografadas.md) | Settings runtime e credenciais criptografadas | Accepted |
| [021](ADR-021-link-preview-ssrf.md) | Link preview com guarda SSRF | Accepted |
| [022](ADR-022-web-push-vapid.md) | Web Push com VAPID da instância | Accepted |
| [023](ADR-023-group-dm.md) | DM em grupo reutiliza Channel | Accepted |
| [024](ADR-024-guests-por-convite.md) | Guest é ChannelMember sem workspace | Accepted |
| [025](ADR-025-politica-edicao-mensagem.md) | Política de edição e exclusão | Accepted |
| [026](ADR-026-webhooks-outbound-multi-endpoint.md) | Vários webhooks outbound por tenant | Accepted |
| [027](ADR-027-bot-token-envio.md) | Bot de integração com token opaco | Accepted |
| [028](ADR-028-plugins-locais.md) | Plugin local é manifesto mais bot | Accepted |
| [029](ADR-029-historico-edicao-movimentacao.md) | Histórico de edição e movimentação | Accepted |
| [030](ADR-030-importacao-assistida.md) | Importação assistida de workspace | Accepted |
| [031](ADR-031-canais-por-topicos.md) | Tópico reutiliza Conversation; thread permanece | Accepted |
| [032](ADR-032-base-conhecimento.md) | Páginas de conhecimento server-authoritative | Accepted |
| [033](ADR-033-digests-catch-up.md) | Digest e catch-up pessoal sem cópia do body | Accepted |
| [034](ADR-034-formularios-aprovacoes.md) | Formulário versionado, aprovação e resultado sem script | Accepted |
| [035](ADR-035-automation-builder.md) | Automation builder declarativo, identidade e flag off | Accepted |
| [036](ADR-036-incident-rooms.md) | Sala de incidente privada, playbook e postmortem por referência | Accepted |
| [037](ADR-037-conectores-bidirecionais.md) | Conector bidirecional com egress, dedupe e flag off | Accepted |
| [038](ADR-038-sso-broker.md) | SSO corporativo via brokering Keycloak | Accepted |
| [039](ADR-039-scim-provisioning.md) | SCIM 2.0 como adapter de provisioning | Accepted |
| [040](ADR-040-malware-scan.md) | Verificação de malware e quarentena de anexos | Accepted |
| [041](ADR-041-eventos-versionados.md) | Registry de eventos públicos no repositório | Accepted |
| [042](ADR-042-legal-hold-ediscovery.md) | Legal hold e eDiscovery | Accepted |
| [043](ADR-043-auditoria-conteudo-tenant.md) | Auditoria de conteúdo por tenant | Accepted |
| [044](ADR-044-classificacao-dlp.md) | Classificação de dados e DLP local | Accepted |
| [045](ADR-045-audit-siem.md) | Export de audit para SIEM | Accepted |
| [046](ADR-046-policy-packs.md) | Policy packs por tipo de organização | Accepted |
| [047](ADR-047-admin-delegada-quotas.md) | Administração delegada e quotas | Accepted |
| [048](ADR-048-capacity-slos.md) | Capacity model, benchmarks e SLOs | Accepted |
| [049](ADR-049-plugins-capabilities.md) | Capabilities de plugin = config + callback | Accepted |
| [050](ADR-050-plugins-interacoes-governadas.md) | Interação de plugin = dados, grant e callback | Accepted |
| [051](ADR-051-sdk-contract-kit.md) | SDK de plugins deriva do contrato HTTP | Accepted |
| [052](ADR-052-design-system-layout.md) | Design system de layout no front | Accepted |
| [053](ADR-053-registry-plugins.md) | Registry assinado de plugins por mirror offline | Accepted |
| [054](ADR-054-framework-bridges.md) | Framework de bridges por contrato externo | Accepted |
| [055](ADR-055-white-label-governado.md) | White-label governado por tenant | Accepted |
| [056](ADR-056-cliente-desktop.md) | Cliente desktop Tauri sobre o mesmo web | Accepted |
| [057](ADR-057-clientes-mobile.md) | Cliente mobile Capacitor sobre o mesmo web | Accepted |
| [058](ADR-058-performance-escalabilidade.md) | Performance permanece no Compose | Accepted |
| [059](ADR-059-offline-sync.md) | Sync offline no cliente PWA | Accepted |
| [067](ADR-067-notas-reuniao.md) | Transcrição e notas de reunião com consentimento | Accepted |
| [068](ADR-068-canvas-colaborativo.md) | Canvas colaborativo sobre as páginas B-120 | Accepted |
| [069](ADR-069-servidores-mcp.md) | Servidores MCP remotos e grants mínimos | Accepted; B-158, flag off |
| [070](ADR-070-auditoria-bots.md) | Auditoria e observabilidade de bots | Accepted; B-159, flag off |
| [071](ADR-071-guardrails-bots.md) | Guardrails e políticas para bots | Accepted; B-160, flag off |
| [072](ADR-072-runtime-conversacional-bots.md) | Runtime conversacional de bots | Accepted; B-161, flag off |
| [073](ADR-073-avaliacao-publicacao-templates-bots.md) | Avaliação, publicação segura e templates de bots | Accepted; B-162, flag off |

## Quando criar um ADR

Criar ou emendar ADR antes de:

- adicionar serviço ou fronteira de deploy;
- trocar banco, IdP, transporte realtime ou storage;
- introduzir bus externo, OpenSearch ou Kubernetes;
- mudar modelo multi-tenant, outbox ou consistência;
- adotar dependência estrutural/proprietária;
- mudar uma decisão que afete múltiplos módulos.

Mudança de endpoint, evento ou DTO que não altera arquitetura pertence primeiro
a `architecture/contratos.md` e à spec da feature. Decisão legal, de marca ou de
produto permanece em `roadmap/decisoes-pendentes.md`.

## Ciclo de vida

- `Proposed`: em análise; não autoriza implementação.
- `Accepted`: vigente.
- `Deprecated`: ainda existe, mas não deve orientar trabalho novo.
- `Superseded`: substituído; deve apontar para o sucessor ou emenda.

ADRs não são apagados quando perdem vigência; preservam o contexto histórico.

