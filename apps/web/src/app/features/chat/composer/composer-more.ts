import { ui } from '../../../core/i18n/strings';
import type { ComposerKeyAction } from './composer-keyboard';
import type { Channel } from '../../../shared/models/chat.models';
import { isConfidentialChannel } from '../../../core/e2ee/e2ee-crypto';

/* O que o composer mostra alem do essencial: a regua de formatacao, que fica
   onde a pessoa a deixou, e o menu de mais acoes. Nenhuma destas precisa do
   componente -- so dos valores e do que fazer -- e o limite de linhas do
   B-183 conta o .ts do composer. */

/** Lembra se a regua de formatacao estava aberta, como o painel de contexto. */
const FORMAT_BAR_KEY = 'vc.composerFormatBar';

export function readFormatBarOpen(): boolean {
  if (typeof localStorage === 'undefined') return false;
  return localStorage.getItem(FORMAT_BAR_KEY) === 'true';
}

export function writeFormatBarOpen(open: boolean): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(FORMAT_BAR_KEY, open ? 'true' : 'false');
}

export interface AcaoDeMais {
  key: string;
  label: string;
  pressed: boolean;
  run: () => void;
}

/** Enquete e agendamento: o que nao se usa a cada mensagem. */
export function montarAcoesDeMais(ctx: {
  editando: boolean;
  isDirect: boolean;
  confidencial: boolean;
  agendando: boolean;
  listaAberta: boolean;
  abrirEnquete: () => void;
  alternarAgenda: () => void;
  alternarLista: () => void;
}): AcaoDeMais[] {
  if (ctx.editando) return [];
  const actions: AcaoDeMais[] = [];
  // Numa conversa com uma pessoa nao ha quorum para uma enquete; num canal
  // confidencial nem enquete nem agenda, que saem do canal.
  if (!ctx.isDirect && !ctx.confidencial) {
    actions.push({ key: 'poll', label: ui.composerPoll, pressed: false, run: ctx.abrirEnquete });
  }
  if (!ctx.confidencial) {
    actions.push({
      key: 'schedule',
      label: ctx.agendando ? ui.composerSendNow : ui.composerSchedule,
      pressed: ctx.agendando,
      run: ctx.alternarAgenda,
    });
    actions.push({
      key: 'schedule-list',
      label: ctx.listaAberta ? ui.scheduleCloseList : ui.scheduleOpenList,
      pressed: ctx.listaAberta,
      run: ctx.alternarLista,
    });
  }
  return actions;
}


/** O que cada tecla faz quando um dos menus do composer esta aberto. */
export function despacharTeclaDeMenu(
  action: ComposerKeyAction,
  alvos: {
    marcarSlash: (indice: number) => void;
    fecharSlash: () => void;
    aplicarSlash: () => void;
    marcarMencao: (indice: number) => void;
    fecharMencao: () => void;
    aplicarMencao: () => void;
    cancelarEdicao: () => void;
  },
): void {
  switch (action.type) {
    case 'slash-index': return alvos.marcarSlash(action.index);
    case 'slash-close': return alvos.fecharSlash();
    case 'slash-apply': return alvos.aplicarSlash();
    case 'mention-index': return alvos.marcarMencao(action.index);
    case 'mention-close': return alvos.fecharMencao();
    case 'mention-apply': return alvos.aplicarMencao();
    case 'cancel-edit': return alvos.cancelarEdicao();
    default: return;
  }
}


/** O que a caixa pede, conforme onde se esta a escrever. */
export function textoDaCaixa(canal: Channel | null | undefined): string {
  if (isConfidentialChannel(canal)) return ui.e2eeComposerPlaceholder;
  const nome = canal?.name || 'channel';
  /* O # e de canal. Numa conversa com uma pessoa a caixa pedia "Mensagem em
     #Bob", como se o Bob fosse um canal; num grupo sem nome de canal o #
     tambem nao diz nada. */
  if (canal?.isDirect || canal?.isGroupDm) return `${ui.composerPlaceholderDm} ${nome}`;
  return `${ui.composerPlaceholder} #${nome}`;
}
