import { Component, HostListener, computed, effect, input, output, signal } from '@angular/core';
import {
  Channel,
  ChannelMuteAction,
  ContactSection,
  PresenceStatus,
  Space,
  SpaceGroup,
  WorkspaceMember,
} from '../../models/chat.models';
import { E2eeCreateFields } from '../e2ee-create-fields';
import { ChannelItem } from '../channel-item/channel-item';
import { Avatar } from '../avatar/avatar';
import { Button } from '../button/button';
import { Input } from '../input/input';
import { VcTooltip } from '../tooltip/tooltip';
import { displaySpaceName } from '../../../core/i18n/display';
import { fillTemplate, ui } from '../../../core/i18n/strings';
import { presenceLabel } from '../../status/user-status';
import { Checkbox } from '../../../shared/ui';
function matchesFilter(text: string, query: string): boolean {
  if (!query) return true;
  return text.toLowerCase().includes(query);
}
@Component({
  selector: 'vc-sidebar-nav',
  standalone: true,
  imports: [Avatar, Button, ChannelItem, Checkbox, E2eeCreateFields, Input, VcTooltip],
  template: `
    <nav
      class="vc-sidebar-nav vc-anim-sidebar"
      [class.vc-sidebar-nav--compact]="compact()"
      [attr.aria-label]="ui.navAria"
    >
      @if (!compact()) {
        <div class="vc-sidebar-nav__filter">
          <vc-input
            controlId="vc-nav-filter"
            [ariaLabel]="ui.navFilterAria"
            [placeholder]="ui.navFilterPh"
            [(value)]="filterQuery"
          />
          @if (canStartConversation()) {
            <button
              type="button"
              class="vc-sidebar-nav__compose"
              data-testid="nav-compose"
              [attr.aria-label]="ui.navNewConversation"
              [vcTooltip]="ui.navNewConversation"
              position="right"
              (click)="startConversation()"
            >
              <!-- Lapis SOBRE a folha: o lapis sozinho, ao lado de um campo de
                   texto, le-se "editar a busca". E a folha que diz que aqui
                   comeca algo novo. -->
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                <path d="M18.4 2.6a2 2 0 0 1 2.8 2.8L12 14.6 8 15.6l1-4z" />
              </svg>
            </button>
          }
        </div>
      }
      @if (hasFilter() && isEmpty()) {
        <p class="vc-sidebar-nav__empty" role="status">{{ fillTemplate(ui.navFilterEmpty, { query: filterQuery().trim() }) }}</p>
      }
      @if (filteredGroups().length) {
        <section class="vc-sidebar-nav__block" [attr.aria-label]="ui.navChannels">
          @if (!compact() && !showSpaceLabels()) {
            <p class="vc-sidebar-nav__label">{{ ui.navConversations }}</p>
          }
          @for (group of filteredGroups(); track group.space?.id ?? 'ungrouped') {
            <div class="vc-sidebar-nav__space">
              @if (!compact() && showSpaceLabels()) {
                <p class="vc-sidebar-nav__label">{{ displaySpaceName(group.space?.name) }}</p>
              }
              <ul>
                @for (channel of group.channels; track channel.id) {
                  <li>
                    <vc-channel-item
                      [channel]="channel"
                      [active]="channel.id === activeId()"
                      [hasDraft]="draftIds().has(channel.id)"
                      [compact]="compact()"
                      [muted]="mutedIds().has(channel.id)"
                      [channelHasOverride]="overrideIds().has(channel.id)"
                      [followAllThreads]="followAllThreadsIds().has(channel.id)"
                      (select)="select.emit(channel.id)"
                      (muteAction)="channelMuteAction.emit({ channelId: channel.id, action: $event })"
                    />
                  </li>
                }
              </ul>
            </div>
          }
          @if (canCreate() && !hasFilter() && !compact()) {
            <div class="vc-sidebar-nav__create">
              @if (!createOpen()) {
                <!-- O sinal de mais e o respiro acima: sem eles, este botao
                     lia-se como mais um canal da lista — e, com as mensagens
                     diretas logo abaixo no mesmo bloco, partia ao meio o que
                     e para ser lido de seguida. -->
                <button
                  type="button"
                  class="vc-sidebar-nav__create-toggle vc-sidebar-nav__create-toggle--acao"
                  (click)="createOpen.set(true)"
                >
                  <span class="vc-sidebar-nav__create-mais" aria-hidden="true">+</span>
                  {{ ui.navNewChannel }}
                </button>
              } @else {
                <form class="vc-sidebar-nav__form" (submit)="submitCreate($event)">
                  <vc-input
                    controlId="vc-create-channel"
                    [label]="ui.navChannelName"
                    [placeholder]="ui.navChannelNamePh"
                    [(value)]="channelName"
                  />
                  <label class="vc-sidebar-nav__select">
                    <span>{{ ui.navSpace }}</span>
                    <select [value]="selectedSpaceId()" (change)="onSpaceChange($event)">
                      <option value="">{{ ui.navNoSpace }}</option>
                      @for (space of spaces(); track space.id) {
                        <option [value]="space.id">{{ displaySpaceName(space.name) }}</option>
                      }
                      <option value="__new__">{{ ui.navNewSpace }}</option>
                    </select>
                  </label>
                  @if (selectedSpaceId() === '__new__') {
                    <vc-input
                      controlId="vc-create-space"
                      [label]="ui.navSpaceName"
                      [placeholder]="ui.navSpaceNamePh"
                      [(value)]="newSpaceName"
                    />
                  }
                  <label class="vc-sidebar-nav__select">
                    <span>{{ ui.navType }}</span>
                    <select [value]="channelType()" (change)="onTypeChange($event)">
                      <option value="Public">{{ ui.navPublic }}</option><option value="Private">{{ ui.navPrivate }}</option><option value="Topics">{{ ui.navTopics }}</option>
                      @if (canPublishAnnouncement()) {
                        <option value="Announcement">{{ ui.navAnnouncement }}</option>
                      }
                      @if (e2eeAvailable()) { <option value="ConfidentialE2EE">{{ ui.navConfidential }}</option> }
                    </select>
                  </label>
                  @if (channelType() === 'ConfidentialE2EE') {
                    <vc-e2ee-create-fields (acknowledged)="confidentialAck.set($event)" />
                  }
                  @if (createError()) {
                    <p class="vc-sidebar-nav__error" role="alert">{{ createError() }}</p>
                  }
                  <div class="vc-sidebar-nav__form-actions">
                    <vc-button type="submit" [loading]="creating()" [disabled]="creating()">{{ ui.create }}</vc-button>
                    <vc-button type="button" variant="ghost" (click)="cancelCreate()">{{ ui.cancel }}</vc-button>
                  </div>
                </form>
              }
            </div>
          }
        </section>
      }
      @if (filteredDirects().length) {
        <section class="vc-sidebar-nav__block vc-sidebar-nav__block--tight" [attr.aria-label]="ui.navRecent">
          @if (!compact() && showSpaceLabels()) {
            <p class="vc-sidebar-nav__label">{{ ui.navRecent }}</p>
          }
          <ul>
            @for (channel of filteredDirects(); track channel.id) {
              <li>
                <vc-channel-item
                  [channel]="channel"
                  [active]="channel.id === activeId()"
                  [hasDraft]="draftIds().has(channel.id)"
                  [compact]="compact()"
                  [presence]="presenceOf(channel.peerUserId)"
                  [muted]="mutedIds().has(channel.id)"
                  [channelHasOverride]="overrideIds().has(channel.id)"
                  [followAllThreads]="followAllThreadsIds().has(channel.id)"
                  (select)="select.emit(channel.id)"
                  (muteAction)="channelMuteAction.emit({ channelId: channel.id, action: $event })"
                />
              </li>
            }
          </ul>
        </section>
      }
      @if (!compact() && peopleOpen() && filteredContactSections().length) {
        <section class="vc-sidebar-nav__block" [attr.aria-label]="ui.navMembers" data-testid="contact-sections">
          <p class="vc-sidebar-nav__label">{{ ui.navMembers }}</p>
          @if (contactError()) {
            <p class="vc-sidebar-nav__error" role="alert">{{ contactError() }}</p>
          }
          @if (!personalOpen()) {
            <button
              type="button"
              class="vc-sidebar-nav__create-toggle"
              data-testid="contact-personal-create"
              (click)="personalOpen.set(true)"
            >
              {{ ui.contactsNewPersonal }}
            </button>
          } @else {
            <form class="vc-sidebar-nav__form" (submit)="submitPersonal($event)">
              <vc-input
                controlId="vc-personal-group"
                [label]="ui.contactsGroupName"
                [placeholder]="ui.contactsGroupNamePh"
                [(value)]="personalName"
              />
              <div class="vc-sidebar-nav__form-actions">
                <vc-button type="submit">{{ ui.create }}</vc-button>
                <vc-button type="button" variant="ghost" (click)="personalOpen.set(false)">{{ ui.cancel }}</vc-button>
              </div>
            </form>
          }
          <button
            type="button"
            class="vc-sidebar-nav__create-toggle"
            data-testid="group-dm-picker-toggle"
            (click)="pickerOpen.set(!pickerOpen())"
          >
            {{ pickerOpen() ? ui.navCancelConversation : ui.navNewConversation }}
          </button>
          @if (pickerOpen() && selectedIds().length) {
            <div class="vc-sidebar-nav__chips" data-testid="group-dm-picked">
              @for (member of selectedMembers(); track member.userId) {
                <button type="button" class="vc-sidebar-nav__chip" (click)="togglePick(member.userId)">
                  {{ member.displayName }}
                  <span aria-hidden="true">×</span>
                </button>
              }
            </div>
          }
          @for (section of filteredContactSections(); track sectionKey(section)) {
            <div class="vc-sidebar-nav__space" [attr.data-testid]="'contact-section'">
              <button
                type="button"
                class="vc-sidebar-nav__section-toggle"
                [attr.aria-expanded]="!isCollapsed(section)"
                [attr.aria-label]="sectionToggleLabel(section)"
                (click)="toggleSection(section)"
              >
                <span>{{ sectionTitle(section) }}</span>
                @if (section.kind === 'department' || section.kind === 'personal') {
                  <span class="vc-sidebar-nav__section-kind">
                    {{ section.kind === 'department' ? ui.contactsDepartment : ui.contactsPersonal }}
                  </span>
                }
              </button>
              @if (section.kind === 'personal' && section.groupId && !isCollapsed(section)) {
                <div class="vc-sidebar-nav__form-actions">
                  @if (renamingId() === section.groupId) {
                    <form class="vc-sidebar-nav__form" (submit)="submitRename($event, section.groupId)">
                      <vc-input
                        [controlId]="'vc-rename-' + section.groupId"
                        [label]="ui.contactsRename"
                        [(value)]="renameValue"
                      />
                      <vc-button type="submit">{{ ui.contactsRename }}</vc-button>
                    </form>
                  } @else {
                    <button type="button" class="vc-sidebar-nav__create-toggle" (click)="startRename(section)">
                      {{ ui.contactsRename }}
                    </button>
                    @if (confirmDeleteId() === section.groupId) {
                      <button type="button" class="vc-sidebar-nav__create-toggle" (click)="confirmDelete(section.groupId)">
                        {{ ui.contactsDeleteConfirm }}
                      </button>
                    } @else {
                      <button type="button" class="vc-sidebar-nav__create-toggle" (click)="confirmDeleteId.set(section.groupId)">
                        {{ ui.contactsDelete }}
                      </button>
                    }
                  }
                </div>
              }
              @if (!isCollapsed(section)) {
                @if (!section.members.length) {
                  <p class="vc-sidebar-nav__picker-hint">{{ ui.contactsEmptySection }}</p>
                }
                <ul class="vc-sidebar-nav__members">
                  @for (member of section.members; track member.userId) {
                    <li>
                      <button
                        type="button"
                        class="vc-sidebar-nav__member"
                        [attr.aria-label]="memberLabel(member)"
                        (click)="onMemberClick(member.userId)"
                      >
                        <vc-avatar [name]="member.displayName" [authPath]="member.avatarUrl" [size]="22" (click)="onProfileClick($event, member.userId)" />
                        <span
                          class="vc-presence"
                          [attr.data-status]="presenceOf(member.userId)"
                          aria-hidden="true"
                        ></span>
                        <span aria-hidden="true">@</span>
                        {{ member.displayName }}
                      </button>
                    </li>
                  }
                </ul>
                @if (section.kind === 'personal' && section.groupId) {
                  <details class="vc-sidebar-nav__people">
                    <summary>{{ ui.contactsAddPeople }}</summary>
                    @for (person of directoryMembers(); track person.userId) {
                      <vc-checkbox
                        [checked]="draftHas(section.groupId, person.userId, section)"
                        (changed)="toggleDraft(section.groupId, person.userId, section, $any($event.target).checked)"
                        [label]="person.displayName"
                      />
                    }
                    <button type="button" class="vc-sidebar-nav__create-toggle" (click)="savePeople(section.groupId)">
                      {{ ui.contactsSavePeople }}
                    </button>
                  </details>
                }
              }
            </div>
          }
          <!-- A dica e o confirmar vivem DEPOIS da lista: estavam 94px acima
               dela, de modo que se via um botao cinzento a pedir confirmacao
               antes de haver o que confirmar. Quem escolhe le de cima para
               baixo: primeiro as pessoas, depois o botao. -->
          @if (pickerOpen()) {
            <div class="vc-sidebar-nav__picker" data-testid="group-dm-picker">
              <p class="vc-sidebar-nav__picker-hint">
                {{ selectedIds().length >= 2 ? ui.navGroupDm : ui.navGroupDmHint }}
              </p>
              <vc-button
                type="button"
                testId="group-dm-open"
                [disabled]="selectedIds().length === 0"
                (click)="confirmPicker()"
              >
                {{ ui.navOpenConversation }}
              </vc-button>
            </div>
          }
        </section>
      } @else if ((compact() || peopleOpen()) && filteredMembers().length) {
        <section class="vc-sidebar-nav__block" [attr.aria-label]="ui.navMembers">
          @if (!compact()) {
            <p class="vc-sidebar-nav__label">{{ ui.navMembers }}</p>
            <button
              type="button"
              class="vc-sidebar-nav__create-toggle"
              data-testid="group-dm-picker-toggle"
              (click)="pickerOpen.set(!pickerOpen())"
            >
              {{ pickerOpen() ? ui.navCancelConversation : ui.navNewConversation }}
            </button>
            @if (pickerOpen() && selectedIds().length) {
              <div class="vc-sidebar-nav__chips" data-testid="group-dm-picked">
                @for (member of selectedMembers(); track member.userId) {
                  <button type="button" class="vc-sidebar-nav__chip" (click)="togglePick(member.userId)">
                    {{ member.displayName }}
                    <span aria-hidden="true">×</span>
                  </button>
                }
              </div>
            }
          }
          <ul class="vc-sidebar-nav__members">
            @for (member of filteredMembers(); track member.userId) {
              <li>
                <button
                  type="button"
                  class="vc-sidebar-nav__member"
                  [class.vc-sidebar-nav__member--compact]="compact()"
                  [attr.aria-label]="memberLabel(member)"
                  [vcTooltip]="compact() ? memberLabel(member) : null"
                  [tooltipDisabled]="!compact()"
                  position="right"
                  (click)="onMemberClick(member.userId)"
                >
                  @if (compact()) {
                    <span class="vc-sidebar-nav__member-initial" aria-hidden="true">
                      {{ memberInitial(member) }}
                    </span>
                  } @else {
                    <vc-avatar [name]="member.displayName" [authPath]="member.avatarUrl" [size]="22" (click)="onProfileClick($event, member.userId)" />
                    <span
                      class="vc-presence"
                      [attr.data-status]="presenceOf(member.userId)"
                      aria-hidden="true"
                    ></span>
                    <span aria-hidden="true">@</span>
                    {{ member.displayName }}
                  }
                </button>
              </li>
            }
          </ul>
          <!-- Como no bloco de cima: confirmar depois de haver o que
               confirmar, e nao antes da lista. -->
          @if (pickerOpen() && !compact()) {
            <div class="vc-sidebar-nav__picker" data-testid="group-dm-picker">
              <p class="vc-sidebar-nav__picker-hint">
                {{ selectedIds().length >= 2 ? ui.navGroupDm : ui.navGroupDmHint }}
              </p>
              <vc-button
                type="button"
                testId="group-dm-open"
                [disabled]="selectedIds().length === 0"
                (click)="confirmPicker()"
              >
                {{ ui.navOpenConversation }}
              </vc-button>
            </div>
          }
        </section>
      }
    </nav>
  `,
  styleUrl: './sidebar-nav.scss',
})
export class SidebarNav {
  readonly ui = ui;
  readonly fillTemplate = fillTemplate;
  readonly displaySpaceName = displaySpaceName;
  readonly groups = input.required<SpaceGroup[]>();
  readonly spaces = input<Space[]>([]);
  readonly directs = input<Channel[]>([]);
  readonly members = input<WorkspaceMember[]>([]);
  readonly contactSections = input<ContactSection[]>([]);
  readonly directoryMembers = input<WorkspaceMember[]>([]);
  readonly contactError = input<string | null>(null);
  readonly presence = input<Record<string, PresenceStatus>>({});
  readonly activeId = input<string | null>(null);
  readonly draftIds = input<ReadonlySet<string>>(new Set());
  readonly mutedIds = input<ReadonlySet<string>>(new Set());
  readonly overrideIds = input<ReadonlySet<string>>(new Set());
  readonly followAllThreadsIds = input<ReadonlySet<string>>(new Set());
  readonly canCreate = input(false);
  readonly canPublishAnnouncement = input(false);
  readonly e2eeAvailable = input(false);
  readonly compact = input(false);
  readonly select = output<string>();
  readonly openDm = output<string>();
  readonly openProfile = output<string>();
  readonly openGroup = output<string[]>();
  readonly channelMuteAction = output<{ channelId: string; action: ChannelMuteAction }>();
  readonly createChannel = output<{
    name: string;
    type: string;
    spaceId?: string | null;
    newSpaceName?: string;
  }>();
  readonly createPersonalGroup = output<string>();
  readonly renamePersonalGroup = output<{ groupId: string; name: string }>();
  readonly deletePersonalGroup = output<string>();
  readonly savePersonalMembers = output<{ groupId: string; userIds: string[] }>();
  readonly filterQuery = signal('');
  readonly filterOpen = signal(false);
  readonly createOpen = signal(false);
  readonly creating = signal(false);
  readonly createError = signal<string | null>(null);
  readonly channelName = signal('');
  readonly newSpaceName = signal('');
  readonly selectedSpaceId = signal('');
  readonly channelType = signal('Public');
  readonly confidentialAck = signal(false);
  readonly pickerOpen = signal(false);

  /* The picker lives inside the members section, which only renders when there
     is someone to pick. Without this guard the button would open nothing. */
  /* Em repouso a rail e Conversas e Ferramentas, como no desenho. O diretorio
   * de pessoas nao fica aberto competindo com as conversas: ele vem quando se
   * pede, pelo filtro ou pelo botao de compor ao lado dele. */
  /* Na rail estreita nao ha filtro nem botao de compor: as caras continuam
   * sendo o unico caminho para uma conversa nova, e por isso ficam. */
  readonly peopleOpen = computed(
    () => this.hasFilter() || this.pickerOpen() || this.personalOpen(),
  );

  readonly canStartConversation = computed(
    () => this.members().length > 0 || this.contactSections().length > 0,
  );

  startConversation(): void {
    // A filter in place can hide the very section the picker sits in.
    this.filterQuery.set('');
    this.pickerOpen.set(true);
    queueMicrotask(() => {
      // O ?. no metodo nao e paranoia: o jsdom nao implementa scrollIntoView,
      // e a chamada corre fora do teste -- num microtask e num handler de
      // tecla -- onde a excecao escapa e so aparece no fim da suite, como
      // "unhandled error", com o aviso de que pode dar falso positivo.
      document
        .querySelector('[data-testid="group-dm-picker"]')
        ?.scrollIntoView?.({ block: 'nearest' });
    });
  }
  readonly personalOpen = signal(false);
  readonly personalName = signal('');
  readonly renamingId = signal<string | null>(null);
  readonly renameValue = signal('');
  readonly confirmDeleteId = signal<string | null>(null);
  /* A space name only tells you something when there is a choice of space.
   * With one named space the labels are noise, and the rail reads as the
   * screens draw it: a single "Conversas", channels and DMs together. */
  readonly showSpaceLabels = computed(
    () => this.filteredGroups().filter((group) => group.space).length > 1,
  );

  readonly collapsed = signal<ReadonlySet<string>>(new Set());
  readonly peopleDraft = signal<Record<string, string[]>>({});
  readonly selectedIds = signal<string[]>([]);
  readonly selectedMembers = computed(() =>
    this.members().filter((m) => this.selectedIds().includes(m.userId)),
  );
  readonly hasFilter = computed(() => this.filterQuery().trim().length > 0);
  readonly filteredGroups = computed(() => {
    const q = this.filterQuery().trim().toLowerCase();
    return this.groups()
      .map((group) => ({
        ...group,
        channels: group.channels.filter((ch) => matchesFilter(ch.name, q)),
      }))
      .filter((group) => group.channels.length > 0);
  });

  readonly filteredDirects = computed(() => {
    const q = this.filterQuery().trim().toLowerCase();
    return this.directs().filter((ch) => matchesFilter(ch.name, q));
  });

  readonly filteredMembers = computed(() => {
    const q = this.filterQuery().trim().toLowerCase();
    return this.members().filter((m) => matchesFilter(m.displayName, q));
  });

  readonly filteredContactSections = computed(() => {
    const q = this.filterQuery().trim().toLowerCase();
    return this.contactSections()
      .map((section) => {
        const title = (section.name ?? '').toLowerCase();
        const titleHit = !q || title.includes(q);
        return {
          ...section,
          members: section.members.filter(
            (member) => titleHit || matchesFilter(member.displayName, q),
          ),
        };
      })
      .filter((section) => section.members.length > 0 || (!q && !!section.groupId));
  });

  readonly isEmpty = computed(
    () =>
      this.filteredGroups().length === 0
      && this.filteredDirects().length === 0
      && this.filteredMembers().length === 0
      && this.filteredContactSections().length === 0,
  );

  constructor() {
    effect(() => {
      if (this.compact()) {
        this.filterQuery.set('');
        this.filterOpen.set(false);
        this.cancelCreate();
      }
    });
  }

  @HostListener('window:keydown', ['$event'])
  onGlobalKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || !this.hasFilter()) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.id === 'vc-nav-filter') {
      this.clearFilter(event);
    }
  }

  presenceOf(userId: string | undefined): PresenceStatus {
    if (!userId) return 'offline';
    return this.presence()[userId] ?? 'offline';
  }

  memberInitial(member: WorkspaceMember): string {
    const trimmed = member.displayName.trim();
    return trimmed ? trimmed.charAt(0) : '?';
  }

  /* O botao tem aria-label, e um elemento com aria-label faz o leitor de
     tela ignorar o que esta dentro dele: o ponto de presenca aqui nao tem
     como se anunciar por si. Entra no rotulo, que serve tambem de dica na
     barra estreita -- ali a cor era a unica pista de quem estava la. */
  memberLabel(member: WorkspaceMember): string {
    const nome = fillTemplate(ui.navMessageTo, { name: member.displayName });
    return `${nome}, ${presenceLabel(this.presenceOf(member.userId))}`;
  }

  sectionKey(section: ContactSection): string {
    return section.groupId ?? 'ungrouped';
  }

  sectionTitle(section: ContactSection): string {
    return section.name?.trim() || ui.contactsUngrouped;
  }

  sectionToggleLabel(section: ContactSection): string {
    const name = this.sectionTitle(section);
    return fillTemplate(this.isCollapsed(section) ? ui.contactsExpand : ui.contactsCollapse, { name });
  }

  isCollapsed(section: ContactSection): boolean {
    return this.collapsed().has(this.sectionKey(section));
  }

  toggleSection(section: ContactSection): void {
    const key = this.sectionKey(section);
    this.collapsed.update((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  submitPersonal(event: Event): void {
    event.preventDefault();
    const name = this.personalName().trim();
    if (!name) return;
    this.createPersonalGroup.emit(name);
    this.personalName.set('');
    this.personalOpen.set(false);
  }

  startRename(section: ContactSection): void {
    if (!section.groupId) return;
    this.renamingId.set(section.groupId);
    this.renameValue.set(section.name ?? '');
    this.confirmDeleteId.set(null);
  }

  submitRename(event: Event, groupId: string): void {
    event.preventDefault();
    const name = this.renameValue().trim();
    if (!name) return;
    this.renamePersonalGroup.emit({ groupId, name });
    this.renamingId.set(null);
  }

  confirmDelete(groupId: string): void {
    this.deletePersonalGroup.emit(groupId);
    this.confirmDeleteId.set(null);
  }

  draftHas(groupId: string, userId: string, section: ContactSection): boolean {
    const draft = this.peopleDraft()[groupId];
    const ids = draft ?? section.members.map((member) => member.userId);
    return ids.includes(userId);
  }

  toggleDraft(groupId: string, userId: string, section: ContactSection, checked: boolean): void {
    const current = this.peopleDraft()[groupId] ?? section.members.map((member) => member.userId);
    const next = checked ? [...current, userId] : current.filter((id) => id !== userId);
    this.peopleDraft.update((drafts) => ({ ...drafts, [groupId]: [...new Set(next)] }));
  }

  savePeople(groupId: string): void {
    const section = this.contactSections().find((item) => item.groupId === groupId);
    const ids = this.peopleDraft()[groupId] ?? section?.members.map((member) => member.userId) ?? [];
    this.savePersonalMembers.emit({ groupId, userIds: ids });
  }

  onMemberClick(userId: string): void {
    if (this.pickerOpen()) {
      this.togglePick(userId);
      return;
    }
    this.openDm.emit(userId);
  }

  onProfileClick(event: Event, userId: string): void {
    event.stopPropagation();
    event.preventDefault();
    this.openProfile.emit(userId);
  }

  togglePick(userId: string): void {
    this.selectedIds.update((ids) =>
      ids.includes(userId) ? ids.filter((id) => id !== userId) : [...ids, userId],
    );
  }

  confirmPicker(): void {
    const ids = this.selectedIds();
    if (ids.length >= 2) {
      this.openGroup.emit(ids);
    } else if (ids.length === 1) {
      this.openDm.emit(ids[0]);
    }
    this.pickerOpen.set(false);
    this.selectedIds.set([]);
  }

  clearFilter(event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.filterQuery.set('');
    this.filterOpen.set(false);
    (document.getElementById('vc-nav-filter') as HTMLInputElement | null)?.blur();
  }

  onSpaceChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.selectedSpaceId.set(value);
  }

  onTypeChange(event: Event): void {
    this.channelType.set((event.target as HTMLSelectElement).value);
    this.confidentialAck.set(false);
  }

  cancelCreate(): void {
    this.createOpen.set(false);
    this.createError.set(null);
    this.channelName.set('');
    this.newSpaceName.set('');
    this.selectedSpaceId.set('');
    this.channelType.set('Public');
  }

  async submitCreate(event: Event): Promise<void> {
    event.preventDefault();
    const name = this.channelName().trim();
    if (!name) {
      this.createError.set(ui.navNeedChannelName);
      return;
    }
    if (this.selectedSpaceId() === '__new__' && !this.newSpaceName().trim()) {
      this.createError.set(ui.navNeedSpaceName);
      return;
    }
    if (this.channelType() === 'ConfidentialE2EE' && !this.confidentialAck()) {
      this.createError.set(ui.e2eeAcknowledge);
      return;
    }

    this.creating.set(true);
    this.createError.set(null);
    try {
      this.createChannel.emit({
        name,
        type: this.channelType(),
        spaceId: this.selectedSpaceId() === '__new__' || !this.selectedSpaceId()
          ? null
          : this.selectedSpaceId(),
        newSpaceName: this.selectedSpaceId() === '__new__' ? this.newSpaceName().trim() : undefined,
      });
      this.cancelCreate();
    } catch (err) {
      this.createError.set(err instanceof Error ? err.message : ui.navCreateChannelError);
    } finally {
      this.creating.set(false);
    }
  }
}
