import { Component, computed, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { ui } from '../../../core/i18n/strings';
import { Button } from '../button/button';

/**
 * Um campo de arquivo que se parece com o resto do app.
 *
 * O `<input type="file">` cru desenha o controle do sistema operacional:
 * um botao cinza com a fonte do SO e o texto "Nenhum arquivo escolhido",
 * no idioma do SO e nao no do app. Sete telas o mostravam assim — a foto do
 * perfil, os tres logos da Marca, o restauro do backup, a importacao — cada
 * uma com um controle que nao e deste produto e que nao se traduz.
 *
 * Aqui o input fica escondido e quem aparece e um rotulo vestido com o botao
 * do sistema. O arquivo escolhido se le ao lado, e o evento de troca sai como
 * veio: quem usa este campo continua lendo `$event.target.files`.
 */
let proximoId = 0;

@Component({
  selector: 'vc-file-input',
  standalone: true,
  imports: [Button],
  template: `
    <div class="vc-field">
      @if (label()) {
        <label class="vc-field__label" [attr.for]="id()">
          {{ label() }}
          @if (required()) {
            <span class="vc-field__required" aria-hidden="true">*</span>
            <span class="vc-sr-only">{{ ui.fieldRequired }}</span>
          }
        </label>
      }
      <div class="vc-file">
        <input
          class="vc-file__input"
          #campo
          type="file"
          [attr.id]="id()"
          [attr.accept]="accept() || null"
          [attr.name]="name() || null"
          [attr.form]="formId() || null"
          [attr.aria-describedby]="descrito()"
          [attr.aria-invalid]="error() ? 'true' : null"
          [attr.aria-errormessage]="error() ? id() + '-erro' : null"
          [attr.required]="required() ? '' : null"
          [attr.multiple]="multiple() ? '' : null"
          [attr.data-testid]="testId() || null"
          [disabled]="disabled()"
          (change)="aoTrocar($event)"
        />
        <!-- O botao do sistema, e nao uma copia das suas classes: .vc-btn vive
             encapsulado no componente, entao vesti-lo a mao num <label> dava um
             rotulo sem fundo nem borda, com 24px de altura. -->
        <vc-button
          variant="subtle"
          type="button"
          class="vc-file__button"
          [disabled]="disabled()"
          (click)="abrir()"
        >
          {{ chooseLabel() || ui.fileChoose }}
        </vc-button>
        @if (!hideName()) {
          <span class="vc-file__name">{{ escolhido() || ui.fileNone }}</span>
        }
      </div>
      @if (hint() && !error()) {
        <p class="vc-field__hint" [attr.id]="id() + '-ajuda'">{{ hint() }}</p>
      }
      @if (error()) {
        <p class="vc-field__error" [attr.id]="id() + '-erro'" role="alert">{{ error() }}</p>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
  `,
})
export class FileInput {
  readonly ui = ui;

  readonly label = input('');
  readonly accept = input('');
  readonly disabled = input(false);
  readonly controlId = input('');
  readonly hint = input('');
  readonly error = input('');
  readonly required = input(false);
  readonly multiple = input(false);
  readonly name = input('');
  readonly formId = input('');
  readonly testId = input('');

  /* Dois ajustes para quem ja mostra o arquivo de outra maneira -- a tela da
     Marca poe a propria imagem numa moldura, e ao lado dela um "Escolher
     arquivo / Nenhum arquivo escolhido" so repete em palavras o que a imagem
     ja diz. */
  readonly chooseLabel = input('');
  readonly hideName = input(false);

  /* O evento sai como chegou, e nao o File ja extraido: os sete chamadores
     leem `$event.target.files` do seu jeito — um pega o primeiro, outro checa
     o tamanho antes — e trocar isso por um File significaria reescrever sete
     metodos para ganhar nada. */
  readonly changed = output<Event>();

  private readonly campo = viewChild.required<ElementRef<HTMLInputElement>>('campo');

  private readonly nome = signal('');
  readonly escolhido = this.nome.asReadonly();

  private readonly proprio = `vc-arquivo-${proximoId++}`;

  readonly id = computed(() => this.controlId() || this.proprio);

  readonly descrito = computed(() => {
    const partes: string[] = [];
    if (this.hint() && !this.error()) partes.push(`${this.id()}-ajuda`);
    if (this.error()) partes.push(`${this.id()}-erro`);
    return partes.length ? partes.join(' ') : null;
  });

  /** O clique do botao chega ao input escondido. */
  abrir(): void {
    this.campo().nativeElement.click();
  }

  aoTrocar(evento: Event): void {
    const arquivos = (evento.target as HTMLInputElement).files;
    this.nome.set(
      Array.from(arquivos ?? [])
        .map((a) => a.name)
        .join(', '),
    );
    this.changed.emit(evento);
  }
}
