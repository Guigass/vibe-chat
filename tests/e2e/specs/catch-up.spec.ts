import { expect, test } from '@playwright/test';
import { API_BASE_URL, AUTH_MODE, openUserSession, selectChannelGeral } from '../helpers/auth';

const WORKSPACE_URL = `${API_BASE_URL}/api/v1/workspaces/11111111-1111-1111-1111-111111111111`;
const SETTINGS_URL = `${API_BASE_URL}/api/v1/notifications/digests/settings`;

test.describe(`catch-up (${AUTH_MODE})`, () => {
  test.skip(AUTH_MODE === 'demo', 'Catch-up needs the API (devauth|oidc)');

  test('alice sees the empty catch-up, then the listed one after bob writes', async ({ browser }) => {
    const alice = await openUserSession(browser, 'alice');
    const { page } = alice;
    const asAlice = { headers: { 'X-Dev-User': 'alice' } };

    // Resumo limitado a um canal novo: assim quem decide o estado e este teste,
    // e nao o que os outros specs deixaram por ler no banco.
    const created = await page.request.post(`${WORKSPACE_URL}/channels`, {
      ...asAlice,
      data: { name: `resumo-${Date.now().toString(36)}`, type: 'Public' },
    });
    expect(created.ok()).toBeTruthy();
    const { id: channelId } = await created.json();
    const settings = await (await page.request.get(SETTINGS_URL, asAlice)).json();
    const limited = await page.request.put(SETTINGS_URL, {
      ...asAlice,
      data: { ...settings, includeAi: false, channelIds: [channelId] },
    });
    expect(limited.ok()).toBeTruthy();

    try {
      await selectChannelGeral(page);
      // O catch-up mora no menu da conta, no rodape da barra lateral.
      await page.locator('.shell__status').click();
      await page.getByTestId('catch-up-open').click();
      await expect(page.getByTestId('catch-up-page')).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

      const empty = page.getByTestId('catch-up-empty');
      const note = page.getByTestId('catch-up-ai');
      const items = page.getByTestId('catch-up-item');

      // Vazio: a nota sobre a IA e a descricao do estado vazio, nao um paragrafo solto.
      await expect(empty).toContainText('Nada novo neste período.');
      await expect(empty).toContainText('Sem resumo por IA');
      await expect(note).toHaveCount(0);
      await expect(items).toHaveCount(0);

      const sent = await page.request.post(`${API_BASE_URL}/api/v1/channels/${channelId}/messages`, {
        headers: { 'X-Dev-User': 'bob' },
        data: {
          messageId: crypto.randomUUID(),
          idempotencyKey: crypto.randomUUID(),
          body: 'novidade para o resumo',
        },
      });
      expect(sent.ok()).toBeTruthy();
      await page.getByTestId('catch-up-generate').click();

      // Com itens: a nota vem acima da lista e o estado vazio some.
      await expect(items).toHaveCount(1);
      await expect(items).toHaveAttribute('href', new RegExp(`channel=${channelId}`));
      await expect(note).toContainText('Sem resumo por IA');
      await expect(empty).toHaveCount(0);
    } finally {
      await page.request.put(SETTINGS_URL, { ...asAlice, data: settings });
      await alice.context.close();
    }
  });
});
