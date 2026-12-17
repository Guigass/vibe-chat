import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const admin = resolve(process.cwd(), 'src', 'app', 'features', 'admin');
const leia = (n: string) => readFileSync(join(admin, n), 'utf8').replace(/\r\n/g, '\n');
const html = leia('admin-overview.page.html');
const scss = leia('admin-overview.page.scss');

describe('a visao geral do admin', () => {
  it('agrupa os numeros pelo que eles contam', () => {
    // Eram oito cartoes numa grelha so: cinco numa fila, tres na seguinte, e
    // 489px de vazio a direita. As cinco de cima contam o que ha no
    // workspace; as tres de baixo contam o que a maquina esta a fazer.
    const blocos = html.match(/<section class="admin__stats">/g) ?? [];
    expect(blocos.length, 'os grupos voltaram a ser um so').toBe(2);
    expect(html).toContain('ui.adminGroupWorkspace');
    expect(html).toContain('ui.adminGroupProcessing');
    // e o grupo de tres tem o seu proprio maximo, para encher a fila
    expect(scss).toContain('.admin__grid--three');
    expect(html).toContain('admin__grid admin__grid--three');
  });

  it('nao deixa rotulo de tela escrito a mao no template', () => {
    // "Workspaces" e "Channels" estavam em ingles, a mao, no meio de rotulos
    // traduzidos -- e passavam despercebidos porque "Workspace" se escreve
    // igual nas duas linguas.
    expect(html).not.toMatch(/<span>Channels<\/span>/);
    expect(html).not.toMatch(/<span>Workspaces<\/span>/);
    expect(html).toContain('ui.adminStatChannels');
    expect(html).toContain('ui.adminStatWorkspaces');
  });

  it('traduz as chaves novas nas nove linguas', () => {
    const locales = resolve(process.cwd(), 'public', 'locale');
    const chaves = [
      'admin.statWorkspaces',
      'admin.statChannels',
      'admin.groupWorkspace',
      'admin.groupProcessing',
    ];
    const faltam: string[] = [];
    for (const nome of readdirSync(locales).filter((n) => n.endsWith('.json'))) {
      const d = JSON.parse(readFileSync(join(locales, nome), 'utf8'));
      const t = d.translations ?? d;
      for (const k of chaves) if (!t[k]) faltam.push(`${nome}: ${k}`);
    }
    expect(faltam).toEqual([]);
  });
});
