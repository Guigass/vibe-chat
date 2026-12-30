/** What to take out of a text, and what to put there, to get to another one. */
export interface Change {
  index: number;
  removed: number;
  inserted: string;
}

/** Each with what comes after it: a comma or a break is in every text, and in the same place only by chance. */
const SENTENCES = /[^\p{STerm}\n]*[\p{STerm}\n]+|[^\p{STerm}\n]+/gu;
/** A break is apart here: the last word of the text has none after it, and stays when it gets one. */
const WORDS = /[\p{L}\p{N}]+[^\p{L}\p{N}\n]*|[^\p{L}\p{N}\n]+|\n/gu;
/** Words alone, and all else one by one. So is Chinese, which has no spaces to tell the words. */
const PARTS = /(?:(?!\p{sc=Han})[\p{L}\p{N}])+|./gsu;
/** Two lists of 2,000 pieces. More take too long to compare, and count as different from end to end. */
const MOST = 4_000_000;

/** All that changed, as one, letter by letter. An emoji is two units of a string, and one here: half is garbage. */
export const difference = (prev: string, next: string): Change => middle([...prev], [...next])[0];

/** Each thing that changed, in order: the sentences, then the words in those, less what is the same at both ends. */
export function differences(prev: string, next: string): Change[] {
  let changes: Change[] = [{ index: 0, removed: prev.length, inserted: next }];
  for (const [pieces, look] of [[SENTENCES, compare], [WORDS, compare], [PARTS, middle]] as const) {
    changes = changes.flatMap(({ index, removed, inserted }) =>
      look(prev.slice(index, index + removed).match(pieces) ?? [], inserted.match(pieces) ?? []).map((change) => ({
        ...change,
        index: index + change.index,
      })),
    );
  }
  return changes.map((change, which) => {
    const { index, removed } = changes[which - 1] ?? { index: 0, removed: 0 };
    return change.inserted ? change : earlier(prev, change, index + removed);
  });
}

/** What only goes out takes the space or the break before it. The one after it stays, for who is writing right there. */
function earlier(prev: string, { index, removed, inserted }: Change, least: number): Change {
  while (index > least && /\s/.test(prev[index - 1]) && prev[index - 1] === prev[index + removed - 1]) index--;
  return { index, removed, inserted };
}

/** Where the caret of a field goes when `next` takes the place of its text: to the same words. */
export function sameCaret(prev: string, caret: number, next: string): number {
  let now = caret;
  for (const { index, removed, inserted } of differences(prev, next)) {
    if (caret <= index) break;
    // In the middle of what changed, it goes to the end of it.
    now += inserted.length - Math.min(removed, caret - index);
  }
  return now;
}

/** What is between the start and the end that both have. */
function middle(prev: string[], next: string[]): [Change] {
  const most = Math.min(prev.length, next.length);
  let [start, end] = [0, 0];
  while (start < most && prev[start] === next[start]) start++;
  while (end < most - start && prev[prev.length - 1 - end] === next[next.length - 1 - end]) end++;
  const [before, removed] = [prev.slice(0, start), prev.slice(start, prev.length - end)];
  const inserted = next.slice(start, next.length - end).join('');
  return [{ index: before.join('').length, removed: removed.join('').length, inserted }];
}

/** What changed from some pieces to others. Out of the ones both have, in the same order, as much text as can be stays. */
function compare(prev: string[], next: string[]): Change[] {
  const row = next.length + 1;
  if (prev.length * row > MOST) return [{ index: 0, removed: prev.join('').length, inserted: next.join('') }];
  // From each pair of pieces on, how much text both have.
  const both = new Uint32Array((prev.length + 1) * row);
  for (let i = prev.length - 1; i >= 0; i--) {
    for (let j = next.length - 1; j >= 0; j--) {
      const [here, below] = [i * row + j, (i + 1) * row + j];
      both[here] = prev[i] === next[j] ? prev[i].length + both[below + 1] : Math.max(both[below], both[here + 1]);
    }
  }
  const changes: Change[] = [];
  let change: Change | null = null;
  for (let [i, j, index] = [0, 0, 0]; i < prev.length || j < next.length; ) {
    if (i < prev.length && prev[i] === next[j]) {
      index += prev[i].length;
      change = null;
      i++;
      j++;
      continue;
    }
    if (!change) changes.push((change = { index, removed: 0, inserted: '' }));
    if (j === next.length || (i < prev.length && both[(i + 1) * row + j] >= both[i * row + j + 1])) {
      index += prev[i].length;
      change.removed += prev[i++].length;
    } else {
      change.inserted += next[j++];
    }
  }
  return changes;
}
