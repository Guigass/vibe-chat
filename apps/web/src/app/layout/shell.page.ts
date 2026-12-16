import { Component, DestroyRef, HostListener, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, ActivatedRoute } from '@angular/router';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { A11yModule } from '@angular/cdk/a11y';
import { AuthService } from '../core/auth/auth.service';
import { ApiService } from '../core/api/api.service';
import { ChannelStore } from '../core/services/channel.store';
import { ChatHubService } from '../core/services/chat-hub.service';
import { MessageStore } from '../core/services/message.store';
import { ThreadStore } from '../core/services/thread.store';
import { PinStore } from '../core/services/pin.store';
import { SavedStore } from '../core/services/saved.store';
import { FollowedThreadsStore } from '../core/services/followed-threads.store';
import { PushNotificationService } from '../core/services/push-notification.service';
import { NotificationPreferencesStore } from '../core/services/notification-preferences.store';
import { UserStatusStore } from '../core/services/user-status.store';
import { ShellDialogs } from './shell-dialogs';
import { MemberProfileStore } from '../core/services/member-profile.store';
import { VisualPreferenceService } from '../core/services/visual-preference.service';
import { ChannelList } from '../features/chat/channel-list/channel-list';
import { Composer } from '../features/chat/composer/composer'; import { Timeline } from '../features/chat/timeline/timeline';
import { TopicBoard } from '../features/chat/topic-board/topic-board';
import { ShellContext } from './shell-context';
import { InboxStore } from '../core/services/inbox.store';
import { CommitmentStore } from '../core/services/commitment.store';
import { TaskStore } from '../core/services/task.store';
import { FormStore } from '../core/services/form.store';
import { KnowledgeStore } from '../core/services/knowledge.store';
import { SuggestReplyButton } from '../features/ai/suggest-reply-button';
import { SummarizeButton } from '../features/ai/summarize-button';
import {
  SearchAttachmentHit,
  SearchChannelHit,
  SearchMessageHit,
  SearchPersonHit,
  WorkspaceMember,
} from '../shared/models/chat.models';
import {
  applySearchOperator,
  hasSearchFilter,
  highlightSearchPreview,
  parseSearchQuery,
  removeSearchChip,
  type SearchChip,
  type SearchSort,
} from '../shared/search/search-query';
import { readRecentSearches, writeRecentSearch } from '../shared/search/search-recent';
import { CommandPalette } from '../features/chat/command-palette/command-palette';
import { SemanticSearchPanel } from './semantic-search-panel';
import { CommandPaletteService } from '../core/services/command-palette.service';
import {
  cycleChannel,
  isEditableTarget,
  matchGlobalShortcut,
} from '../shared/command-palette/palette';
import {
  ConnectionBanner,
  DensityControl,
  Avatar,
  Button,
  IconButton,
  Input,
  ThemeToggle,
  UpdateBanner,
  PushOptInBanner,
  InAppNoticeBanner,
  provideVcTooltipDefaults,
  provideVcTooltipGroup,
} from '../shared/ui';
import { AttachmentQueueService } from '../features/chat/composer/attachment-queue.service';
import { collectFilesFromDataTransfer } from '../features/chat/composer/attachment-upload';
import { hasAdminDashboard } from '../features/admin/admin-permissions';
import {
  defaultContextOpen,
  defaultSidebarOpen,
  readNavCompact,
  SHELL_NARROW_MEDIA_QUERY,
  writeContextOpen,
  writeNavCompact,
} from './shell-viewport';
import { LocaleService } from '../core/i18n/locale.service';
import { ui, fillTemplate } from '../core/i18n/strings';
import { pluralCount } from '../core/i18n/format';
import { DlpBadge } from './dlp-badge'; import { BridgeBanner } from './bridge-banner'; import { FederationBanner } from './federation-banner'; import { E2eeBanner } from './e2ee-banner'; import { HuddleControl } from './huddle-control';
@Component({
  selector: 'vc-shell-page',
  standalone: true,
  imports: [
    A11yModule,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    RouterLink,
    RouterLinkActive,
    ChannelList,
    Timeline, Composer, TopicBoard, DlpBadge, BridgeBanner, FederationBanner, E2eeBanner, HuddleControl,
    ShellContext,
    SummarizeButton,
    SuggestReplyButton,
    ConnectionBanner,
    UpdateBanner,
    PushOptInBanner,
    InAppNoticeBanner,
    ThemeToggle,
    DensityControl,
    Avatar,
    Button,
    IconButton,
    Input,
    ShellDialogs,
    /* A diretiva saiu dos imports: o template do shell nao a usa, e cada
       build avisava NG8113. Os dois provide* ficam — descem para os filhos,
       que a usam. */
    CommandPalette, SemanticSearchPanel,
  ],
  providers: [provideVcTooltipDefaults(), ...provideVcTooltipGroup()],
  templateUrl: './shell.page.html',
  styleUrl: './shell.page.scss',
})
export class ShellPage implements OnInit, OnDestroy {
  readonly auth = inject(AuthService);
  readonly channels = inject(ChannelStore);
  readonly messages = inject(MessageStore);
  readonly threads = inject(ThreadStore);
  readonly pins = inject(PinStore);
  readonly saved = inject(SavedStore);
  readonly followedThreads = inject(FollowedThreadsStore);
  readonly hub = inject(ChatHubService);
  readonly push = inject(PushNotificationService);
  readonly notificationPrefs = inject(NotificationPreferencesStore);
  readonly inbox = inject(InboxStore);
  readonly commitments = inject(CommitmentStore);
  readonly tasks = inject(TaskStore);
  readonly forms = inject(FormStore);
  readonly knowledge = inject(KnowledgeStore);
  readonly userStatus = inject(UserStatusStore);
  private readonly profiles = inject(MemberProfileStore);
  private readonly api = inject(ApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly attachments = inject(AttachmentQueueService);
  private readonly destroyRef = inject(DestroyRef);
  readonly palette = inject(CommandPaletteService);
  private readonly locales = inject(LocaleService);
  private readonly visual = inject(VisualPreferenceService);
  readonly ui = ui;
  readonly dmPanel = signal<'add' | 'rename' | 'leave' | null>(null);
  readonly statusEditorOpen = signal(false);
  readonly confirmingReport = signal(false);
  readonly confirmingAdminClear = signal(false);
  readonly memberQuery = signal('');
  readonly inviteOpen = signal(false);
  readonly inviteEmail = signal('');
  readonly inviteDays = signal('7');
  readonly inviteUrl = signal<string | null>(null);
  readonly inviteError = signal<string | null>(null);
  readonly inviteBusy = signal(false);
  readonly membersOpen = signal(false);
  /** First faces of the channel, for the header stack the screens show. */
  readonly memberFaces = signal<{ userId: string; displayName: string }[]>([]);
  readonly memberCount = signal<number | null>(null);
  readonly showChannelMembers = computed(() => {
    const channel = this.channels.activeChannel();
    if (!channel || channel.isDirect || channel.isGroupDm) return false;
    const type = (channel.type ?? '').toLowerCase();
    return type !== 'direct' && type !== 'groupdm' && type !== 'group';
  });
  readonly groupName = signal('');
  readonly addableMembers = computed(() => {
    const active = this.channels.activeChannel();
    if (!active) return [];
    const taken = new Set(active.participantUserIds ?? (active.peerUserId ? [active.peerUserId] : []));
    return this.channels.peerCandidates().filter((m) => !taken.has(m.userId));
  });
  readonly filteredAddableMembers = computed(() => {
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
  toggleInvitePanel(): void {
    if (this.inviteOpen()) {
      this.closeInvitePanel();
      return;
    }
    this.inviteOpen.set(true);
    this.inviteUrl.set(null);
    this.inviteError.set(null);
    this.inviteEmail.set('');
    this.inviteDays.set('7');
  }
  closeInvitePanel(): void {
    this.inviteOpen.set(false);
    this.inviteUrl.set(null);
    this.inviteError.set(null);
    this.inviteBusy.set(false);
  }
  inviteAbsoluteUrl(): string {
    const path = this.inviteUrl();
    if (!path) return '';
    return `${window.location.origin}${path}`;
  }
  async copyInviteLink(): Promise<void> {
    const url = this.inviteAbsoluteUrl();
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      this.inviteError.set(url);
    }
  }

  async submitInvite(event: Event): Promise<void> {
    event.preventDefault();
    const workspaceId = this.channels.activeWorkspace()?.id;
    const channelId = this.channels.activeChannel()?.id;
    if (!workspaceId || !channelId) return;
    this.inviteBusy.set(true);
    this.inviteError.set(null);
    try {
      const days = Number.parseInt(this.inviteDays() || '7', 10);
      const created = await this.api.createChannelInvite(workspaceId, channelId, {
        email: this.inviteEmail().trim() || undefined,
        expiresInDays: Number.isFinite(days) ? days : 7,
      });
      this.inviteUrl.set(created.url);
      const current = this.channels.activeChannel();
      if (current) {
        this.channels.patchChannel(current.id, { hasGuests: current.hasGuests });
      }
    } catch (err) {
      this.inviteError.set(err instanceof Error ? err.message : ui.guestExpired);
    } finally {
      this.inviteBusy.set(false);
    }
  }

  closeDmPanel(): void {
    this.dmPanel.set(null);
    this.memberQuery.set('');
  }

  memberCountLabel(): string {
    const count = this.memberCount();
    if (count === null) return this.ui.channelMembers;
    return pluralCount(count, 'member');
  }

  toggleMembersPanel(): void {
    const aberto = this.membersOpen();
    this.closeContextPanels();
    writeContextOpen(!aberto);
    if (!aberto) this.membersOpen.set(true);
  }

  closeMembersPanel(): void {
    this.membersOpen.set(false);
    writeContextOpen(false);
  }

  onMembersChanged(): void {
    this.refreshMemberCount();
  }

  async onLeftChannel(): Promise<void> {
    this.membersOpen.set(false);
    const workspaceId = this.channels.activeWorkspace()?.id;
    if (workspaceId) {
      await this.channels.selectWorkspace(workspaceId);
    }
    const active = this.channels.activeChannel();
    if (active) {
      await this.messages.loadChannel(active.id);
    }
  }

  private refreshMemberCount(): void {
    const channel = this.channels.activeChannel();
    const workspace = this.channels.activeWorkspace();
    if (!channel || !workspace || !this.showChannelMembers()) {
      this.memberCount.set(null);
      return;
    }
    if (this.channels.isDemo() || this.auth.isOfflineDemo()) {
      const demo = this.channels.members();
      this.memberCount.set(demo.length);
      this.memberFaces.set(demo.slice(0, 3).map((m) => ({ userId: m.userId, displayName: m.displayName })));
      return;
    }
    const channelId = channel.id;
    // Three, because the stack shows three faces and then a count.
    void this.api.getChannelRoster(workspace.id, channelId, { limit: 3 }).then((page) => {
      if (this.channels.activeChannel()?.id === channelId) {
        this.memberCount.set(page.total);
        this.memberFaces.set(page.items.map((m) => ({ userId: m.userId, displayName: m.displayName })));
      }
    }).catch(() => {
      if (this.channels.activeChannel()?.id === channelId) {
        this.memberCount.set(null);
        this.memberFaces.set([]);
      }
    });
  }

  groupDmCountLabel(): string {
    const count = this.channels.activeChannel()?.participantCount ?? 0;
    return count === 1
      ? this.ui.groupDmOne
      : this.ui.groupDmCount.replace('%count%', String(count));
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

  pinCountLabel(count: number): string {
    return pluralCount(count, 'pin');
  }

  resultCountLabel(count: number): string {
    return pluralCount(count, 'result');
  }

  /** UX-003: tracks max-width 960px; sidebar starts collapsed on narrow. */
  readonly narrowViewport = signal(false);
  readonly sidebarOpen = signal(true);
  /** B-184: icon-only desktop rail; persisted in localStorage. */
  readonly navCompact = signal(readNavCompact());
  readonly fileDragActive = signal(false);
  readonly search = signal('');
  readonly searchFocused = signal(false);
  /** So conta na tela estreita, onde a busca recolhe numa lupa. */
  readonly searchExpanded = signal(false);
  readonly searchResults = signal<SearchMessageHit[]>([]);
  readonly searchChannels = signal<SearchChannelHit[]>([]);
  readonly searchPeople = signal<SearchPersonHit[]>([]);
  readonly searchAttachments = signal<SearchAttachmentHit[]>([]);
  readonly searchLoading = signal(false);
  readonly searchError = signal<string | null>(null);
  readonly searchOpen = signal(false);
  readonly searchScope = signal<'workspace' | 'channel'>('workspace');
  readonly searchSort = signal<SearchSort>('relevance');
  readonly searchTotal = signal(0);
  readonly searchCursor = signal<string | null>(null);
  readonly searchRecent = signal<string[]>([]);
  readonly parsedSearch = computed(() => parseSearchQuery(this.search()));
  readonly searchChips = computed(() => this.parsedSearch().chips);
  readonly searchSuggestions = computed(() => this.buildSearchSuggestions());
  readonly searchGroups = computed(() => this.groupSearchHits(this.searchResults()));
  readonly searchHasHits = computed(
    () =>
      this.searchResults().length > 0 ||
      this.searchChannels().length > 0 ||
      this.searchPeople().length > 0 ||
      this.searchAttachments().length > 0,
  );
  readonly searchCanRun = computed(() => {
    const parsed = this.parsedSearch();
    return parsed.term.length >= 2 || hasSearchFilter(parsed);
  });
  readonly canAccessAdmin = computed(() =>
    this.channels.workspaces().some((workspace) => hasAdminDashboard(workspace.role)),
  );
  readonly profileName = computed(() => this.auth.profile()?.name || this.ui.you);
  readonly ownStatusLine = computed(() => this.userStatus.lineOf(this.auth.profile()?.id) || this.ui.statusEmpty);
  readonly ownStatusLabel = computed(() => this.userStatus.labelOf(this.auth.profile()?.id) || this.ui.statusEmpty);
  readonly peerUserId = computed(() => {
    const channel = this.channels.activeChannel();
    return channel?.isDirect ? channel.peerUserId ?? null : null;
  });
  readonly peerStatusLine = computed(() => this.userStatus.lineOf(this.peerUserId()));
  readonly canModerateStatus = computed(() => {
    const role = this.channels.activeWorkspace()?.role;
    return role === 'Admin' || role === 'WorkspaceOwner' || role === 'PlatformOwner';
  });
  /** Second line of the rail's brand block: who is around, as drawn. Null
   * until the directory has loaded, so the line never reads "0 de 0 online". */
  readonly spacePresenceLabel = computed(() => {
    const members = this.channels.members();
    if (!members.length) return null;
    const presence = this.channels.presence();
    const online = members.filter((m) => presence[m.userId] === 'online').length;
    return fillTemplate(ui.spacePresence, { online, total: members.length });
  });

  /** Workspace select: expanded rail only, and only when there is a choice. */
  readonly showWorkspaceSelector = computed(
    () => this.channels.workspaces().length > 1 && !(this.navCompact() && !this.narrowViewport()),
  );

  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private searchSeq = 0;
  private lastChannelId: string | null = null;
  private unsubPresence: (() => void) | null = null;
  private fileDragDepth = 0;

  constructor() {
    this.bindNarrowViewport();

    effect(() => {
      const channelId = this.channels.activeChannelId() ?? null;
      if (this.lastChannelId !== null && this.lastChannelId !== channelId) {
        this.closeDmPanel();
        this.closeContextPanels();
        // Narrow overlay: free the timeline after a channel/DM pick.
        if (this.narrowViewport()) {
          this.sidebarOpen.set(false);
        }
      }
      this.lastChannelId = channelId;
      this.refreshMemberCount();
      // The screens show the channel with its context panel open; honour that
      // on a wide screen unless this person has closed it before.
      if (channelId && this.showChannelMembers() && defaultContextOpen(window.innerWidth)) {
        this.membersOpen.set(true);
      }
      if (channelId) {
        void this.pins.loadForChannel(channelId);
      }
    });

    effect(() => {
      const workspaceId = this.channels.activeWorkspace()?.id ?? null;
      void this.saved.loadForWorkspace(workspaceId);
      void this.followedThreads.loadForWorkspace(workspaceId);
    });

    effect(() => {
      const raw = this.search();
      const parsed = parseSearchQuery(raw);
      const workspaceId = this.channels.activeWorkspace()?.id;
      const canRun = parsed.term.length >= 2 || hasSearchFilter(parsed);
      this.searchSort();
      this.searchScope();
      if (this.searchTimer) {
        clearTimeout(this.searchTimer);
        this.searchTimer = null;
      }

      if (!workspaceId || !canRun || this.auth.isOfflineDemo() || this.channels.isDemo()) {
        this.clearSearchHits();
        this.searchError.set(null);
        this.searchLoading.set(false);
        this.searchOpen.set(this.searchFocused());
        return;
      }

      this.searchLoading.set(true);
      this.searchOpen.set(true);
      const seq = ++this.searchSeq;
      this.searchTimer = setTimeout(() => {
        void this.runSearch(workspaceId, parsed, seq);
      }, 280);
    });
  }

  async ngOnInit(): Promise<void> {
    await this.locales.syncFromProfile();
    await this.visual.load();
    this.unsubPresence = this.hub.onPresenceChanged((event) => {
      this.channels.setPresence(event.userId, event.status);
    });
    this.userStatus.start();
    // Status refresh reads the active workspace. It has to follow load();
    // in parallel the workspace is still empty and reload never shows the status.
    await Promise.all([this.channels.load(), this.hub.connect(), this.notificationPrefs.load()]);
    await this.userStatus.refresh();
    await this.applyPushDeepLink();
    const active = this.channels.activeChannel();
    if (active) {
      await this.messages.loadChannel(active.id);
    }
  }

  ngOnDestroy(): void {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }
    if (this.jumpNoticeTimer) {
      clearTimeout(this.jumpNoticeTimer);
    }
    this.unsubPresence?.();
  }

  @HostListener('document:pointerdown', ['$event'])
  onDocumentPointerDown(event: PointerEvent): void {
    if (!this.dmPanel()) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('.shell__dm-menu')) return;
    this.closeDmPanel();
  }

  @HostListener('window:keydown', ['$event'])
  onGlobalKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && !event.shiftKey) {
      if (this.statusEditorOpen()) {
        event.preventDefault();
        this.statusEditorOpen.set(false);
        return;
      }
      if (this.palette.sheetOpen()) {
        event.preventDefault();
        this.palette.closeShortcutSheet();
        return;
      }
      if (this.palette.paletteOpen()) {
        event.preventDefault();
        this.palette.closePalette();
        return;
      }
      if (this.threads.open()) {
        this.threads.close();
        return;
      }
      if (this.saved.panelOpen()) {
        this.saved.closePanel();
        this.inbox.closePanel();
        return;
      }
      if (this.pins.panelOpen()) {
        this.pins.closePanel();
        return;
      }
      if (this.notificationPrefs.panelOpen()) {
        this.notificationPrefs.closePanel();
        return;
      }
      if (this.dmPanel()) {
        this.closeDmPanel();
        return;
      }
      if (this.narrowViewport() && this.sidebarOpen()) {
        this.sidebarOpen.set(false);
        return;
      }
      this.searchFocused.set(false);
      this.searchOpen.set(false);
      this.collapseSearchIfEmpty();
      (document.activeElement as HTMLElement | null)?.blur?.();
      return;
    }

    const shortcut = matchGlobalShortcut(event, isEditableTarget(event.target));
    if (!shortcut) return;
    if (this.palette.anyOverlayOpen() && shortcut !== 'palette') return;

    event.preventDefault();
    switch (shortcut) {
      case 'palette':
        this.palette.hydrateRecents(this.auth.profile()?.id);
        this.palette.openPalette();
        return;
      case 'search':
        this.focusMessageSearch();
        return;
      case 'channel-prev':
        void this.cycleActiveChannel(-1, 'all');
        return;
      case 'channel-next':
        void this.cycleActiveChannel(1, 'all');
        return;
      case 'unread-prev':
        void this.cycleActiveChannel(-1, 'unread');
        return;
      case 'unread-next':
        void this.cycleActiveChannel(1, 'unread');
        return;
      case 'mentions':
        void this.cycleActiveChannel(1, 'mention');
        return;
      case 'mark-read':
        void this.messages.markActiveChannelRead();
        return;
      case 'shortcuts':
        this.palette.openShortcutSheet();
        return;
    }
  }

  focusMessageSearch(): void {
    this.searchExpanded.set(true);
    this.searchFocused.set(true);
    this.searchOpen.set(true);
    this.refreshRecentSearches();
    // Recolhida, a busca so entra no DOM depois deste ciclo: o foco espera por
    // ela, senao quem toca na lupa abre o campo e fica sem poder digitar.
    const focar = () => (document.getElementById('vc-search') as HTMLInputElement | null)?.focus();
    focar();
    setTimeout(focar);
  }

  /** Abre a busca recolhida da tela estreita; o atalho faz o mesmo. */
  expandSearch(): void {
    this.focusMessageSearch();
  }

  /* Volta a recolher quando nao ha o que mostrar: um campo aberto e vazio
   * ocupa a linha a toa, que era o problema de origem. */
  collapseSearchIfEmpty(): void {
    if (!this.search().trim() && !this.searchChips().length) {
      this.searchExpanded.set(false);
    }
  }

  private async cycleActiveChannel(
    direction: 1 | -1,
    filter: 'all' | 'unread' | 'mention',
  ): Promise<void> {
    const next = cycleChannel(
      [...this.channels.publicChannels(), ...this.channels.directChannels()],
      this.channels.activeChannelId(),
      direction,
      filter,
    );
    if (!next) return;
    this.channels.selectChannel(next.id);
    await this.messages.loadChannel(next.id);
    this.palette.requestComposerFocus();
  }

  private bindNarrowViewport(): void {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const media = window.matchMedia(SHELL_NARROW_MEDIA_QUERY);
    const apply = (narrow: boolean) => {
      const wasNarrow = this.narrowViewport();
      this.narrowViewport.set(narrow);
      if (narrow) {
        // Entering (or starting in) narrow: collapse so timeline has room.
        this.sidebarOpen.set(defaultSidebarOpen(true));
      } else if (wasNarrow) {
        // Leaving narrow: restore desktop rail.
        this.sidebarOpen.set(defaultSidebarOpen(false));
      }
    };

    apply(media.matches);
    const onChange = (event: MediaQueryListEvent) => apply(event.matches);
    media.addEventListener('change', onChange);
    this.destroyRef.onDestroy(() => media.removeEventListener('change', onChange));
  }

  async onWorkspaceChange(event: Event): Promise<void> {
    const value = (event.target as HTMLSelectElement).value;
    await this.channels.selectWorkspace(value);
    this.inbox.schedule();
    const active = this.channels.activeChannel();
    if (active) {
      await this.messages.loadChannel(active.id);
    }
  }

  toggleSidebar(): void {
    this.sidebarOpen.update((v) => !v);
  }

  toggleNavCompact(): void {
    if (this.narrowViewport()) {
      return;
    }
    this.navCompact.update((v) => {
      const next = !v;
      writeNavCompact(next);
      return next;
    });
  }

  /* A terceira coluna mostra um painel de cada vez: shell-context escolhe por
   * uma cadeia de @else if. Quem abre um painel tem de fechar os outros, ou o
   * botao parece morto — o painel abre no estado, mas outro mais acima na
   * cadeia continua desenhado. Era o que acontecia com Configuracoes enquanto
   * os detalhes do canal estivessem abertos. Fechar fica num lugar so, para
   * nenhum abridor novo precisar lembrar dos dez vizinhos. */
  private closeContextPanels(): void {
    this.threads.close();
    this.pins.closePanel();
    this.saved.closePanel();
    this.inbox.closePanel();
    this.followedThreads.closePanel();
    this.notificationPrefs.closePanel();
    this.commitments.closePanel();
    this.tasks.closePanel();
    this.forms.closePanel();
    this.knowledge.closePanel();
    this.membersOpen.set(false);
  }

  togglePreferences(): void {
    const aberto = this.notificationPrefs.panelOpen();
    this.closeContextPanels();
    if (!aberto) this.notificationPrefs.openPanel();
  }

  openPinsPanel(): void {
    this.notificationPrefs.closePanel();
    this.saved.closePanel();
    this.inbox.closePanel();
    this.followedThreads.closePanel();
    this.pins.openPanel();
  }

  openSavedPanel(): void {
    this.notificationPrefs.closePanel();
    this.pins.closePanel();
    this.followedThreads.closePanel();
    this.inbox.closePanel();
    this.saved.openPanel();
  }

  openFollowedThreadsPanel(): void {
    this.notificationPrefs.closePanel();
    this.pins.closePanel();
    this.saved.closePanel();
    this.inbox.closePanel();
    this.followedThreads.openPanel();
  }

  async onUnpinFromPanel(messageId: string): Promise<void> {
    const channelId = this.channels.activeChannelId();
    if (!channelId) return;
    await this.pins.unpinMessage(channelId, messageId);
  }

  onFileDragEnter(event: DragEvent): void {
    if (!this.hasFileDrag(event) || this.channels.activeChannel()?.layout === 'Topics') return;
    event.preventDefault();
    this.fileDragDepth += 1;
    this.fileDragActive.set(true);
  }

  onFileDragOver(event: DragEvent): void {
    if (!this.hasFileDrag(event) || this.channels.activeChannel()?.layout === 'Topics') return;
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
  }

  onFileDragLeave(event: DragEvent): void {
    if (!this.hasFileDrag(event) || this.channels.activeChannel()?.layout === 'Topics') return;
    this.fileDragDepth = Math.max(0, this.fileDragDepth - 1);
    if (this.fileDragDepth === 0) {
      this.fileDragActive.set(false);
    }
  }

  onFileDrop(event: DragEvent): void {
    if (!this.hasFileDrag(event) || this.channels.activeChannel()?.layout === 'Topics') return;
    event.preventDefault();
    this.fileDragDepth = 0;
    this.fileDragActive.set(false);
    const files = collectFilesFromDataTransfer(event.dataTransfer);
    if (files.length) {
      void this.attachments.addFiles(files);
    }
  }

  private hasFileDrag(event: DragEvent): boolean {
    return !!event.dataTransfer?.types.includes('Files');
  }

  openOwnProfile(): void { this.profiles.open(this.auth.profile()?.id); }
  openPeerProfile(): void { const id = this.peerUserId(); if (id) this.profiles.open(id); }

  openStatusEditor(): void {
    this.confirmingReport.set(false);
    this.confirmingAdminClear.set(false);
    this.userStatus.dismissReport();
    this.statusEditorOpen.set(true);
  }

  peerHasStatus(): boolean {
    const id = this.peerUserId();
    return !!id && !!this.userStatus.entryOf(id)?.status;
  }

  async reportPeer(): Promise<void> {
    const id = this.peerUserId();
    if (!id) return;
    if (!this.confirmingReport()) {
      this.confirmingReport.set(true);
      return;
    }
    await this.userStatus.report(id);
    this.confirmingReport.set(false);
  }

  async clearPeerStatus(): Promise<void> {
    const id = this.peerUserId();
    if (!id) return;
    if (!this.confirmingAdminClear()) {
      this.confirmingAdminClear.set(true);
      return;
    }
    await this.userStatus.clearMember(id);
    this.confirmingAdminClear.set(false);
  }

  async logout(): Promise<void> {
    await this.auth.logout();
  }

  readonly searchJumpNotice = signal<string | null>(null);
  private jumpNoticeTimer: ReturnType<typeof setTimeout> | null = null;

  /* O aviso e sobre o salto que a pessoa acabou de pedir, e some sozinho:
     preso na tela, passaria a falar da conversa errada assim que ela
     mudasse de canal pela lista, que nao passa por aqui. */
  private avisarSalto(texto: string | null): void {
    if (this.jumpNoticeTimer) {
      clearTimeout(this.jumpNoticeTimer);
      this.jumpNoticeTimer = null;
    }
    this.searchJumpNotice.set(texto);
    if (texto) {
      this.jumpNoticeTimer = setTimeout(() => this.searchJumpNotice.set(null), 6000);
    }
  }

  async openPushNotice(): Promise<void> {
    const notice = this.push.notice();
    if (!notice) return;
    await this.jumpToPushTarget(notice.channelId, notice.messageId, notice.seq);
    this.push.dismissNotice();
  }

  async openSearchHit(hit: SearchMessageHit): Promise<void> {
    this.rememberSearch();
    await this.jumpToSearchMessage(hit.channelId, hit.sequence, hit.messageId);
  }

  async openSearchChannel(hit: SearchChannelHit): Promise<void> {
    this.rememberSearch();
    this.channels.selectChannel(hit.channelId);
    await this.messages.loadChannel(hit.channelId);
    this.closeSearch();
  }

  async openSearchPerson(hit: SearchPersonHit): Promise<void> {
    this.rememberSearch();
    const channel = await this.channels.openDirectMessage(hit.userId);
    if (channel) {
      await this.messages.loadChannel(channel.id);
    }
    this.closeSearch();
  }

  async openSearchAttachment(hit: SearchAttachmentHit): Promise<void> {
    this.rememberSearch();
    await this.jumpToSearchMessage(hit.channelId, hit.sequence, hit.messageId);
  }

  onSearchFocus(): void {
    this.searchFocused.set(true);
    this.searchOpen.set(true);
    this.refreshRecentSearches();
  }

  removeSearchChip(chip: SearchChip): void {
    this.search.set(removeSearchChip(this.search(), chip));
  }

  applySuggestion(value: string): void {
    const active = this.parsedSearch().activeOperator;
    if (!active) {
      this.search.set(value);
      return;
    }
    this.search.set(applySearchOperator(this.search(), active.op, value));
  }

  applyRecent(query: string): void {
    this.search.set(query);
  }

  setSearchScope(scope: 'workspace' | 'channel'): void {
    this.searchScope.set(scope);
  }

  setSearchSort(sort: SearchSort): void {
    this.searchSort.set(sort);
  }

  highlightParts(text: string): Array<{ text: string; hit: boolean }> {
    return highlightSearchPreview(text, this.parsedSearch().term);
  }

  async loadMoreSearch(): Promise<void> {
    const workspaceId = this.channels.activeWorkspace()?.id;
    const cursor = this.searchCursor();
    if (!workspaceId || !cursor) {
      return;
    }
    const seq = ++this.searchSeq;
    await this.runSearch(workspaceId, this.parsedSearch(), seq, cursor);
  }

  private clearSearchHits(): void {
    this.searchResults.set([]);
    this.searchChannels.set([]);
    this.searchPeople.set([]);
    this.searchAttachments.set([]);
    this.searchTotal.set(0);
    this.searchCursor.set(null);
  }

  private rememberSearch(): void {
    const userId = this.auth.profile()?.id;
    if (userId && this.search().trim()) {
      this.searchRecent.set(writeRecentSearch(userId, this.search().trim()));
    }
  }

  private closeSearch(): void {
    this.searchOpen.set(false);
    this.searchFocused.set(false);
    this.collapseSearchIfEmpty();
  }

  private async jumpToSearchMessage(channelId: string, sequence: number, messageId: string): Promise<void> {
    await this.channels.selectChannel(channelId);
    const result = await this.messages.jumpToSequence(channelId, sequence, messageId);
    if (result === 'deleted') {
      this.avisarSalto(ui.searchJumpRemoved);
    } else if (result === 'missing') {
      this.avisarSalto(ui.searchJumpMissing);
    } else {
      this.avisarSalto(null);
    }
    this.closeSearch();
  }

  private refreshRecentSearches(): void {
    const userId = this.auth.profile()?.id;
    this.searchRecent.set(userId ? readRecentSearches(userId) : []);
  }

  private resolveAuthorId(token: string | undefined, members: WorkspaceMember[]): string | undefined {
    if (!token) return undefined;
    const needle = token.replace(/^@/, '').toLowerCase();
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(needle)) {
      return needle;
    }
    const exact = members.find((m) => m.displayName.toLowerCase() === needle);
    if (exact) return exact.userId;
    return members.find((m) => m.displayName.toLowerCase().startsWith(needle))?.userId;
  }

  private resolveChannelId(token: string | undefined): string | undefined {
    if (!token) return undefined;
    const needle = token.replace(/^#/, '').toLowerCase();
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(needle)) {
      return needle;
    }
    const channels = this.channels.channels();
    const exact = channels.find((c) => c.name.toLowerCase() === needle);
    if (exact) return exact.id;
    return channels.find((c) => c.name.toLowerCase().startsWith(needle))?.id;
  }

  private buildSearchSuggestions(): Array<{ value: string; label: string }> {
    const active = this.parsedSearch().activeOperator;
    if (!active) {
      return [];
    }
    const q = active.query.replace(/^[@#]/, '').toLowerCase();
    if (active.op === 'de') {
      return this.channels
        .members()
        .filter((m) => !q || m.displayName.toLowerCase().includes(q))
        .slice(0, 8)
        .map((m) => ({ value: m.displayName, label: m.displayName }));
    }
    if (active.op === 'em') {
      return this.channels
        .channels()
        .filter((c) => !c.isDirect)
        .filter((c) => !q || c.name.toLowerCase().includes(q))
        .slice(0, 8)
        .map((c) => ({ value: c.name, label: `#${c.name}` }));
    }
    if (active.op === 'tem') {
      return [
        { value: 'anexo', label: 'tem:anexo' },
        { value: 'link', label: 'tem:link' },
        { value: 'imagem', label: 'tem:imagem' },
        { value: 'audio', label: 'tem:audio' },
        { value: 'documento', label: 'tem:documento' },
      ].filter((item) => !q || item.value.startsWith(q));
    }
    if (active.op === 'antes' || active.op === 'depois') {
      const today = new Date().toISOString().slice(0, 10);
      return [{ value: today, label: today }];
    }
    return [];
  }

  private groupSearchHits(items: SearchMessageHit[]): Array<{
    channelId: string;
    channelName: string;
    count: number;
    items: SearchMessageHit[];
  }> {
    const groups = new Map<string, { channelId: string; channelName: string; items: SearchMessageHit[] }>();
    for (const hit of items) {
      const current = groups.get(hit.channelId) ?? {
        channelId: hit.channelId,
        channelName: hit.channelName,
        items: [],
      };
      current.items.push(hit);
      groups.set(hit.channelId, current);
    }
    return [...groups.values()].map((group) => ({ ...group, count: group.items.length }));
  }

  private async applyPushDeepLink(): Promise<void> {
    const params = this.route.snapshot.queryParamMap;
    const channelId = params.get('channel');
    const messageId = params.get('message');
    const seqRaw = params.get('seq');
    if (!channelId) return;
    const seq = seqRaw ? Number(seqRaw) : NaN;
    await this.jumpToPushTarget(channelId, messageId, Number.isFinite(seq) ? seq : undefined);
  }

  private async jumpToPushTarget(channelId: string, messageId: string | null, seq?: number): Promise<void> {
    this.channels.selectChannel(channelId);
    if (messageId && seq && seq > 0) {
      await this.messages.jumpToSequence(channelId, seq, messageId);
    } else if (messageId) {
      this.messages.jumpToMessage(messageId);
    }
  }

  private async runSearch(
    workspaceId: string,
    parsed: ReturnType<typeof parseSearchQuery>,
    seq: number,
    cursor?: string,
  ): Promise<void> {
    try {
      const authorId = this.resolveAuthorId(parsed.authorToken, this.channels.members());
      const channelFromOp = this.resolveChannelId(parsed.channelToken);
      const channelId =
        channelFromOp ??
        (this.searchScope() === 'channel' ? this.channels.activeChannelId() ?? undefined : undefined);
      const result = await this.api.searchMessages({
        workspaceId,
        q: parsed.term,
        channelId,
        authorId,
        from: parsed.from,
        to: parsed.to,
        hasAttachment: parsed.hasAttachment,
        hasLink: parsed.hasLink,
        attachmentKind: parsed.attachmentKind,
        sort: this.searchSort(),
        cursor,
        limit: 20,
      });
      if (seq !== this.searchSeq) {
        return;
      }
      this.searchResults.set(cursor ? [...this.searchResults(), ...result.items] : result.items);
      if (!cursor) {
        this.searchChannels.set(result.channels ?? []);
        this.searchPeople.set(result.people ?? []);
        this.searchAttachments.set(result.attachments ?? []);
      }
      this.searchTotal.set(result.total ?? result.items.length);
      this.searchCursor.set(result.cursor ?? null);
      this.searchError.set(null);
    } catch {
      if (seq !== this.searchSeq) {
        return;
      }
      if (!cursor) {
        this.clearSearchHits();
      }
      this.searchError.set(ui.searchFailed);
    } finally {
      if (seq === this.searchSeq) {
        this.searchLoading.set(false);
      }
    }
  }
}
