import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const leia = (p: string) => readFileSync(resolve(process.cwd(), '..', '..', p), 'utf8');

const blocos = leia('apps/web/src/app/shared/markdown/markdown-blocks.ts');
const scimTs = leia('apps/web/src/app/features/admin/admin-scim.page.ts');
const scimHtml = leia('apps/web/src/app/features/admin/admin-scim.page.html');

describe('copiar responde, e nas nove linguas', () => {
  it('o bloco de codigo nao tem texto de UI cru', () => {
    // Duas palavras em portugues no botao de todo bloco de codigo de toda
    // mensagem: em nove idiomas, dizia "Copiar".
    expect(blocos).not.toContain("'Copiado'");
    expect(blocos).not.toContain("'Copiar'");
    expect(blocos).toContain('ui.codeCopy');
    expect(blocos).toContain('ui.codeCopied');
  });

  it('a copia que falha diz que falhou, nos dois sitios', () => {
    // O ficheiro ter um catch algures nao chega: tem de ser o metodo que copia.
    const metodos = [
      ['copyCode', blocos],
      ['copySecret', scimTs],
    ] as const;
    for (const [nome, ficheiro] of metodos) {
      const ini = ficheiro.indexOf(`async ${nome}(`);
      expect(ini, `${nome} desapareceu`).toBeGreaterThan(-1);
      const corpo = ficheiro.slice(ini, ficheiro.indexOf('\n  }', ini));
      expect(corpo, `${nome}: o await sem catch deixa a excecao escapar`).toMatch(/catch\s*\{/);
    }
    expect(blocos).toContain('ui.codeCopyFailed');
    expect(scimHtml).toContain('ui.adminScimCopyError');
    expect(scimHtml).toContain('role="alert"');
  });

  it('o rotulo nao fica preso no "copiado"', () => {
    // Sem a volta, o botao de um bloco dizia "Copiado" para sempre.
    expect(blocos).toContain('clearTimeout');
    expect(blocos).toMatch(/setTimeout\([\s\S]*copied\.set\(null\)/);
  });

  it('o token scim confirma a copia', () => {
    expect(scimHtml).toContain('copiado() ? ui.adminScimCopied : ui.adminScimCopy');
    expect(scimTs).toContain('this.copiado.set(true)');
    // sem clipboard nenhum tambem e uma falha, nao um silencio
    expect(scimTs).toMatch(/!navigator\.clipboard[\s\S]{0,80}erroCopia\.set\(true\)/);
  });

  it('as cinco palavras novas existem nos nove idiomas', () => {
    const strings = leia('apps/web/src/app/core/i18n/strings.ts');
    const chaves = ['code.copy', 'code.copied', 'code.copyFailed', 'admin.scimCopied', 'admin.scimCopyError'];
    for (const chave of chaves) expect(strings, `falta em pt-BR: ${chave}`).toContain(chave);
    for (const loc of ['de', 'en', 'es', 'fr', 'it', 'ja', 'ko', 'ru', 'zh-CN']) {
      const d = JSON.parse(leia(`apps/web/public/locale/messages.${loc}.json`));
      for (const chave of chaves) {
        expect(d.translations[chave], `${chave} falta em ${loc}`).toBeTruthy();
      }
      expect(d.translations['code.copy'], `${loc} repete a confirmacao`)
        .not.toBe(d.translations['code.copied']);
    }
  });
});
