# Runtime conversacional de bots

`Features:BotRuntime:Enabled` nasce **false**. Desligada, `/api/v1/bots/{id}/runs`
responde 404 `BotRuntimeDisabled` e o Worker não processa nada. O chat segue.

## Ligar

1. Ligue `Features__BotRuntime__Enabled=true` na **API e no Worker**. Só a API
   aceita pedidos que ninguém executa.
2. O workspace precisa de IA ligada (`Admin → Settings`) e de um bot publicado
   (B-155) com o canal no escopo, ou DMs permitidas.
3. Com `Features:BotGuardrails:Enabled`, publique uma política que permita o
   provedor, o modelo, as fontes e as tools do bot; sem política, o run termina em
   `BotRuntimePolicyDenied`.

## Ler um run

`GET /api/v1/bots/{botId}/runs/{runId}?workspaceId=…`. Estados:

| Estado | O que fazer |
|--------|-------------|
| `queued` com `error` | Retentável: o Worker tenta de novo (até `MaxAttempts`). `BotRuntimeProviderUnavailable` = chave/serviço de IA |
| `waiting_approval` | Alguém com `ai.bot.approve` decide em **Guardrails de bots → Aprovações**. Vencido: `expired` |
| `failed` | `error` diz a causa; nada foi publicado no chat |
| `cancelled` | Usuário cancelou, saiu do canal ou o bot saiu do ar (`BotRuntimeAccessRevoked`) |

## Limites

`MaxActiveRunsPerUser` 3, `PerBot` 20, `PerWorkspace` 100, `RunTtlMinutes` 30,
`MaxAttempts` 3, `MaxDepth` 1. Estourar o limite é 429.

## Rollback

Desligue a flag. Runs em andamento ficam parados e expiram; nenhuma mensagem sai.
