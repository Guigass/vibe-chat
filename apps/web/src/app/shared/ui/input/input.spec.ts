import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { Input } from './input';

/* Antes de o componente ter ajuda e erro, 53 arquivos escreviam o proprio
 * `<label>` para poder mostra-los — e o preco nao aparecia na tela: no app
 * inteiro havia UM aria-describedby e NENHUM aria-invalid. A ajuda estava
 * escrita e nao chegava a quem usa leitor de tela; um campo invalido nao se
 * anunciava invalido. Estes testes olham o DOM, nao o texto do arquivo,
 * porque o que importa aqui e o que o navegador monta. */
function monta(props: Record<string, unknown>) {
  const fixture = TestBed.createComponent(Input);
  for (const [k, v] of Object.entries(props)) fixture.componentRef.setInput(k, v);
  fixture.detectChanges();
  const raiz: HTMLElement = fixture.nativeElement;
  return { fixture, raiz, campo: raiz.querySelector('input')! };
}

describe('o campo liga o que diz respeito a ele', () => {
  it('aponta a ajuda pelo aria-describedby, e a ajuda existe', () => {
    const { raiz, campo } = monta({ label: 'Nome', hint: 'Como os outros te veem.' });
    const id = campo.getAttribute('aria-describedby');
    expect(id).toBeTruthy();
    // Apontar para um id que nao existe e o mesmo que nao apontar.
    expect(raiz.querySelector(`#${id}`)?.textContent).toContain('Como os outros te veem.');
  });

  it('se anuncia invalido quando ha erro, e mostra isso', () => {
    const { raiz, campo } = monta({ label: 'Nome', error: 'Nome curto demais.' });
    expect(campo.getAttribute('aria-invalid')).toBe('true');
    const id = campo.getAttribute('aria-describedby');
    expect(raiz.querySelector(`#${id}`)?.textContent).toContain('Nome curto demais.');
    // Um erro que ninguem ouve chegar nao serve de muito.
    expect(raiz.querySelector('[role="alert"]')).toBeTruthy();
  });

  it('nao deixa dois textos disputarem o mesmo lugar', () => {
    // Com erro na tela, a ajuda sai: o que importa naquele momento e o erro.
    const { raiz } = monta({ label: 'Nome', hint: 'Uma dica.', error: 'Um erro.' });
    expect(raiz.textContent).toContain('Um erro.');
    expect(raiz.textContent).not.toContain('Uma dica.');
  });

  it('marca o obrigatorio para quem ve e para quem ouve', () => {
    const { raiz, campo } = monta({ label: 'Nome', required: true });
    expect(campo.hasAttribute('required')).toBe(true);
    // A estrela e decorativa; a palavra e o que o leitor de tela anuncia.
    expect(raiz.querySelector('[aria-hidden="true"]')?.textContent).toContain('*');
    expect(raiz.querySelector('.vc-sr-only')?.textContent?.trim()).toBeTruthy();
  });

  it('nao e obrigatorio sem pedir', () => {
    const { campo } = monta({ label: 'Nome' });
    expect(campo.hasAttribute('required')).toBe(false);
    expect(campo.getAttribute('aria-invalid')).toBeNull();
    expect(campo.getAttribute('aria-describedby')).toBeNull();
  });
});

describe('o nome do campo', () => {
  it('vem do rotulo quando ha rotulo, e so dele', () => {
    const { raiz, campo } = monta({ label: 'Nome', placeholder: 'Digite aqui' });
    // Um aria-label aqui venceria o texto que esta na tela, e as duas coisas
    // passariam a poder divergir sem ninguem notar.
    expect(campo.getAttribute('aria-label')).toBeNull();
    expect(raiz.querySelector(`label[for="${campo.id}"]`)?.textContent).toContain('Nome');
  });

  it('vem por atributo quando nao ha rotulo na tela', () => {
    const { campo } = monta({ placeholder: 'Buscar' });
    expect(campo.getAttribute('aria-label')).toBe('Buscar');
  });

  it('tem sempre um id, para o rotulo ter a quem se ligar', () => {
    const a = monta({ label: 'Um' }).campo;
    const b = monta({ label: 'Outro' }).campo;
    expect(a.id).toBeTruthy();
    expect(b.id).toBeTruthy();
    // Dois campos na mesma tela nao podem dividir o mesmo id.
    expect(a.id).not.toBe(b.id);
  });
});

describe('o campo numerico leva o seu tecto', () => {
  /* A peca tinha min e nao tinha max, e treze campos do admin ficaram crus
     por causa disso — porta de SMTP ate 65535, tamanho de ficheiro ate o
     tecto que o servidor devolve. Sem max no DOM, o navegador aceita
     qualquer numero e so o servidor recusa, ja depois de gravar. */
  it('poe min e max no DOM, numero ou texto', () => {
    const { campo } = monta({ label: 'Porta', type: 'number', min: 1, max: 65535 });
    expect(campo.getAttribute('min')).toBe('1');
    expect(campo.getAttribute('max')).toBe('65535');
  });

  it('nao inventa um tecto que ninguem pediu', () => {
    const { campo } = monta({ label: 'Nome' });
    expect(campo.hasAttribute('max')).toBe(false);
  });
});

describe('o foco que o dialogo lhe entrega', () => {
  /* Marcar o <vc-input> com cdkFocusInitial nao servia de nada: o CDK procura
     o atributo com querySelector, encontra o host -- que nao e um campo, e um
     elemento a volta de um -- e chamar focus() nele nao move foco nenhum. O
     aviso "Element matching '[cdkFocusInitial]' is not focusable" ficava no
     stderr e o trap caia no primeiro focavel que houvesse, que no "Encaminhar
     mensagem" e o x de fechar, porque esta no cabecalho, antes do campo. */
  it('poe o marcador no campo, e nao no elemento a volta dele', () => {
    const { raiz, campo } = monta({ label: 'Nome', focusInitial: true });
    expect(campo.hasAttribute('cdkFocusInitial')).toBe(true);
    expect(raiz.hasAttribute('cdkFocusInitial')).toBe(false);
  });

  it('nao marca nada quando ninguem pediu', () => {
    const { campo } = monta({ label: 'Nome' });
    expect(campo.hasAttribute('cdkFocusInitial')).toBe(false);
  });

  it('o marcador cai num elemento que aceita foco', () => {
    const { campo } = monta({ label: 'Nome', focusInitial: true });
    campo.focus();
    expect(document.activeElement).toBe(campo);
  });
});
