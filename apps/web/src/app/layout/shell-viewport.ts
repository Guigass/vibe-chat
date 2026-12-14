/** Matches `.shell` overlay breakpoint in `shell.page.scss` (UX-003). */
export const SHELL_NARROW_BREAKPOINT_PX = 960;

export const SHELL_NARROW_MEDIA_QUERY = `(max-width: ${SHELL_NARROW_BREAKPOINT_PX}px)`;

/** B-184: icon-only desktop rail; distinct from global `data-density`. */
export const NAV_COMPACT_STORAGE_KEY = 'vc.navCompact';

export const NAV_COMPACT_WIDTH = '4.5rem';

/** Desktop rail open; narrow starts collapsed (overlay on demand). */
export function defaultSidebarOpen(narrow: boolean): boolean {
  return !narrow;
}

export function readNavCompact(): boolean {
  if (typeof localStorage === 'undefined') {
    return false;
  }
  return localStorage.getItem(NAV_COMPACT_STORAGE_KEY) === 'true';
}

export function writeNavCompact(compact: boolean): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  localStorage.setItem(NAV_COMPACT_STORAGE_KEY, compact ? 'true' : 'false');
}

/** Context panel open by default on a wide screen, as the screens were drawn.
 * Only a deliberate close is remembered: a first visit gets the panel. */
export const CONTEXT_PANEL_STORAGE_KEY = 'vc.contextPanel';

/** The third column needs room of its own, beyond what the shell needs to
 * stop overlaying the rail. Below this the panel stays closed until asked. */
export const SHELL_CONTEXT_BREAKPOINT_PX = 1280;

export function defaultContextOpen(width: number): boolean {
  if (width < SHELL_CONTEXT_BREAKPOINT_PX) {
    return false;
  }
  if (typeof localStorage === 'undefined') {
    return true;
  }
  return localStorage.getItem(CONTEXT_PANEL_STORAGE_KEY) !== 'false';
}

export function writeContextOpen(open: boolean): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  localStorage.setItem(CONTEXT_PANEL_STORAGE_KEY, open ? 'true' : 'false');
}
