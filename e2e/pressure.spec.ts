import type { Page } from '@playwright/test';
import { expect, finishWith, startLevel, test } from './fixtures';

/** Unlocks level 4 by winning the first three, then starts it. */
async function openPressure(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Comenzar desafío' }).click();
  for (const title of ['Asedio medieval', 'Oficina en crisis', 'Reacción en cadena']) {
    await expect(page.getByRole('heading', { name: title, level: 2 })).toBeVisible();
    await startLevel(page);
    await finishWith(page, 'win');
    await page.getByTestId('result-win').getByRole('button', { name: 'Continuar' }).click();
  }
  await expect(page.getByRole('heading', { name: 'Presión extrema', level: 2 })).toBeVisible();
  await startLevel(page);
}

const crushed = async (page: Page) => Number(await page.locator('.pressure-game').getAttribute('data-crushed'));

test.describe('Presión extrema', () => {
  test('holding the real pointer on the stage, and the space bar, crush what passes under the press', async ({ page }) => {
    await openPressure(page);
    const box = (await page.getByTestId('pressure-stage').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect.poll(() => crushed(page), { timeout: 20_000 }).toBeGreaterThan(0);
    await page.mouse.up();
    await expect(page.getByTestId('pressure-score')).not.toHaveText(/^Puntos: 0$/);

    const before = await crushed(page);
    await page.keyboard.down(' ');
    await expect.poll(() => crushed(page), { timeout: 20_000 }).toBeGreaterThan(before);
    await page.keyboard.up(' ');
    await expect(page.getByTestId('result-lose')).toHaveCount(0);
  });

  test('entering and leaving five times frees the engine, its context and its resources', async ({ page }) => {
    test.slow();
    await openPressure(page);
    for (let i = 0; i < 5; i++) {
      await expect.poll(() => page.evaluate(() => window.__destressTest!.engines())).toBe(1);
      await page.getByRole('button', { name: 'Volver al menú' }).click();
      await expect(page.getByRole('button', { name: 'Comenzar desafío' })).toBeVisible();
      await expect
        .poll(() =>
          page.evaluate(() => ({
            engines: window.__destressTest!.engines(),
            webglContexts: window.__destressTest!.webglContexts(),
            resources: window.__destressTest!.resources(),
            canvases: document.querySelectorAll('canvas').length,
          })),
        )
        .toEqual({ engines: 0, webglContexts: 0, resources: 0, canvases: 0 });
      await page.getByRole('button', { name: 'Jugar: Presión extrema' }).click();
      await startLevel(page);
    }
  });
});
