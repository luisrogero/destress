import type { Page } from '@playwright/test';
import { expect, finishWith, startLevel, test } from './fixtures';

/** Test-only game in Three.js, registered only in the e2e build. */
const THREE_TEST = './#/play/three-test';

const simMs = async (page: Page) => Number(await page.locator('.three-test').getAttribute('data-sim-ms'));

/** JavaScript files the page requests from now on, by chunk name (`assets/<name>-<hash>.js`). */
function scriptChunks(page: Page) {
  const names: string[] = [];
  page.on('request', (r) => {
    const match = /\/assets\/([\w-]+?)-[\w-]{8}\.js$/.exec(r.url());
    if (r.resourceType() === 'script' && match) names.push(match[1]!);
  });
  return names;
}

const probe = (page: Page) =>
  page.evaluate(() => ({
    listeners: window.__probe.listeners(),
    timers: window.__probe.timers(),
    engines: window.__destressTest!.engines(),
    webglContexts: window.__destressTest!.webglContexts(),
    resources: window.__destressTest!.resources(),
    canvases: document.querySelectorAll('canvas').length,
  }));

test.describe('engines', () => {
  test('a Three.js game goes through the whole lifecycle on the common play screen', async ({ page }) => {
    const chunks = scriptChunks(page);
    await page.goto(THREE_TEST);
    await startLevel(page);
    expect(chunks).toContain('three');
    expect(chunks).not.toContain('phaser');
    await expect.poll(() => simMs(page)).toBeGreaterThan(200);

    // Pause freezes the simulation; resume carries on.
    await page.getByRole('button', { name: 'Pausar', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'En pausa' })).toBeVisible();
    const paused = await simMs(page);
    await page.waitForTimeout(400);
    expect(await simMs(page)).toBe(paused);
    await page.getByRole('dialog', { name: 'En pausa' }).getByRole('button', { name: 'Reanudar' }).click();
    await expect.poll(() => simMs(page)).toBeGreaterThan(paused + 200);

    // Restart starts the simulation over.
    const before = await simMs(page);
    await page.getByRole('button', { name: 'Reiniciar', exact: true }).click();
    expect(await simMs(page)).toBeLessThan(before);
    await expect.poll(() => simMs(page)).toBeGreaterThan(0);

    // Finish: win, play again, lose.
    await finishWith(page, 'win');
    await expect(page.getByTestId('result-win')).toBeVisible();
    await page.getByTestId('result-win').getByRole('button', { name: 'Repetir' }).click();
    await expect(page.getByTestId('result-win')).toBeHidden();
    await finishWith(page, 'lose');
    await expect(page.getByTestId('result-lose')).toBeVisible();

    // Leave.
    await page.getByTestId('result-lose').getByRole('button', { name: 'Volver al menú' }).click();
    await expect(page.getByRole('button', { name: 'Comenzar desafío' })).toBeVisible();
    await expect.poll(async () => (await probe(page)).engines).toBe(0);
    // A test match is a «Pausa rápida»: the challenge does not count it.
    await expect(page.getByText('0 de 8 niveles completados')).toBeVisible();
  });

  test('the home downloads no engine or game; a Phaser game does not download Three.js', async ({ page }) => {
    const chunks = scriptChunks(page);
    await page.goto('./');
    await page.getByRole('button', { name: 'Instrucciones' }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Ajustes' }).click();
    await page.getByRole('button', { name: 'Cerrar' }).click();
    await page.getByRole('button', { name: /Ver logros/ }).click();
    await page.getByRole('button', { name: 'Volver al inicio' }).click();
    await expect(page.getByRole('button', { name: 'Comenzar desafío' })).toBeVisible();
    // Besides the app, only the tiny module that gives each card its cover URL.
    expect(chunks.filter((name) => name !== 'cover')).toEqual(['index']);

    await page.getByRole('button', { name: 'Jugar: Asedio medieval' }).click();
    await startLevel(page);
    expect(chunks).toContain('phaser');
    expect(chunks).toContain('siege');
    expect(chunks).not.toContain('three');
    expect(chunks).not.toContain('threeTest');
  });

  test('entering and leaving a Three.js and a Phaser game ten times frees every engine, context and resource', async ({
    page,
  }) => {
    test.slow();
    await page.goto('./');
    const cycle = async () => {
      await page.goto(THREE_TEST);
      await startLevel(page);
      expect(await probe(page)).toMatchObject({ engines: 1, webglContexts: 1, canvases: 1 });
      expect((await probe(page)).resources).toBeGreaterThan(0);
      await page.getByRole('button', { name: 'Volver al menú' }).click();
      await expect(page.getByRole('button', { name: 'Comenzar desafío' })).toBeVisible();
      await expect.poll(async () => (await probe(page)).webglContexts).toBe(0);

      await page.getByRole('button', { name: 'Jugar: Asedio medieval' }).click();
      await startLevel(page);
      expect(await probe(page)).toMatchObject({ engines: 1, webglContexts: 1, canvases: 1 });
      await page.getByRole('button', { name: 'Volver al menú' }).click();
      await expect(page.getByRole('button', { name: 'Comenzar desafío' })).toBeVisible();
      await expect.poll(async () => (await probe(page)).webglContexts).toBe(0);
    };

    await cycle();
    const baseline = await probe(page);
    for (let i = 0; i < 9; i++) await cycle();
    const after = await probe(page);
    expect(after).toEqual({ ...baseline, engines: 0, webglContexts: 0, resources: 0, canvases: 0 });
  });

  test('the Three.js game runs at real speed thanks to the fixed step', async ({ page }) => {
    await page.goto(THREE_TEST);
    await startLevel(page);
    await expect.poll(() => simMs(page)).toBeGreaterThan(0);
    // Simulated time against the page's own clock, over two seconds.
    const sample = () =>
      page.evaluate(() => ({
        now: performance.now(),
        sim: Number(document.querySelector('.three-test')!.getAttribute('data-sim-ms')),
      }));
    const a = await sample();
    await page.waitForTimeout(2000);
    const b = await sample();
    const ratio = (b.sim - a.sim) / (b.now - a.now);
    test.info().annotations.push({ type: 'simulated / real time', description: ratio.toFixed(2) });
    expect(ratio).toBeGreaterThan(0.9);
    expect(ratio).toBeLessThan(1.1);
  });
});
