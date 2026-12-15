import type { Page } from '@playwright/test';
import { expect, finishWith, readSave, startLevel, test } from './fixtures';

/** Matches last 75 s of real time: leave room for slower machines. */
const MATCH_TIMEOUT = 150_000;

/** Level 2 opens once level 1 is won. */
async function openOffice(page: Page) {
  await page.goto('./#/play/siege');
  await startLevel(page);
  await finishWith(page, 'win');
  await page.getByTestId('result-win').getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('heading', { name: 'Oficina en crisis', level: 2 })).toBeVisible();
  await startLevel(page);
}

test.describe('Oficina en crisis', () => {
  test('hitting the objects with real clicks wins the match', async ({ page }) => {
    test.setTimeout(MATCH_TIMEOUT);
    await openOffice(page);
    const over = page.getByTestId('result-win').or(page.getByTestId('result-lose'));
    while (!(await over.isVisible())) {
      const [target] = await page.evaluate(() => window.__officeTest?.targets() ?? []);
      if (target) await page.mouse.click(target.x, target.y);
      // Human pace: the game sees each click before the next one is aimed.
      await page.waitForTimeout(120);
    }
    await expect(page.getByTestId('result-win')).toBeVisible();
    const { office } = (await readSave(page)).levels;
    expect(office.completed).toBe(true);
    expect(office.bestScore).toBeGreaterThanOrEqual(1500);
    expect(office.bestStars).toBeGreaterThanOrEqual(1);
  });

  test('swinging at nothing loses when time runs out, with a hint', async ({ page }) => {
    test.setTimeout(MATCH_TIMEOUT);
    await openOffice(page);
    // A spot of bare wall, far from every object.
    const box = (await page.locator('[data-testid="stage"] canvas').boundingBox())!;
    for (let i = 0; i < 3; i++) await page.mouse.click(box.x + (40 / 960) * box.width, box.y + (120 / 540) * box.height);
    const result = page.getByTestId('result-lose');
    await expect(result).toBeVisible({ timeout: MATCH_TIMEOUT - 30_000 });
    await expect(result.getByText('Los combos valen más que la velocidad')).toBeVisible();
    expect((await readSave(page)).levels.office).toMatchObject({ completed: false, consecutiveDefeats: 1 });
    // Retrying starts a fresh match at once, with objects to hit.
    await result.getByRole('button', { name: 'Reintentar' }).click();
    await expect(result).toBeHidden();
    await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeEnabled();
    await expect.poll(() => page.evaluate(() => window.__officeTest?.targets().length ?? 0)).toBeGreaterThan(0);
  });
});
