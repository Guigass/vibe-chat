import { expect, test, type Page } from '@playwright/test';
import { API_BASE_URL, AUTH_MODE, openUserSession } from '../helpers/auth';
import { sendButtonName } from '../helpers/ui-copy';

const CHANNELS_URL = `${API_BASE_URL}/api/v1/workspaces/11111111-1111-1111-1111-111111111111/channels`;

async function openChannel(page: Page, name: string): Promise<void> {
  await page.locator('.vc-channel__name', { hasText: name }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

/**
 * B-088 / W9-1: reader in history is not pulled down when a new message arrives.
 */
test.describe(`timeline history scroll (${AUTH_MODE})`, () => {
  test.skip(AUTH_MODE === 'demo', 'Cross-browser delivery requires API (devauth|oidc)');

  test('bob reading history is not dragged when alice sends', async ({ browser, request }) => {
    const stamp = Date.now();
    const uniqueBody = `e2e-hist-${stamp}`;

    // Own channel with one message (OPS-E2E-HISTORY): #geral may be empty, and
    // past 50 messages reaching the top loads a page and moves scrollTop.
    const created = await request.post(CHANNELS_URL, {
      headers: { 'X-Dev-User': 'alice' },
      data: { name: `historico-${stamp}`, type: 'Public' },
    });
    expect(created.ok()).toBeTruthy();
    const channel = await created.json();
    const firstBody = `e2e-hist-first-${stamp}`;
    const seeded = await request.post(`${API_BASE_URL}/api/v1/channels/${channel.id}/messages`, {
      headers: { 'X-Dev-User': 'bob' },
      data: {
        messageId: crypto.randomUUID(),
        idempotencyKey: crypto.randomUUID(),
        body: firstBody,
      },
    });
    expect(seeded.ok()).toBeTruthy();

    const alice = await openUserSession(browser, 'alice');
    const bob = await openUserSession(browser, 'bob');

    await openChannel(alice.page, channel.name);
    await openChannel(bob.page, channel.name);

    // The title shows before the history. When the history arrives, the timeline
    // goes to the latest message, so scrolling up any earlier would be undone.
    await expect(bob.page.locator('article.vc-msg', { hasText: firstBody })).toBeInViewport();

    await bob.page.locator('.timeline').evaluate((el) => {
      const filler = document.createElement('div');
      filler.dataset.e2eFiller = '1';
      filler.style.cssText = 'flex:0 0 3000px;min-height:3000px;height:3000px;';
      filler.setAttribute('aria-hidden', 'true');
      el.prepend(filler);
      el.scrollTop = 0;
    });
    // Match a real reader: wheel cancels the 1200ms bottom anchor; scroll
    // updates the nearBottom latch so a later message does not drag history.
    await bob.page.locator('.timeline').dispatchEvent('wheel');
    await bob.page.locator('.timeline').dispatchEvent('scroll');

    const topBefore = await bob.page.locator('.timeline').evaluate((el) => el.scrollTop);
    expect(topBefore).toBeLessThan(80);
    await expect(bob.page.getByTestId('timeline-jump')).toBeVisible();

    const composer = alice.page.locator('textarea').first();
    await expect(composer).toBeVisible();
    await composer.fill(uniqueBody);
    await alice.page.getByRole('button', { name: sendButtonName }).click();

    await expect(alice.page.getByText(uniqueBody)).toBeVisible({ timeout: 15_000 });
    await expect(bob.page.getByText(uniqueBody)).toBeVisible({ timeout: 30_000 });

    const topAfter = await bob.page.locator('.timeline').evaluate((el) => el.scrollTop);
    expect(topAfter).toBeLessThan(120);

    await expect(bob.page.getByTestId('timeline-jump')).toBeVisible();
    await expect(bob.page.getByTestId('timeline-jump')).toContainText(/Ir para a mais recente/i);

    await alice.context.close();
    await bob.context.close();
  });
});
