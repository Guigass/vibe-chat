import { translateErrorCode } from '../i18n/strings';

/** The code the API answered with, or null when it was not the API that failed (no network, another body). */
export function errorCode(error: unknown): string | null {
  if (!(error instanceof Error) || !error.message) return null;
  try {
    return (JSON.parse(error.message) as { error?: string } | null)?.error ?? null;
  } catch {
    return null;
  }
}

/** What to tell the person: what the API answered, or `fallback` when it has no words for it. */
export function errorText(error: unknown, fallback: string): string {
  return translateErrorCode(errorCode(error) ?? '') || fallback;
}
