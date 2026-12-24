# Atualização de dependências — VibeChat (B-076)

Mecanismo único OSS: **GitHub Dependabot** (`.github/dependabot.yml`).
Cobre NuGet, npm (`apps/web`, `tests/e2e`), GitHub Actions, Docker e
Docker Compose. Sem auto-merge irrestrito e sem ferramenta proprietária.

## Perfil econômico durante a construção do roadmap

- Updates rotineiros de versão estão temporariamente pausados com
  `open-pull-requests-limit: 0` nos seis ecossistemas. O limite é por
  ecossistema; usar `1` ainda permitiria até seis PRs simultâneos e faria o
  Dependabot repor cada PR mesclado enquanto houvesse backlog.
- A pausa vale apenas para PRs de version update. Alertas e updates de segurança
  não dependem do YAML: ficam nas configurações do repositório no GitHub. Os
  **alertas** estão ligados desde 2026-12-24, por decisão do dono. Os **updates de
  segurança**, que abrem PR sozinhos, seguem desligados.
- Os alertas cobrem npm, GitHub Actions e as dependências **diretas** de NuGet.
  Para as transitivas de NuGet, o único sinal é o job `Dependency audit notes` do
  CI, que é informativo e não reprova o PR. Para imagens Docker, vale a revisão
  semanal descrita abaixo. Alertas críticos seguem a política de prioridade abaixo.
- Ao concluir o roadmap e iniciar a rodada humana, reativar conscientemente os
  updates rotineiros, preferencialmente um ecossistema por vez, e manter os
  dias escalonados já registrados no YAML.
- Agrupa updates **minor/patch** compatíveis (NuGet/npm/Actions) para reduzir
  ruído; **majors** ficam em PRs separados para revisão humana.
- Quando reativado, todo PR do Dependabot passa pela CI existente (`CI` em
  `.github/workflows/ci.yml`: lint/build, unit, arch, security, integration,
  web, E2E, secret-scan e audit informativo). Falha de teste **impede** merge.

O agendamento vale para updates de versão. Alertas críticos de segurança
continuam seguindo a política de prioridade abaixo e não devem ser atrasados
artificialmente pelo escalonamento semanal.

## Exceção documentada — pins Docker

Os Dockerfiles usam `ARG`/`FROM ${…}` e o Compose usa
`${VAR:-pin}`. O parser do Dependabot pode não reescrever esses defaults.
Fonte da verdade dos pins: defaults em `compose.yaml` e espelho em
`.env.example`. Quando o bot não abrir PR de imagem:

1. revisar pins na rotina semanal (`operacao.md`);
2. abrir PR manual `chore(deps): bump <image>`;
3. preservar tags explícitas (nunca `latest` em artefato estável).

Pin atual do profile `observability`: `prom/prometheus:v3.13.2` (Compose default +
`.env.example`). Em Prometheus 3.x, scrapes sem `Content-Type` válido falham
fechado — validar otel/apps ao subir o profile.

Pin MinIO: `alpine/minio:RELEASE.2025-10-15T17-29-55Z` (Compose, `.env.example`
e TestHost). O Docker Hub removeu `minio/minio` em 2026-09-12; tags históricas
no Quay (`quay.io/minio/minio`) retornam `unauthorized` no GitHub Actions.
Init do bucket no Compose: `amazon/aws-cli:2.27.50` (`MINIO_MC_IMAGE`) — `minio/mc`
também foi removido.

## Exceção documentada — ImageSharp 3.1.11

O `SixLabors.ImageSharp` fica em 3.1.11 mesmo com advisories corrigidos na 3.2.0.
A partir da 3.2.0 o pacote exige uma chave de licença no build, e sem ela o build
Release falha (`No Six Labors license found`). Não contornar a checagem pelo
MSBuild. Situação, mitigação e como sair disso: `SEC-IMAGESHARP-KEY` em
[`operational-findings.md`](../roadmap/operational-findings.md).

## Labels do Dependabot

O `dependabot.yml` não declara labels GitHub: o repositório ainda não tem
`dependencies` / `nuget` / `npm` / `github-actions` / `docker`, e labels
ausentes geram comentário de erro do bot em cada PR. Quando o maintainer
criar esses labels no GitHub, pode reintroduzi-los no YAML.

## Política de triagem

| Tipo | Ação | Owner |
|------|------|--------|
| Patch / minor com CI verde | Revisar changelog curto; merge por squash | Maintainer / QA |
| Major | Sem auto-merge; revisar breaking changes, Angular/Node floor (`>=22.22.3`) e ADRs | Maintainer |
| Vulnerabilidade **crítica** (CVE / advisory) | Prioridade sobre roadmap não-safety; hotfix em ≤ 2 dias úteis ou mitigações documentadas | Security + Build |
| Dependência abandonada / sem release > 12 meses | Avaliar substituto OSS; se risco alto, issue + plano; não pin silencioso eterno | Maintainer |
| Update quebra CI | Não mergear; comentar no PR; abrir `BLOCKED-TECH` só após 3 falhas da mesma abordagem | Build / Watchdog |

SLA interno (best effort, sem SLA comercial — D-08):

- PRs Dependabot sem conflito: triagem em até **7 dias**.
- Crítico de segurança: início em **1 dia útil**; mitigação ou bump em **2 dias úteis**.
- Majors Angular/Node/.NET: janela dedicada; nunca forçar major no hot path.

## Rollback

1. Reverter o squash do PR de dependência (`git revert` do merge em `main`) ou
   abrir `HOTFIX-*` com pin da versão anterior.
2. Se o bump veio só de lockfile (`package-lock.json` / assets NuGet), restaurar
   o lock da revisão anterior e re-rodar `npm ci` / `dotnet restore`.
3. Imagens Compose: voltar o pin em `compose.yaml` / `.env` e redeploy
   (`runbooks/upgrade.md`).
4. Nunca gravar tokens do Dependabot/GitHub em arquivo versionado (D-04).

## Verificação local da config

```bash
python3 - <<'PY'
from pathlib import Path
import yaml
cfg = yaml.safe_load(Path(".github/dependabot.yml").read_text())
assert cfg["version"] == 2
ecosystems = {u["package-ecosystem"] for u in cfg["updates"]}
required = {"nuget", "npm", "docker", "docker-compose", "github-actions"}
assert required <= ecosystems, ecosystems
print("OK", sorted(ecosystems))
PY
```

A CI executa a mesma asserção no job `build-test`.

## Relação com outros controles

- Audit informativo na CI (`dependency-audit`) continua; não substitui PRs de bump.
- SBOM-lite (`artifacts/sbom/`) permanece inventário, não atualizador.
- Threat model: controle “Dependabot/Renovate ou equivalente” em
  `docs/security/modelo-ameacas.md`.
