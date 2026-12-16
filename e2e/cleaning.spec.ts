import type { Page } from '@playwright/test';
import { expect, readSave, seedSave, startLevel, test } from './fixtures';

const done = (bestScore: number) => ({ completed: true, bestScore, bestStars: 3, attempts: 1, activeTimeMs: 20000, consecutiveDefeats: 0, assist: false });
/** Levels 1–4 completed. Presión extrema is built in its own branch; here its saved record is enough to unlock level 5. */
const LEVELS_1_TO_4 = {
  version: 2,
  levels: { siege: done(1000), office: done(2000), chain: done(3000), pressure: done(4000) },
  settings: {},
  achievements: {},
  freeModeStats: {},
  challengeTotals: {},
};

/** Counts the recorded sources looping right now (the jet and the water on the surface). */
function countLoops() {
  const started = new Set<AudioBufferSourceNode>();
  const { start, stop } = AudioBufferSourceNode.prototype;
  AudioBufferSourceNode.prototype.start = function (...args: Parameters<typeof start>) {
    started.add(this);
    return start.apply(this, args);
  };
  AudioBufferSourceNode.prototype.stop = function (...args: Parameters<typeof stop>) {
    started.delete(this);
    return stop.apply(this, args);
  };
  (window as unknown as { __loops: () => number }).__loops = () => [...started].filter((s) => s.loop).length;
}
const loops = (page: Page) => page.evaluate(() => (window as unknown as { __loops: () => number }).__loops());

const game = (page: Page) => page.locator('.cleaning-game');
const percent = (page: Page) => page.evaluate(() => window.__cleaningTest!.percent());
const toPage = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => window.__cleaningTest!.toPage(x, y), [x, y] as const);

/** Holds the mouse and sweeps the jet over the rect, row by row, with real pointer events. */
async function sweep(page: Page, rect: { x: number; y: number; w: number; h: number }) {
  const first = await toPage(page, rect.x, rect.y);
  await page.mouse.move(first.x, first.y);
  await page.mouse.down();
  for (let y = rect.y; y <= rect.y + rect.h; y += 20) {
    for (const x of [rect.x, rect.x + rect.w]) {
      const p = await toPage(page, x, y);
      await page.mouse.move(p.x, p.y, { steps: 12 });
      await page.waitForTimeout(60);
    }
  }
  await page.mouse.up();
}

test.describe('Limpieza extrema', () => {
  test.setTimeout(120_000);

  test('with levels 1–4 completed it is available with its picture and is won by spraying with the mouse', async ({ page }) => {
    await page.addInitScript(countLoops);
    await seedSave(page, LEVELS_1_TO_4);
    const card = page.getByTestId('card-cleaning');
    await expect(page.getByTestId('status-cleaning')).toHaveText('Disponible');
    await expect(card.locator('.card-art img')).toBeVisible();
    await page.getByRole('button', { name: 'Continuar jugando' }).click();
    await expect(page).toHaveURL(/#\/play\/cleaning$/);
    await expect(page.getByRole('heading', { name: 'Limpieza extrema', level: 2 })).toBeVisible();
    await startLevel(page);
    await expect(page.getByTestId('cleaning-percent')).toHaveText('Limpio: 0 %');
    await expect(page.getByTestId('cleaning-time')).toHaveText(/^Tiempo: (3:00|2:5\d)$/);

    // The jet and its water sound only while the button is held; the sounds may take a moment to decode.
    const middle = await toPage(page, 300, 200);
    await page.mouse.move(middle.x, middle.y);
    await expect(async () => {
      await page.mouse.up();
      await page.mouse.down();
      await expect(game(page)).toHaveAttribute('data-firing', 'true');
      expect(await loops(page)).toBe(2);
    }).toPass();
    await page.mouse.up();
    await expect(game(page)).toHaveAttribute('data-firing', 'false');
    expect(await loops(page)).toBe(0);
    expect(await percent(page)).toBeGreaterThan(0);

    // Pausing while firing cuts it too, and resuming does not bring it back.
    await page.mouse.down();
    await expect.poll(() => loops(page)).toBe(2);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'En pausa' })).toBeVisible();
    await page.mouse.up();
    await expect(game(page)).toHaveAttribute('data-firing', 'false');
    expect(await loops(page)).toBe(0);
    await page.getByRole('dialog', { name: 'En pausa' }).getByRole('button', { name: 'Reanudar' }).click();
    await page.waitForTimeout(300);
    expect(await loops(page)).toBe(0);

    // Leave the grime only in one patch and clean it by sweeping the mouse.
    const patch = { x: 120, y: 120, w: 280, h: 140 };
    await page.evaluate(({ x, y, w, h }) => window.__cleaningTest!.dirtyOnly(x, y, w, h), patch);
    const before = await percent(page);
    expect(before).toBeLessThan(95);
    const result = page.getByTestId('result-win');
    for (let i = 0; i < 12 && !(await result.isVisible()); i++) {
      await sweep(page, patch);
      if (i === 0) expect(await percent(page)).toBeGreaterThan(before);
    }
    await expect(result).toBeVisible();
    await expect(result.getByLabel(/^[123] de 3 estrellas$/)).toBeVisible();
    expect(await loops(page)).toBe(0);
    expect((await readSave(page)).levels.cleaning).toMatchObject({ completed: true });
  });

  test('the keyboard aims and fires; leaving frees the engine and stops the sound', async ({ page }) => {
    await page.addInitScript(countLoops);
    await seedSave(page, LEVELS_1_TO_4);
    await page.goto('./#/play/cleaning');
    await startLevel(page);
    await page.keyboard.down('ArrowLeft');
    await page.waitForTimeout(300);
    await page.keyboard.up('ArrowLeft');
    await expect(async () => {
      await page.keyboard.up(' ');
      await page.keyboard.down(' ');
      await expect(game(page)).toHaveAttribute('data-firing', 'true');
      expect(await loops(page)).toBe(2);
    }).toPass();
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(400);
    await page.keyboard.up('ArrowUp');
    expect(await percent(page)).toBeGreaterThan(0);

    // Leave while still firing.
    await page.getByRole('button', { name: 'Volver al menú' }).click();
    await expect(page.getByRole('button', { name: 'Comenzar desafío' })).toBeVisible();
    await page.keyboard.up(' ');
    await expect
      .poll(() =>
        page.evaluate(() => ({
          engines: window.__destressTest!.engines(),
          webgl: window.__destressTest!.webglContexts(),
          resources: window.__destressTest!.resources(),
          hook: window.__cleaningTest === undefined,
        })),
      )
      .toEqual({ engines: 0, webgl: 0, resources: 0, hook: true });
    expect(await loops(page)).toBe(0);
  });

  test('«Pausa rápida» picks it first and the quick match changes no progress or record', async ({ page }) => {
    await seedSave(page, LEVELS_1_TO_4);
    const quick = page.getByTestId('quick-entry');
    await expect(quick).toContainText('Limpieza extrema');
    const before = await readSave(page);
    await quick.getByRole('button', { name: 'Pausa rápida' }).click();
    await expect(page.getByRole('heading', { name: 'Limpieza extrema', level: 2 })).toBeVisible();
    await startLevel(page);
    expect(await page.evaluate(() => window.__destressTest!.options())).toMatchObject({ mode: 'quick' });
    await sweep(page, { x: 100, y: 100, w: 200, h: 60 });
    expect(await percent(page)).toBeGreaterThan(0);
    // Cleaning the rest ends it, always as a victory.
    await page.evaluate(() => window.__cleaningTest!.dirtyOnly(200, 200, 60, 40));
    const result = page.getByTestId('result-win');
    for (let i = 0; i < 12 && !(await result.isVisible()); i++) await sweep(page, { x: 190, y: 190, w: 80, h: 60 });
    await expect(result).toBeVisible();
    await expect(page.getByText('¡Nuevo récord!')).toHaveCount(0);
    await result.getByRole('button', { name: 'Continuar' }).click();
    await expect(page).toHaveURL(/#\/$/);
    expect(await readSave(page)).toEqual(before);
  });

  test('the home downloads neither the game nor its sounds', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (r) => requests.push(new URL(r.url()).pathname.split('/').pop()!));
    await seedSave(page, LEVELS_1_TO_4);
    await expect(page.getByTestId('card-cleaning').locator('.card-art img')).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(requests.filter((f) => /^(cleaning|phaser|jet|spray|water-|bricks|wood|paving|grime)/.test(f))).toEqual([]);
  });
});
