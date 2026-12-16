import { devices, type Page } from '@playwright/test';
import { expect, readSave, test } from './fixtures';
import { dragShot, FLIGHT_TIMEOUT_MS, mousePointer, playSolution, touchPointer, type Pointer } from './siege-helpers';
import { t } from '../src/i18n/es';

/**
 * The whole challenge with the real games and real input — no test-mode
 * shortcut ends any match — on a desktop screen with the mouse and on a phone
 * screen with touch.
 */

const titles = {
  siege: 'Asedio medieval',
  office: 'Oficina en crisis',
  chain: 'Reacción en cadena',
  pressure: 'Presión extrema',
} as const;
type GameId = keyof typeof titles;

async function startLevel(page: Page, pointer: Pointer) {
  await expect(page.getByRole('dialog', { name: 'Antes de arrancar' })).toBeVisible();
  await pointer.tap(page.getByRole('button', { name: '¡A jugar!' }));
  await expect(page.locator('[data-testid="stage"] canvas')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeEnabled();
}

const playSiege = (page: Page, pointer: Pointer) => playSolution(page, (p, shot) => dragShot(p, shot, pointer));

/** Hits the office objects, best target first, at a human pace until the match ends. */
async function playOffice(page: Page, pointer: Pointer) {
  const over = page.getByTestId('result-win').or(page.getByTestId('result-lose'));
  while (!(await over.isVisible())) {
    // Only where the objects are is read from the game; the hits are real input.
    const [target] = await page.evaluate(() => window.__officeTest?.targets() ?? []);
    if (target) {
      await pointer.down(target.x, target.y);
      await pointer.up();
    }
    await page.waitForTimeout(120);
  }
}

async function chainAct(page: Page, pointer: Pointer, label: string) {
  await pointer.tap(page.getByRole('button', { name: label }));
  await expect(page.locator('.chain-game')).toHaveAttribute('data-state', 'idle', { timeout: 20_000 });
}

async function playChain(page: Page, pointer: Pointer) {
  await chainAct(page, pointer, 'Empujar la primera ficha de dominó');
  await chainAct(page, pointer, 'Soltar el péndulo');
}

/** Lowers the press in short strokes, as a person would, until the belt runs out (≈ 2 min). */
async function playPressure(page: Page, pointer: Pointer) {
  const box = (await page.getByTestId('pressure-stage').boundingBox())!;
  const win = page.getByTestId('result-win');
  while (!(await win.isVisible())) {
    await pointer.down(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(300);
    await pointer.up();
    await page.waitForTimeout(500);
  }
  expect(Number(await page.locator('.pressure-game').getAttribute('data-crushed'))).toBeGreaterThan(0);
}

const play: Record<GameId, (page: Page, pointer: Pointer) => Promise<void>> = {
  siege: playSiege,
  office: playOffice,
  chain: playChain,
  pressure: playPressure,
};

async function expectInitialHome(page: Page) {
  await expect(page.getByTestId('status-siege')).toHaveText('Disponible');
  await expect(page.getByTestId('status-office')).toHaveText('Bloqueado');
  await expect(page.getByTestId('status-chain')).toHaveText('Bloqueado');
  await expect(page.getByText('0 de 8 niveles completados')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continuar jugando' })).toHaveCount(0);
  await expect(page.getByTestId('free-mode-entry').getByRole('button', { name: 'Modo libre' })).toBeDisabled();
}

async function fullJourney(page: Page, pointer: Pointer) {
  // 1 · Start clean and change a few settings that must survive.
  await page.goto('./');
  await expectInitialHome(page);
  await pointer.tap(page.getByRole('button', { name: 'Ajustes' }));
  const settings = page.getByRole('dialog', { name: 'Ajustes' });
  await settings.getByLabel('Volumen general').fill('40');
  await pointer.tap(settings.getByLabel('Sacudida de pantalla'));
  await expect(settings.getByLabel('Sacudida de pantalla')).not.toBeChecked();
  await pointer.tap(settings.getByRole('button', { name: 'Cerrar' }));

  // 2 · The challenge: each level opens only because the previous one was won.
  await pointer.tap(page.getByRole('button', { name: 'Comenzar desafío' }));
  for (const id of ['siege', 'office', 'chain', 'pressure'] as const) {
    await expect(page).toHaveURL(new RegExp(`#/play/${id}$`));
    await expect(page.getByRole('heading', { name: titles[id], level: 2 })).toBeVisible();
    const before = await readSave(page);
    expect(before?.levels?.[id]?.completed ?? false).toBe(false);
    await startLevel(page, pointer);
    await play[id](page, pointer);
    const result = page.getByTestId('result-win');
    await expect(result).toBeVisible();
    expect((await readSave(page)).levels[id]).toMatchObject({ completed: true });
    await pointer.tap(result.getByRole('button', { name: 'Continuar' }));
  }
  // Level 5, Limpieza extrema, is next: «Continuar» opens it. The journey stops here and goes home.
  await expect(page).toHaveURL(/#\/play\/cleaning$/);
  await expect(page.getByRole('heading', { name: 'Limpieza extrema', level: 2 })).toBeVisible();
  await pointer.tap(page.getByRole('dialog', { name: 'Antes de arrancar' }).getByRole('button', { name: 'Volver al menú' }));
  await expect(page).toHaveURL(/#\/$/);

  // 3 · A reload keeps everything.
  const saved = await readSave(page);
  await page.reload();
  expect(await readSave(page)).toEqual(saved);
  await expect(page.getByText('4 de 8 niveles completados')).toBeVisible();
  for (const id of ['siege', 'office', 'chain', 'pressure'] as const) {
    const level = saved.levels[id];
    await expect(page.getByTestId(`status-${id}`)).toHaveText('Completado');
    await expect(page.getByTestId(`card-${id}`)).toContainText(`Récord: ${level.bestScore.toLocaleString('es-AR')}`);
    await expect(page.getByTestId(`card-${id}`).getByLabel(t.play.stars(level.bestStars))).toBeVisible();
  }
  await pointer.tap(page.getByRole('button', { name: /Ver logros/ }));
  for (const id of Object.keys(saved.achievements)) {
    await expect(page.getByTestId(`achievement-${id}`)).toContainText('Obtenido');
  }
  await pointer.tap(page.getByRole('button', { name: 'Volver al inicio' }));
  await pointer.tap(page.getByRole('button', { name: 'Ajustes' }));
  await expect(settings.getByLabel('Volumen general')).toHaveValue('40');
  await expect(settings.getByLabel('Sacudida de pantalla')).not.toBeChecked();
  await pointer.tap(settings.getByRole('button', { name: 'Cerrar' }));

  // 4 · Free mode: every 1.0 game, without limits (open as for whoever finished 1.0).
  await page.evaluate(() => {
    const save = JSON.parse(localStorage.getItem('destress:save')!);
    localStorage.setItem('destress:save', JSON.stringify({ ...save, legacyFreeMode: true }));
  });
  await page.reload();
  const openFree = async (id: GameId) => {
    await pointer.tap(page.getByTestId('free-mode-entry').getByRole('button', { name: 'Modo libre' }));
    await expect(page).toHaveURL(/#\/free$/);
    for (const label of ['Sin límite de tiempo', 'Sin límite de lanzamientos o acciones']) {
      if (!(await page.getByLabel(label).isChecked())) await pointer.tap(page.getByLabel(label));
      await expect(page.getByLabel(label)).toBeChecked();
    }
    await pointer.tap(page.getByRole('button', { name: `Jugar: ${titles[id]}` }));
    await expect(page).toHaveURL(new RegExp(`#/free/${id}$`));
    await startLevel(page, pointer);
    expect(await page.evaluate(() => window.__destressTest!.options())).toEqual({
      mode: 'free',
      timeLimit: false,
      attemptLimit: false,
      assist: false,
      assists: [],
    });
  };
  const backHome = async () => {
    await pointer.tap(page.getByRole('button', { name: 'Volver al menú' }));
    await expect(page.getByRole('button', { name: 'Comenzar desafío' })).toBeVisible();
  };

  await openFree('siege');
  await expect(page.locator('[data-hud="shots"]')).toHaveText('∞');
  await dragShot(page, { projectile: 'stone', angleDeg: 20, power: 0.25 }, pointer);
  await expect(page.locator('.siege')).toHaveAttribute('data-phase', 'aiming', { timeout: FLIGHT_TIMEOUT_MS });
  await expect(page.locator('[data-hud="shots"]')).toHaveText('∞');
  await backHome();

  await openFree('office');
  for (let hits = 0; hits < 5; ) {
    const [target] = await page.evaluate(() => window.__officeTest?.targets() ?? []);
    if (target) {
      await pointer.down(target.x, target.y);
      await pointer.up();
      hits++;
    }
    await page.waitForTimeout(120);
  }
  await expect(page.getByTestId('result-win').or(page.getByTestId('result-lose'))).toHaveCount(0);
  await backHome();

  await openFree('chain');
  await expect(page.getByTestId('chain-actions')).toHaveText('Acciones: sin límite');
  // Three actions under 80 % lose the challenge; without limits the game goes on.
  await chainAct(page, pointer, 'Empujar la primera ficha de dominó');
  await chainAct(page, pointer, 'Quitar el soporte derecho del puente');
  await chainAct(page, pointer, 'Soltar la bola de la rampa');
  await expect(page.getByTestId('result-lose')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Soltar el péndulo' })).toBeEnabled();
  await backHome();
  // Free matches leave the challenge records untouched.
  expect((await readSave(page)).levels).toEqual(saved.levels);

  // 5 · Resetting the progress brings back the initial state.
  await pointer.tap(page.getByRole('button', { name: 'Ajustes' }));
  await pointer.tap(page.getByRole('button', { name: 'Reiniciar progreso' }));
  await pointer.tap(page.getByRole('button', { name: 'Sí, reiniciar' }));
  await pointer.tap(page.getByRole('button', { name: 'Cerrar' }));
  await expectInitialHome(page);
  await page.reload();
  await expectInitialHome(page);
  await page.goto('./#/play/office');
  await expect(page.getByText(t.app.lockedLevel)).toBeVisible();
}

test.describe('full journey with the real games', () => {
  // Four real matches plus free mode; the office match lasts up to 75 s and the press belt ≈ 2 min.
  test.setTimeout(480_000);

  test('desktop, mouse', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await fullJourney(page, mousePointer(page));
  });

  test.describe('phone, touch', () => {
    const { defaultBrowserType: _, ...phone } = devices['Pixel 7']!;
    test.use(phone);

    test('phone, touch', async ({ page }) => {
      await fullJourney(page, await touchPointer(page));
    });
  });
});
