import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, seedSave, test, V1_FINISHED } from './fixtures';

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

  await page.getByRole('button', { name: 'Ver estadísticas' }).click();
  await check(page, 'statistics');
  await page.getByRole('button', { name: 'Volver al inicio' }).click();

  await page.getByTestId('quick-entry').getByRole('button', { name: 'Pausa rápida' }).click();
  await expect(page.getByRole('dialog', { name: 'Antes de arrancar' })).toBeVisible();
  await check(page, 'quick pause');
  await page.getByRole('dialog').getByRole('button', { name: 'Volver al menú' }).click();

  await page.getByRole('button', { name: 'Comenzar desafío' }).click();
  await expect(page.getByRole('dialog', { name: 'Antes de arrancar' })).toBeVisible();
  await check(page, 'game instructions');

  // Free mode and the congratulations open for whoever finished 1.0.
  await seedSave(page, V1_FINISHED);
  await page.goto('./#/congrats');
  await expect(page).toHaveURL(/#\/congrats$/);
  await check(page, 'congratulations');

  await page.getByRole('button', { name: 'Modo libre' }).click();
  await expect(page).toHaveURL(/#\/free$/);
  await check(page, 'free mode');

  await page.goto('./#/');
  await expect(page.getByTestId('status-siege')).toHaveText('Completado');
  await check(page, 'home with progress');
});

test('the settings dialog fits a 360 px wide screen and passes the check there', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await page.getByRole('button', { name: 'Ajustes' }).click();
  const dialog = page.getByRole('dialog', { name: 'Ajustes' });
  await expect(dialog).toBeVisible();
  const fits = await dialog.evaluate((d) => {
    const box = d.getBoundingClientRect();
    return d.scrollWidth <= d.clientWidth && box.left >= 0 && box.right <= window.innerWidth;
  });
  expect(fits).toBe(true);
  await page.screenshot({ path: test.info().outputPath('settings-360.png'), fullPage: true });
  await check(page, 'settings at 360 px');
});
