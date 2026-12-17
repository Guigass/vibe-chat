import {
  Component,
  ElementRef,
  OnDestroy,
  effect,
  inject,
  output,
  signal,
  computed,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../core/auth/auth.service';
import { ApiService } from '../core/api/api.service';
import { ChannelStore } from '../core/services/channel.store';
import { MessageStore } from '../core/services/message.store';
import { PushNotificationService } from '../core/services/push-notification.service';
import { Input as VcInput } from '../shared/ui/input/input';
import { IconButton } from '../shared/ui/icon-button/icon-button';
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
import { ui } from '../core/i18n/strings';
import { pluralCount } from '../core/i18n/format';

/* A busca vivia no shell: 180 linhas de template, 130 de estilo e 47 membros
 * dentro de um componente que ja tinha 279. Tudo o que ela precisa sao as
 * mesmas lojas que o shell injeta, e o que o shell lhe pedia era uma coisa
 * so -- o foco, pelo atalho ou pela lupa. Esse e o contrato: focus() para
 * dentro, e para fora o aviso de quando o salto nao chega a mensagem, que
 * quem mostra e o shell, acima da conversa. */
@Component({
  selector: 'vc-shell-search',
  standalone: true,
  imports: [VcInput, IconButton],
  templateUrl: './shell-search.html',
  styleUrl: './shell-search.scss',
  host: {
    // O campo e a lupa sao dois itens do cabecalho, nao um: na tela estreita
    // o campo desce para a sua propria linha (order 5) e a lupa fica entre os
    // botoes. Um host que se interpoe juntava-os e desfazia isso.
    style: 'display: contents',
  },
})
export class ShellSearch implements OnDestroy {
  protected readonly ui = ui;
  protected readonly channels = inject(ChannelStore);
  private readonly messages = inject(MessageStore);
  private readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly push = inject(PushNotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** O salto parou numa mensagem apagada ou que ja nao esta la. */
  readonly jumpNotice = output<string | null>();

  constructor() {
    /* O pedido so parte 280ms depois da ultima tecla, e cada um leva um
       numero de ordem: a resposta que chega fora de ordem e descartada em
       vez de repor resultados velhos por cima dos novos. */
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
      // Resultados novos, marca velha: o id que ela guarda ou deixa de
      // existir ou passa a ser outra linha, e o leitor de tela anunciaria
      // uma linha que a pessoa nao escolheu.
      this.activeHit.set('');
      const seq = ++this.searchSeq;
      this.searchTimer = setTimeout(() => {
        void this.runSearch(workspaceId, parsed, seq);
      }, 280);
    });
  }

  resultCountLabel(count: number): string {
    return pluralCount(count, 'result');
  }

  readonly search = signal('');
  /** A linha marcada no painel, pelo id. Vazia: nenhuma, e o Enter e da busca. */
  readonly activeHit = signal('');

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

  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  private searchSeq = 0;

  focus(): void {
    this.searchExpanded.set(true);
    this.searchFocused.set(true);
    this.searchOpen.set(true);
    this.refreshRecentSearches();
    // Recolhida, a busca so entra no DOM depois deste ciclo: o foco espera por
    // ela, senao quem toca na lupa abre o campo e fica sem poder digitar.
    // Voltar a busca com o termo anterior la dentro e util -- repetir uma
    // procura e a coisa mais comum que se faz aqui. O que nao serve e o cursor
    // ficar no fim: quem reabre e escreve quer OUTRA procura, e acaba a ler
    // "mensagema" porque o atalho juntou a nova letra a antiga. Selecionar e o
    // que Slack, Linear e o proprio browser fazem: escrever substitui, e as
    // setas ou um clique ainda deixam continuar o termo de antes.
    const focar = () => {
      const campo = document.getElementById('vc-search') as HTMLInputElement | null;
      campo?.focus();
      if (campo?.value) campo.select();
    };
    focar();
    setTimeout(focar);
  }

  /** Abre a busca recolhida da tela estreita; o atalho faz o mesmo. */
  expandSearch(): void {
    this.focus();
  }

  /* Volta a recolher quando nao ha o que mostrar: um campo aberto e vazio
   * ocupa a linha a toa, que era o problema de origem. */
  collapseSearchIfEmpty(): void {
    if (!this.search().trim() && !this.searchChips().length) {
      this.searchExpanded.set(false);
    }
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

  /** O id de uma linha do painel. O template chama-o tres vezes por linha --
   *  para o id, para a marca e para o aria-selected -- e por isso e um
   *  metodo e nao tres strings escritas a mao que se desencontram. */
  optId(familia: string, indice: number): string {
    return `vc-hit-${familia}-${indice}`;
  }

  /* O painel tinha role="listbox" e nove resultados, e as setas nao faziam
   * nada: quem escrevia a busca e carregava para baixo via o cursor andar
   * no texto. O Enter tambem nao chegava a abrir nada. Era uma lista que
   * existia para o rato e prometia ao leitor de tela uma navegacao que nao
   * havia -- e duas das seis familias de linha (recentes e sugestoes) nem
   * option eram, dentro do mesmo listbox.
   *
   * As linhas vem do DOM, e nao de uma lista calculada em paralelo: sao seis
   * blocos @for diferentes, e a ordem que a pessoa ve e a ordem em que estao
   * na tela. Uma copia computada teria de ser mantida a par do template e
   * divergiria no dia em que alguem acrescentasse um grupo. */
  private linhas(): HTMLElement[] {
    const painel = this.host.nativeElement.querySelector<HTMLElement>('.shell__search-panel');
    return painel ? [...painel.querySelectorAll<HTMLElement>('.shell__search-hit')] : [];
  }

  onSearchKey(event: KeyboardEvent): void {
    const linhas = this.linhas();
    if (!linhas.length) return;
    const atual = linhas.findIndex((linha) => linha.id === this.activeHit());
    let alvo: number;
    switch (event.key) {
      case 'ArrowDown':
        alvo = atual + 1 >= linhas.length ? 0 : atual + 1;
        break;
      case 'ArrowUp':
        alvo = atual <= 0 ? linhas.length - 1 : atual - 1;
        break;
      case 'Enter':
        // Sem linha marcada, o Enter e da busca, nao de um resultado: deixa-se
        // passar, que e o que faz a pessoa que escreveu e quer ver tudo.
        if (atual < 0) return;
        event.preventDefault();
        // As linhas respondem a mousedown, e nao a click, porque o blur do
        // campo fecharia o painel antes do clique chegar.
        linhas[atual].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        return;
      default:
        // Home e End movem o cursor no texto: num campo de busca sao da
        // escrita, nao da lista.
        return;
    }
    event.preventDefault();
    this.activeHit.set(linhas[alvo].id);
    // Ver a nota do sidebar-nav: o jsdom nao tem scrollIntoView, e aqui a
    // chamada corre dentro de um handler de tecla.
    linhas[alvo].scrollIntoView?.({ block: 'nearest' });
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

  /** O Escape do shell fecha a busca sem lhe conhecer o estado. */
  close(): void {
    this.closeSearch();
  }

  private closeSearch(): void {
    this.activeHit.set('');
    this.searchOpen.set(false);
    this.searchFocused.set(false);
    this.collapseSearchIfEmpty();
  }

  private async jumpToSearchMessage(channelId: string, sequence: number, messageId: string): Promise<void> {
    await this.channels.selectChannel(channelId);
    const result = await this.messages.jumpToSequence(channelId, sequence, messageId);
    if (result === 'deleted') {
      this.jumpNotice.emit(ui.searchJumpRemoved);
    } else if (result === 'missing') {
      this.jumpNotice.emit(ui.searchJumpMissing);
    } else {
      this.jumpNotice.emit(null);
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

  ngOnDestroy(): void {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }
  }
}
