import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Anchored on angular.json, not on import.meta.url: under `ng test` the spec is
 * compiled into a build directory, and walking from there scans generated
 * output instead of the sources these rules are about.
 */
function findSrc(): string {
  let dir = process.cwd();
  for (let depth = 0; depth < 6; depth += 1) {
    if (existsSync(join(dir, 'angular.json'))) return join(dir, 'src');
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error(`angular.json not found from ${process.cwd()}`);
}

const SRC = findSrc();
const TOKENS = join(SRC, 'styles', '_tokens.scss');

/**
 * Colors, radii and spacing live in styles/_tokens.scss and reach components as
 * custom properties. A literal in a component is a value the themes cannot
 * follow: it survives a palette change and quietly breaks dark mode or contrast.
 *
 * Each exception below is a place where a custom property cannot reach, and says
 * why. Nothing is excluded for being inconvenient to migrate.
 */
const HEX_EXCEPTIONS: ReadonlyArray<{ file: string; why: string }> = [
  {
    file: 'index.html',
    why: 'The theme-color meta tag is read by the browser chrome before CSS loads.',
  },
  {
    file: 'app/shared/utils/audio.ts',
    why: 'Canvas reads the token at runtime; the literal only covers an empty string.',
  },
  {
    file: 'app/features/chat/appearance-panel/appearance-panel.ts',
    why: 'Swatches sample the wallpaper assets, so they are data about images, not UI color.',
  },
  {
    file: 'app/core/services/visual-preferences.ts',
    why: 'Mirrors VisualPreferenceCatalog on the API; a shared contract, not a local choice.',
  },
];

const EXTENSIONS = ['.scss', '.css', '.html', '.ts'];
/** A hex in a custom-property declaration is the token itself being defined. */
const DECLARATION = /--[\w-]+\s*:\s*[^;]*#[0-9a-fA-F]{3,8}/;
const HEX = /#[0-9a-fA-F]{3,8}\b/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return EXTENSIONS.some((ext) => entry.endsWith(ext)) ? [full] : [];
  });
}

function relativePath(file: string): string {
  return relative(SRC, file).split('\\').join('/');
}

/**
 * Read once. These rules each need the whole tree (490 files, 3.5 MB), and
 * re-reading it per case while the rest of the suite runs in parallel is enough
 * to take the worker down.
 */
const SOURCES: ReadonlyArray<{ rel: string; text: string }> = sourceFiles(SRC).map((file) => ({
  rel: relativePath(file),
  text: readFileSync(file, 'utf8'),
}));

describe('design system', () => {
  it('keeps color literals out of components', () => {
    const allowed = new Set(HEX_EXCEPTIONS.map((e) => e.file));
    const offenders: string[] = [];

    for (const { rel, text } of SOURCES) {
      if (rel === 'styles/_tokens.scss' || rel.endsWith('.spec.ts') || allowed.has(rel)) continue;

      text.split('\n').forEach((line, i) => {
        if (HEX.test(line) && !DECLARATION.test(line)) {
          offenders.push(`${rel}:${i + 1} ${line.trim()}`);
        }
      });
    }

    expect(offenders).toEqual([]);
  });

  it('defines every --vc- custom property it uses', () => {
    const defined = new Set<string>();
    const used = new Map<string, string>();

    for (const { rel, text } of SOURCES) {
      for (const [, name] of text.matchAll(/(--vc-[\w-]+)\s*:/g)) defined.add(name);
      for (const [, name] of text.matchAll(/var\((--vc-[\w-]+)/g)) {
        if (!used.has(name)) used.set(name, rel);
      }
    }

    // A var() that resolves to nothing drops the whole declaration, so the rule
    // paints nothing at all rather than falling back to something visible.
    const undefinedNames = [...used].filter(([name]) => !defined.has(name));
    expect(undefinedNames).toEqual([]);
  });

  it('keeps the spacing scale on 4px steps', () => {
    const tokens = readFileSync(TOKENS, 'utf8');
    const offenders: string[] = [];

    for (const [, step, value] of tokens.matchAll(/--vc-space-(\d+):\s*([\d.]+)rem/g)) {
      const px = Number(value) * 16;
      // The name is the step count, so --vc-space-6 is 6 x 4px. A token whose
      // name and value disagree makes every use of it a guess.
      if (px % 4 !== 0 || px !== Number(step) * 4) {
        offenders.push(`--vc-space-${step} is ${px}px`);
      }
    }

    expect(offenders).toEqual([]);
  });

  it('espaca pela escala, e nao por um decimal escolhido a mao', () => {
    // A escala e de 4px (ver o caso acima). Um padding de 0.35rem nao pertence
    // a ela: cada um desses valores era um lugar decidindo sozinho, e juntos
    // faziam as bordas nao baterem de um componente para o vizinho.
    const DEGRAUS = [0, 0.25, 0.5, 0.75, 1, 1.5, 2, 3];
    const PROPS =
      /^\s*(padding|margin|gap|row-gap|column-gap|inset)(-(top|bottom|left|right|block|inline))?\s*:\s*([^;{}]+);/gm;
    const soltos: string[] = [];

    for (const { rel, text } of SOURCES) {
      if (!rel.endsWith('.scss') && !rel.endsWith('.ts')) continue;
      for (const [, prop, , , valores] of text.matchAll(PROPS)) {
        for (const valor of valores.split(/\s+/)) {
          const rem = /^(\d*\.?\d+)rem$/.exec(valor);
          if (!rem) continue;
          const n = Number(rem[1]);
          if (!DEGRAUS.some((d) => Math.abs(d - n) < 1e-9)) {
            soltos.push(`${rel}: ${prop}: ${valor}`);
          }
        }
      }
    }

    expect(soltos).toEqual([]);
  });

  it('nomeia as camadas que passam por cima de outra parte do app', () => {
    // Uma camada de 10 para cima cobre outro componente, e so se entende ao
    // lado das outras: --vc-z-dropdown diz onde fica, 30 nao diz nada. Abaixo
    // de 10 e ordem entre irmaos do mesmo componente, que nao sai dali.
    const soltas: string[] = [];
    for (const { rel, text } of SOURCES) {
      if (rel.endsWith('_tokens.scss')) continue;
      for (const [, valor] of text.matchAll(/^[ \t]*z-index:\s*(-?\d+);/gm)) {
        if (Number(valor) >= 10) soltas.push(`${rel}: z-index: ${valor}`);
      }
    }
    expect(soltas).toEqual([]);
  });

  it('lets a surface be dark without restating the palette', () => {
    const tokens = readFileSync(TOKENS, 'utf8');
    // The login hero is dark under a light data-theme. It opts in by attribute;
    // if this selector drifts away from the dark block, the hero silently
    // inherits light ink on a dark gradient (UX-001).
    expect(tokens).toMatch(/html\[data-theme='dark'\],\s*\n\[data-surface='dark'\]\s*\{/);
  });
});
