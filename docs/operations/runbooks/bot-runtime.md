# Runtime conversacional de bots

`Features:BotRuntime:Enabled` nasce **false**. Desligada, `/api/v1/bots/{id}/runs`
responde 404 `BotRuntimeDisabled`, o botão "Perguntar a um bot" some e o Worker não
processa nada. O chat segue. ADR-072.

## Ligar

1. Quem responde é o **Worker**. Ligue `Features__BotRuntime__Enabled=true` na API e
   no Worker, junto com `Features__AiBots__Enabled`. Só na API, ela aceita perguntas
   que ninguém responde. O `compose.yaml` já passa as mesmas chaves aos dois. Com
   `Ha__Enabled=true`, só o Worker líder responde; os outros esperam para assumir.
2. O mesmo vale para o que o bot usa (`BotKnowledge`, `Mcp`, `BotToolWrites`) e para o
   que o segura (`BotGuardrails`, `BotAudit`, `Dlp`, `PolicyPacks`, `DelegatedAdmin`) e
   para a chave do provedor (`Ai__OpenRouter__ApiKey`, quando não está no banco).
   Uma proteção ligada só na API não protege a resposta.
3. O workspace precisa de IA ligada (`Admin → Settings`) e de um bot publicado
   (B-155) com o canal no escopo, ou com DMs permitidas. Publicar põe o bot nos
   canais privados do escopo; se alguém o tirar de lá, só outra publicação o traz de
   volta.
4. Bot com provedor pago precisa de orçamento diário maior que zero.
5. Com `Features:BotGuardrails:Enabled`, publique uma política que permita o
   provedor, o modelo, as fontes e as tools do bot; sem política, o run termina em
   `BotRuntimePolicyDenied`.

Fonte ou tool concedida só vale para as pessoas depois de publicar o bot de novo.
Revogar vale na hora, também no meio de uma resposta: o passo seguinte já não usa a
fonte nem a tool, e um bot desativado para.

## Como a pergunta chega

| Entrada | O que o bot lê da conversa | Onde responde |
|---------|----------------------------|---------------|
| Botão "Perguntar a um bot" | De 0 a 20 mensagens, à escolha | Na conversa aberta, citando quem perguntou |
| Menção no canal | Só a mensagem a que a menção responde | Em resposta à menção |
| Conversa direta com o bot | As 10 anteriores | Em resposta à mensagem |

Em canal de tópicos é preciso abrir um tópico antes (`BotRuntimeTopicRequired`).
Canal confidencial não aceita bot. Apagar a pergunta cancela a resposta.

## Ler um run

`GET /api/v1/bots/{botId}/runs/{runId}?workspaceId=…` para quem perguntou ou quem tem
`ai.audit.read`. Estados:

| Estado | O que fazer |
|--------|-------------|
| `queued` sem `error` | Espera a vez: a política do bot limita quantas perguntas ele responde ao mesmo tempo. Uma ação já aprovada não espera. Se não anda, o Worker está parado ou sem a flag |
| `queued` com `error` | O Worker tenta de novo sozinho, até `MaxAttempts` sem avanço |
| `waiting_approval` | Alguém com `ai.bot.approve` decide em **Guardrails de bots → Aprovações**. O prazo é o da aprovação |
| `failed` | `error` diz a causa (abaixo). Nenhuma resposta foi publicada. Com `acted: true`, uma escrita já saiu: **confira no sistema de destino antes de pedir de novo** |
| `expired` | Passou do prazo na fila, ou o prazo da aprovação acabou antes de o bot agir |
| `cancelled` | A pessoa cancelou ou apagou a pergunta, ou perdeu o acesso (`BotRuntimeAccessRevoked`) |

| `error` | Causa provável |
|---------|----------------|
| `BotRuntimeProviderUnavailable` | IA desligada no workspace, chave ausente no Worker, ou provedor fora do ar |
| `BotRuntimeDailyBudget` | O gasto das últimas 24 h chegou ao orçamento do bot ou da política |
| `BotRuntimeBudget` | A pergunta passou das rodadas, das chamadas de tool ou do tamanho de prompt da versão |
| `BotRuntimeTimeout` | O trabalho passou de tempo limite do modelo × rodadas, ou da duração da política |
| `BotRuntimePolicyDenied` | Guardrails, DLP ou policy pack. Veja **Guardrails de bots → Negativas recentes** |
| `BotRuntimeReplyDenied` | O bot não pode escrever ali: foi tirado do canal, ou o tópico está fechado |
| `BotRuntimeActionUnconfirmed` | Uma escrita saiu e a resposta dela se perdeu. **Confira no sistema de destino antes de pedir de novo** |
| `BotRuntimeCrashed` | Erro repetido, como banco ou avaliador de política fora do ar. Veja o log do Worker pelo id do run |

Quem perguntou por menção ou conversa direta recebe um aviso do bot na falha e na
espera por aprovação. No painel, o estado aparece ali; recarregar a página perde o
acompanhamento, não a resposta.

## Limites

Chaves em `Features__BotRuntime__*`, iguais na API e no Worker:

| Chave | Default | O que é |
|-------|---------|---------|
| `MaxActiveRunsPerUser` / `PerBot` / `PerWorkspace` | 3 / 20 / 100 | Perguntas em aberto; acima é 429 |
| `RunTtlMinutes` | 30 | Prazo na fila; recomeça depois de uma aprovação |
| `MaxAttempts` | 3 | Tentativas seguidas sem avanço |
| `MaxParallelRuns` | 4 | Runs que um Worker avança ao mesmo tempo |
| `LeaseSeconds` | 120 | Quanto um run fica preso a um Worker que caiu |
| `MaxDepth` | 1 | Perguntas em cadeia sobre respostas de bot |
| `RetentionDays` | 30 | Runs encerrados, com a pergunta, são apagados depois disso (mínimo 2) |

O `compose.yaml` não repassa `MaxActiveRunsPerWorkspace`, `MaxAttempts`, `LeaseSeconds`
e `MaxDepth`: para mudar uma delas, declare-a na API e no Worker num override do Compose.

Um Worker que cai no meio de uma rodada do modelo perde a resposta dela. Outro pede de
novo quando o run vence: depois de `LeaseSeconds`, ou do tempo limite do modelo, se for
maior. O provedor pode cobrar as duas; o gasto do bot conta só a segunda.

A limpeza roda no Worker de hora em hora, só com a flag ligada, e pula workspace sob
legal hold. A trilha de B-159 fica: ela não tem o texto. A mesma rotina grava na
trilha o que uma queda deixou de fora nas últimas 24 h.

## Rollback

Desligue a flag na API e no Worker e reinicie os dois. Runs em andamento param sem
publicar nada e, ao religar, os vencidos expiram. Para calar um bot só, desative-o no
catálogo; para parar escritas, veja `bot-guardrails.md`.
