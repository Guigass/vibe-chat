import { expect, test, type Page } from '@playwright/test';
import { AUTH_MODE, openUserSession, selectChannelGeral } from '../helpers/auth';
import { sendButtonName, shortcutsHeading } from '../helpers/ui-copy';

async function openPalette(page: Page): Promise<void> {
  // Dispatch on window so Chromium's omnibox Ctrl+K does not steal focus.
  await page.evaluate(() => {
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'k',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await expect(page.getByTestId('command-palette')).toBeVisible();
}

/**
 * B-099: paleta de comandos e navegação só pelo teclado.
 * DevAuth: #geral + DMs Bob/Demo. Demo offline: três canais seed.
 */
test.describe(`command palette (${AUTH_MODE})`, () => {
  test('navigates three destinations by keyboard and sends a message', async ({
    browser,
  }) => {
    const hops =
      AUTH_MODE === 'demo'
        ? [
            { query: 'ger', heading: /geral/i },
            { query: 'design', heading: /design-system/i },
            { query: 'inc', heading: /incidentes/i },
          ]
        : [
            { query: 'ger', heading: /geral/i },
            { query: 'bob', heading: /bob/i },
            { query: 'demo', heading: /demo/i },
          ];

    const alice = await openUserSession(browser, 'alice');
    await selectChannelGeral(alice.page);

    for (const hop of hops) {
      await openPalette(alice.page);
      const palette = alice.page.getByTestId('command-palette');
      const query = alice.page.getByTestId('command-palette-query');
      await query.click();
      await expect(query).toBeFocused();
      await query.fill(hop.query);
      const option = palette.getByRole('option', { name: hop.heading }).first();
      await expect(option).toBeVisible();
      await option.click();
      await expect(palette).toHaveCount(0);
      await expect(alice.page.getByRole('heading', { name: hop.heading })).toBeVisible();
    }

    const body = `e2e-palette-${Date.now()}`;
    const composer = alice.page.locator('textarea').first();
    await expect(composer).toBeFocused();
    await composer.fill(body);
    await alice.page.getByRole('button', { name: sendButtonName }).click();
    await expect(alice.page.getByText(body)).toBeVisible({ timeout: 15_000 });

    await composer.click();
    await composer.fill('ainda digitando');
    await alice.page.keyboard.press('?');
    await expect(alice.page.getByTestId('shortcut-sheet')).toHaveCount(0);

    await alice.page.locator('.timeline__list, vc-timeline').first().click();
    await alice.page.keyboard.press('?');
    await expect(alice.page.getByTestId('shortcut-sheet')).toBeVisible();
    await expect(alice.page.getByRole('heading', { name: shortcutsHeading })).toBeVisible();

    await alice.page.keyboard.press('Escape');
    await expect(alice.page.getByTestId('shortcut-sheet')).toHaveCount(0);

    await alice.context.close();
  });

  // BUG-033: escolher uma conversa pede o foco para o campo de mensagem, mas só
  // depois do histórico. Com a paleta já reaberta, esse pedido tem de esperar.
  test('reopened palette keeps the focus when the history arrives late', async ({ browser }) => {
    test.skip(AUTH_MODE === 'demo', 'The offline demo has no history request to hold');
    const { context, page } = await openUserSession(browser, 'alice');
    await selectChannelGeral(page);
    const palette = page.getByTestId('command-palette');
    const query = page.getByTestId('command-palette-query');
    const composer = page.locator('vc-composer textarea').first();

    // Segura o histórico até a paleta reabrir: é a rede lenta, sem depender de
    // quão lenta está a máquina.
    let releaseHistory = () => {};
    const historyReleased = new Promise<void>((resolve) => (releaseHistory = resolve));
    await context.route('**/channels/*/messages*', async (route) => {
      await historyReleased;
      await route.fallback();
    });

    await openPalette(page);
    await query.fill('bob');
    await palette.getByRole('option', { name: /bob/i }).first().click();
    await expect(page.getByRole('heading', { name: /bob/i })).toBeVisible();
    const loading = page.locator('.timeline__loading');
    await expect(loading).toBeVisible();

    await openPalette(page);
    await expect(query).toBeFocused();
    releaseHistory();
    await expect(loading).toHaveCount(0);

    await page.keyboard.type('demo');
    await expect(query).toHaveValue('demo');
    await expect(composer).toHaveValue('');

    // Desistir da paleta leva ao campo que a escolha tinha pedido.
    await page.keyboard.press('Escape');
    await expect(palette).toHaveCount(0);
    await expect(composer).toBeFocused();

    await context.close();
  });
});
