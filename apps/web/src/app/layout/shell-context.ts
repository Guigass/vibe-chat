import { Component, effect, inject, input, output } from '@angular/core';
import { ui } from '../core/i18n/strings';
import { ChannelStore } from '../core/services/channel.store';
import { CommitmentStore } from '../core/services/commitment.store';
import { TaskStore } from '../core/services/task.store';
import { FormStore } from '../core/services/form.store';
import { KnowledgeStore } from '../core/services/knowledge.store';
import { FollowedThreadsStore } from '../core/services/followed-threads.store';
import { InboxStore } from '../core/services/inbox.store';
import { NotificationPreferencesStore } from '../core/services/notification-preferences.store';
import { PinStore } from '../core/services/pin.store';
import { SavedStore } from '../core/services/saved.store';
import { ThreadStore } from '../core/services/thread.store';
import { ChannelMembersPanel } from '../features/chat/channel-members-panel/channel-members-panel';
import { CommitmentPanel } from '../features/chat/commitment-panel/commitment-panel';
import { TaskPanel } from '../features/chat/task-panel/task-panel';
import { FormPanel } from '../features/chat/form-panel/form-panel';
import { KnowledgePanel } from '../features/chat/knowledge-panel/knowledge-panel';
import { FollowedThreadsPanel } from '../features/chat/followed-threads-panel/followed-threads-panel';
import { InboxPanel } from '../features/chat/inbox-panel/inbox-panel';
import { NotificationPreferencesPanel } from '../features/chat/notification-preferences-panel/notification-preferences-panel';
import { PinsPanel } from '../features/chat/pins-panel/pins-panel';
import { SavedPanel } from '../features/chat/saved-panel/saved-panel';
import { ThreadPanel } from '../features/chat/thread-panel/thread-panel';
import { MemberProfileDrawer } from '../features/chat/member-profile/member-profile-drawer';
import { MemberProfileStore } from '../core/services/member-profile.store';

@Component({
  selector: 'vc-shell-context',
  standalone: true,
  imports: [
    MemberProfileDrawer,
    ThreadPanel,
    ChannelMembersPanel,
    InboxPanel,
    SavedPanel,
    FollowedThreadsPanel,
    PinsPanel,
    NotificationPreferencesPanel,
    CommitmentPanel,
    TaskPanel,
    FormPanel,
    KnowledgePanel,
  ],
  template: `
    <!-- O perfil vem primeiro porque e sempre o resultado de um clique
         explicito num avatar ou num nome: quem o pede acabou de o pedir. O
         painel que estava aberto volta assim que ele fecha. -->
    @if (perfil.openUserId()) {
      <aside class="shell__context vc-anim-sidebar" [attr.aria-label]="ui.profileTitle">
        <vc-member-profile-drawer />
      </aside>
    } @else if (threads.open()) {
      <aside class="shell__context vc-anim-sidebar" [attr.aria-label]="ui.thread">
        <vc-thread-panel />
      </aside>
    } @else if (membersOpen()) {
      <aside class="shell__context vc-anim-sidebar" [attr.aria-label]="ui.channelMembers">
        <vc-channel-members-panel
          (close)="membersClose.emit()"
          (changed)="membersChanged.emit()"
          (left)="membersLeft.emit()"
        />
      </aside>
    } @else if (inbox.panelOpen()) {
      <aside class="shell__context vc-anim-sidebar" [attr.aria-label]="ui.inboxTitle">
        <vc-inbox-panel />
      </aside>
    } @else if (saved.panelOpen()) {
      <aside class="shell__context vc-anim-sidebar" [attr.aria-label]="ui.savedMessages">
        <vc-saved-panel />
      </aside>
    } @else if (followed.panelOpen()) {
      <aside class="shell__context vc-anim-sidebar" [attr.aria-label]="ui.channelFollowedThreads">
        <vc-followed-threads-panel />
      </aside>
    } @else if (pins.panelOpen()) {
      <aside class="shell__context vc-anim-sidebar" [attr.aria-label]="ui.pinnedMessages">
        <vc-pins-panel
          (close)="pins.closePanel()"
          (jump)="pins.jumpToPin($event)"
          (unpin)="onUnpin($event.messageId)"
        />
      </aside>
    } @else if (commitments.panelOpen()) {
      <aside class="shell__context vc-anim-sidebar" [attr.aria-label]="ui.commitmentPanel">
        <vc-commitment-panel />
      </aside>
    } @else if (tasks.panelOpen()) {
      <aside class="shell__context vc-anim-sidebar" [attr.aria-label]="ui.taskPanel">
        <vc-task-panel />
      </aside>
    } @else if (forms.panelOpen()) {
      <aside class="shell__context vc-anim-sidebar" [attr.aria-label]="ui.formPanel">
        <vc-form-panel />
      </aside>
    } @else if (knowledge.panelOpen()) {
      <aside class="shell__context vc-anim-sidebar" [attr.aria-label]="ui.knowledgePanel">
        <vc-knowledge-panel />
      </aside>
    } @else if (prefs.panelOpen()) {
      <aside class="shell__context vc-anim-sidebar" [attr.aria-label]="ui.settings">
        <vc-notification-preferences-panel />
      </aside>
    }
  `,
  /* Este estilo estava no shell.page.scss, e a aside nasce aqui: a regra
     nunca lhe chegou. Medido na tela, o painel de contexto estava em
     display:block, sem borda esquerda e sem fundo proprio -- encostado a
     conversa, sem nada a separa-los. */
  styles: `
    .shell__context {
      display: flex;
      flex-direction: column;
      border-left: 1px solid var(--vc-border);
      background: var(--vc-surface-elevated);
      min-height: 0;
      min-width: 0;
      height: 100%;
      overflow: hidden;
    }
    .shell__context > vc-member-profile-drawer,
    .shell__context > vc-thread-panel,
    .shell__context > vc-pins-panel,
    .shell__context > vc-saved-panel,
    .shell__context > vc-channel-members-panel,
    .shell__context > vc-notification-preferences-panel {
      flex: 1 1 auto;
      min-height: 0;
      min-width: 0;
    }
  `,
})
export class ShellContext {
  readonly ui = ui;
  readonly membersOpen = input(false);
  readonly membersClose = output<void>();
  readonly membersChanged = output<void>();
  readonly membersLeft = output<void>();
  readonly perfil = inject(MemberProfileStore);
  readonly threads = inject(ThreadStore);
  readonly inbox = inject(InboxStore);
  readonly saved = inject(SavedStore);
  readonly followed = inject(FollowedThreadsStore);
  readonly pins = inject(PinStore);
  readonly prefs = inject(NotificationPreferencesStore);
  readonly commitments = inject(CommitmentStore);
  readonly tasks = inject(TaskStore);
  readonly forms = inject(FormStore);
  readonly knowledge = inject(KnowledgeStore);
  private readonly channels = inject(ChannelStore);

  constructor() {
    /* So cabe um painel de cada vez nesta coluna, e quem o pede por ultimo
       ganha. Os Detalhes do canal eram a excecao: vivem num signal do shell,
       nao num store, e por isso os dez metodos do nav-shortcuts -- cada um a
       fechar os outros nove a mao -- esqueciam-se sempre deste. Com os
       Detalhes abertos, clicar em Conhecimento na barra lateral nao fazia
       nada: a cadeia de @else if poe os Detalhes primeiro, e a regra antiga
       ainda mandava fechar o Conhecimento por haver "outro aberto". Era o
       contrario do que o utilizador pediu. Aqui ve-se os dois lados, e por
       isso e aqui que se resolve: abriu-se uma ferramenta, os Detalhes
       saem. */
    effect(() => {
      const ferramentaAberta = this.threads.open()
        || this.inbox.panelOpen()
        || this.saved.panelOpen()
        || this.followed.panelOpen()
        || this.pins.panelOpen()
        || this.commitments.panelOpen()
        || this.tasks.panelOpen()
        || this.forms.panelOpen()
        || this.prefs.panelOpen()
        || this.knowledge.panelOpen();
      if (ferramentaAberta && this.membersOpen()) {
        this.membersClose.emit();
      }
    });
  }

  async onUnpin(messageId: string): Promise<void> {
    const channelId = this.channels.activeChannelId();
    if (!channelId) return;
    await this.pins.unpinMessage(channelId, messageId);
  }
}
