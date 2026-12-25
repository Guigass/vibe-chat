# Fluxo de Envio de Mensagem — VibeChat

## Sequência (caminho feliz)

```mermaid
sequenceDiagram
  autonumber
  participant C as Cliente Angular
  participant KC as Keycloak
  participant API as apps/api
  participant MSG as Messaging
  participant PG as PostgreSQL
  participant OB as Outbox
  participant WRK as apps/worker
  participant RT as Realtime/SignalR
  participant R as Redis Backplane
  participant C2 as Outro Cliente

  C->>KC: OIDC (já autenticado)
  C->>API: POST /conversations/{id}/messages<br/>Idempotency-Key + body
  API->>API: Valida JWT, TenantContext
  API->>MSG: SendMessageCommand
  MSG->>MSG: Autoriza membership
  MSG->>PG: BEGIN
  MSG->>PG: Trava a chave de idempotência e procura o resultado
  MSG->>PG: Trava a conversa e lê o último seq
  MSG->>PG: Insert message + seq + idempotency
  MSG->>OB: Insert OutboxEvent MessageCreated
  MSG->>PG: COMMIT
  API-->>C: 201 MessageDto (id, seq, …)

  WRK->>PG: Poll/claim outbox
  WRK->>RT: Publish MessageCreated
  RT->>R: Fan-out (multi-instância)
  RT-->>C2: Hub event message.created
  RT-->>C: Hub event message.created (eco opcional)
  WRK->>PG: Mark outbox processed
```

## Detalhes de consistência

### Transação única

Na mesma transação PostgreSQL:

1. Travar a chave de idempotência; se ela já tem resultado, devolver esse resultado
2. Conferir cota e anexos e resolver as menções
3. Travar a conversa e tomar o próximo `seq`
4. Inserir `message`, `outbox_event` e a chave de idempotência

A conversa fica travada do passo 3 até o commit, e as mensagens que chegam nesse
intervalo esperam. Por isso o que demora, ou ainda pode recusar o pedido, fica no
passo 2. Regras em [contratos.md](contratos.md#geração-do-seq).

Se o commit falhar, o cliente pode retentar com a mesma key.

### Idempotência

| Cenário | Comportamento |
|---------|---------------|
| Mesma key, mesmo payload | Retorna mensagem existente (200/201 idempotente) |
| Mesma key, dois pedidos ao mesmo tempo | O segundo espera o primeiro e recebe a mesma mensagem |
| Mesma key, payload diferente | 409 Conflict |
| Sem key | Aceito apenas se política permitir; preferir exigir key no cliente |

### Ordenação

- `seq` é a ordem canônica por conversation
- Clientes mantêm `last_seq`; se `incoming.seq > last+1`, buscam history gap-fill
- SignalR é best-effort de entrega em tempo real; history API é a reconciliação

### Falha do worker

- Outbox permanece `processed_at IS NULL`, e o próximo ciclo tenta de novo
- Após 20 tentativas a linha sai da fila e fica pendente, com o erro gravado. A tentativa
  é gravada antes do trabalho, então conta também quando o processo morre (BUG-045)
- Mensagem já está persistida — usuário que deu refresh vê o histórico mesmo antes do fan-out

## Fluxo de presença / typing (paralelo)

```mermaid
sequenceDiagram
  participant C as Cliente
  participant API as API/Realtime
  participant RD as Redis
  participant C2 as Outros

  C->>API: Hub TypingStart
  API->>RD: HSET t:{tenantId}:typing:{channelId} + EXPIRE
  API->>C2: Typing (OthersInGroup)
  Note over RD: TTL expira sem evento obrigatório
```

## Anexos (fase posterior à fatia mínima)

1. Cliente solicita URL pré-assinada (Files)
2. Upload direto ao MinIO
3. Cliente confirma attachment no envio da mensagem (ou mensagem com refs)
4. Worker pode gerar thumbnail / scan (jobs)

## Correlação e observabilidade

- `traceparent` propagado HTTP → handler → outbox payload → worker → hub
- Spans: `messaging.send`, `outbox.write`, `outbox.process`, `realtime.publish`
- Métricas: `messages_sent_total`, `outbox_lag_seconds`, `signalr_fanout_duration`
