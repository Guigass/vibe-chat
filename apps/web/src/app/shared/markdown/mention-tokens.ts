import { ui } from '../../core/i18n/strings';

export type MentionSpecial = 'here' | 'channel';

export interface MentionTokenMatch {
  kind: 'user' | MentionSpecial;
  userId?: string;
  raw: string;
  start: number;
  end: number;
}

const MENTION_TOKEN =
  /<@([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|here|channel)>/g;

export function userMentionToken(userId: string): string {
  return `<@${userId}>`;
}

export function specialMentionToken(kind: MentionSpecial): string {
  return kind === 'here' ? '<@here>' : '<@channel>';
}

export function parseMentionTokens(source: string): MentionTokenMatch[] {
  const matches: MentionTokenMatch[] = [];
  if (!source) return matches;

  for (const match of source.matchAll(MENTION_TOKEN)) {
    const raw = match[0];
    const value = match[1];
    const start = match.index ?? 0;
    if (!value) continue;

    if (value === 'here' || value === 'channel') {
      matches.push({ kind: value, raw, start, end: start + raw.length });
      continue;
    }

    matches.push({ kind: 'user', userId: value, raw, start, end: start + raw.length });
  }

  return matches;
}

export interface MentionQueryContext {
  query: string;
  atIndex: number;
}

export function detectMentionQuery(text: string, cursor: number): MentionQueryContext | null {
  const before = text.slice(0, cursor);
  const atIndex = before.lastIndexOf('@');
  if (atIndex < 0) return null;

  const prev = atIndex > 0 ? before[atIndex - 1] : ' ';
  if (prev.trim() && !/[\s([{'"`]/.test(prev)) {
    return null;
  }

  const query = before.slice(atIndex + 1);
  if (/[\s]/.test(query)) return null;
  return { query, atIndex };
}

export function insertMentionToken(
  text: string,
  atIndex: number,
  queryLength: number,
  token: string,
): { value: string; cursor: number } {
  const start = atIndex;
  const end = atIndex + 1 + queryLength;
  const value = `${text.slice(0, start)}${token} ${text.slice(end)}`;
  const cursor = start + token.length + 1;
  return { value, cursor };
}

export function composerMentionDisplay(item: MentionAutocompleteItem): string {
  if (item.kind === 'here') return ui.mentionHere;
  if (item.kind === 'channel') return ui.mentionChannel;
  const name = (item.displayName ?? '').replace(/^@/, '').trim();
  return name ? `@${name}` : ui.mentionUser;
}

function mentionBoundaryBefore(source: string, index: number): boolean {
  if (index <= 0) return true;
  const prev = source[index - 1];
  return !prev.trim() || /[\s([{'"`]/.test(prev);
}

function mentionBoundaryAfter(source: string, index: number): boolean {
  if (index >= source.length) return true;
  return /[\s.,!?;:)\]}'"`]/.test(source[index]);
}

/** Inverse of formatMentionPlainText: `@Bob` / `@aqui` → `<@uuid>` / `<@here>`. */
export function encodeMentionPlainText(
  source: string,
  labels: Record<string, string>,
): string {
  if (!source) return source ?? '';

  const names = Object.entries(labels)
    .filter(([, name]) => !!name.trim())
    .sort((a, b) => b[1].length - a[1].length);

  let result = '';
  let i = 0;
  while (i < source.length) {
    const tokenMatch = source.slice(i).match(/^<@([0-9a-fA-F-]{36}|here|channel)>/i);
    if (tokenMatch) {
      result += tokenMatch[0];
      i += tokenMatch[0].length;
      continue;
    }

    if (source[i] === '@' && mentionBoundaryBefore(source, i)) {
      if (
        (source.startsWith('@aqui', i) || source.startsWith('@here', i)) &&
        mentionBoundaryAfter(source, i + 5)
      ) {
        result += '<@here>';
        i += 5;
        continue;
      }
      if (source.startsWith('@channel', i) && mentionBoundaryAfter(source, i + 8)) {
        result += '<@channel>';
        i += 8;
        continue;
      }
      if (source.startsWith('@canal', i) && mentionBoundaryAfter(source, i + 6)) {
        result += '<@channel>';
        i += 6;
        continue;
      }
      const named = names.find(([, name]) => {
        const label = `@${name}`;
        return source.startsWith(label, i) && mentionBoundaryAfter(source, i + label.length);
      });
      if (named) {
        result += userMentionToken(named[0]);
        i += named[1].length + 1;
        continue;
      }
    }

    result += source[i];
    i += 1;
  }
  return result;
}

export function mentionLabel(
  token: MentionTokenMatch,
  labels: Record<string, string>,
): string {
  if (token.kind === 'here') return ui.mentionHere;
  if (token.kind === 'channel') return ui.mentionChannel;
  const name = labels[token.userId ?? ''];
  return name ? `@${name}` : ui.mentionUser;
}

export function formatMentionPlainText(
  source: string,
  labels: Record<string, string>,
): string {
  const tokens = parseMentionTokens(source);
  if (tokens.length === 0) return source ?? '';

  let result = '';
  let cursor = 0;
  for (const token of tokens) {
    result += source.slice(cursor, token.start) + mentionLabel(token, labels);
    cursor = token.end;
  }
  return result + source.slice(cursor);
}

/** A message quoted in one line: names instead of tokens, and no half token where the preview was cut. */
export function formatMentionPreview(preview: string, labels: Record<string, string>): string {
  return formatMentionPlainText(preview, labels).replace(/<@[0-9a-zA-Z-]*…$/, '…');
}

export interface MentionAutocompleteItem {
  kind: 'user' | MentionSpecial;
  userId?: string;
  displayName: string;
  email?: string;
  subtitle?: string;
  avatarUrl?: string | null;
}

export function filterMentionItems(
  items: MentionAutocompleteItem[],
  query: string,
  options: { limit?: number; excludeUserId?: string | null } = {},
): MentionAutocompleteItem[] {
  const limit = options.limit ?? 8;
  const excludeUserId = options.excludeUserId;
  const q = query.trim().toLowerCase();
  const specials = items.filter((item) => item.kind !== 'user');
  const users = items.filter(
    (item) => item.kind === 'user' && (!excludeUserId || item.userId !== excludeUserId),
  );

  const filteredUsers = q
    ? users.filter(
        (item) =>
          item.displayName.toLowerCase().includes(q) ||
          (item.email?.toLowerCase().includes(q) ?? false),
      )
    : users;

  const showSpecials =
    !q ||
    'aqui'.startsWith(q) ||
    'canal'.startsWith(q) ||
    'here'.startsWith(q) ||
    'channel'.startsWith(q);
  const visibleSpecials = showSpecials ? specials : [];
  return [...visibleSpecials, ...filteredUsers].slice(0, limit);
}
