import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

/* Dentro de um template do Angular, /* ... *\/ nao e comentario: e texto, e
   sai impresso no ecra do utilizador. Aconteceu -- um comentario meu sobre o
   banner de incidente apareceu por cima da conversa e dentro do painel de
   detalhes do canal, em producao de desenvolvimento, visivel a quem abrisse a
   pagina. Num .ts, a mesma linha escrita logo a seguir a crase de fecho e um
   comentario perfeitamente normal; a diferenca e so o lado da crase. Por isso
   este teste le o que esta DENTRO do template, e nada mais. */

const RAIZ = resolve(__dirname, '../../..');

function ficheiros(): string[] {
  const achados: string[] = [];
  const pilha = ['src'];
  while (pilha.length) {
    const dir = pilha.pop()!;
    for (const entrada of readdirSync(join(RAIZ, dir), { withFileTypes: true })) {
      const rel = `${dir}/${entrada.name}`;
      if (entrada.isDirectory()) pilha.push(rel);
      else if (entrada.name.endsWith('.ts') && !entrada.name.endsWith('.spec.ts')) achados.push(rel);
      else if (entrada.name.endsWith('.html')) achados.push(rel);
    }
  }
  return achados;
}

/* De `template: \`` ate a crase que fecha, saltando as escapadas e as de
   interpolacao ${...}, que num template do Angular nao aparecem mas num
   literal de TypeScript podem. */
function corpoDoTemplate(texto: string): string {
  const inicio = texto.indexOf('template: `');
  if (inicio < 0) return '';
  let i = inicio + 'template: `'.length;
  const comeco = i;
  while (i < texto.length) {
    if (texto[i] === '\\') { i += 2; continue; }
    if (texto[i] === '`') return texto.slice(comeco, i);
    i += 1;
  }
  return texto.slice(comeco);
}

describe('um comentario dentro do template sai impresso', () => {
  it('nenhum template abre uma linha com /* ou //', () => {
    const culpados: string[] = [];
    for (const rel of ficheiros()) {
      const texto = readFileSync(join(RAIZ, rel), 'utf8').replace(/\r\n/g, '\n');
      const corpo = rel.endsWith('.html') ? texto : corpoDoTemplate(texto);
      if (!corpo) continue;
      for (const [n, linha] of corpo.split('\n').entries()) {
        const limpa = linha.trim();
        if (limpa.startsWith('/*') || limpa.startsWith('//')) {
          culpados.push(`${rel}:${n + 1} — ${limpa.slice(0, 60)}`);
        }
      }
    }
    expect(culpados, `Use <!-- --> num template:\n${culpados.join('\n')}`).toEqual([]);
  });
});
