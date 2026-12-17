import { Injectable, Signal, computed, signal } from '@angular/core';

/**
 * O que o composer abre FLUTUANDO por cima de si mesmo, um de cada vez.
 *
 * A barra de formatacao nao entra: ela empurra o layout em vez de flutuar, e e
 * uma preferencia que a pessoa deixa ligada — fecha-la ao abrir um emoji seria
 * desfazer uma escolha dela, nao resolver uma sobreposicao.
 */
export type ComposerDrawer = 'emoji' | 'mais' | 'agenda';

/**
 * Quem abre uma gaveta do composer fecha as outras.
 *
 * Sem isto, cada botao so sabia de si: dava para deixar a barra de formatacao,
 * o seletor de emoji e o menu de mais acoes abertos ao mesmo tempo, empilhados
 * uns sobre os outros no mesmo canto — o emoji continuava aberto atras do menu
 * e nada dizia qual estava no comando.
 *
 * O estado mora aqui, e nao em cada botao, pelo mesmo motivo que fechar os
 * paineis da terceira coluna mora num lugar so: senao cada gaveta nova precisa
 * lembrar de todas as vizinhas, e uma sempre fica esquecida.
 */
@Injectable({ providedIn: 'root' })
export class ComposerDrawers {
  private readonly aberta = signal<ComposerDrawer | null>(null);

  readonly atual = this.aberta.asReadonly();

  estaAberta(gaveta: ComposerDrawer): boolean {
    return this.aberta() === gaveta;
  }

  /** O mesmo, como sinal, para um template fechar sozinho quando perde a vez. */
  estaAbertaSinal(gaveta: ComposerDrawer): Signal<boolean> {
    return computed(() => this.aberta() === gaveta);
  }

  abrir(gaveta: ComposerDrawer): void {
    this.aberta.set(gaveta);
  }

  alternar(gaveta: ComposerDrawer): boolean {
    const proxima = this.aberta() === gaveta ? null : gaveta;
    this.aberta.set(proxima);
    return proxima === gaveta;
  }

  fechar(gaveta?: ComposerDrawer): void {
    if (!gaveta || this.aberta() === gaveta) this.aberta.set(null);
  }
}
