import { Component, computed, inject, output, signal } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { ApiService } from '../../../core/api/api.service';
import { fillTemplate, translateErrorCode, ui } from '../../../core/i18n/strings';
import { formatLocaleDate } from '../../../core/i18n/format';
import { ChannelStore } from '../../../core/services/channel.store';
import { MessageStore } from '../../../core/services/message.store';
import { PinStore } from '../../../core/services/pin.store';
import { idsEqual } from '../../../core/services/message-sync';
import { ChannelRosterMember, PinnedMessageItem } from '../../../shared/models/chat.models';
import { Avatar, Button, IconButton, Input } from '../../../shared/ui';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { IncidentBanner } from '../incident-banner/incident-banner';

@Component({
  selector: 'vc-channel-members-panel',
  standalone: true,
  imports: [Avatar, Button, IconButton, Input, EmptyState, IncidentBanner],
  template: `
    <section class="members-panel" data-testid="channel-members-panel" [attr.aria-label]="ui.channelDetails">
      <header class="members-panel__header">
        <h2>{{ ui.channelDetails }}</h2>
        <vc-icon-button [label]="ui.closePanel" (click)="close.emit()">
          <span aria-hidden="true">×</span>
        </vc-icon-button>
      </header>

      @if (!loading() && !privateChannel() && !canManage()) {
        <p class="members-panel__hint">{{ ui.channelMembersPublicHint }}</p>
      }

      <!-- Declarar um incidente e uma acao do canal, e mora com as outras. -->
      <vc-incident-banner [permiteDeclarar]="true" />

      @if (pins().length) {
        <section class="members-panel__group" data-testid="channel-details-pins">
          <p class="members-panel__group-label">{{ ui.channelPinnedSection }} · {{ pins().length }}</p>
          <ul class="members-panel__pins">
            @for (pin of pins(); track pin.messageId) {
              <li>
                <button type="button" class="members-panel__pin" (click)="openPin(pin)">
                  <span class="members-panel__pin-text">{{ pin.bodyPreview }}</span>
                  <span class="members-panel__pin-meta">{{ pin.authorName }} · {{ pinDate(pin) }}</span>
                </button>
              </li>
            }
          </ul>
        </section>
      }

      @if (loading() && !members().length) {
        <p class="members-panel__status">{{ ui.loading }}</p>
      } @else if (error() && !members().length) {
        <p class="members-panel__status" role="alert">{{ error() }}</p>
      } @else if (!members().length) {
        <vc-empty-state [title]="ui.channelMembersEmpty" [inline]="true" />
      } @else {
        @for (group of presenceGroups(); track group.key) {
          <section class="members-panel__group" [attr.data-testid]="'channel-details-' + group.key">
            <p class="members-panel__group-label">{{ group.label }} · {{ group.members.length }}</p>
            <ul class="members-panel__list">
              @for (member of group.members; track member.userId) {
                <li
                  class="members-panel__item"
                  [class.members-panel__item--away]="group.key === 'offline'"
                  data-testid="channel-member-row"
                >
                  <vc-avatar [name]="member.displayName" [size]="28" />
                  <span class="members-panel__name">{{ member.displayName }}</span>
                  @if (member.isGuest) {
                    <span class="members-panel__guest">{{ ui.channelMemberGuest }}</span>
                  }
                  @if (group.key === 'online') {
                    <span
                      class="members-panel__state"
                      [class.members-panel__state--away]="member.presence === 'away'"
                    >
                      <span class="members-panel__dot" aria-hidden="true"></span>
                      {{ member.presence === 'away' ? ui.statusAway : ui.statusAvailable }}
                    </span>
                  } @else {
                    <!-- Decorativo: um aria-label num span sem role e
                         proibido, e quem ouve a pagina ja ouviu "Offline" no
                         cabecalho deste grupo. O ponto do grupo de cima e
                         aria-hidden pela mesma razao. -->
                    <span class="members-panel__ring" aria-hidden="true"></span>
                  }
                  @if (!isSelf(member)) {
                    <div class="members-panel__actions">
                      <button type="button" data-testid="channel-member-direct" (click)="openDirect(member.userId)">
                        {{ ui.channelMembersDirect }}
                      </button>
                      @if (canManage()) {
                        <button type="button" data-testid="channel-member-remove" (click)="remove(member.userId)">
                          {{ ui.channelMembersRemove }}
                        </button>
                      }
                    </div>
                  }
                </li>
              }
            </ul>
          </section>
        }
        @if (nextCursor()) {
          <button type="button" class="members-panel__see-all" (click)="loadMore()">
            {{ seeAllLabel() }}
          </button>
        }
      }

      @if (error() && members().length) {
        <p class="members-panel__status" role="alert">{{ error() }}</p>
      }

      @if (canManage()) {
        <form class="members-panel__add" (submit)="add($event)">
          <vc-input
            controlId="vc-channel-member-search"
            [(value)]="addQuery"
            [placeholder]="ui.channelMembersSearch"
            [ariaLabel]="ui.channelMembersSearch"
          />
          @if (addQuery().trim()) {
            @if (!candidates().length) {
              <vc-empty-state [title]="ui.channelMembersSearchEmpty" [inline]="true" />
            } @else {
              <ul class="members-panel__list">
                @for (candidate of candidates(); track candidate.userId) {
                  <li class="members-panel__item">
                    <span>{{ candidate.displayName }}</span>
                    <button type="button" data-testid="channel-member-add" (click)="addUser(candidate.userId)">
                      {{ ui.channelMembersAdd }}
                    </button>
                  </li>
                }
              </ul>
            }
          }
        </form>
      }

      @if (privateChannel() && selfIsMember()) {
        <vc-button variant="ghost" type="button" testId="channel-member-leave" (click)="leave()">
          {{ ui.channelMembersLeave }}
        </vc-button>
      }
    </section>
  `,
  styleUrl: './channel-members-panel.scss',
})
export class ChannelMembersPanel {
  readonly close = output<void>();
  readonly changed = output<void>();
  readonly left = output<void>();

  private readonly api = inject(ApiService);
  private readonly channels = inject(ChannelStore);
  private readonly messages = inject(MessageStore);
  private readonly auth = inject(AuthService);
  private readonly pins_ = inject(PinStore);

  readonly ui = ui;
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly members = signal<ChannelRosterMember[]>([]);
  readonly nextCursor = signal<string | null>(null);
  readonly canManage = signal(false);
  readonly addQuery = signal('');

  readonly privateChannel = computed(() => {
    const channel = this.channels.activeChannel();
    return !!channel && (channel.isPrivate || (channel.type ?? '').toLowerCase() === 'private');
  });

  readonly pins = computed(() => this.pins_.activePins());

  /* Quem esta por perto primeiro. "Ausente" fica com os online porque a
   * pessoa esta ali: o que separa as duas listas e dar para falar agora. */
  readonly presenceGroups = computed(() => {
    const online: ChannelRosterMember[] = [];
    const offline: ChannelRosterMember[] = [];
    for (const member of this.members()) {
      (member.presence === 'online' || member.presence === 'away' ? online : offline).push(member);
    }
    const groups: { key: 'online' | 'offline'; label: string; members: ChannelRosterMember[] }[] = [];
    if (online.length) groups.push({ key: 'online', label: ui.channelOnlineNow, members: online });
    if (offline.length) groups.push({ key: 'offline', label: ui.statusOffline, members: offline });
    return groups;
  });

  readonly seeAllLabel = computed(() =>
    fillTemplate(ui.channelSeeAllMembers, { total: this.members().length }),
  );

  readonly selfIsMember = computed(() =>
    this.members().some((member) => idsEqual(member.userId, this.auth.profile()?.id)),
  );

  readonly candidates = computed(() => {
    const query = this.addQuery().trim().toLowerCase();
    if (!query) return [];
    const taken = new Set(this.members().map((member) => member.userId.toLowerCase()));
    return this.channels.members()
      .filter((member) => !taken.has(member.userId.toLowerCase()))
      .filter((member) =>
        member.displayName.toLowerCase().includes(query)
        || member.email.toLowerCase().includes(query))
      .slice(0, 8);
  });

  constructor() {
    void this.reload();
    // Os fixados sao parte dos detalhes do canal: chegam com o painel, sem
    // depender de alguem ter aberto o painel de fixados antes.
    const channelId = this.scope()?.channelId;
    if (channelId) {
      void this.pins_.loadForChannel(channelId);
    }
  }

  /** Dia e mes, como no desenho: a data completa nao cabe na linha. */
  pinDate(pin: PinnedMessageItem): string {
    return formatLocaleDate(pin.pinnedAt, undefined, { day: 'numeric', month: 'short' });
  }

  openPin(pin: PinnedMessageItem): void {
    this.messages.jumpToMessage(pin.messageId);
  }

  isSelf(member: ChannelRosterMember): boolean {
    return idsEqual(member.userId, this.auth.profile()?.id);
  }

  async loadMore(): Promise<void> {
    const cursor = this.nextCursor();
    if (!cursor) return;
    await this.fetchPage(cursor, true);
  }

  add(event: Event): void {
    event.preventDefault();
  }

  async addUser(userId: string): Promise<void> {
    const target = this.scope();
    if (!target) return;
    this.error.set(null);
    try {
      await this.api.addChannelMember(target.workspaceId, target.channelId, userId);
      this.addQuery.set('');
      await this.reload();
      await this.messages.loadChannel(target.channelId);
      this.changed.emit();
    } catch (err) {
      this.error.set(this.readError(err));
    }
  }

  async remove(userId: string): Promise<void> {
    const target = this.scope();
    if (!target) return;
    this.error.set(null);
    try {
      await this.api.removeChannelMember(target.workspaceId, target.channelId, userId);
      await this.reload();
      await this.messages.loadChannel(target.channelId);
      this.changed.emit();
    } catch (err) {
      this.error.set(this.readError(err));
    }
  }

  async leave(): Promise<void> {
    const target = this.scope();
    if (!target) return;
    this.error.set(null);
    try {
      await this.api.leaveChannel(target.workspaceId, target.channelId);
      this.left.emit();
    } catch (err) {
      this.error.set(this.readError(err));
    }
  }

  async openDirect(userId: string): Promise<void> {
    const channel = await this.channels.openDirectMessage(userId);
    if (channel) {
      await this.messages.loadChannel(channel.id);
    }
    this.close.emit();
  }

  private async reload(): Promise<void> {
    this.loading.set(true);
    this.members.set([]);
    this.nextCursor.set(null);
    if (this.channels.isDemo() || this.auth.isOfflineDemo()) {
      this.canManage.set(false);
      this.members.set(this.channels.members().map((member) => ({
        userId: member.userId,
        displayName: member.displayName,
        email: member.email,
        isGuest: false,
        presence: null,
      })));
      this.loading.set(false);
      return;
    }
    await this.fetchPage(undefined, false);
  }

  private async fetchPage(cursor: string | undefined, append: boolean): Promise<void> {
    const target = this.scope();
    if (!target) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      const page = await this.api.getChannelRoster(target.workspaceId, target.channelId, {
        cursor,
        limit: 50,
      });
      this.canManage.set(page.canManage && this.privateChannel());
      this.nextCursor.set(page.nextCursor);
      this.members.update((current) => append ? [...current, ...page.items] : page.items);
    } catch (err) {
      this.error.set(this.readError(err));
    } finally {
      this.loading.set(false);
    }
  }

  private scope(): { workspaceId: string; channelId: string } | null {
    const workspaceId = this.channels.activeWorkspace()?.id;
    const channelId = this.channels.activeChannel()?.id;
    if (!workspaceId || !channelId) return null;
    return { workspaceId, channelId };
  }

  private readError(err: unknown): string {
    if (!(err instanceof Error) || !err.message) return ui.channelMembersError;
    try {
      const body = JSON.parse(err.message) as { error?: string };
      const translated = translateErrorCode(body.error);
      return translated && translated !== body.error ? translated : ui.channelMembersError;
    } catch {
      return ui.channelMembersError;
    }
  }
}
