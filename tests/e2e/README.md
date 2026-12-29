# E2E — Playwright (VibeChat)

Fluxo alvo: **duas sessões** (alice e bob) no canal `#geral` — alice envia, bob recebe.

B-103: `specs/accessibility.spec.ts` executa axe-core em login, shell, thread,
admin, emoji e encaminhamento nos temas light/dark, sem exclusões. Violações
sérias/críticas reprovam a CI. Inclui navegação por teclado, foco, alvos de botão
≥24px, movimento reduzido e forced-colors. JSON axe e screenshots ficam anexados
ao relatório Playwright, publicado mesmo em runs verdes. A passagem com leitor
de tela real continua na rodada exploratória final. Execução pela stack Docker
do projeto (`task test:e2e:ci`); não instalar runtime no PC para rodar esses testes.

## Pré-requisitos

```bash
# Apps locais
task setup && task dev
task seed

# Dependências E2E
cd tests/e2e
npm ci
npx playwright install chromium
```

## Modos de autenticação

| Modo | `E2E_AUTH_MODE` | Quando usar |
|------|-----------------|-------------|
| Demo UI | `demo` (default) | Smoke sem Keycloak; cada browser tem estado local. Recebimento cruzado real exige API. |
| DevAuth | `devauth` | CI / local sem Keycloak: injeta `X-Dev-User: alice\|bob` nas requests à API/hub (API em `Development`). |
| OIDC | `oidc` | Login real Keycloak (`alice@vibechat.local` / `Demo123!`). |

```bash
# Demo (UI)
E2E_AUTH_MODE=demo npm test

# DevAuth (API Development + web)
E2E_AUTH_MODE=devauth WEB_BASE_URL=http://localhost:4200 API_BASE_URL=http://localhost:5080 npm test

# Keycloak
E2E_AUTH_MODE=oidc npm test
```

Ou via Taskfile: `task test:e2e`.

## CI (W7-1 / B-075)

O job **E2E (Playwright)** em `.github/workflows/ci.yml` sobe o data plane
(`compose.yaml`: postgres/redis/minio), API Development + Web, e roda os specs
com `E2E_AUTH_MODE=devauth` (sem Keycloak).

Reproduzir localmente o mesmo caminho:

```bash
./infra/scripts/ci-e2e.sh
# ou reutilizar stack já no ar:
SKIP_COMPOSE=1 SKIP_APPS=1 E2E_AUTH_MODE=devauth ./infra/scripts/ci-e2e.sh
```

## DevAuth

Quando `ASPNETCORE_ENVIRONMENT=Development`, a API aceita:

```http
X-Dev-User: alice
X-Dev-User: bob
X-Dev-User: demo
```

O helper de teste reescreve `/api/...` → `/api/v1/...` quando necessário e anexa o header por contexto de browser.

## Observações

- Demo mode puro **não** sincroniza mensagens entre browsers (estado local).
- Para assertiva “bob recebe”, use `devauth` ou `oidc` com API + SignalR saudáveis.

## Correr contra a stack do Compose, a partir de um PC sem toolchain

`correr.sh` e `ponte.mjs` existem para isto: a regra do projeto é não ter
Node nem browsers no host (`.cursor/rules/docker-runtime.mdc`), e a imagem
oficial do Playwright traz os dois.

```sh
docker run --rm --network vibechat_default \
  -v "<repo>/tests/e2e:/e2e" -w /e2e \
  -e E2E_AUTH_MODE=devauth -e CI=1 \
  mcr.microsoft.com/playwright:v1.62.1-noble \
  ./correr.sh specs/incidents.spec.ts --reporter=line --retries=0
```

**Porquê a ponte.** Dentro da rede do Compose a app está em `http://web:80`,
e esse endereço **não é um contexto seguro**: `crypto.randomUUID` não existe
ali, o Angular rebenta no arranque e a página fica em branco — o que parece
uma app partida e não é. `ponte.mjs` liga `127.0.0.1:4200 → web:80` e
`127.0.0.1:5080 → api:5080` dentro do container, que é o que o CI usa.

**Dados.** Os specs assumem uma base como o seed a deixa. Mensagens por ler
que fiquem de corridas anteriores mudam o que `timeline-anchor` vê: ele
ancora no divisor de não lidas, que é o comportamento certo, e o teste do
caso *sem* divisor falha. No CI a base nasce limpa a cada corrida.
Um canal criado por um spec precisa de nome que venha depois de `geral`: a app
abre o primeiro por ordem alfabética, e os outros specs contam com o `#geral`.

**Histórico.** O título do canal aparece antes das mensagens. Um spec que envia,
rola ou mede precisa esperar uma delas: quando chegam, a lista vai para o fim e
as bolhas se reagrupam (`OPS-E2E-HISTORY`, `OPS-E2E-TOOLBAR`).

**Cota do hub.** Cada pessoa tem 120 chamadas ao hub por minuto, e abrir a página
gasta pelo menos uma por canal. A suíte abre a página da Alice tantas vezes que a
cota dela pode acabar: o canal fica sem tempo real, sem erro na tela, até ela
renovar, o que leva até um minuto. Num spec que depende de receber ao vivo, quem
recebe é o Bob.

**Flags.** O `.env` local pode ligar o que o CI não liga. Com
`Features__CanvasRealtime__Enabled=true`, o painel de conhecimento mostra o
editor colaborativo em vez do `<textarea>` — e `knowledge-body` deixa de
existir.
