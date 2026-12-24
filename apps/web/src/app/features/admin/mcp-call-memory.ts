import { Injectable, signal } from '@angular/core';

/** Uma chamada que espera aprovacao, com tudo o que e preciso para a repetir igual. */
export interface WaitingCall {
  workspaceId: string;
  serverId: string;
  toolId: string;
  toolName: string;
  botId: string;
  channelId: string;
  classification: string;
  argumentsText: string;
  /** O id so vale para a chamada que o pediu; a assinatura diz se ela continua a mesma. */
  approval: { id: string; signature: string; expiresAt?: string };
}

/**
 * Aprovar fica noutra tela, e sair de Servidores MCP destruia a pagina com os
 * campos e o pedido: numa janela so nunca se chegava a executar. Isto guarda a
 * chamada entre as duas telas, apenas em memoria, porque os argumentos podem
 * ser sensiveis: recarregar ou sair da conta apaga.
 */
@Injectable({ providedIn: 'root' })
export class McpCallMemory {
  readonly waiting = signal<WaitingCall | null>(null);
}
