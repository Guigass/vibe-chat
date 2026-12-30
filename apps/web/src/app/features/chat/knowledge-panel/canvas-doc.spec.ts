import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { applyString, canvasTextName, redraw, replaceText } from './canvas-doc';

describe('canvas doc', () => {
  it('converges after a partition', () => {
    const origin = new Y.Doc();
    origin.getText(canvasTextName).insert(0, 'Olá');
    const state = Y.encodeStateAsUpdate(origin);
    const vector = Y.encodeStateVector(origin);

    const left = new Y.Doc();
    Y.applyUpdate(left, state);
    left.getText(canvasTextName).insert(3, ' Alice');
    const right = new Y.Doc();
    Y.applyUpdate(right, state);
    right.getText(canvasTextName).insert(0, 'Bob ');

    const leftUpdate = Y.encodeStateAsUpdate(left, vector);
    const rightUpdate = Y.encodeStateAsUpdate(right, vector);
    const first = new Y.Doc();
    Y.applyUpdate(first, state);
    Y.applyUpdate(first, leftUpdate);
    Y.applyUpdate(first, rightUpdate);
    const second = new Y.Doc();
    Y.applyUpdate(second, state);
    Y.applyUpdate(second, rightUpdate);
    Y.applyUpdate(second, leftUpdate);

    expect(first.getText(canvasTextName).toString()).toBe(second.getText(canvasTextName).toString());
    expect(first.getText(canvasTextName).toString()).toContain('Alice');
    expect(first.getText(canvasTextName).toString()).toContain('Bob');
  });

  it('applies a textarea diff without dropping the other side', () => {
    const doc = new Y.Doc();
    const text = doc.getText(canvasTextName);
    text.insert(0, 'Olá');
    doc.transact(() => applyString(text, 'Olá Alice'));
    expect(text.toString()).toBe('Olá Alice');
    doc.transact(() => applyString(text, 'Bob Olá Alice'));
    expect(text.toString()).toBe('Bob Olá Alice');
  });

  it.each([
    ['one before it', '\u{1F600} oi', '\u{1F601}\u{1F600} oi'],
    ['another in its place', '\u{1F44D} ok', '\u{1F44E} ok'],
    ['another that ends the same', 'ok \u{1F44D}', 'ok \u{1F84D}'],
    ['one less', '\u{1F601}\u{1F600} oi', '\u{1F600} oi'],
  ])('does not cut an emoji in half: %s', (_, before, after) => {
    const doc = new Y.Doc();
    const text = doc.getText(canvasTextName);
    text.insert(0, before);
    doc.transact(() => applyString(text, after));
    const other = new Y.Doc();
    Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
    expect([text.toString(), other.getText(canvasTextName).toString()]).toEqual([after, after]);
  });

  describe('a whole text in the place of another', () => {
    /** Two people with the same text. Each one only knows what the other wrote when it is told. */
    const two = (words: string) => {
      const [mine, theirs] = [new Y.Doc(), new Y.Doc()].map((doc) => doc.getText(canvasTextName));
      const tell = (from: Y.Text, to: Y.Text) => Y.applyUpdate(to.doc!, Y.encodeStateAsUpdate(from.doc!), 'told');
      mine.insert(0, words);
      tell(mine, theirs);
      return { mine, theirs, tell, undo: new Y.UndoManager(mine) };
    };
    const [before, after] = ['Reuniao de terca, na sala velha.\nPauta:', 'Reuniao de quarta, na sala velha.\nPauta:'];

    it.each([
      ['at the end of a line that changes', ' velha.', ' velha. Levar cracha.'],
      ['in a line right below it', ' velha.', ' velha.\n- contas'],
      ['in what they erased of it', ', na sala velha', ''],
      ['in the words beside the ones that change', 'sala velha', 'sala nova'],
      ['in the same word', 'terca', 'tercas'],
    ])('leaves in its place what someone writes meanwhile %s, and so does undo', (_, old, now) => {
      const { mine, theirs, tell, undo } = two(before);
      applyString(theirs, before.replace(old, now));
      replaceText(mine, after);
      expect(mine.toString()).toBe(after);
      tell(theirs, mine);
      expect(mine.toString()).toBe(before.replace(old, now).replace('terc', 'quart'));
      undo.undo();
      expect(mine.toString()).toBe(before.replace(old, now));
    });

    it.each([
      ['a word', 'Falar do prazo muito com ela', 'Falar do prazo com ela', 'muito', 'Falar do prazo DELA com ela'],
      ['a line', '- ana\n- bia\n- caio', '- ana\n- caio', 'bia', '- ana DELA\n- caio'],
    ])('keeps apart from what follows what someone writes right after %s that goes out', (_, prev, next, out, now) => {
      const { mine, theirs, tell, undo } = two(prev);
      applyString(theirs, prev.replace(out, `${out} DELA`));
      replaceText(mine, next);
      tell(theirs, mine);
      expect(mine.toString()).toBe(now);
      undo.undo();
      expect(mine.toString()).toBe(prev.replace(out, `${out} DELA`));
    });

    it('goes in whole when someone writes in the middle of what goes out', () => {
      const { mine, theirs, tell, undo } = two('Levar bolo e faca');
      applyString(theirs, 'Levar bolo, azul e faca');
      replaceText(mine, 'Trazer uma cadeira');
      tell(theirs, mine);
      expect(mine.toString()).toBe('Trazer uma cadeira, azul');
      undo.undo();
      expect(mine.toString()).toBe('Levar bolo, azul e faca');
    });

    it('taken back, leaves where it is what someone wrote beside it', () => {
      const { mine, theirs, tell, undo } = two(before);
      replaceText(mine, after);
      tell(mine, theirs);
      applyString(theirs, after.replace('quarta', 'proxima quarta'));
      applyString(theirs, after.replace('quarta', 'proxima quarta cedo'));
      tell(theirs, mine);
      undo.undo();
      expect(mine.toString()).toBe(before.replace('terca', 'proxima terca cedo'));
    });

    it('does not move who is writing: the caret stays beside the same words', () => {
      const { mine, theirs, tell } = two(before);
      const field = document.createElement('textarea');
      field.value = theirs.toString();
      field.setSelectionRange(before.indexOf('\n'), before.indexOf('\n'));
      theirs.observe((event) => redraw(field, event.delta, theirs.toString()));
      replaceText(mine, `Aviso.\n${after}\n- contas`);
      tell(mine, theirs);
      expect(field.value.slice(0, field.selectionStart)).toBe('Aviso.\nReuniao de quarta, na sala velha.');
    });

    it('is exactly the one asked for', () => {
      const { mine } = two(before);
      for (const next of ['', 'um', 'um\n', '\n\n', 'um\r\ndois', '\u{1F600}\n\u{1F601} dois', '\u{1F601}\n\u{1F601} dois.']) {
        replaceText(mine, next);
        expect(mine.toString()).toBe(next);
      }
    });
  });

  it('redraws a field only where the text changed, around what the person has selected', () => {
    const doc = new Y.Doc();
    const text = doc.getText(canvasTextName);
    text.insert(0, 'um dois tres');
    const field = document.createElement('textarea');
    field.value = text.toString();
    field.setSelectionRange(3, 7);
    text.observe((event) => redraw(field, event.delta, text.toString()));
    doc.transact(() => {
      text.insert(0, 'zero ');
      text.delete(text.length - 5, 5);
      text.insert(text.length, '!');
    });
    expect(field.value).toBe('zero um dois!');
    expect(field.value.slice(field.selectionStart, field.selectionEnd)).toBe('dois');
    // Something else was in it, still to be drawn.
    field.value = 'outra coisa';
    text.insert(0, '- ');
    expect(field.value).toBe('- zero um dois!');
  });

  it('what comes in right beside a selection is not part of it: the next key would erase it', () => {
    const doc = new Y.Doc();
    const text = doc.getText(canvasTextName);
    text.insert(0, 'ola mundo');
    const field = document.createElement('textarea');
    field.value = text.toString();
    field.setSelectionRange(4, 9);
    text.observe((event) => redraw(field, event.delta, text.toString()));
    text.insert(4, 'belo ');
    text.insert(text.length, '!');
    expect(field.value).toBe('ola belo mundo!');
    expect(field.value.slice(field.selectionStart, field.selectionEnd)).toBe('mundo');
    // What comes in the middle of it is.
    field.setSelectionRange(0, 8);
    text.insert(4, 'meu ');
    expect(field.value.slice(field.selectionStart, field.selectionEnd)).toBe('ola meu belo');
    // With nothing selected, the caret stays before it.
    field.setSelectionRange(4, 4);
    text.insert(4, 'meu ');
    expect([field.selectionStart, field.selectionEnd]).toEqual([4, 4]);
  });
});
