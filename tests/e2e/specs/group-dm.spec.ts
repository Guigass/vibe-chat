import { expect, test, type Page } from '@playwright/test';
import { AUTH_MODE, openUserSession } from '../helpers/auth';

test.describe(`group dm (${AUTH_MODE})`, () => {
  test('three sessions exchange a group DM message', async ({ browser }) => {
    test.setTimeout(120_000);
    const uniqueBody = `e2e-gdm-${Date.now()}`;
    const alice = await openUserSession(browser, 'alice');
    const bob = await openUserSession(browser, 'bob');
    const demo = await openUserSession(browser, 'demo');

    if (AUTH_MODE === 'demo') {
      test.info().annotations.push({
        type: 'note',
        description: 'Demo UI is local-only; group DM API needs DevAuth.',
      });
    }

    // A barra lateral ja nao despeja a lista de pessoas: ela aparece quando
    // se pede, e o botao de compor e quem a pede (abrindo tambem o seletor
    // de grupo). Sem este clique nao ha com quem falar.
    await alice.page.getByTestId('nav-compose').click();

    const members = alice.page.locator('.vc-sidebar-nav__members');
    await expect(members.getByRole('button', { name: /Mensagem para Bob/i })).toBeVisible();
    await expect(members.getByRole('button', { name: /Mensagem para Demo/i })).toBeVisible();

    const picker = alice.page.getByTestId('group-dm-picker');
    await expect(picker).toBeVisible();

    await members.getByRole('button', { name: /Mensagem para Bob/i }).click();
    await members.getByRole('button', { name: /Mensagem para Demo/i }).click();
    // Quem ja foi escolhido mostra-se acima do seletor, no seu proprio bloco,
    // e nao dentro dele.
    const escolhidos = alice.page.getByTestId('group-dm-picked');
    await expect(escolhidos.locator('.vc-sidebar-nav__chip', { hasText: 'Bob' })).toBeVisible();
    await expect(escolhidos.locator('.vc-sidebar-nav__chip', { hasText: 'Demo' })).toBeVisible();

    const created = alice.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' && response.url().includes('/group-dms'),
      { timeout: 15_000 },
    );
    await picker.getByRole('button', { name: /Abrir conversa/i }).click();
    if (AUTH_MODE !== 'demo') {
      const response = await created;
      expect(response.ok(), `POST /group-dms → ${response.status()}`).toBeTruthy();
    }

    await expect(alice.page.getByTestId('group-dm-header')).toBeVisible({ timeout: 15_000 });

    const composer = alice.page.locator('textarea').first();
    await composer.fill(uniqueBody);
    await alice.page.getByRole('button', { name: /^(Enviar|Send)$/i }).click();
    const timeline = (page: Page) => page.getByTestId('timeline-stack').getByText(uniqueBody);
    await expect(timeline(alice.page)).toBeVisible({ timeout: 15_000 });

    if (AUTH_MODE !== 'demo') {
      // Título omite o próprio usuário: Bob vê "Alice, Demo"; Demo vê "Alice, Bob".
      // O preview da caixa de entrada repete o corpo; getByText na página inteira
      // casa os dois e o strict mode falha mesmo com a mensagem na timeline.
      await openGroupDmFromSidebar(bob.page, /Alice,\s*Demo|Demo,\s*Alice/);
      await openGroupDmFromSidebar(demo.page, /Alice,\s*Bob|Bob,\s*Alice/);
      await expect(timeline(bob.page)).toBeVisible({ timeout: 20_000 });
      await expect(timeline(demo.page)).toBeVisible({ timeout: 20_000 });
    }

    await alice.context.close();
    await bob.context.close();
    await demo.context.close();
  });
});

async function openGroupDmFromSidebar(page: Page, title: RegExp): Promise<void> {
  await page.reload();
  await page.waitForURL(/\/app/);
  const item = page.getByRole('button', { name: title }).first();
  await expect(item).toBeVisible({ timeout: 20_000 });
  await item.click();
}
