import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { BrandAssetKind, BrandingApiService, BrandView } from '../../core/api/branding-api.service';
import { fillTemplate, translateErrorCode, ui } from '../../core/i18n/strings';
import { BrandingService } from '../../core/services/branding.service';
import { Button, ColorInput, EmptyState } from '../../shared/ui';
import { AdminContextService } from './admin-context.service';
import { AdminAreaId } from './admin-permissions';
import { FileInput } from '../../shared/ui/file-input/file-input';
import { Input as VcInput } from '../../shared/ui/input/input';

@Component({
  selector: 'vc-admin-branding',
  standalone: true,
  imports: [Button, ColorInput, EmptyState, FileInput, VcInput],
  templateUrl: './admin-branding.page.html',
  styleUrls: ['./admin-shared.scss', './admin-branding.page.scss'],
})
export class AdminBrandingPage implements OnInit, OnDestroy {
  readonly areaId: AdminAreaId = 'branding';
  readonly ui = ui;
  readonly fillTemplate = fillTemplate;

  private readonly api = inject(BrandingApiService);
  private readonly branding = inject(BrandingService);
  readonly ctx = inject(AdminContextService);

  readonly loading = signal(true);
  readonly denied = signal(false);
  readonly loadError = signal(false);
  readonly busy = signal(false);
  readonly feedback = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);

  /* De onde veio a ultima acao. A resposta tem de nascer onde se clicou:
     medido na tela, o "Marca salva." aparecia 364px abaixo do botao Salvar,
     tres blocos mais abaixo, e numa pagina rolada nem estaria a vista. */
  readonly origem = signal<'form' | 'assets'>('form');
  readonly name = signal('');
  readonly brandColor = signal('');
  readonly accentColor = signal('');
  readonly view = signal<BrandView | null>(null);

  /* Os dois campos de cor, para o template nao os escrever duas vezes. Com o
     campo vazio a amostra mostra o token em uso, e nao uma copia do hex
     escrita aqui, que divergiria na proxima vez que a paleta mudasse. */
  readonly cores = computed(() => [
    {
      id: 'brand-color',
      label: ui.adminBrandColor,
      value: this.brandColor(),
      token: '--vc-brand',
      set: (v: string) => this.brandColor.set(v),
    },
    {
      id: 'brand-accent',
      label: ui.adminBrandAccent,
      value: this.accentColor(),
      token: '--vc-accent',
      set: (v: string) => this.accentColor.set(v),
    },
  ]);

  /* O que esta carregado, pronto para uma <img>.

     A API devolve /api/v1/branding/assets/<kind>, que pede sessao: uma <img>
     nao manda cabecalho nenhum, e o browser leva 401 e desenha o icone de
     imagem partida. Medido na tela com um logo carregado: naturalWidth=0, o
     fetch da mesma URL responde 401. O shell ja resolvia isto buscando o
     blob pelo cliente autenticado -- aqui faz-se o mesmo. */
  private readonly blobs = signal<Record<string, string>>({});

  readonly assets = computed(() => {
    const v = this.view();
    const b = this.blobs();
    return [
      { kind: 'logo-light' as BrandAssetKind, label: ui.adminBrandLogoLight, tem: !!v?.logoLightUrl, url: b['logo-light'] ?? null },
      { kind: 'logo-dark' as BrandAssetKind, label: ui.adminBrandLogoDark, tem: !!v?.logoDarkUrl, url: b['logo-dark'] ?? null },
      { kind: 'favicon' as BrandAssetKind, label: ui.adminBrandFavicon, tem: !!v?.faviconUrl, url: b['favicon'] ?? null },
    ];
  });

  /* O logo que o VibeChat usa quando a organizacao nao carregou o seu. Sao os
     arquivos de `apps/web/public/assets/images/logo/`, os mesmos que o resto
     do produto desenha -- nao um desenho feito so para esta tela, que podia
     divergir do que a equipa veria de verdade.

     Antes, sem logo carregado, as tres molduras diziam "Usando o padrao" e
     mostravam-no coisa nenhuma: tres retangulos cinzentos numa pagina que e
     sobre logos. Quem queria ver o que ia substituir tinha de carregar um
     ficheiro primeiro. */
  private readonly padroes: Record<string, string> = {
    'logo-light': '/assets/images/logo/logo-black.png',
    'logo-dark': '/assets/images/logo/logo-white.png',
    favicon: '/icons/icon-128x128.png',
  };

  readonly molduras = computed(() =>
    this.assets().map((a) => ({ ...a, src: a.url ?? (a.tem ? null : this.padroes[a.kind] ?? null) })),
  );

  /* A pre-visualizacao mostrava um retangulo com o nome escrito a cor da
     marca e a legenda "E assim que a marca aparece para a equipe" -- que era
     precisamente o que ela nao mostrava. A marca aparece num logo sobre um
     fundo, num item ativo da barra lateral e num ponto de estado; e aparece
     nos dois temas, que e para o que servem os dois logos acima.

     Entao desenha-se o produto em miniatura, uma vez por tema, com o logo que
     cada fundo leva. Sem texto inventado: as formas sao as do shell, e as
     cores caem nelas onde caem de verdade. */
  readonly temas = computed(() => {
    const porTipo = new Map(this.molduras().map((m) => [m.kind, m.src]));
    return [
      { id: 'light', claro: true, logo: porTipo.get('logo-light') ?? this.padroes['logo-light'] },
      { id: 'dark', claro: false, logo: porTipo.get('logo-dark') ?? this.padroes['logo-dark'] },
    ];
  });

  ngOnDestroy(): void {
    this.soltarBlobs();
  }

  private soltarBlobs(): void {
    for (const url of Object.values(this.blobs())) URL.revokeObjectURL(url);
    this.blobs.set({});
  }

  private async carregarBlobs(view: BrandView): Promise<void> {
    this.soltarBlobs();
    const pares: [BrandAssetKind, string | null][] = [
      ['logo-light', view.logoLightUrl],
      ['logo-dark', view.logoDarkUrl],
      ['favicon', view.faviconUrl],
    ];
    const novo: Record<string, string> = {};
    await Promise.all(
      pares.map(async ([kind, path]) => {
        if (!path) return;
        try {
          const blob = await this.api.fetchAsset(path);
          if (blob) novo[kind] = URL.createObjectURL(blob);
        } catch {
          /* sem imagem, a moldura diz que esta o padrao */
        }
      }),
    );
    this.blobs.set(novo);
  }

  async ngOnInit(): Promise<void> {
    await this.ctx.ensureReady();
    if (!this.ctx.workspace()?.id) {
      this.loading.set(false);
      this.denied.set(true);
      return;
    }
    await this.load();
  }

  async save(event: Event): Promise<void> {
    event.preventDefault();
    this.origem.set('form');
    await this.run(async () => {
      const saved = await this.api.saveBrand(
        {
          displayName: this.name().trim() || null,
          brandColor: this.brandColor().trim() || null,
          accentColor: this.accentColor().trim() || null,
        },
        crypto.randomUUID(),
      );
      this.apply(saved);
      this.feedback.set(ui.adminBrandSaved);
      await this.branding.reload();
    });
  }

  async rollback(): Promise<void> {
    this.origem.set('form');
    await this.run(async () => {
      const saved = await this.api.rollback(crypto.randomUUID());
      this.apply(saved);
      this.feedback.set(ui.adminBrandRolledBack);
      await this.branding.reload();
    });
  }

  async onFile(kind: BrandAssetKind, event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    this.origem.set('assets');
    await this.run(async () => {
      const saved = await this.api.uploadAsset(kind, file, crypto.randomUUID());
      this.apply(saved);
      this.feedback.set(ui.adminBrandSaved);
      await this.branding.reload();
    });
  }

  async clear(kind: BrandAssetKind): Promise<void> {
    this.origem.set('assets');
    await this.run(async () => {
      const saved = await this.api.clearAsset(kind, crypto.randomUUID());
      this.apply(saved);
      this.feedback.set(ui.adminBrandSaved);
      await this.branding.reload();
    });
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(false);
    try {
      this.apply(await this.api.adminBrand());
    } catch (error) {
      const status = (error as { status?: number }).status;
      this.denied.set(status === 403);
      this.loadError.set(status !== 403);
    } finally {
      this.loading.set(false);
    }
  }

  read(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  private apply(view: BrandView): void {
    this.view.set(view);
    void this.carregarBlobs(view);
    this.name.set(view.displayName ?? '');
    this.brandColor.set(view.brandColor ?? '');
    this.accentColor.set(view.accentColor ?? '');
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.feedback.set(null);
    this.errorMessage.set(null);
    try {
      await action();
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      const code = readError(message);
      this.errorMessage.set(code ? translateErrorCode(code) : ui.adminBrandLoadError);
    } finally {
      this.busy.set(false);
    }
  }
}

function readError(message: string): string {
  try {
    const body = JSON.parse(message) as { error?: string };
    return body.error ?? '';
  } catch {
    return '';
  }
}
