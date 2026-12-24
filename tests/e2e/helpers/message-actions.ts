import { expect, type Locator, type Page } from "@playwright/test";

/** Per step, so a lost hover is retried soon instead of hanging the click. */
const STEP = { timeout: 2_000 };

/**
 * Reveal B-163 hover toolbar then open the CDK "more" menu.
 *
 * Hover and click retry as one unit (OPS-E2E-HOVER). The toolbar only exists
 * under the mouse: if the list scrolls in between, a click on its own retries
 * a hidden button until the test times out, because nothing hovers again.
 */
export async function openMessageMoreMenu(
  bubble: Locator,
  page: Page,
): Promise<void> {
  const actions = bubble.getByRole("button", {
    name: /^Ações da mensagem$/i,
    includeHidden: true,
  });
  await expect(async () => {
    // The previous attempt may have opened it late; a new click would close it.
    if ((await actions.getAttribute("aria-expanded", STEP)) !== "true") {
      await bubble.evaluate((element) =>
        element.scrollIntoView({ block: "center" }),
      );
      await bubble.hover(STEP);
      // By default a retried click scrolls the list, which drops the hover.
      await actions.click({ ...STEP, scroll: "none" });
    }
    await expect(page.getByRole("menu")).toBeVisible(STEP);
  }).toPass({ timeout: 15_000 });
}

export async function clickMessageMenuItem(
  page: Page,
  name: RegExp | string,
): Promise<void> {
  await page.getByRole("menuitem", { name }).click();
}

/** Open the menu and click an action (Responder / Reagir com …). */
export async function clickMessageToolbarButton(
  bubble: Locator,
  name: RegExp | string,
): Promise<void> {
  const page = bubble.page();
  await openMessageMoreMenu(bubble, page);
  const menuItem = page.getByRole("menuitem", { name });
  if (await menuItem.isVisible().catch(() => false)) {
    await menuItem.click();
    return;
  }
  const menuButton = page.getByRole("button", { name }).last();
  await expect(menuButton).toBeVisible();
  await menuButton.click();
}
