/** @vitest-environment jsdom */
import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { Channel, ContactSection, SpaceGroup, WorkspaceMember } from '../../models/chat.models';
import { AvatarCache } from '../../../core/services/avatar-cache.service';
import { SidebarNav } from './sidebar-nav';

const groups: SpaceGroup[] = [
  {
    space: { id: 'sp-1', name: 'Geral', workspaceId: 'ws-1', order: 0 },
    channels: [
      { id: 'ch-1', name: 'roadmap', workspaceId: 'ws-1', unreadCount: 0, isDirect: false, isPrivate: false },
      { id: 'ch-2', name: 'engenharia', workspaceId: 'ws-1', unreadCount: 2, isDirect: false, isPrivate: false },
    ],
  },
];

const directs: Channel[] = [
  { id: 'dm-1', name: 'Alice', workspaceId: 'ws-1', unreadCount: 0, isDirect: true, peerUserId: 'u-1' },
];

const members: WorkspaceMember[] = [
  { userId: 'u-2', displayName: 'Bob', role: 'Member', email: 'bob@example.com' },
];

describe('SidebarNav (B-184)', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<SidebarNav>>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SidebarNav],
      providers: [{ provide: AvatarCache, useValue: { resolve: () => Promise.resolve(null) } }],
    }).compileComponents();

    fixture = TestBed.createComponent(SidebarNav);
    fixture.componentRef.setInput('groups', groups);
    fixture.componentRef.setInput('directs', directs);
    fixture.componentRef.setInput('members', members);
    fixture.detectChanges();
  });

  it('renders contact sections and keeps a person in every matching department', () => {
    const sections: ContactSection[] = [
      {
        groupId: 'g-sales',
        name: 'Vendas',
        kind: 'department',
        members: [
          { userId: 'u-2', displayName: 'Bob', role: 'Member', email: 'bob@example.com' },
        ],
      },
      {
        groupId: 'g-it',
        name: 'TI',
        kind: 'department',
        members: [
          { userId: 'u-2', displayName: 'Bob', role: 'Member', email: 'bob@example.com' },
        ],
      },
      {
        groupId: null,
        name: null,
        kind: null,
        members: [
          { userId: 'u-3', displayName: 'Carol', role: 'Member', email: 'carol@example.com' },
        ],
      },
    ];
    fixture.componentRef.setInput('contactSections', sections);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;

    // Em repouso a rail e so Conversas e Ferramentas: o diretorio vem quando
    // se pede. Aqui o pedido e o botao de compor ao lado do filtro.
    expect(root.querySelector('[data-testid="contact-sections"]')).toBeNull();
    fixture.componentInstance.startConversation();
    fixture.detectChanges();

    expect(root.querySelector('[data-testid="contact-sections"]')).toBeTruthy();
    expect(root.textContent).toContain('Vendas');
    expect(root.textContent).toContain('TI');
    // Com grupo por onde escolher o cabecalho serve; o nome e o mesmo que os
    // canais sem espaco ja levavam, e nao a falta de um grupo.
    expect(root.textContent).toContain('Outros');
    expect(root.textContent).not.toContain('Sem grupo');
    expect(root.textContent).toContain('Carol');
    expect(root.querySelectorAll('.vc-sidebar-nav__member').length).toBe(3);
  });

  it('nao poe cabecalho quando nao ha grupo nenhum por onde escolher', () => {
    fixture.componentRef.setInput('contactSections', [
      {
        groupId: null,
        name: null,
        kind: null,
        members: [{ userId: 'u-1', displayName: 'Alice', role: 'Member', email: 'alice@example.com' }],
      },
    ] as ContactSection[]);
    fixture.detectChanges();
    fixture.componentInstance.startConversation();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    // "Membros" ja diz o que a lista e; por baixo nao fica um segundo titulo.
    expect(root.querySelector('[data-testid="contact-sections"]')).toBeTruthy();
    expect(root.querySelector('.vc-sidebar-nav__section-toggle')).toBeNull();
    expect(root.textContent).toContain('Alice');
  });

  it('traz o diretorio de volta quando se filtra', () => {
    const sections: ContactSection[] = [
      {
        groupId: 'g-sales',
        name: 'Vendas',
        kind: 'department',
        members: [
          { userId: 'u-2', displayName: 'Bob', role: 'Member', email: 'bob@example.com' },
        ],
      },
    ];
    fixture.componentRef.setInput('contactSections', sections);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-testid="contact-sections"]')).toBeNull();

    // Procurar alguem e o outro pedido: o resultado nao pode ficar escondido.
    fixture.componentInstance.filterQuery.set('bob');
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="contact-sections"]')).toBeTruthy();
    expect(root.textContent).toContain('Bob');
  });

  it('filters channels, DMs and members client-side', () => {
    fixture.componentInstance.filterQuery.set('bob');
    fixture.detectChanges();

    expect(fixture.componentInstance.filteredGroups().length).toBe(0);
    expect(fixture.componentInstance.filteredDirects().length).toBe(0);
    expect(fixture.componentInstance.filteredMembers().length).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Bob');
  });

  it('shows empty state when filter has no matches', () => {
    fixture.componentInstance.filterQuery.set('zzz');
    fixture.detectChanges();

    expect(fixture.componentInstance.isEmpty()).toBe(true);
    expect(fixture.nativeElement.querySelector('.vc-sidebar-nav__empty')).toBeTruthy();
  });

  it('clears filter on Escape while the filter input is focused', () => {
    fixture.componentInstance.filterQuery.set('eng');
    fixture.detectChanges();

    const input = document.getElementById('vc-nav-filter') as HTMLInputElement;
    input.focus();
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
    Object.defineProperty(event, 'target', { value: input });

    fixture.componentInstance.onGlobalKeydown(event);
    fixture.detectChanges();

    expect(fixture.componentInstance.filterQuery()).toBe('');
  });

  it('renders compact icon rail without section labels', () => {
    fixture.componentRef.setInput('compact', true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.vc-sidebar-nav--compact')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.vc-sidebar-nav__label')).toBeNull();
    expect(fixture.nativeElement.querySelector('.vc-channel--compact')).toBeTruthy();
  });

  it('hides the filter in compact mode', () => {
    fixture.componentInstance.filterQuery.set('eng');
    fixture.componentRef.setInput('compact', true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('#vc-nav-filter')).toBeNull();
    expect(fixture.nativeElement.querySelector('.vc-sidebar-nav__filter')).toBeNull();
    expect(fixture.nativeElement.querySelector('[aria-label="Filtrar canais, recentes e membros"]')).toBeNull();
    expect(fixture.componentInstance.filterQuery()).toBe('');
  });

  it('keeps the filter in expanded mode', () => {
    expect(fixture.nativeElement.querySelector('#vc-nav-filter')).toBeTruthy();
  });

  it('uses overlay tooltip attrs instead of native title in compact mode', () => {
    fixture.componentRef.setInput('compact', true);
    fixture.detectChanges();

    const channelBtn = fixture.nativeElement.querySelector('.vc-channel--compact') as HTMLButtonElement;
    expect(channelBtn.getAttribute('title')).toBeNull();
    expect(channelBtn.getAttribute('aria-label')).toContain('#roadmap');

    const memberBtn = fixture.nativeElement.querySelector('.vc-sidebar-nav__member--compact') as HTMLButtonElement;
    expect(memberBtn.getAttribute('title')).toBeNull();
    expect(memberBtn.getAttribute('aria-label')).toContain('Bob');
  });

  it('chama tudo de Conversas quando ha um espaco so', () => {
    // O nome do espaco so informa quando ha escolha de espaco. Com um unico
    // espaco, "Geral" e "Recentes" sao ruido sobre uma lista que e uma so.
    const labels = [...fixture.nativeElement.querySelectorAll('.vc-sidebar-nav__label')]
      .map((el: Element) => el.textContent?.trim());
    expect(labels[0]).toBe('Conversas');
    expect(labels).not.toContain('Geral');
    expect(labels).not.toContain('Recentes');
  });

  it('volta a nomear os espacos quando ha mais de um', () => {
    fixture.componentRef.setInput('groups', [
      ...groups,
      {
        space: { id: 'sp-2', name: 'Engenharia', workspaceId: 'ws-1', order: 1 },
        channels: [
          { id: 'ch-3', name: 'infra', workspaceId: 'ws-1', unreadCount: 0, isDirect: false, isPrivate: false },
        ],
      },
    ]);
    fixture.detectChanges();

    const labels = [...fixture.nativeElement.querySelectorAll('.vc-sidebar-nav__label')]
      .map((el: Element) => el.textContent?.trim());
    expect(labels).toContain('Geral');
    expect(labels).toContain('Recentes');
    expect(labels).not.toContain('Conversas');
    // O nome da semente continua passando pelo i18n, e DM segue sendo Recentes.
    expect(fixture.nativeElement.querySelector('[aria-label="Recentes"]')).toBeTruthy();
    expect(fixture.nativeElement.textContent).not.toContain('Mensagens diretas');
  });

  it('hides new-channel control in compact mode', () => {
    fixture.componentRef.setInput('canCreate', true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Novo canal');

    fixture.componentRef.setInput('compact', true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Novo canal');
    expect(fixture.nativeElement.querySelector('[aria-label="Novo canal"]')).toBeNull();
  });
});
