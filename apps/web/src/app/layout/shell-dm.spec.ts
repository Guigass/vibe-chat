import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const leia = (p: string) => readFileSync(resolve(process.cwd(), '..', '..', p), 'utf8');

const dmTs = leia('apps/web/src/app/layout/shell-dm.ts');
const dmHtml = leia('apps/web/src/app/layout/shell-dm.html');
const conviteTs = leia('apps/web/src/app/layout/shell-guest-invite.ts');
const conviteHtml = leia('apps/web/src/app/layout/shell-guest-invite.html');
const shellTs = leia('apps/web/src/app/layout/shell.page.ts');
const shellHtml = leia('apps/web/src/app/layout/shell.page.html');
const shellScss = leia('apps/web/src/app/layout/shell.page.scss');

describe('a conversa de grupo saiu do shell', () => {
  it('o shell nao conhece o estado das caixas, so lhes pede o fecho', () => {
    for (const membro of ['dmPanel', 'memberQuery', 'groupName', 'addableMembers', 'inviteUrl', 'inviteBusy']) {
      expect(shellTs, `${membro} ficou no shell`).not.toContain(`  readonly ${membro} =`);
    }
    expect(shellHtml).toContain('<vc-shell-dm />');
    expect(shellHtml).toContain('<vc-shell-guest-invite />');
    expect(shellTs).toContain('this.dm()?.close()');
  });

  it('cada peca sabe sozinha quando deve aparecer', () => {
    // Sem isto o menu da conversa de grupo aparece num canal normal, com um
    // botao "Adicionar pessoa" que ali nao quer dizer nada.
    expect(dmHtml).toContain('isGroupDm');
    expect(dmHtml).toContain('isDirect');
    expect(conviteHtml).toContain('canInviteGuest()');
    expect(conviteHtml).toContain('!channels.activeChannel()?.isDirect');
    // O shell ainda fala de isGroupDm no titulo -- o prefixo # ou @ e dele.
    // O que nao pode voltar e a condicao DO MENU, a disjuncao das duas.
    expect(shellHtml, 'a condicao do menu nao volta para o shell')
      .not.toMatch(/isGroupDm[^\n]*\|\|[^\n]*isDirect/);
  });

  it('o estilo que as duas usam tem um dono so', () => {
    expect(shellScss, 'o shell ficou com estilo de uma peca que ja nao tem').not.toContain('shell__dm');
    for (const ficheiro of [dmTs, conviteTs]) {
      expect(ficheiro).toContain('shell-popover.scss');
    }
    const proprio = leia('apps/web/src/app/layout/shell-dm.scss');
    expect(proprio, 'o que e so do DM nao se repete no comum').toContain('.shell__dm-menu');
    const comum = leia('apps/web/src/app/layout/shell-popover.scss');
    expect(comum).not.toContain('.shell__dm-menu');
    expect(comum).toContain('.shell__dm-popover-title');
  });

  it('o clicar-fora e de quem e a caixa', () => {
    expect(dmTs).toContain("@HostListener('document:pointerdown'");
    expect(shellTs, 'o shell nao precisa de saber o nome de uma classe desta peca')
      .not.toContain('shell__dm-menu');
  });
});

describe('o botao que mandava copiar dizia que ja tinha copiado', () => {
  it('convida antes, confirma depois', () => {
    expect(conviteHtml).toContain('copiado() ? ui.guestLinkCopied : ui.guestCopyLink');
    expect(conviteTs).toContain('this.copiado.set(true)');
    // e desfaz-se: sem isto o aviso fica para sempre e volta a mentir
    expect(conviteTs).toContain('this.copiado.set(false)');
    expect(conviteTs).toContain('clearTimeout');
  });

  it('a falha da copia tem onde aparecer', () => {
    // O inviteError so vive no ramo do formulario; quando ha link para copiar
    // esse ramo ja saiu do ecra, e escrever a falha ali era escreve-la as
    // escuras. O aviso tem de estar no mesmo ramo do botao que falha.
    const ramoDoLink = conviteHtml.slice(
      conviteHtml.indexOf('@if (inviteUrl())'),
      conviteHtml.indexOf('} @else {'),
    );
    expect(ramoDoLink).toContain('copyInviteLink()');
    expect(ramoDoLink).toContain('falhouCopia()');
    expect(ramoDoLink).toContain('ui.guestCopyFailed');
    expect(ramoDoLink).toContain('role="alert"');
    expect(conviteTs, 'o catch nao volta a escrever onde nao se le')
      .not.toContain('this.inviteError.set(url)');
  });

  it('as palavras novas existem nos nove idiomas', () => {
    const strings = leia('apps/web/src/app/core/i18n/strings.ts');
    for (const chave of ['guest.copyLink', 'guest.copyFailed']) {
      expect(strings).toContain(chave);
    }
    for (const loc of ['de', 'en', 'es', 'fr', 'it', 'ja', 'ko', 'ru', 'zh-CN']) {
      const d = JSON.parse(leia(`apps/web/public/locale/messages.${loc}.json`));
      expect(d.translations['guest.copyLink'], `copyLink falta em ${loc}`).toBeTruthy();
      expect(d.translations['guest.copyFailed'], `copyFailed falta em ${loc}`).toBeTruthy();
      expect(d.translations['guest.copyLink'], `${loc} repete a confirmacao`)
        .not.toBe(d.translations['guest.linkCopied']);
    }
  });
});
