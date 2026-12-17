import { expect, test } from '@playwright/test';
import { API_BASE_URL, loginAs } from '../helpers/auth';

test.describe('user status (B-116)', () => {
  test('set, clear and expire from the profile editor', async ({ page }) => {
    await loginAs(page, 'alice');
    // Definir o estado saiu do rodape para dentro do menu da conta, com o
    // perfil, o catch-up e a saida; e quem mostra o estado passou a ser a
    // propria linha do rodape, nao o item do menu (que tem rotulo fixo).
    const conta = page.locator('.shell__status');
    const estado = page.locator('.shell__status-line');
    await conta.click();
    await page.getByTestId('user-status-open').click();
    const editor = page.getByTestId('user-status-editor');
    await expect(editor).toBeVisible();
    await editor.getByTestId('user-status-state-focus').click();
    await editor.getByTestId('user-status-text').fill('revisando o plano');
    await editor.getByTestId('user-status-save').click();
    await expect(editor).toBeHidden();
    await expect(estado).toContainText('revisando o plano');

    await conta.click();
    await page.getByTestId('user-status-open').click();
    await editor.getByTestId('user-status-clear').click();
    await editor.getByTestId('user-status-clear').click();
    await expect(editor).toBeHidden();
    await expect(estado).not.toContainText('revisando o plano');

    // The shell reads availability only after the workspace load. Keep the TTL
    // longer than the reload so the row is still active when the button renders.
    const expiresAt = new Date(Date.now() + 20_000);
    const set = await page.request.put(`${API_BASE_URL}/api/v1/me/status`, {
      headers: { 'X-Dev-User': 'alice', 'content-type': 'application/json' },
      data: { state: 'custom', emoji: '⏳', text: 'some em instantes', expiresAt: expiresAt.toISOString() },
    });
    expect(set.ok()).toBeTruthy();
    await page.reload();
    await expect(estado).toContainText('some em instantes');
    const remaining = expiresAt.getTime() - Date.now();
    await page.waitForTimeout(Math.max(remaining, 0) + 2_000);
    await page.reload();
    await expect(estado).not.toContainText('some em instantes');
  });
});
