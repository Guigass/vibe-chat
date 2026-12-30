import * as Y from 'yjs';
import { difference, differences } from './text-changes';

export const canvasTextName = 'body';

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/** What was typed: a single change. */
export function applyString(text: Y.Text, next: string): void {
  const { index, removed, inserted } = difference(text.toString(), next);
  if (removed) {
    text.delete(index, removed);
  }
  if (inserted) {
    text.insert(index, inserted);
  }
}

/**
 * A whole text in the place of another. Only what is different changes: what the others wrote, or are writing, stays
 * beside the words it was beside, as long as those are in the new text too.
 */
export function replaceText(text: Y.Text, next: string): void {
  // The last one first: the places of the ones before it still hold.
  for (const { index, removed, inserted } of differences(text.toString(), next).reverse()) {
    // The new words before the old ones go: what the others write in the middle of those comes after them.
    text.insert(index, inserted);
    text.delete(index + inserted.length, removed);
  }
}

/** Changes a field only where the text changed: the caret and the selection stay where the person has them. */
export function redraw(field: HTMLTextAreaElement, delta: Y.YTextEvent['delta'], next: string): void {
  let index = 0;
  for (const { retain, insert, delete: removed } of delta) {
    if (retain) {
      index += retain;
    } else if (removed) {
      field.setRangeText('', index, index + removed, 'preserve');
    } else if (typeof insert === 'string') {
      const { selectionStart, selectionEnd } = field;
      field.setRangeText(insert, index, index, 'preserve');
      // Right before a selection, it is not part of it: the next key would erase it.
      if (selectionStart === index && selectionEnd > index) field.selectionStart = index + insert.length;
      index += insert.length;
    }
  }
  // The field had something else: it was still to be drawn.
  if (field.value !== next) {
    field.value = next;
  }
}
