import { A11yModule } from '@angular/cdk/a11y';
import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { ChannelStore } from '../core/services/channel.store';
import { MessageStore } from '../core/services/message.store';
import { Button } from '../shared/ui/button/button';
import { IconButton } from '../shared/ui/icon-button/icon-button';
import { Input as VcInput } from '../shared/ui/input/input';
import { ui } from '../core/i18n/strings';

/* Os tres botoes que so existem numa conversa de grupo -- acrescentar alguem,
 * dar outro nome, sair -- e as tres caixas que eles abrem.
 *
 * Saiu do shell pela mesma razao que a busca: oito membros e cem linhas de
 * template de uma coisa que o shell nao precisa de conhecer. Aqui o estado
 * tem o tamanho do que faz, e quem le o shell deixa de atravessar isto para
 * chegar ao resto do cabecalho.
 *
 * Para fora o contrato e de dois: aberto(), para a cadeia do Escape do shell
 * saber se ha caixa aberta, e close(), para a fechar. As lojas injeta-as ele
 * proprio, como ja fazia.
 */
@Component({
  selector: 'vc-shell-dm',
  standalone: true,
  imports: [A11yModule, Button, IconButton, VcInput],
  templateUrl: './shell-dm.html',
  styleUrls: ['./shell-popover.scss', './shell-dm.scss'],
  host: {
    // Os tres botoes sao tres itens do cabecalho, nao um: um host que se
    // interpusesse mudava o espacamento entre eles e os vizinhos.
    style: 'display: contents',
  },
})
export class ShellDm {
  protected readonly ui = ui;
  protected readonly channels = inject(ChannelStore);
  private readonly messages = inject(MessageStore);

  readonly dmPanel = signal<'add' | 'rename' | 'leave' | null>(null);
  protected readonly memberQuery = signal('');
  protected readonly groupName = signal('');

  /** Ha uma caixa aberta: o Escape do shell fecha-a antes de tudo o resto. */
  readonly aberto = computed(() => this.dmPanel() !== null);

  protected readonly addableMembers = computed(() => {
    const active = this.channels.activeChannel();
    if (!active) return [];
    const taken = new Set(active.participantUserIds ?? (active.peerUserId ? [active.peerUserId] : []));
    return this.channels.peerCandidates().filter((m) => !taken.has(m.userId));
  });

  protected readonly filteredAddableMembers = computed(() => {
    const query = this.memberQuery().trim().toLowerCase();
    const members = this.addableMembers();
    if (!query) return members;
    return members.filter((member) => member.displayName.toLowerCase().includes(query));
  });

  toggleDmPanel(panel: 'add' | 'rename' | 'leave'): void {
    if (this.dmPanel() === panel) {
      this.closeDmPanel();
      return;
    }
    if (panel === 'add') {
      this.memberQuery.set('');
    }
    if (panel === 'rename') {
      this.groupName.set(this.channels.activeChannel()?.name ?? '');
    }
    this.dmPanel.set(panel);
    const focusId = panel === 'add' ? 'vc-group-dm-add-search' : panel === 'rename' ? 'vc-group-dm-rename' : null;
    if (focusId) {
      setTimeout(() => document.getElementById(focusId)?.focus(), 0);
    }
  }

  closeDmPanel(): void {
    this.dmPanel.set(null);
    this.memberQuery.set('');
  }

  /** O que o shell chama: fecha sem lhe conhecer o estado. */
  close(): void {
    this.closeDmPanel();
  }

  /* Clicar fora fecha a caixa. Estava no shell, onde era a unica coisa que
     o obrigava a saber o nome de uma classe de CSS desta peca. A caixa e
     daqui, e quem a fecha tambem. */
  @HostListener('document:pointerdown', ['$event'])
  onDocumentPointerDown(event: PointerEvent): void {
    if (!this.dmPanel()) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('.shell__dm-menu')) return;
    this.closeDmPanel();
  }

  async addGroupMember(userId: string): Promise<void> {
    const active = this.channels.activeChannel();
    if (!active) return;
    this.closeDmPanel();
    const channel = await this.channels.addGroupDmParticipants(active.id, [userId]);
    if (channel) {
      await this.messages.loadChannel(channel.id);
    }
  }

  async submitRename(event: Event): Promise<void> {
    event.preventDefault();
    const active = this.channels.activeChannel();
    const next = this.groupName().trim();
    if (!active || !next) return;
    this.closeDmPanel();
    await this.channels.renameGroupDm(active.id, next);
  }

  async leaveActiveGroup(): Promise<void> {
    const active = this.channels.activeChannel();
    if (!active) return;
    this.closeDmPanel();
    await this.channels.leaveGroupDm(active.id);
    const next = this.channels.activeChannel();
    if (next) {
      await this.messages.loadChannel(next.id);
    }
  }
}
