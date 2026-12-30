import { expect, test, type Locator, type Page } from '@playwright/test';
import { AUTH_MODE, openUserSession, resetProfileLocale, selectChannelGeral } from '../helpers/auth';

/** The server answered with this version. The preview shows the field, saved or not (OPS-E2E-KNOWLEDGE-RACE). */
const saved = (panel: Locator, version: number) =>
  expect(panel.getByText(`v${version}`, { exact: true })).toBeVisible();

async function openKnowledge(page: Page): Promise<Locator> {
  await selectChannelGeral(page);
  await page.getByTestId('knowledge-nav').click();
  const panel = page.getByTestId('knowledge-panel');
  await expect(panel).toBeVisible();
  return panel;
}

async function openPage(page: Page, collection: string, title: string): Promise<Locator> {
  const panel = await openKnowledge(page);
  await panel.getByRole('button', { name: collection }).click();
  await panel.getByRole('button', { name: title }).click();
  return panel;
}

/** A new page, alone in a new collection, saved once: it is at v2. */
async function createPage(page: Page, body: string) {
  const collection = `e2e-col-${Date.now()}`;
  const title = `e2e-page-${Date.now()}`;
  const panel = await openKnowledge(page);
  await panel.getByTestId('knowledge-collection-title').fill(collection);
  await panel.getByTestId('knowledge-create-collection').click();
  await expect(panel.getByRole('button', { name: collection })).toBeVisible();
  await panel.getByRole('button', { name: collection }).click();
  await panel.getByTestId('knowledge-page-title').fill(title);
  await panel.getByTestId('knowledge-create-page').click();
  await panel.getByTestId('knowledge-body').fill(body);
  await panel.getByTestId('knowledge-save').click();
  await saved(panel, 2);
  return { panel, collection, title };
}

test.describe(`knowledge (${AUTH_MODE})`, () => {
  test.skip(AUTH_MODE === 'demo', 'Knowledge editor needs the API (devauth|oidc)');

  test('alice saves a page and bob sees a version conflict', async ({ browser }) => {
    const alice = await openUserSession(browser, 'alice');
    const { panel, collection, title } = await createPage(alice.page, 'versão da alice');

    const bob = await openUserSession(browser, 'bob');
    const bobPanel = await openPage(bob.page, collection, title);
    await expect(bobPanel.getByTestId('knowledge-body')).toHaveValue('versão da alice');
    await bobPanel.getByTestId('knowledge-body').fill('versão do bob');

    await panel.getByTestId('knowledge-body').fill('versão nova da alice');
    await panel.getByTestId('knowledge-save').click();
    await saved(panel, 3);

    await bobPanel.getByTestId('knowledge-save').click();
    // toBeVisible() passes with the notice off the screen; what matters is that Bob sees it (BUG-050).
    await expect(bobPanel.getByTestId('knowledge-conflict')).toBeInViewport();
    await expect(bobPanel.getByTestId('knowledge-conflict')).toHaveCount(1);
    await expect(bobPanel.getByTestId('knowledge-alert')).toHaveCount(0);
    await bobPanel.getByTestId('knowledge-reload').click();
    await expect(bobPanel.getByTestId('knowledge-body')).toHaveValue('versão nova da alice');
    await expect(bobPanel.getByTestId('knowledge-mine')).toContainText('versão do bob');
    await expect(bobPanel.getByTestId('knowledge-use-mine')).toBeInViewport();
    await bobPanel.getByTestId('knowledge-use-mine').click();
    await expect(bobPanel.getByTestId('knowledge-body')).toHaveValue('versão do bob');
    await bobPanel.getByTestId('knowledge-save').click();
    await saved(bobPanel, 4);
    await expect(bobPanel.getByTestId('knowledge-mine')).toHaveCount(0);
  });

  test('text bob did not save does not reach alice in the same browser', async ({ browser }) => {
    test.skip(AUTH_MODE !== 'devauth', 'Changes person with the DevAuth buttons');
    const owner = await openUserSession(browser, 'alice');
    const { collection, title } = await createPage(owner.page, 'texto da página');

    const context = await browser.newContext();
    await resetProfileLocale(context.request, 'bob');
    const page = await context.newPage();
    await page.goto('/login');
    await page.getByRole('button', { name: 'Bob', exact: true }).click();
    const bobPanel = await openPage(page, collection, title);
    await bobPanel.getByTestId('knowledge-body').fill('só o bob pode ler isto');
    await expect(bobPanel.getByText('Rascunho local')).toBeVisible();
    await page.locator('.shell__status').click();
    await page.getByRole('menuitem', { name: 'Sair' }).click();

    await page.getByRole('button', { name: 'Alice', exact: true }).click();
    const alicePanel = await openPage(page, collection, title);
    await expect(alicePanel.getByTestId('knowledge-body')).toHaveValue('texto da página');
    await expect(alicePanel.getByText('Rascunho local')).toHaveCount(0);
  });
});
