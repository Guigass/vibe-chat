import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { Input as VcInput } from './input/input';
import { Textarea } from './textarea/textarea';

/* Um output com o nome de um evento do DOM que borbulha faz o Angular ligar
 * (keydown) ao output E deixar o listener do DOM no host: a tecla nasce no
 * controle, sobe ate ao host, e o mesmo handler corre duas vezes.
 *
 * Nao e teoria. A paleta de comandos andava de dois em dois nos resultados
 * -- 17, 0, 2, 4 -- e metade dos comandos nao tinha como ser alcancada pelo
 * teclado. O mesmo na busca do shell. Nenhum teste viu, porque todos
 * chamavam o handler uma vez e perguntavam o que ele fez. */
@Component({
  standalone: true,
  imports: [VcInput, Textarea],
  template: `
    <vc-input controlId="campo" (keydown)="contagem.set(contagem() + 1)" />
    <vc-textarea controlId="area" (keydown)="contagem.set(contagem() + 1)" />
  `,
})
class Palco {
  readonly contagem = signal(0);
}

describe('a tecla que chega a quem a escuta', () => {
  let palco: ReturnType<typeof TestBed.createComponent<Palco>>;

  beforeEach(() => {
    palco = TestBed.createComponent(Palco);
    palco.detectChanges();
  });

  for (const [peca, id] of [['vc-input', 'campo'], ['vc-textarea', 'area']] as const) {
    it(`chega uma vez, e nao duas, pelo ${peca}`, () => {
      const controle = palco.nativeElement.querySelector(`#${id}`) as HTMLElement;
      expect(controle).toBeTruthy();

      controle.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
      );
      palco.detectChanges();

      expect(palco.componentInstance.contagem()).toBe(1);
    });
  }

  it('nao declara um output com nome de evento que borbulha', async () => {
    const { readFileSync } = await import('node:fs');
    const { dirname, join } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const aqui = dirname(fileURLToPath(import.meta.url));
    // keydown foi o que mordeu; os vizinhos cairiam na mesma armadilha.
    const proibidos = /output<[^>]*>\(\)\s*;/;
    for (const rel of ['input/input.ts', 'textarea/textarea.ts']) {
      const fonte = readFileSync(join(aqui, rel), 'utf8');
      const nomes = [...fonte.matchAll(/readonly (\w+) = output</g)].map((m) => m[1]);
      expect(proibidos.test(fonte)).toBe(true);
      for (const nome of nomes) {
        expect(
          ['keydown', 'keyup', 'keypress', 'click', 'input', 'change', 'submit', 'scroll'],
          `${rel}: o output ${nome} tem nome de evento do DOM`,
        ).not.toContain(nome);
      }
    }
  });
});
