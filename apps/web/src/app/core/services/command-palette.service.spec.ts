/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it } from 'vitest';
import { CommandPaletteService } from './command-palette.service';

describe('CommandPaletteService composer focus (BUG-033)', () => {
  let palette: CommandPaletteService;

  beforeEach(() => {
    palette = new CommandPaletteService();
  });

  it('is due right away when no overlay is open, and only once', () => {
    expect(palette.composerFocusDue()).toBe(false);

    palette.requestComposerFocus();
    expect(palette.composerFocusDue()).toBe(true);

    palette.consumeComposerFocus();
    expect(palette.composerFocusDue()).toBe(false);
  });

  it.each([
    {
      overlay: 'palette',
      open: () => palette.openPalette(),
      close: () => palette.closePalette(),
    },
    {
      overlay: 'shortcut sheet',
      open: () => palette.openShortcutSheet(),
      close: () => palette.closeShortcutSheet(),
    },
  ])('waits for the $overlay to close', ({ open, close }) => {
    open();
    palette.requestComposerFocus();
    expect(palette.composerFocusDue()).toBe(false);

    close();
    expect(palette.composerFocusDue()).toBe(true);
  });

  it('waits even when the palette opens right after the request', () => {
    palette.requestComposerFocus();
    palette.openPalette();
    expect(palette.composerFocusDue()).toBe(false);
  });

  it('drops the waiting request when another item is chosen', () => {
    palette.openPalette();
    palette.requestComposerFocus();
    palette.closePalette({ restoreFocus: false });
    expect(palette.composerFocusDue()).toBe(false);
  });
});
