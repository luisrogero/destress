import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, finishWith, startLevel, test } from './fixtures';

/**
 * Automatic accessibility check of the menu screens (WCAG 2.1 A/AA rules of
 * axe-core: contrast, accessible names, ARIA, focus order…), plus a visible
 * focus indicator on every element the keyboard reaches.
 */
async function check(page: Page, name: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const summary = violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  expect(summary, `axe violations on ${name}`).toEqual([]);

  // Walk the screen with Tab: every control reached shows a focus indicator.
  const scope = (await page.locator('dialog[open]').count()) > 0 ? 'dialog[open]' : 'body';
  const count = await page.locator(`${scope} :is(a[href], button:not([disabled]), input, select)`).count();
  const reached = new Set<string>();
  for (let i = 0; i <= count; i++) {
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement | null;
      if (!e || e === document.body) return null;
      const s = getComputedStyle(e);
      const ring = s.boxShadow !== 'none' || (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0);
      return { html: e.outerHTML.slice(0, 80), ring };
    });
    if (!focused) continue;
    reached.add(focused.html);
    expect(focused.ring, `visible focus on ${focused.html} (${name})`).toBe(true);
  }
  expect(reached.size, `controls reached with Tab on ${name}`).toBeGreaterThan(0);
}

test('menu screens pass the automatic accessibility check', async ({ page }) => {
  test.setTimeout(120_000);
  // No entrance animations: contrast is measured on the final colours.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await check(page, 'home');

  await page.getByRole('button', { name: 'Ajustes' }).click();
  await check(page, 'settings');
  await page.getByRole('button', { name: 'Cerrar' }).click();

  await page.getByRole('button', { name: 'Instrucciones' }).click();
  await check(page, 'general instructions');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /Ver logros/ }).click();
  await check(page, 'achievements');
  await page.getByRole('button', { name: 'Volver al inicio' }).click();

  await page.getByRole('button', { name: 'Comenzar desafío' }).click();
  await expect(page.getByRole('dialog', { name: 'Antes de arrancar' })).toBeVisible();
  await check(page, 'game instructions');

  // Free mode and the congratulations open once the three levels are won.
  for (const title of ['Asedio medieval', 'Oficina en crisis', 'Reacción en cadena']) {
    await expect(page.getByRole('heading', { name: title, level: 2 })).toBeVisible();
    await startLevel(page);
    await finishWith(page, 'win', { stars: 3 });
    await page.getByTestId('result-win').getByRole('button', { name: 'Continuar' }).click();
  }
  await expect(page).toHaveURL(/#\/congrats$/);
  await check(page, 'congratulations');

  await page.getByRole('button', { name: 'Modo libre' }).click();
  await expect(page).toHaveURL(/#\/free$/);
  await check(page, 'free mode');
});
