import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { API_BASE_URL, AUTH_MODE, openUserSession, type DemoUser } from '../helpers/auth';
import { sendButtonName } from '../helpers/ui-copy';

const CHANNELS_URL = `${API_BASE_URL}/api/v1/workspaces/11111111-1111-1111-1111-111111111111/channels`;
/** Tall enough to push the end of the list away, short enough to fit in the window. */
const TALL = 'Uma mensagem comprida o bastante para ocupar varias linhas da conversa. '.repeat(10);

async function post(
  request: APIRequestContext,
  user: DemoUser,
  channelId: string,
  body: string,
): Promise<{ sequence: number }> {
  const sent = await request.post(`${API_BASE_URL}/api/v1/channels/${channelId}/messages`, {
    headers: { 'X-Dev-User': user },
    data: { messageId: crypto.randomUUID(), idempotencyKey: crypto.randomUUID(), body },
  });
  expect(sent.ok()).toBeTruthy();
  return sent.json();
}

/**
 * Own channel with more history than the window shows. The reader has seen it all:
 * with anything unread it would open at the divider, not at the end. The name
 * sorts after `geral`, the channel other specs expect the app to open first.
 */
async function createLongChannel(
  request: APIRequestContext,
  reader: DemoUser,
): Promise<{ id: string; name: string }> {
  const headers = { 'X-Dev-User': reader };
  const created = await request.post(CHANNELS_URL, {
    headers,
    data: { name: `rolagem-${Date.now()}`, type: 'Public' },
  });
  expect(created.ok()).toBeTruthy();
  const channel = await created.json();
  let last = { sequence: 0 };
  for (let i = 1; i <= 5; i++) {
    last = await post(request, reader, channel.id, `antiga-${i} ${TALL}`);
  }
  const read = await request.put(`${API_BASE_URL}/api/v1/channels/${channel.id}/read-cursor`, {
    headers,
    data: { lastReadSequence: last.sequence },
  });
  expect(read.ok()).toBeTruthy();
  return channel;
}

async function openAtTheEnd(page: Page, name: string): Promise<void> {
  await page.locator('.vc-channel__name', { hasText: name }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await expect(messages(page).last()).toContainText('antiga-5');
  await expect(messages(page).last()).toBeInViewport({ ratio: 1 });
}

const messages = (page: Page): Locator => page.locator('article[data-message-id]');
const jump = (page: Page): Locator => page.getByTestId('timeline-jump');

async function send(page: Page, body: string): Promise<Locator> {
  await page.locator('vc-composer textarea').first().fill(body);
  await page.getByRole('button', { name: sendButtonName }).click();
  return messages(page).filter({ hasText: body.split(' ')[0] });
}

/** Keeps sends on their way until released. */
async function holdSends(page: Page): Promise<() => void> {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/channels/*/messages', async (route) => {
    if (route.request().method() === 'POST') await released;
    await route.fallback();
  });
  return release;
}

/** A slow disk: the draft goes late and the message lands while the composer still shrinks. */
async function slowDraftDelete(page: Page): Promise<void> {
  await page.evaluate(() => {
    const remove = IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.delete = function (key) {
      const until = performance.now() + 50;
      const keepOpen = () => {
        if (performance.now() < until) this.count().onsuccess = keepOpen;
      };
      keepOpen();
      return remove.call(this, key);
    };
  });
}

async function readHistory(page: Page): Promise<void> {
  await page.locator('.timeline').hover();
  await page.mouse.wheel(0, -500);
  await expect(jump(page)).toBeVisible();
}

/**
 * BUG-036 / OPS-E2E-TOOLBAR: a message on its way was drawn above the history,
 * and the list could stop short of the end when the server confirmed it.
 */
test.describe(`timeline while sending (${AUTH_MODE})`, () => {
  test.skip(AUTH_MODE === 'demo', 'Own channel and held requests need the API (devauth|oidc)');

  test('a message goes in at the end and stays in full view', async ({ browser, request }) => {
    const channel = await createLongChannel(request, 'alice');
    const { context, page } = await openUserSession(browser, 'alice');
    await openAtTheEnd(page, channel.name);
    await slowDraftDelete(page);

    for (const name of ['primeira', 'segunda', 'terceira']) {
      const release = await holdSends(page);
      const mine = await send(page, `${name}-${Date.now()} ${TALL}`);

      await expect(mine).toHaveAttribute('data-status', 'sending');
      await expect(messages(page).last()).toContainText(name);
      await expect(mine).toBeInViewport({ ratio: 1 });

      release();
      await expect(mine).toHaveAttribute('data-status', 'persisted');
      await expect(messages(page).last()).toContainText(name);
      await expect(mine).toBeInViewport({ ratio: 1 });
      await expect(jump(page)).toBeHidden();
    }

    await context.close();
  });

  test('a reader in history goes to the end only with their own send', async ({
    browser,
    request,
  }) => {
    // Bob reads, because this one needs the hub: other specs open Alice's page so
    // often that her calls for the minute may be gone, and then nothing arrives.
    const channel = await createLongChannel(request, 'bob');
    const { context, page } = await openUserSession(browser, 'bob');
    await openAtTheEnd(page, channel.name);

    await readHistory(page);
    const release = await holdSends(page);
    const mine = await send(page, `minha-${Date.now()}`);
    await expect(mine).toHaveAttribute('data-status', 'sending');
    await expect(mine).toBeInViewport({ ratio: 1 });
    await expect(jump(page)).toBeHidden();

    // Back in history with that send still on its way: someone else's message
    // lands above it. It counts as new, and the confirmation does not.
    await readHistory(page);
    await expect(jump(page)).toHaveText(/recente\s*$/);
    await post(request, 'alice', channel.id, `dela-${Date.now()}`);
    await expect(jump(page)).toHaveText(/· 1\s*$/);
    release();
    await expect(mine).toHaveAttribute('data-status', 'persisted');
    await expect(messages(page).last()).toContainText('minha-');
    await expect(jump(page)).toHaveText(/· 1\s*$/);

    await context.close();
  });
});
