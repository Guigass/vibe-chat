/** The code the API answered with, or null when it was not the API that failed (no network, another body). */
export function errorCode(error: unknown): string | null {
  if (!(error instanceof Error) || !error.message) return null;
  try {
    return (JSON.parse(error.message) as { error?: string } | null)?.error ?? null;
  } catch {
    return null;
  }
}
