import { Channel, SearchMessageHit, WorkspaceMember } from '../shared/models/chat.models';
import type { ParsedSearchQuery, SearchSort } from '../shared/search/search-query';

/* Estas funcoes viviam dentro do componente da busca e nao tocavam em nada
   dele: recebiam dados e devolviam dados. Ca fora o componente cabe no
   limite de linhas do B-183, e elas ficam testaveis sem montar a tela. */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Id estavel de uma linha do painel, para o aria-activedescendant. */
export function optId(familia: string, indice: number): string {
  return `vc-hit-${familia}-${indice}`;
}

/** "de:alice" -> o id da Alice. Aceita o proprio uuid, o nome exato, ou um prefixo. */
export function resolveAuthorId(
  token: string | undefined,
  members: WorkspaceMember[],
): string | undefined {
  if (!token) return undefined;
  const needle = token.replace(/^@/, '').toLowerCase();
  if (UUID.test(needle)) return needle;
  const exact = members.find((m) => m.displayName.toLowerCase() === needle);
  if (exact) return exact.userId;
  return members.find((m) => m.displayName.toLowerCase().startsWith(needle))?.userId;
}

/** "em:geral" -> o id do #geral, pelas mesmas tres vias. */
export function resolveChannelId(
  token: string | undefined,
  channels: Channel[],
): string | undefined {
  if (!token) return undefined;
  const needle = token.replace(/^#/, '').toLowerCase();
  if (UUID.test(needle)) return needle;
  const exact = channels.find((c) => c.name.toLowerCase() === needle);
  if (exact) return exact.id;
  return channels.find((c) => c.name.toLowerCase().startsWith(needle))?.id;
}

/** O que oferecer enquanto se escreve um operador (de:, em:, tem:, antes:, depois:). */
export function buildSearchSuggestions(
  parsed: ParsedSearchQuery,
  members: WorkspaceMember[],
  channels: Channel[],
): Array<{ value: string; label: string }> {
  const active = parsed.activeOperator;
  if (!active) return [];
  const q = active.query.replace(/^[@#]/, '').toLowerCase();

  if (active.op === 'de') {
    return members
      .filter((m) => !q || m.displayName.toLowerCase().includes(q))
      .slice(0, 8)
      .map((m) => ({ value: m.displayName, label: m.displayName }));
  }
  if (active.op === 'em') {
    return channels
      .filter((c) => !c.isDirect)
      .filter((c) => !q || c.name.toLowerCase().includes(q))
      .slice(0, 8)
      .map((c) => ({ value: c.name, label: `#${c.name}` }));
  }
  if (active.op === 'tem') {
    return ['anexo', 'link', 'imagem', 'audio', 'documento']
      .filter((v) => !q || v.startsWith(q))
      .map((v) => ({ value: v, label: `tem:${v}` }));
  }
  if (active.op === 'antes' || active.op === 'depois') {
    const today = new Date().toISOString().slice(0, 10);
    return [{ value: today, label: today }];
  }
  return [];
}

/** Junta os acertos por canal, preservando a ordem em que chegaram. */
export function groupSearchHits(items: SearchMessageHit[]): Array<{
  channelId: string;
  channelName: string;
  count: number;
  items: SearchMessageHit[];
}> {
  const groups = new Map<
    string,
    { channelId: string; channelName: string; items: SearchMessageHit[] }
  >();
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


/* A navegacao por teclado do painel: uma responsabilidade sua, e a unica
   parte da busca que precisa de tocar no DOM. */

function linhasDoPainel(host: HTMLElement): HTMLElement[] {
  const painel = host.querySelector<HTMLElement>('.shell__search-panel');
  return painel ? [...painel.querySelectorAll<HTMLElement>('.shell__search-hit')] : [];
}

/** Move a linha marcada com as setas, abre com Enter, e deixa passar o resto. */
export function navegarNosAcertos(
  event: KeyboardEvent,
  host: HTMLElement,
  activeHit: { (): string; set(v: string): void },
): void {
  const linhas = linhasDoPainel(host);
  if (!linhas.length) return;
  const atual = linhas.findIndex((linha) => linha.id === activeHit());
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
  activeHit.set(linhas[alvo].id);
  // Ver a nota do sidebar-nav: o jsdom nao tem scrollIntoView, e aqui a
  // chamada corre dentro de um handler de tecla.
  linhas[alvo].scrollIntoView?.({ block: 'nearest' });
}


/* Traduzir o que a pessoa escreveu em parametros da API e o passo que nao
   depende de nada do componente: so da consulta ja analisada e do que o
   workspace sabe. */
export function montarPedidoDeBusca(
  parsed: ParsedSearchQuery,
  ctx: {
    workspaceId: string;
    members: WorkspaceMember[];
    channels: Channel[];
    soNesteCanal: boolean;
    canalAtivo?: string;
    sort: SearchSort;
    cursor?: string;
  },
) {
  // "em:geral" manda sobre o seletor de ambito: se a pessoa nomeou o canal na
  // consulta, e nesse que se procura, esteja o seletor onde estiver.
  const canalDoOperador = resolveChannelId(parsed.channelToken, ctx.channels);
  return {
    workspaceId: ctx.workspaceId,
    q: parsed.term,
    channelId: canalDoOperador ?? (ctx.soNesteCanal ? ctx.canalAtivo : undefined),
    authorId: resolveAuthorId(parsed.authorToken, ctx.members),
    from: parsed.from,
    to: parsed.to,
    hasAttachment: parsed.hasAttachment,
    hasLink: parsed.hasLink,
    attachmentKind: parsed.attachmentKind,
    sort: ctx.sort,
    cursor: ctx.cursor,
    limit: 20,
  };
}
