import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { DigestApiService, DigestView } from '../../../core/api/digest-api.service';
import { DirectoryApiService } from '../../../core/api/directory-api.service';
import { CatchUpPage } from './catch-up.page';

/* A tela com conteudo nao se alcanca na conta de demonstracao: ela so mostra
   as secoes quando ha algo novo desde a ultima visita, e o que se ve ao abrir
   e sempre o vazio. Estes testes montam o resumo a mao para olhar o caminho
   que a tela existe para servir. */
function resumo(parcial: Partial<DigestView> = {}): DigestView {
  return {
    id: 'd-1',
    status: 'ready',
    aiStatus: 'off',
    summary: null,
    delivery: 'in_app',
    deliveryCount: 0,
    externalDeferred: false,
    sections: [],
    ...parcial,
  };
}

async function monta(view: DigestView) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [CatchUpPage],
    providers: [
      provideRouter([]),
      {
        provide: DigestApiService,
        useValue: {
          getSettings: vi.fn().mockResolvedValue({
            enabled: false,
            cadence: 'daily',
            localTime: '08:00',
            weekday: 1,
            delivery: 'in_app',
            includeAi: false,
          }),
          catchUp: vi.fn().mockResolvedValue(view),
          saveSettings: vi.fn().mockResolvedValue(undefined),
        },
      },
      {
        provide: DirectoryApiService,
        useValue: { getWorkspaces: vi.fn().mockResolvedValue([{ id: 'w-1', name: 'Demo' }]) },
      },
    ],
  });
  const fixture = TestBed.createComponent(CatchUpPage);
  fixture.detectChanges();
  /* O ngOnInit encadeia tres promessas — ajustes, workspaces e o resumo — e
     uma volta so do whenStable para na primeira. */
  for (let volta = 0; volta < 4; volta++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  return fixture;
}

describe('Recuperar o dia', () => {
  it('mostra cada assunto no seu bloco, e nao numa coluna corrida', async () => {
    const fixture = await monta(
      resumo({
        sections: [
          { kind: 'mention', items: [{ sourceId: 's1', channelId: 'c1', channelName: '#geral' }] },
          { kind: 'decision', items: [{ sourceId: 's2', channelId: 'c2', channelName: '#produto' }] },
        ],
      }),
    );
    const host = fixture.nativeElement as HTMLElement;

    const blocos = host.querySelectorAll('.catch__section');
    expect(blocos.length).toBe(2);
    // Cada bloco se anuncia com o seu titulo.
    expect([...blocos].every((b) => b.querySelector('h2'))).toBe(true);
    expect(host.textContent).toContain('#geral');
    expect(host.textContent).toContain('#produto');
    // E com conteudo nao se mostra o vazio.
    expect(host.querySelector('[data-testid="catch-up-empty"]')).toBeNull();
  });

  it('uma secao sem itens nao vira um bloco vazio', async () => {
    const fixture = await monta(
      resumo({
        sections: [
          { kind: 'mention', items: [{ sourceId: 's1', channelId: 'c1', channelName: '#geral' }] },
          { kind: 'task', items: [] },
        ],
      }),
    );
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.catch__section').length).toBe(1);
  });

  it('sem nada novo, mostra o vazio do sistema e nao um paragrafo solto', async () => {
    const fixture = await monta(resumo());
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('[data-testid="catch-up-empty"]')).not.toBeNull();
    expect(host.querySelector('vc-empty-state')).not.toBeNull();
    // O botao de gerar continua ao alcance de quem olhou e nao achou nada.
    expect(host.querySelector('[data-testid="catch-up-generate"]')).not.toBeNull();
  });

  it('os botoes e os campos sao os do sistema', async () => {
    const fixture = await monta(resumo());
    const host = fixture.nativeElement as HTMLElement;

    // "Salvar" vinha com class="vc-btn", que vive encapsulada no componente
    // de botao: na tela saia com 24px, sem borda e sem fundo.
    expect(host.querySelector('.catch__prefs vc-button')).not.toBeNull();
    expect(host.querySelectorAll('.catch__settings vc-select').length).toBeGreaterThanOrEqual(2);
    expect(host.querySelector('.catch__settings vc-input')).not.toBeNull();
    expect(host.querySelector('.catch__settings > select')).toBeNull();
  });
});
