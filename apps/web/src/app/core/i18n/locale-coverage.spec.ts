import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ = join(import.meta.dirname, '../../../../../..');
const LOCALES = join(RAIZ, 'apps/web/public/locale');

/**
 * Os ids que o app declara, na forma `:@@id:texto`.
 *
 * Nao so strings.ts: format.ts declara os plurais e os dias no proprio lugar
 * onde escolhe entre eles, porque a escolha e codigo e nao da para tabelar.
 */
function idsDeclarados(): string[] {
  const ids: string[] = [];
  const base = join(RAIZ, 'apps/web/src/app');
  const pilha = [base];
  while (pilha.length) {
    const dir = pilha.pop()!;
    for (const entrada of readdirSync(dir, { withFileTypes: true })) {
      const caminho = join(dir, entrada.name);
      if (entrada.isDirectory()) pilha.push(caminho);
      else if (/\.(ts|html)$/.test(entrada.name) && !entrada.name.endsWith('.spec.ts')) {
        const texto = readFileSync(caminho, 'utf8');
        for (const m of texto.matchAll(/:@@([A-Za-z0-9._-]+):/g)) ids.push(m[1]);
      }
    }
  }
  return ids;
}

function traducoes(arquivo: string): Record<string, string> {
  const lido = JSON.parse(readFileSync(join(LOCALES, arquivo), 'utf8'));
  return lido.translations ?? lido;
}

describe('os nove locales', () => {
  const arquivos = readdirSync(LOCALES).filter((f) => f.endsWith('.json'));

  it('traduzem tudo que strings.ts declara', () => {
    // Sem isto, uma chave nova nasce so no locale fonte e os outros oito
    // mostram o portugues — ou, pior, o texto fica em ingles no fonte pt-BR e
    // ninguem ve, que foi o caso de "Settings" na nav do admin.
    const ids = idsDeclarados();
    expect(ids.length).toBeGreaterThan(100);

    const faltando: string[] = [];
    for (const arquivo of arquivos) {
      const t = traducoes(arquivo);
      for (const id of ids) {
        if (!(id in t)) faltando.push(`${arquivo}: ${id}`);
      }
    }
    expect(faltando).toEqual([]);
  });

  it('nao guardam traducao de chave que ninguem declara mais', () => {
    const ids = new Set(idsDeclarados());
    const sobrando: string[] = [];
    for (const arquivo of arquivos) {
      for (const id of Object.keys(traducoes(arquivo))) {
        if (!ids.has(id)) sobrando.push(`${arquivo}: ${id}`);
      }
    }
    expect(sobrando).toEqual([]);
  });
});
