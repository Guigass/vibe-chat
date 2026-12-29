import { expect, test, type Page } from '@playwright/test';
import { attachDevAuth, AUTH_MODE, loginAs } from '../helpers/auth';
import { createChannel, post } from '../helpers/own-channel';

const RECORD_END = '\u001e';
/** Takes seconds, or a minute when the specs before this one have really spent Bob's quota. */
const RENEWED = { timeout: 75_000 };

/**
 * Answers the page's hub calls like an API whose quota is spent. Spending the real one
 * would leave the next specs without real time, since they are the same few people.
 */
async function routeHub(page: Page) {
  const hub = { spent: true, refused: [] as string[], drop: async () => {} };
  await page.routeWebSocket(/\/hubs\//, (socket) => {
    const api = socket.connectToServer();
    hub.drop = async () => {
      await socket.close();
      await api.close();
    };
    socket.onMessage((frame) => {
      for (const record of String(frame).split(RECORD_END).filter(Boolean)) {
        const { invocationId, target } = JSON.parse(record);
        if (!hub.spent || !invocationId) {
          api.send(record + RECORD_END);
          continue;
        }
        hub.refused.push(target);
        const error = `An unexpected error occurred invoking '${target}' on the server. HubException: Rate limit exceeded.`;
        socket.send(JSON.stringify({ type: 3, invocationId, error }) + RECORD_END);
      }
    });
  });
  return hub;
}

test.describe(`hub quota (${AUTH_MODE})`, () => {
  test.skip(AUTH_MODE === 'demo', 'Realtime requires API (devauth|oidc)');

  test('every channel is live again when the quota renews, without a reload (BUG-042)', async ({
    browser,
    request,
  }) => {
    test.setTimeout(240_000);
    const open = await createChannel(request, 'bob', ['antes']);
    const other = await createChannel(request, 'bob', ['antes']);
    const context = await browser.newContext();
    await attachDevAuth(context, 'bob');
    const page = await context.newPage();
    const hub = await routeHub(page);
    await loginAs(page, 'bob');

    const lastMessage = page.locator('article[data-message-id]').last();
    const badge = page.locator('.vc-channel', { hasText: other.name }).locator('vc-badge');
    const aliceWrites = async (body: string) => {
      await post(request, 'alice', open.id, body);
      await post(request, 'alice', other.id, body);
    };

    await page.locator('.vc-channel__name', { hasText: open.name }).click();
    await expect(lastMessage).toContainText('antes');
    expect(hub.refused).toEqual(expect.arrayContaining(['Heartbeat', 'JoinChannel']));
    await expect(page.getByText(/Reconectando/)).toBeHidden();

    await test.step('after opening the page with the quota spent', async () => {
      await aliceWrites('perdida-1');
      await aliceWrites('perdida-2');
      hub.spent = false;
      await expect(lastMessage).toContainText('perdida-2', RENEWED);
      await expect(badge).toHaveText('2', RENEWED);
      await aliceWrites('ao-vivo-3');
      await expect(lastMessage).toContainText('ao-vivo-3', RENEWED);
      await expect(badge).toHaveText('3', RENEWED);
    });

    await test.step('after the connection drops with the quota spent', async () => {
      hub.spent = true;
      hub.refused.length = 0;
      await hub.drop();
      await expect.poll(() => hub.refused).toContain('JoinChannel');
      await aliceWrites('perdida-4');
      hub.spent = false;
      await expect(lastMessage).toContainText('perdida-4', RENEWED);
      await expect(badge).toHaveText('4', RENEWED);
      await aliceWrites('ao-vivo-5');
      await expect(lastMessage).toContainText('ao-vivo-5', RENEWED);
      await expect(badge).toHaveText('5', RENEWED);
      await expect(page.getByText(/Reconectando/)).toBeHidden();
    });

    await context.close();
  });
});
