import { describe, expect, it } from 'vitest';
import { differences, sameCaret } from './text-changes';

describe('text changes', () => {
  /** The old text, with each change in its place: [what goes out>what comes in]. */
  const marked = (prev: string, next: string) => {
    let [text, at] = ['', 0];
    for (const { index, removed, inserted } of differences(prev, next)) {
      text += `${prev.slice(at, index)}[${prev.slice(index, index + removed)}>${inserted}]`;
      at = index + removed;
    }
    return text + prev.slice(at);
  };

  it.each([
    ['nothing', 'ola mundo', 'ola mundo', 'ola mundo'],
    ['a word', 'Reuniao de terca.\nPauta:', 'Reuniao de quarta.\nPauta:', 'Reuniao de [terca>quarta].\nPauta:'],
    ['words of the same line', 'Aula de terca, na sala 2', 'Prova de terca, na sala 3', '[Aula>Prova] de terca, na sala [2>3]'],
    ['cells of a table', '| 10 | 20 | 30 |', '| 11 | 20 | 31 |', '| [10>11] | 20 | [30>31] |'],
    ['a line between two others', '- ana\n- bia', '- ana\n- caio\n- bia', '- ana\n[>- caio\n]- bia'],
    ['a line above one that changes too', 'Aula de terca\nfim', 'Aviso\nAula de quarta\nfim', '[>Aviso\n]Aula de [terca>quarta]\nfim'],
    ['a line below the last one, that ends like it', 'Aula na sala', 'Aula na sala\nProva na sala', 'Aula na sala[>\nProva na sala]'],
    ['a word that goes out, with the space before it', 'Aula de violao hoje', 'Aula hoje', 'Aula[ de violao>] hoje'],
    ['a line that goes out, with the break before it', '- ana\n- bia\n- caio', '- ana\n- caio', '- ana[\n- bia>]\n- caio'],
    ['the last line, and the break before it stays', '- ana\n- bia', '- ana\n', '- ana\n[- bia>]'],
    ['two that go out, and the space between them stays', 'um dois tres quatro', 'dois quatro', '[um >]dois[ tres>] quatro'],
    ['lines that end with a space, and only a break stays', 'ana \nbia \n', '\n', '[ana >][\nbia >]\n'],
    ['the shorter ones, when some changed place', 'Sim.\nNao.\nUma frase longa.\n', 'Uma frase longa.\nSim.\nNao.\n', '[Sim.\nNao.\n>]Uma frase longa.\n[>Sim.\nNao.\n]'],
    ['all of it, and the commas are not the same ones', 'bolo, faca; prato.', 'sala, mesa; cadeira.', '[bolo, faca; prato>sala, mesa; cadeira].'],
    ['an emoji, and not half of one', 'ok \u{1F44D} sim', 'ok \u{1F44E} sim', 'ok [\u{1F44D}>\u{1F44E}] sim'],
    ['a letter where there are no spaces', '会议在星期三。带上电脑。', '会议在星期四。带上电脑。', '会议在星期[三>四]。带上电脑。'],
  ])('finds %s', (_, prev, next, expected) => {
    expect(marked(prev, next)).toBe(expected);
  });

  it.each(['\n', '. ', '。'])('finds the ones far apart in a long text, of sentences with %j between them', (between) => {
    const others = Array.from({ length: 800 }, (_, index) => `frase ${index} do texto`);
    const text = (first: string, last: string) => [first, ...others, last].join(between);
    expect(marked(text('Aula', 'fim'), text('Prova', 'fim dela'))).toBe(text('[Aula>Prova]', 'fim[> dela]'));
  });

  it('takes as a single change what is too long to compare in time', () => {
    const lines = Array.from({ length: 2500 }, (_, index) => `${index}`);
    const next = ['a', ...lines.slice(1, -1), 'z'].join('\n');
    expect(differences(lines.join('\n'), next)).toEqual([{ index: 0, removed: lines.join('\n').length, inserted: next }]);
  });

  it.each([
    ['nothing changed', 'ola |mundo', 'ola |mundo'],
    ['text came in before', 'ola mundo.| fim.', 'Aviso.\nola mundo.| fim.'],
    ['text came in after', 'ola mundo.| fim.', 'ola mundo.| fim. PS.'],
    ['text came in right there', 'ola |mundo', 'ola |belo mundo'],
    ['text went out before', 'zero, ola |mundo', 'ola |mundo'],
    ['it changed on both sides', 'um\nola\nola m|undo\ntres', 'zero\num\nola mundos\nola m|undo\ntres\nquatro'],
    ['so did its line', 'maio\nAula| de terca\nfim', 'junho\nAula| de quarta\nfim.'],
    ['a line came in above', '- ana\n- |bia', '- ana\n- caio\n- |bia'],
    ['there is another line like its own', 'maio\n- \nana\n- |\nfim', 'junho\n- \nana\n- |\nfim.'],
    ['its line is the first', 'ola m|undo\ndois', 'ola m|undo\n2\ntres'],
    ['its line is the only one', '- ana\n- |bia\n- caio', '- |bia'],
    ['its line is gone', 'um\nola m|undo\nfim', 'zero\num\nadeus|\nfim'],
  ])('the caret goes to the same words when %s', (_, before, after) => {
    const [prev, next] = [before, after].map((text) => text.replace('|', ''));
    const caret = sameCaret(prev, before.indexOf('|'), next);
    expect(`${next.slice(0, caret)}|${next.slice(caret)}`).toBe(after);
  });
});
