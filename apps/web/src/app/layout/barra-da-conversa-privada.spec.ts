import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const raiz = resolve(process.cwd(), 'src', 'app');
const html = readFileSync(resolve(raiz, 'layout', 'shell.page.html'), 'utf8').replace(/\r\n/g, '\n');
/* Os ficheiros deste repo estao em CRLF: sem normalizar, um \n no
   regex nao bate o \r\n do ficheiro e o teste passa a olhar para nada. */
const scss = readFileSync(resolve(raiz, 'layout', 'shell.page.scss'), 'utf8').replace(/\r\n/g, '\n');
const ts = readFileSync(resolve(raiz, 'layout', 'shell.page.ts'), 'utf8');
/* O estilo saiu do `styles:` para o .scss ao lado. */
const timeline =
  readFileSync(resolve(raiz, 'features', 'chat', 'timeline', 'timeline.ts'), 'utf8') +
  readFileSync(resolve(raiz, 'features', 'chat', 'timeline', 'timeline.scss'), 'utf8');
/* O texto da caixa saiu para composer-more.ts; para este teste o composer
   sao os dois. */
const composer =
  readFileSync(resolve(raiz, 'features', 'chat', 'composer', 'composer.ts'), 'utf8') +
  readFileSync(resolve(raiz, 'features', 'chat', 'composer', 'composer-more.ts'), 'utf8');
const strings = readFileSync(resolve(raiz, 'core', 'i18n', 'strings.ts'), 'utf8');

describe('a barra da conversa privada', () => {
  it('nao repete em palavras o que o @ do titulo ja diz', () => {
    // Era "@Bob | Mensagem direta | Ver perfil | Offline": quatro coisas em
    // linha, tres delas em <p> da mesma cor e tamanho. O rotulo nao
    // acrescentava nada ao @ que estava dois centimetros a esquerda.
    const bloco = html.match(/isDirect\(\)\) \{[\s\S]*?shell__peer-profile[^\n]*\n/)?.[0] ?? html;
    expect(bloco).not.toContain('ui.directMessage');
  });

  it('mostra a presenca com um ponto, e a palavra para quem nao o ve', () => {
    expect(html).toContain('shell__peer-dot');
    expect(html).toMatch(/shell__peer-dot[\s\S]{0,160}aria-hidden="true"/);
    expect(html, 'sem a palavra, o ponto nao diz nada a um leitor de tela').toContain(
      'peerPresenceLabel()',
    );
    // e as palavras ja existiam traduzidas: nenhuma chave nova
    expect(ts).toContain('presenceLabel(');
  });

  it('da a acao o aspeto de acao, e o mesmo corpo do estado ao lado', () => {
    // "Ver perfil" media 16px com a cor dos rotulos de 14px: maior que o
    // texto a volta e sem sinal nenhum de ser clicavel.
    const acao = scss.match(/\.shell__peer-profile,[\s\S]*?\n\}/)?.[0] ?? '';
    expect(acao).toContain('text-decoration: underline');
    expect(acao).toContain('var(--vc-text-sm)');
    // ".shell__title p" (classe + tipo) vence ".shell__peer-status" (classe
    // so): o xs escrito ali nunca valeu nada, e media 14px na tela.
    // E o estado nao declara tamanho nenhum: quem o da e ".shell__title p",
    // com o mesmo sm. Declarar aqui seria escrever uma regra que perde -- e
    // junta-lo outra vez ao .shell__status-line, onde o xs vale, torna o
    // tamanho errado num dos dois.
    const estado = scss.match(/\.shell__status-line,\n\.shell__peer-status \{[\s\S]*?\n\}/)?.[0] ?? '';
    expect(estado, 'o bloco partilhado sumiu').not.toBe('');
    expect(estado, 'uma regra que a cascata nao deixa valer').not.toContain('font-size');
  });

  it('nao chama de canal a conversa de duas pessoas', () => {
    expect(timeline).toContain('timelineEmptyDmTitle');
    expect(composer).toContain('composerPlaceholderDm');
    expect(strings, 'o # e de canal').toMatch(/composerPlaceholderDm:[^\n]*Mensagem para/);
  });

  it('nao explica a implementacao a quem abre um canal vazio', () => {
    // "O status mostrara enviando -> enviada/salva sem fingir persistencia."
    const linha = strings.match(/timelineEmptyBody:[^\n]*/)?.[0] ?? '';
    expect(linha).not.toContain('persist');
    expect(linha).not.toContain('status');
  });
});
