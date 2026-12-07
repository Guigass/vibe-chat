# Eventos públicos versionados

Fonte canônica: `PublicEventCatalog` (B-139 / ADR-041). Este arquivo é a
saída de `PublicEventCatalog.RenderMarkdown()`; o teste de unidade falha se divergir.

O registry é um artefato do repositório e uma API da própria aplicação.
Não há Kafka nem serviço externo de schema (ADR-015).

Flag `Integrations:EventSchemas:Enabled` nasce **false**. Desligada, o webhook
entrega o body atual sem checagem e `GET/POST /api/v1/admin/event-schemas`
responde 404 `EventSchemasDisabled`. Ligada, a entrega valida o body contra a
versão declarada (ou a v1, se o JSON não trouxer `schemaVersion`) e recusa
tipo ou versão desconhecidos sem chamar a URL e sem relançar para a outbox.

## Kit do consumidor

- `PublicEventCatalog.Validate(eventType, schemaVersion, json)`
- `PublicEventCatalog.Project` só cobre `messaging.message.created` de v1 para v2
- `POST /api/v1/admin/event-schemas/check` com `workspace.admin`
- documento acima de 16 KiB → `SchemaDocumentTooLarge`

## Catálogo

### messaging.message.created v1

- Wire: `MessageCreated`
- Status: deprecated
- Janela: até 2027-04-19 (inclusive o dia anterior; a partir dessa data a versão pode sair)
- Changelog: Wire payload already delivered to webhook consumers. Deprecated in favor of the v2 envelope; both stay valid through 2027-04-18.

Exemplo:

```json
{
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "channelId": "00000000-0000-0000-0000-000000000002",
  "messageId": "00000000-0000-0000-0000-000000000003",
  "sequence": 1,
  "authorId": "00000000-0000-0000-0000-000000000004",
  "createdAt": "2026-10-19T12:00:00Z"
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": true,
  "required": [
    "tenantId",
    "channelId",
    "messageId",
    "sequence",
    "authorId",
    "createdAt"
  ],
  "properties": {
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "channelId": {
      "type": "string",
      "format": "uuid"
    },
    "messageId": {
      "type": "string",
      "format": "uuid"
    },
    "sequence": {
      "type": "integer"
    },
    "authorId": {
      "type": "string",
      "format": "uuid"
    },
    "createdAt": {
      "type": "string",
      "format": "date-time"
    }
  }
}
```

### messaging.message.created v2

- Wire: `MessageCreated`
- Status: active
- Changelog: Common envelope. payload is a v1 document. Coexists with v1 until the deprecation date.

Exemplo:

```json
{
  "eventId": "00000000-0000-0000-0000-000000000005",
  "eventType": "messaging.message.created",
  "occurredAt": "2026-10-19T12:00:00Z",
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "aggregateId": "00000000-0000-0000-0000-000000000003",
  "correlationId": "00000000-0000-0000-0000-000000000006",
  "schemaVersion": 2,
  "payload": {
    "tenantId": "00000000-0000-0000-0000-000000000001",
    "channelId": "00000000-0000-0000-0000-000000000002",
    "messageId": "00000000-0000-0000-0000-000000000003",
    "sequence": 1,
    "authorId": "00000000-0000-0000-0000-000000000004",
    "createdAt": "2026-10-19T12:00:00Z"
  }
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": [
    "eventId",
    "eventType",
    "occurredAt",
    "tenantId",
    "aggregateId",
    "correlationId",
    "schemaVersion",
    "payload"
  ],
  "properties": {
    "eventId": {
      "type": "string",
      "format": "uuid"
    },
    "eventType": {
      "type": "string",
      "enum": [
        "messaging.message.created"
      ]
    },
    "occurredAt": {
      "type": "string",
      "format": "date-time"
    },
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "aggregateId": {
      "type": "string",
      "format": "uuid"
    },
    "correlationId": {
      "type": "string",
      "format": "uuid"
    },
    "schemaVersion": {
      "type": "integer",
      "minimum": 2,
      "maximum": 2
    },
    "payload": {
      "type": "object",
      "additionalProperties": true,
      "required": [
        "tenantId",
        "channelId",
        "messageId",
        "sequence",
        "authorId",
        "createdAt"
      ],
      "properties": {
        "tenantId": {
          "type": "string",
          "format": "uuid"
        },
        "channelId": {
          "type": "string",
          "format": "uuid"
        },
        "messageId": {
          "type": "string",
          "format": "uuid"
        },
        "sequence": {
          "type": "integer"
        },
        "authorId": {
          "type": "string",
          "format": "uuid"
        },
        "createdAt": {
          "type": "string",
          "format": "date-time"
        }
      }
    }
  }
}
```

### messaging.message.edited v1

- Wire: `MessageEdited`
- Status: active
- Changelog: Initial public schema for the current webhook body. Additional properties remain allowed.

Exemplo:

```json
{
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "channelId": "00000000-0000-0000-0000-000000000002",
  "messageId": "00000000-0000-0000-0000-000000000003",
  "sequence": 2,
  "editedAt": "2026-10-19T12:00:00Z"
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": true,
  "required": [
    "tenantId",
    "channelId",
    "messageId",
    "sequence",
    "editedAt"
  ],
  "properties": {
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "channelId": {
      "type": "string",
      "format": "uuid"
    },
    "messageId": {
      "type": "string",
      "format": "uuid"
    },
    "sequence": {
      "type": "integer"
    },
    "editedAt": {
      "type": "string",
      "format": "date-time"
    }
  }
}
```

### messaging.message.deleted v1

- Wire: `MessageDeleted`
- Status: active
- Changelog: Initial public schema for the current webhook body. Additional properties remain allowed.

Exemplo:

```json
{
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "channelId": "00000000-0000-0000-0000-000000000002",
  "messageId": "00000000-0000-0000-0000-000000000003",
  "sequence": 3,
  "deletedAt": "2026-10-19T12:00:00Z"
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": true,
  "required": [
    "tenantId",
    "channelId",
    "messageId",
    "sequence",
    "deletedAt"
  ],
  "properties": {
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "channelId": {
      "type": "string",
      "format": "uuid"
    },
    "messageId": {
      "type": "string",
      "format": "uuid"
    },
    "sequence": {
      "type": "integer"
    },
    "deletedAt": {
      "type": "string",
      "format": "date-time"
    }
  }
}
```

### messaging.message.reaction_changed v1

- Wire: `ReactionChanged`
- Status: active
- Changelog: Initial public schema for the current webhook body. Additional properties remain allowed.

Exemplo:

```json
{
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "channelId": "00000000-0000-0000-0000-000000000002",
  "messageId": "00000000-0000-0000-0000-000000000003",
  "userId": "00000000-0000-0000-0000-000000000004",
  "emoji": "thumbsup",
  "added": true
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": true,
  "required": [
    "tenantId",
    "channelId",
    "messageId",
    "userId",
    "emoji",
    "added"
  ],
  "properties": {
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "channelId": {
      "type": "string",
      "format": "uuid"
    },
    "messageId": {
      "type": "string",
      "format": "uuid"
    },
    "userId": {
      "type": "string",
      "format": "uuid"
    },
    "emoji": {
      "type": "string"
    },
    "added": {
      "type": "boolean"
    }
  }
}
```

### integrations.webhook.test v1

- Wire: `WebhookTest`
- Status: active
- Changelog: Initial public schema for the current webhook body. Additional properties remain allowed.

Exemplo:

```json
{
  "type": "WebhookTest",
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "endpointId": "00000000-0000-0000-0000-000000000007",
  "sentAt": "2026-10-19T12:00:00Z"
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": true,
  "required": [
    "type",
    "tenantId",
    "endpointId",
    "sentAt"
  ],
  "properties": {
    "type": {
      "type": "string",
      "enum": [
        "WebhookTest"
      ]
    },
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "endpointId": {
      "type": "string",
      "format": "uuid"
    },
    "sentAt": {
      "type": "string",
      "format": "date-time"
    }
  }
}
```

### audit.event.recorded v1

- Wire: `audit.event.recorded`
- Status: active
- Changelog: Minimized audit envelope for SIEM. Message body is not a property.

Exemplo:

```json
{
  "eventType": "audit.event.recorded",
  "schemaVersion": 1,
  "eventId": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  "occurredAt": "2026-10-20T12:00:00.0000000\u002B00:00",
  "category": "siem",
  "severity": "info",
  "action": "siem.test",
  "synthetic": true
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": [
    "eventType",
    "schemaVersion",
    "eventId",
    "occurredAt",
    "category",
    "severity",
    "action",
    "synthetic"
  ],
  "properties": {
    "eventType": {
      "type": "string",
      "enum": [
        "audit.event.recorded"
      ]
    },
    "schemaVersion": {
      "type": "integer",
      "minimum": 1
    },
    "eventId": {
      "type": "string",
      "format": "uuid"
    },
    "occurredAt": {
      "type": "string",
      "format": "date-time"
    },
    "category": {
      "type": "string"
    },
    "severity": {
      "type": "string",
      "enum": [
        "info",
        "low",
        "medium",
        "high",
        "critical"
      ]
    },
    "action": {
      "type": "string"
    },
    "synthetic": {
      "type": "boolean"
    },
    "entityType": {
      "type": "string"
    },
    "entityId": {
      "type": "string"
    },
    "actorId": {
      "type": "string",
      "format": "uuid"
    },
    "metadata": {
      "type": "object"
    }
  }
}
```

### ai.bot.published.v1 v1

- Wire: `ai.bot.published.v1`
- Status: active
- Changelog: Published bot version. Prompt text is not a property.

Exemplo:

```json
{
  "botId": "00000000-0000-0000-0000-000000000008",
  "workspaceId": "00000000-0000-0000-0000-000000000002",
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "version": 1,
  "actorId": "00000000-0000-0000-0000-000000000004",
  "promptSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "provider": "mock",
  "modelId": "mock"
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": [
    "botId",
    "workspaceId",
    "tenantId",
    "version",
    "actorId",
    "promptSha256",
    "provider",
    "modelId"
  ],
  "properties": {
    "botId": {
      "type": "string",
      "format": "uuid"
    },
    "workspaceId": {
      "type": "string",
      "format": "uuid"
    },
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "version": {
      "type": "integer",
      "minimum": 1
    },
    "actorId": {
      "type": "string",
      "format": "uuid"
    },
    "promptSha256": {
      "type": "string"
    },
    "provider": {
      "type": "string"
    },
    "modelId": {
      "type": "string"
    }
  }
}
```

### ai.bot.disabled.v1 v1

- Wire: `ai.bot.disabled.v1`
- Status: active
- Changelog: Disabled bot. Historical authorship stays.

Exemplo:

```json
{
  "botId": "00000000-0000-0000-0000-000000000008",
  "workspaceId": "00000000-0000-0000-0000-000000000002",
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "version": 1,
  "actorId": "00000000-0000-0000-0000-000000000004",
  "promptSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "provider": "mock",
  "modelId": "mock"
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": [
    "botId",
    "workspaceId",
    "tenantId",
    "version",
    "actorId",
    "promptSha256",
    "provider",
    "modelId"
  ],
  "properties": {
    "botId": {
      "type": "string",
      "format": "uuid"
    },
    "workspaceId": {
      "type": "string",
      "format": "uuid"
    },
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "version": {
      "type": "integer",
      "minimum": 1
    },
    "actorId": {
      "type": "string",
      "format": "uuid"
    },
    "promptSha256": {
      "type": "string"
    },
    "provider": {
      "type": "string"
    },
    "modelId": {
      "type": "string"
    }
  }
}
```

### ai.bot.rolled_back.v1 v1

- Wire: `ai.bot.rolled_back.v1`
- Status: active
- Changelog: Active version pointer moved. Prior versions stay immutable.

Exemplo:

```json
{
  "botId": "00000000-0000-0000-0000-000000000008",
  "workspaceId": "00000000-0000-0000-0000-000000000002",
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "version": 1,
  "actorId": "00000000-0000-0000-0000-000000000004",
  "promptSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "provider": "mock",
  "modelId": "mock"
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": [
    "botId",
    "workspaceId",
    "tenantId",
    "version",
    "actorId",
    "promptSha256",
    "provider",
    "modelId"
  ],
  "properties": {
    "botId": {
      "type": "string",
      "format": "uuid"
    },
    "workspaceId": {
      "type": "string",
      "format": "uuid"
    },
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "version": {
      "type": "integer",
      "minimum": 1
    },
    "actorId": {
      "type": "string",
      "format": "uuid"
    },
    "promptSha256": {
      "type": "string"
    },
    "provider": {
      "type": "string"
    },
    "modelId": {
      "type": "string"
    }
  }
}
```

### ai.skill.published.v1 v1

- Wire: `ai.skill.published.v1`
- Status: active
- Changelog: Published skill version. Instruction text is not a property.

Exemplo:

```json
{
  "skillId": "00000000-0000-0000-0000-000000000009",
  "workspaceId": "00000000-0000-0000-0000-000000000002",
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "version": 1,
  "actorId": "00000000-0000-0000-0000-000000000004",
  "instructionsSha256": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  "slug": "oracle"
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": [
    "skillId",
    "workspaceId",
    "tenantId",
    "version",
    "actorId",
    "instructionsSha256",
    "slug"
  ],
  "properties": {
    "skillId": {
      "type": "string",
      "format": "uuid"
    },
    "workspaceId": {
      "type": "string",
      "format": "uuid"
    },
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "version": {
      "type": "integer",
      "minimum": 1
    },
    "actorId": {
      "type": "string",
      "format": "uuid"
    },
    "instructionsSha256": {
      "type": "string"
    },
    "slug": {
      "type": "string"
    }
  }
}
```

### ai.skill.deprecated.v1 v1

- Wire: `ai.skill.deprecated.v1`
- Status: active
- Changelog: Deprecated skill. Published versions stay immutable.

Exemplo:

```json
{
  "skillId": "00000000-0000-0000-0000-000000000009",
  "workspaceId": "00000000-0000-0000-0000-000000000002",
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "version": 1,
  "actorId": "00000000-0000-0000-0000-000000000004",
  "instructionsSha256": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  "slug": "oracle"
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": [
    "skillId",
    "workspaceId",
    "tenantId",
    "version",
    "actorId",
    "instructionsSha256",
    "slug"
  ],
  "properties": {
    "skillId": {
      "type": "string",
      "format": "uuid"
    },
    "workspaceId": {
      "type": "string",
      "format": "uuid"
    },
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "version": {
      "type": "integer",
      "minimum": 1
    },
    "actorId": {
      "type": "string",
      "format": "uuid"
    },
    "instructionsSha256": {
      "type": "string"
    },
    "slug": {
      "type": "string"
    }
  }
}
```

### knowledge.source.accepted.v1 v1

- Wire: `knowledge.source.accepted.v1`
- Status: active
- Changelog: Accepted knowledge source. Body text is not a property.

Exemplo:

```json
{
  "sourceId": "00000000-0000-0000-0000-00000000000a",
  "workspaceId": "00000000-0000-0000-0000-000000000002",
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "version": 1,
  "actorId": "00000000-0000-0000-0000-000000000004",
  "contentSha256": "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
  "kind": "file",
  "status": "Ready"
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": [
    "sourceId",
    "workspaceId",
    "tenantId",
    "version",
    "actorId",
    "contentSha256",
    "kind",
    "status"
  ],
  "properties": {
    "sourceId": {
      "type": "string",
      "format": "uuid"
    },
    "workspaceId": {
      "type": "string",
      "format": "uuid"
    },
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "version": {
      "type": "integer",
      "minimum": 1
    },
    "actorId": {
      "type": "string",
      "format": "uuid"
    },
    "contentSha256": {
      "type": "string"
    },
    "kind": {
      "type": "string"
    },
    "status": {
      "type": "string"
    }
  }
}
```

### knowledge.source.changed.v1 v1

- Wire: `knowledge.source.changed.v1`
- Status: active
- Changelog: Knowledge source changed. Body text is not a property.

Exemplo:

```json
{
  "sourceId": "00000000-0000-0000-0000-00000000000a",
  "workspaceId": "00000000-0000-0000-0000-000000000002",
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "version": 1,
  "actorId": "00000000-0000-0000-0000-000000000004",
  "contentSha256": "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
  "kind": "file",
  "status": "Ready"
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": [
    "sourceId",
    "workspaceId",
    "tenantId",
    "version",
    "actorId",
    "contentSha256",
    "kind",
    "status"
  ],
  "properties": {
    "sourceId": {
      "type": "string",
      "format": "uuid"
    },
    "workspaceId": {
      "type": "string",
      "format": "uuid"
    },
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "version": {
      "type": "integer",
      "minimum": 1
    },
    "actorId": {
      "type": "string",
      "format": "uuid"
    },
    "contentSha256": {
      "type": "string"
    },
    "kind": {
      "type": "string"
    },
    "status": {
      "type": "string"
    }
  }
}
```

### knowledge.source.removed.v1 v1

- Wire: `knowledge.source.removed.v1`
- Status: active
- Changelog: Knowledge source removed. Chunk text is not a property.

Exemplo:

```json
{
  "sourceId": "00000000-0000-0000-0000-00000000000a",
  "workspaceId": "00000000-0000-0000-0000-000000000002",
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "version": 1,
  "actorId": "00000000-0000-0000-0000-000000000004",
  "contentSha256": "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
  "kind": "file",
  "status": "Ready"
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": [
    "sourceId",
    "workspaceId",
    "tenantId",
    "version",
    "actorId",
    "contentSha256",
    "kind",
    "status"
  ],
  "properties": {
    "sourceId": {
      "type": "string",
      "format": "uuid"
    },
    "workspaceId": {
      "type": "string",
      "format": "uuid"
    },
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "version": {
      "type": "integer",
      "minimum": 1
    },
    "actorId": {
      "type": "string",
      "format": "uuid"
    },
    "contentSha256": {
      "type": "string"
    },
    "kind": {
      "type": "string"
    },
    "status": {
      "type": "string"
    }
  }
}
```

### knowledge.index.completed.v1 v1

- Wire: `knowledge.index.completed.v1`
- Status: active
- Changelog: Knowledge index completed. Chunk text is not a property.

Exemplo:

```json
{
  "sourceId": "00000000-0000-0000-0000-00000000000a",
  "workspaceId": "00000000-0000-0000-0000-000000000002",
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "version": 1,
  "actorId": "00000000-0000-0000-0000-000000000004",
  "contentSha256": "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
  "kind": "file",
  "status": "Ready"
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": [
    "sourceId",
    "workspaceId",
    "tenantId",
    "version",
    "actorId",
    "contentSha256",
    "kind",
    "status"
  ],
  "properties": {
    "sourceId": {
      "type": "string",
      "format": "uuid"
    },
    "workspaceId": {
      "type": "string",
      "format": "uuid"
    },
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "version": {
      "type": "integer",
      "minimum": 1
    },
    "actorId": {
      "type": "string",
      "format": "uuid"
    },
    "contentSha256": {
      "type": "string"
    },
    "kind": {
      "type": "string"
    },
    "status": {
      "type": "string"
    }
  }
}
```

### integrations.mcp.audited.v1 v1

- Wire: `integrations.mcp.audited.v1`
- Status: active
- Changelog: MCP discovery, grant or call. Secrets and tool results are not properties.

Exemplo:

```json
{
  "serverId": "00000000-0000-0000-0000-00000000000b",
  "workspaceId": "00000000-0000-0000-0000-000000000002",
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "actorId": "00000000-0000-0000-0000-000000000004",
  "action": "integration.mcp.call",
  "status": "ok",
  "toolName": "stock",
  "schemaHash": "dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd"
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": [
    "serverId",
    "workspaceId",
    "tenantId",
    "actorId",
    "action",
    "status",
    "toolName",
    "schemaHash"
  ],
  "properties": {
    "serverId": {
      "type": "string",
      "format": "uuid"
    },
    "workspaceId": {
      "type": "string",
      "format": "uuid"
    },
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "actorId": {
      "type": "string",
      "format": "uuid"
    },
    "action": {
      "type": "string"
    },
    "status": {
      "type": "string"
    },
    "toolName": {
      "type": "string"
    },
    "schemaHash": {
      "type": "string"
    }
  }
}
```

### ai.bot.run.started.v1 v1

- Wire: `ai.bot.run.started.v1`
- Status: active
- Changelog: Run started. Prompt text is not a property.

Exemplo:

```json
{
  "runId": "00000000-0000-0000-0000-000000000010",
  "botId": "00000000-0000-0000-0000-000000000008",
  "workspaceId": "00000000-0000-0000-0000-000000000002",
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "version": 1,
  "actorId": "00000000-0000-0000-0000-000000000004",
  "correlationId": "00000000-0000-0000-0000-000000000011",
  "promptSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "provider": "mock",
  "modelId": "mock"
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": [
    "runId",
    "botId",
    "workspaceId",
    "tenantId",
    "version",
    "actorId",
    "correlationId",
    "promptSha256",
    "provider",
    "modelId"
  ],
  "properties": {
    "runId": {
      "type": "string",
      "format": "uuid"
    },
    "botId": {
      "type": "string",
      "format": "uuid"
    },
    "workspaceId": {
      "type": "string",
      "format": "uuid"
    },
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "version": {
      "type": "integer",
      "minimum": 0
    },
    "actorId": {
      "type": "string",
      "format": "uuid"
    },
    "correlationId": {
      "type": "string",
      "format": "uuid"
    },
    "promptSha256": {
      "type": "string"
    },
    "provider": {
      "type": "string"
    },
    "modelId": {
      "type": "string"
    }
  }
}
```

### ai.bot.run.completed.v1 v1

- Wire: `ai.bot.run.completed.v1`
- Status: active
- Changelog: Run finished. Output text is not a property.

Exemplo:

```json
{
  "runId": "00000000-0000-0000-0000-000000000010",
  "botId": "00000000-0000-0000-0000-000000000008",
  "workspaceId": "00000000-0000-0000-0000-000000000002",
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "version": 1,
  "actorId": "00000000-0000-0000-0000-000000000004",
  "correlationId": "00000000-0000-0000-0000-000000000011",
  "status": "completed",
  "stopReason": "completed",
  "promptTokens": 12,
  "completionTokens": 4,
  "estimatedCostUsd": 0.02,
  "latencyMs": 40
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": [
    "runId",
    "botId",
    "workspaceId",
    "tenantId",
    "version",
    "actorId",
    "correlationId",
    "status",
    "stopReason",
    "promptTokens",
    "completionTokens",
    "estimatedCostUsd",
    "latencyMs"
  ],
  "properties": {
    "runId": {
      "type": "string",
      "format": "uuid"
    },
    "botId": {
      "type": "string",
      "format": "uuid"
    },
    "workspaceId": {
      "type": "string",
      "format": "uuid"
    },
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "version": {
      "type": "integer",
      "minimum": 0
    },
    "actorId": {
      "type": "string",
      "format": "uuid"
    },
    "correlationId": {
      "type": "string",
      "format": "uuid"
    },
    "status": {
      "type": "string"
    },
    "stopReason": {
      "type": "string"
    },
    "promptTokens": {
      "type": "integer",
      "minimum": 0
    },
    "completionTokens": {
      "type": "integer",
      "minimum": 0
    },
    "estimatedCostUsd": {
      "type": "number"
    },
    "latencyMs": {
      "type": "integer",
      "minimum": 0
    }
  }
}
```

### ai.bot.tool.requested.v1 v1

- Wire: `ai.bot.tool.requested.v1`
- Status: active
- Changelog: Tool requested. Arguments are not a property.

Exemplo:

```json
{
  "runId": "00000000-0000-0000-0000-000000000010",
  "toolCallId": "00000000-0000-0000-0000-000000000012",
  "workspaceId": "00000000-0000-0000-0000-000000000002",
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "correlationId": "00000000-0000-0000-0000-000000000011",
  "causationId": "00000000-0000-0000-0000-000000000013",
  "toolName": "stock",
  "schemaHash": "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": [
    "runId",
    "toolCallId",
    "workspaceId",
    "tenantId",
    "correlationId",
    "causationId",
    "toolName",
    "schemaHash"
  ],
  "properties": {
    "runId": {
      "type": "string",
      "format": "uuid"
    },
    "toolCallId": {
      "type": "string",
      "format": "uuid"
    },
    "workspaceId": {
      "type": "string",
      "format": "uuid"
    },
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "correlationId": {
      "type": "string",
      "format": "uuid"
    },
    "causationId": {
      "type": "string",
      "format": "uuid"
    },
    "toolName": {
      "type": "string"
    },
    "schemaHash": {
      "type": "string"
    }
  }
}
```

### ai.bot.tool.completed.v1 v1

- Wire: `ai.bot.tool.completed.v1`
- Status: active
- Changelog: Tool finished. Result text is not a property.

Exemplo:

```json
{
  "runId": "00000000-0000-0000-0000-000000000010",
  "toolCallId": "00000000-0000-0000-0000-000000000012",
  "workspaceId": "00000000-0000-0000-0000-000000000002",
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "correlationId": "00000000-0000-0000-0000-000000000011",
  "causationId": "00000000-0000-0000-0000-000000000013",
  "status": "completed"
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": [
    "runId",
    "toolCallId",
    "workspaceId",
    "tenantId",
    "correlationId",
    "causationId",
    "status"
  ],
  "properties": {
    "runId": {
      "type": "string",
      "format": "uuid"
    },
    "toolCallId": {
      "type": "string",
      "format": "uuid"
    },
    "workspaceId": {
      "type": "string",
      "format": "uuid"
    },
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "correlationId": {
      "type": "string",
      "format": "uuid"
    },
    "causationId": {
      "type": "string",
      "format": "uuid"
    },
    "status": {
      "type": "string"
    }
  }
}
```

### ai.bot.approval.decided.v1 v1

- Wire: `ai.bot.approval.decided.v1`
- Status: active
- Changelog: Approval decision. No prompt or tool result.

Exemplo:

```json
{
  "runId": "00000000-0000-0000-0000-000000000010",
  "approvalId": "00000000-0000-0000-0000-000000000014",
  "workspaceId": "00000000-0000-0000-0000-000000000002",
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "correlationId": "00000000-0000-0000-0000-000000000011",
  "causationId": "00000000-0000-0000-0000-000000000013",
  "decision": "approved",
  "reasonCode": "approval.granted"
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": [
    "runId",
    "approvalId",
    "workspaceId",
    "tenantId",
    "correlationId",
    "causationId",
    "decision",
    "reasonCode"
  ],
  "properties": {
    "runId": {
      "type": "string",
      "format": "uuid"
    },
    "approvalId": {
      "type": "string",
      "format": "uuid"
    },
    "workspaceId": {
      "type": "string",
      "format": "uuid"
    },
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "correlationId": {
      "type": "string",
      "format": "uuid"
    },
    "causationId": {
      "type": "string",
      "format": "uuid"
    },
    "decision": {
      "type": "string"
    },
    "reasonCode": {
      "type": "string"
    }
  }
}
```

### ai.bot.policy.denied.v1 v1

- Wire: `ai.bot.policy.denied.v1`
- Status: active
- Changelog: Policy denial. Reason code only.

Exemplo:

```json
{
  "runId": "00000000-0000-0000-0000-000000000010",
  "decisionId": "00000000-0000-0000-0000-000000000015",
  "workspaceId": "00000000-0000-0000-0000-000000000002",
  "tenantId": "00000000-0000-0000-0000-000000000001",
  "correlationId": "00000000-0000-0000-0000-000000000011",
  "reasonCode": "policy.deny"
}
```

Schema:

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": [
    "runId",
    "decisionId",
    "workspaceId",
    "tenantId",
    "correlationId",
    "reasonCode"
  ],
  "properties": {
    "runId": {
      "type": "string",
      "format": "uuid"
    },
    "decisionId": {
      "type": "string",
      "format": "uuid"
    },
    "workspaceId": {
      "type": "string",
      "format": "uuid"
    },
    "tenantId": {
      "type": "string",
      "format": "uuid"
    },
    "correlationId": {
      "type": "string",
      "format": "uuid"
    },
    "reasonCode": {
      "type": "string"
    }
  }
}
```

