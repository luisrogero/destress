import { devices, type Page } from '@playwright/test';
import { expect, finishWith, readSave, seedSave, startLevel, test } from './fixtures';
import { mousePointer, touchPointer, type Pointer } from './siege-helpers';
import { DEMOLITION } from '../src/games/demolition/config';
import { t } from '../src/i18n/es';

/** A match played by hand: driving up and sweeping the building for real takes a while on a slow runner. */
const MATCH_TIMEOUT = 150_000;

const level = { completed: true, bestScore: 1000, bestStars: 3, attempts: 1, activeTimeMs: 20000 };
/** A 2.0 save with levels 1–5 completed: level 6 is open. */
const FIVE_DONE = (settings: Record<string, unknown> = {}) => ({
  version: 2,
  levels: Object.fromEntries(['siege', 'office', 'chain', 'pressure', 'cleaning'].map((id) => [id, level])),
  settings,
});

const state = (page: Page) => page.evaluate(() => window.__demolitionTest!.state());

async function toPage(page: Page, x: number, y: number) {
  return page.evaluate(([wx, wy]) => window.__demolitionTest!.toPage(wx!, wy!), [x, y]);
}

/** Opens level 6 from the challenge, with the given settings. */
async function openDemolition(page: Page, settings: Record<string, unknown> = {}) {
  await seedSave(page, FIVE_DONE(settings));
  await page.getByRole('button', { name: 'Jugar: Demolición extrema' }).click();
  await startLevel(page);
  await page.waitForFunction(() => window.__demolitionTest !== undefined);
}

/** Holds a button down with the pointer for a while (the machine drives while it is held). */
async function hold(page: Page, pointer: Pointer, name: string, ms: number) {
  const button = page.getByRole('button', { name, exact: true });
  await button.scrollIntoViewIfNeeded();
  const box = (await button.boundingBox())!;
  await pointer.down(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(ms);
  await pointer.up();
}

/** Drives up to the building and sweeps it with the bucket, as a player does, until `done`. */
async function demolish(page: Page, pointer: Pointer, done: () => Promise<boolean>) {
  await hold(page, pointer, 'Avanzar', 2500);
  for (let i = 0; !(await done()); i++) {
    const x = i % 2 ? 1150 : 650;
    const y = 300 + ((i * 97) % 340);
    const p = await toPage(page, x, y);
    if (i === 0) await pointer.down(p.x, p.y);
    else await pointer.move(p.x, p.y);
    // Long enough for the bucket to cross at full speed.
    await page.waitForTimeout(450);
  }
  await pointer.up();
}

test.describe('Demolición extrema', () => {
  test('level 6 card is open with its image; sweeping with the mouse reaches the target and wins with stars', async ({ page }) => {
    test.setTimeout(MATCH_TIMEOUT);
    await seedSave(page, FIVE_DONE());
    const card = page.getByTestId('card-demolition');
    await expect(card.getByText('Nivel 6')).toBeVisible();
    await expect(page.getByTestId('status-demolition')).toContainText('Disponible');
    await expect(card.locator('.card-art img')).toHaveAttribute('src', /cover/);
    await page.getByRole('button', { name: 'Jugar: Demolición extrema' }).click();
    await startLevel(page);
    await page.waitForFunction(() => window.__demolitionTest !== undefined);

    const finish = page.getByRole('button', { name: 'Terminar' });
    await demolish(page, mousePointer(page), () => finish.isVisible());
    const s = await state(page);
    expect(s.percent).toBeGreaterThanOrEqual(DEMOLITION.targetPercent);
    // Screen shake is on by default: a collapse shook the camera.
    expect(s.shook).toBe(s.collapses > 0);
    await finish.click();
    await expect(page.getByTestId('result-win')).toBeVisible();
    const { demolition } = (await readSave(page)).levels;
    expect(demolition.completed).toBe(true);
    expect(demolition.bestStars).toBeGreaterThanOrEqual(1);
    expect(demolition.bestScore).toBeGreaterThanOrEqual(DEMOLITION.targetPercent * DEMOLITION.score.perPercent);
  });

  test('time runs out below the target: defeat with a hint', async ({ page }) => {
    await openDemolition(page);
    // The test hook skips the 3.5 minutes of waiting; the match still ends by itself.
    await page.evaluate(() => window.__demolitionTest!.skip(window.__demolitionTest!.state().remainingMs! - 500));
    const result = page.getByTestId('result-lose');
    await expect(result).toBeVisible();
    await expect(result.getByText(/Acercá la máquina/)).toBeVisible();
    expect((await readSave(page)).levels.demolition).toMatchObject({ completed: false, consecutiveDefeats: 1 });
  });

  test('keyboard: A/D drive the machine and the arrows move the bucket', async ({ page }) => {
    await openDemolition(page);
    const before = await state(page);
    await page.keyboard.down('d');
    await page.waitForTimeout(600);
    await page.keyboard.up('d');
    await expect.poll(async () => (await state(page)).machineX).toBeGreaterThan(before.machineX + 30);
    const driven = await state(page);
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(400);
    await page.keyboard.up('ArrowUp');
    await expect.poll(async () => (await state(page)).bucket.y).toBeLessThan(driven.bucket.y - 20);
    await page.keyboard.down('a');
    await page.waitForTimeout(600);
    await page.keyboard.up('a');
    await expect.poll(async () => (await state(page)).machineX).toBeLessThan(driven.machineX - 30);
  });

  test('mouse: the bucket follows the pointer and ◀ ▶ drive the machine', async ({ page }) => {
    await openDemolition(page);
    const before = await state(page);
    const p = await toPage(page, before.bucket.x + 80, before.bucket.y - 120);
    await page.mouse.move(p.x, p.y);
    await expect.poll(async () => (await state(page)).bucket.y).toBeLessThan(before.bucket.y - 60);
    await hold(page, mousePointer(page), 'Avanzar', 600);
    await expect.poll(async () => (await state(page)).machineX).toBeGreaterThan(before.machineX + 30);
  });

  test('screen shake off: collapses never shake the camera', async ({ page }) => {
    test.setTimeout(MATCH_TIMEOUT);
    await openDemolition(page, { screenShake: false });
    expect(await page.evaluate(() => window.__destressTest!.env())).toMatchObject({ screenShake: false });
    await demolish(page, mousePointer(page), async () => (await state(page)).collapses > 0);
    expect((await state(page)).shook).toBe(false);
  });

  test(`after ${3} defeats it offers extra time; accepting gives more time and keeps its record apart`, async ({ page }) => {
    await openDemolition(page);
    const offer = page.getByTestId('assist-offer');
    for (let i = 0; i < 3; i++) {
      await finishWith(page, 'lose');
      await page.getByTestId('result-lose').getByRole('button', { name: 'Reintentar' }).click();
    }
    await expect(offer).toContainText(t.assists['demolition.extraTime']!);
    await offer.getByRole('button', { name: 'Activar ayuda' }).click();
    await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeEnabled();
    await page.waitForFunction(() => window.__demolitionTest !== undefined);
    expect(await page.evaluate(() => window.__destressTest!.options())).toMatchObject({ assists: ['extraTime'] });
    expect((await state(page)).remainingMs).toBeGreaterThan(DEMOLITION.durationMs);
    await finishWith(page, 'win', { score: 777, stars: 1 });
    await expect(page.getByTestId('result-win')).toBeVisible();
    expect((await readSave(page)).levels.demolition).toMatchObject({ bestScore: 0, assistedBestScore: 777, completed: true });
  });

  test('leaving frees the engine, its WebGL context and every resource', async ({ page }) => {
    await openDemolition(page);
    await page.getByRole('button', { name: 'Volver al menú' }).click();
    await expect(page.getByRole('button', { name: /Comenzar desafío|Continuar desafío/ }).first()).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => ({
          engines: window.__destressTest!.engines(),
          webglContexts: window.__destressTest!.webglContexts(),
          resources: window.__destressTest!.resources(),
          hook: window.__demolitionTest !== undefined,
        })),
      )
      .toEqual({ engines: 0, webglContexts: 0, resources: 0, hook: false });
  });

  test.describe('phone, touch', () => {
    const { defaultBrowserType: _, ...phone } = devices['Pixel 7']!;
    test.use(phone);

    test('a finger moves the bucket and holding ▶ drives the machine', async ({ page }) => {
      await openDemolition(page);
      const finger = await touchPointer(page);
      const before = await state(page);
      await hold(page, finger, 'Avanzar', 600);
      await expect.poll(async () => (await state(page)).machineX).toBeGreaterThan(before.machineX + 30);
      const driven = await state(page);
      const from = await toPage(page, driven.bucket.x, driven.bucket.y);
      const to = await toPage(page, driven.bucket.x + 60, driven.bucket.y - 140);
      await finger.down(from.x, from.y);
      await finger.move(to.x, to.y);
      await expect.poll(async () => (await state(page)).bucket.y).toBeLessThan(driven.bucket.y - 60);
      await finger.up();
    });
  });
});
