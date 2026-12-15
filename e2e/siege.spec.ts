import { expect, readSave, startLevel, test } from './fixtures';
import { dragShot, FLIGHT_TIMEOUT_MS, keyboardShot, playSolution } from './siege-helpers';
import { CASTLE_1 } from '../src/games/siege/castle';
import { SIEGE } from '../src/games/siege/config';

test.describe('Asedio medieval', () => {
  test('the documented sequence, played with real drags, wins the level', async ({ page }) => {
    await page.goto('./#/play/siege');
    await startLevel(page);
    const hud = page.getByTestId('siege-hud');
    await expect(hud).toContainText(`Objetivo: ${SIEGE.rules.targetPercent} %`);
    await expect(hud.locator('[data-hud="shots"]')).toHaveText(`${SIEGE.rules.shots} / ${SIEGE.rules.shots}`);
    await page.screenshot({ path: 'test-results/siege-start.png' });

    await playSolution(page);
    await expect(page.getByTestId('result-win')).toBeVisible();
    const save = (await readSave(page)).levels.siege;
    expect(save).toMatchObject({ completed: true, bestStars: 3 });
  });

  test('missing every shot loses with a hint', async ({ page }) => {
    test.slow(); // six full shots, each waiting for the castle to settle
    await page.goto('./#/play/siege');
    await startLevel(page);
    const siege = page.locator('.siege');
    for (let i = 0; i < SIEGE.rules.shots; i++) {
      await dragShot(page, { projectile: 'stone', angleDeg: 20, power: SIEGE.physics.minPower });
      if (i === 0) {
        await expect(siege).not.toHaveAttribute('data-phase', 'flying', { timeout: FLIGHT_TIMEOUT_MS });
        await expect(page.locator('.siege-toast')).toContainText('Quedó corto');
        await page.screenshot({ path: 'test-results/siege-miss.png' });
      }
    }
    const result = page.getByTestId('result-lose');
    await expect(result).toBeVisible({ timeout: FLIGHT_TIMEOUT_MS });
    await expect(result.locator('.hint')).toBeVisible();
    expect((await readSave(page)).levels.siege).toMatchObject({ completed: false });
    // Retrying starts a fresh match at once.
    await result.getByRole('button', { name: 'Reintentar' }).click();
    await expect(result).toBeHidden();
    await expect(siege).toHaveAttribute('data-phase', 'aiming');
    await expect(page.locator('[data-hud="shots"]')).toHaveText(`${SIEGE.rules.shots} / ${SIEGE.rules.shots}`);
  });

  test('a whole match can be won with the keyboard only', async ({ page }) => {
    await page.goto('./#/play/siege');
    await startLevel(page);
    await playSolution(page, keyboardShot);
    await expect(page.getByTestId('result-win')).toBeVisible();
    // Restarting rebuilds the castle at once.
    await page.getByTestId('result-win').getByRole('button', { name: 'Repetir' }).click();
    await expect(page.locator('.siege')).toHaveAttribute('data-phase', 'aiming');
    await expect(page.locator('[data-hud="percent"]')).toHaveText('0 %');
    expect(CASTLE_1.solution.length).toBeLessThanOrEqual(SIEGE.rules.shots);
  });
});
