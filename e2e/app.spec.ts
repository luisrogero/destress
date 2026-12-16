import type { Page } from '@playwright/test';
import { gzipSync } from 'node:zlib';
import { expect, finishWith, readSave, seedSave, startLevel, test, V1_FINISHED } from './fixtures';
import { t } from '../src/i18n/es';
import { keyboardShot, playSolution } from './siege-helpers';

test.describe('home', () => {
  test('first visit shows the full home and only level 1 is available', async ({ page }) => {
    const scripts: string[] = [];
    const media: string[] = [];
    page.on('request', (r) => {
      if (r.resourceType() === 'script') scripts.push(r.url());
      if (r.resourceType() === 'media' || /\.(mp3|m4a|wav|ogg)(\?|$)/.test(r.url())) media.push(r.url());
    });
    await page.goto('./');

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('DeStress 2.0');
    await expect(page.getByText('Menos estrés. Más diversión.')).toBeVisible();
    await expect(page.getByText(t.app.description)).toBeVisible();
    const phrase = (await page.getByTestId('phrase').textContent())!.replace(/[“”]/g, '');
    expect(t.phrases).toContain(phrase);
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
    await expect(page.getByText('0 de 8 niveles completados')).toBeVisible();
    await expect(page.getByTestId('sound-toggle')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Instrucciones' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Comenzar desafío' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continuar jugando' })).toHaveCount(0);

    // Eight cards in the order of the challenge, each with its picture and category.
    const ids = ['siege', 'office', 'chain', 'pressure', 'cleaning', 'demolition', 'zen', 'blackhole'];
    const cards = page.locator('[data-testid^="card-"]');
    expect(await cards.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))).toEqual(ids.map((id) => `card-${id}`));
    for (const id of ids) {
      await expect(page.getByTestId(`card-${id}`).locator('.card-art svg, .card-art img')).toBeVisible();
      await expect(page.getByTestId(`category-${id}`)).not.toBeEmpty();
    }
    // Playable games also tell duration and difficulty.
    await expect(page.getByTestId('category-siege')).toContainText('Categoría: Destrucción');
    await expect(page.getByTestId('duration-siege')).toContainText('≈ 3 min');
    await expect(page.getByTestId('difficulty-siege')).toContainText('Dificultad: Media');
    await expect(page.getByTestId('duration-office')).toBeVisible();
    await expect(page.getByTestId('difficulty-chain')).toBeVisible();

    await expect(page.getByTestId('status-siege')).toHaveText('Disponible');
    await expect(page.getByTestId('status-office')).toHaveText('Bloqueado');
    await expect(page.getByTestId('status-chain')).toHaveText('Bloqueado');
    // Status is told by icon and text, not only colour.
    await expect(page.getByTestId('status-office').locator('svg')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Jugar: Oficina en crisis' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Jugar: Asedio medieval' })).toBeEnabled();
    // Levels 4 to 6 are playable: locked, with their cover image, duration and difficulty.
    await expect(page.getByTestId('status-pressure')).toHaveText('Bloqueado');
    await expect(page.getByTestId('card-pressure').locator('.card-art img')).toBeVisible();
    await expect(page.getByTestId('duration-pressure')).toContainText('≈ 2 min');
    await expect(page.getByRole('button', { name: 'Jugar: Presión extrema' })).toBeDisabled();
    await expect(page.getByTestId('status-cleaning')).toHaveText('Bloqueado');
    await expect(page.getByTestId('card-cleaning').locator('.card-art img')).toBeVisible();
    await expect(page.getByTestId('status-demolition')).toHaveText('Bloqueado');
    // Games not built yet are listed as «Próximamente», with nothing to play.
    for (const [id, title] of [
      ['zen', 'Tiro zen'],
      ['blackhole', 'Agujero negro'],
    ] as const) {
      await expect(page.getByTestId(`card-${id}`)).toContainText(title);
      await expect(page.getByTestId(`status-${id}`)).toHaveText('Próximamente');
      await expect(page.getByTestId(`card-${id}`).getByRole('button')).toHaveCount(0);
      // Nothing invented: no estimated duration or difficulty, no stars, no record.
      await expect(page.getByTestId(`duration-${id}`)).toHaveCount(0);
      await expect(page.getByTestId(`difficulty-${id}`)).toHaveCount(0);
      await expect(page.getByTestId(`card-${id}`)).not.toContainText('Récord');
      await expect(page.getByTestId(`card-${id}`).locator('.stars-inline')).toHaveCount(0);
    }

    // No game, engine or recorded sound is part of the initial load.
    await page.waitForLoadState('networkidle');
    expect(media).toEqual([]);
    expect(scripts).toHaveLength(1);
    expect(scripts[0]).toMatch(/\/assets\/index-[\w-]+\.js$/);
    // Load budget: under 200 KB of gzipped JavaScript.
    const gzipped = gzipSync(await (await page.request.get(scripts[0]!)).body()).length;
    test.info().annotations.push({ type: 'initial JS (gzip)', description: `${(gzipped / 1024).toFixed(1)} KB` });
    expect(gzipped).toBeLessThan(200 * 1024);
  });

  test('general instructions open and close', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('button', { name: 'Instrucciones' }).click();
    const dialog = page.getByRole('dialog', { name: 'Cómo se juega' });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('a locked level cannot be opened by its address', async ({ page }) => {
    await page.goto('./#/play/office');
    await expect(page.getByText(t.app.lockedLevel)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Comenzar desafío' })).toBeVisible();
    await expect(page.getByTestId('stage')).toHaveCount(0);
    expect(new URL(page.url()).hash).toBe('#/');
  });
});

test.describe('playing', () => {
  test('home → instructions → game → win → next level, persisted after reload', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('button', { name: 'Comenzar desafío' }).click();
    await expect(page.getByRole('heading', { name: 'Asedio medieval', level: 2 })).toBeVisible();
    await startLevel(page);
    for (const name of ['Volver al menú', 'Pausar', 'Reiniciar']) {
      await expect(page.getByRole('button', { name, exact: true })).toBeEnabled();
    }

    await finishWith(page, 'win', { score: 2345, stars: 3 });
    const result = page.getByTestId('result-win');
    await expect(result).toBeVisible();
    await expect(result.getByTestId('score')).toHaveText('2.345');
    await expect(result.getByLabel('3 de 3 estrellas')).toBeVisible();
    await expect(result.getByText('¡Nuevo récord!')).toBeVisible();
    await expect(result.getByRole('button', { name: 'Repetir' })).toBeVisible();

    await result.getByRole('button', { name: 'Continuar' }).click();
    await expect(page).toHaveURL(/#\/play\/office$/);
    await expect(page.getByRole('heading', { name: 'Oficina en crisis', level: 2 })).toBeVisible();

    await page.reload();
    await page.goto('./#/');
    await expect(page.getByTestId('status-siege')).toHaveText('Completado');
    await expect(page.getByTestId('status-office')).toHaveText('Disponible');
    await expect(page.getByTestId('card-siege')).toContainText('Récord: 2.345');
    await expect(page.getByText('1 de 8 niveles completados')).toBeVisible();
    const save = await readSave(page);
    expect(save.levels.siege).toMatchObject({ completed: true, bestScore: 2345, bestStars: 3, attempts: 1 });
  });

  test('replaying a won level without beating the record keeps it', async ({ page }) => {
    await page.goto('./#/play/siege');
    await startLevel(page);
    await finishWith(page, 'win', { score: 3000 });
    await page.getByRole('button', { name: 'Repetir' }).click();
    await expect(page.getByTestId('result-win')).toBeHidden();
    await finishWith(page, 'win', { score: 1000 });
    await expect(page.getByTestId('result-win')).toBeVisible();
    await expect(page.getByText('¡Nuevo récord!')).toHaveCount(0);
    expect((await readSave(page)).levels.siege).toMatchObject({ bestScore: 3000, attempts: 2 });
  });

  test('defeat → hint and instant retry; after three defeats a discreet assist offer, its record kept apart', async ({ page }) => {
    await page.goto('./#/play/siege');
    await startLevel(page);
    const offer = page.getByTestId('assist-offer');
    const loseAndRetry = async (expectOffer: boolean) => {
      await finishWith(page, 'lose', { hint: 'Apuntá más alto.' });
      const result = page.getByTestId('result-lose');
      await expect(result).toBeVisible();
      expect(t.play.loseMessages).toContain(await result.getByRole('heading').textContent());
      await expect(result.getByText('Apuntá más alto.')).toBeVisible();
      // The offer is never inside the defeat dialog.
      await expect(result.getByRole('button', { name: 'Activar ayuda' })).toHaveCount(0);
      await result.getByRole('button', { name: 'Reintentar' }).click();
      await expect(result).toBeHidden();
      await expect(offer).toHaveCount(expectOffer ? 1 : 0);
    };
    await loseAndRetry(false);
    await loseAndRetry(false);
    await loseAndRetry(true);

    // It says what changes and that the record goes apart; the match runs meanwhile.
    await expect(offer).toContainText(t.assists.extraShot!);
    await expect(offer).toContainText(t.play.assistApart);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeEnabled();

    // Declining changes nothing.
    await offer.getByRole('button', { name: 'No, gracias' }).click();
    await expect(offer).toHaveCount(0);
    await expect(page.getByText('Ayuda activada')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeEnabled();
    expect(await page.evaluate(() => window.__destressTest!.options())).toMatchObject({ assist: false, assists: [] });
    expect((await readSave(page)).levels.siege).toMatchObject({ assists: [], completed: false });

    // Another defeat offers it again; accepting restarts the match with it.
    await loseAndRetry(true);
    await offer.getByRole('button', { name: 'Activar ayuda' }).click();
    await expect(offer).toHaveCount(0);
    await expect(page.getByText('Ayuda activada')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeEnabled();
    await expect(page.locator('[data-testid="stage"] canvas')).toHaveCount(1);
    expect((await readSave(page)).levels.siege).toMatchObject({ consecutiveDefeats: 4, assists: ['extraShot'], completed: false });
    // The game receives its assist as in 1.0.
    expect(await page.evaluate(() => window.__destressTest!.options())).toMatchObject({ assist: true, assists: ['extraShot'] });

    // A win with it is a record apart, on the card and in the statistics.
    await finishWith(page, 'win', { score: 4321, stars: 2 });
    await expect(page.getByTestId('result-win')).toBeVisible();
    expect((await readSave(page)).levels.siege).toMatchObject({ bestScore: 0, assistedBestScore: 4321, completed: true });
    await page.getByRole('button', { name: 'Repetir' }).click();
    await page.getByRole('button', { name: 'Volver al menú' }).click();
    await expect(page.getByTestId('assisted-best-siege')).toHaveText('Récord con ayuda: 4.321');
    await page.getByRole('button', { name: 'Ver estadísticas' }).click();
    await expect(page.getByTestId('stats-assisted-siege')).toHaveText('4.321');
    await expect(page.getByTestId('stats-best-siege')).toHaveText('—');
  });

  test('completing the six playable levels returns home: level 7 is next but «Próximamente»', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('button', { name: 'Comenzar desafío' }).click();
    for (const title of ['Asedio medieval', 'Oficina en crisis', 'Reacción en cadena', 'Presión extrema', 'Limpieza extrema', 'Demolición extrema']) {
      await expect(page.getByRole('heading', { name: title, level: 2 })).toBeVisible();
      await startLevel(page);
      await finishWith(page, 'win');
      await page.getByTestId('result-win').getByRole('button', { name: 'Continuar' }).click();
    }
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByText('6 de 8 niveles completados')).toBeVisible();
    await expect(page.getByTestId('status-demolition')).toHaveText('Completado');
    await expect(page.getByTestId('status-zen')).toHaveText('Próximamente');
    await expect(page.getByTestId('free-mode-entry').getByRole('button', { name: 'Modo libre' })).toBeDisabled();
    // Nothing left to continue with, and the 1.0 congratulations are no longer on the way.
    await expect(page.getByRole('button', { name: 'Continuar jugando' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Ver felicitaciones' })).toHaveCount(0);
    for (const path of ['play/zen', 'free']) {
      await page.goto(`./#/${path}`);
      await expect(page.getByTestId('stage')).toHaveCount(0);
      expect(new URL(page.url()).hash).toBe('#/');
    }
    // …but they stay reachable by their address for whoever completed the three original games.
    await page.goto('./#/congrats');
    await expect(page.getByRole('heading', { name: '¡Felicitaciones! ¡Sos un campeón de DeStress!' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Modo libre' })).toHaveCount(0);
  });

  test('"Continuar jugando" appears with progress and goes to the first unfinished level', async ({ page }) => {
    await page.goto('./#/play/siege');
    await startLevel(page);
    await finishWith(page, 'lose');
    await page.getByTestId('result-lose').getByRole('button', { name: 'Volver al menú' }).click();
    await page.getByRole('button', { name: 'Continuar jugando' }).click();
    await expect(page).toHaveURL(/#\/play\/siege$/);
    await startLevel(page);
    await finishWith(page, 'win');
    await page.getByRole('button', { name: 'Repetir' }).click();
    await page.getByRole('button', { name: 'Volver al menú' }).click();
    await page.getByRole('button', { name: 'Continuar jugando' }).click();
    await expect(page).toHaveURL(/#\/play\/office$/);
  });

  test('Esc and leaving the tab pause; paused time is not active time', async ({ page }) => {
    const PAUSE_MS = 3000;
    const MARGIN_MS = 250;
    await page.goto('./#/play/siege');
    // Total time is an upper bound of the match: measured from before it starts
    // until after its result is shown.
    const startedAt = Date.now();
    await startLevel(page);
    const paused = page.getByRole('dialog', { name: 'En pausa' });
    // Paused time is a lower bound: measured from when the pause dialog is
    // seen until just before resuming, both inside the real pause.
    let pausedMs = 0;
    const holdPause = async (resume: () => Promise<void>) => {
      await expect(paused).toBeVisible();
      const from = Date.now();
      await page.waitForTimeout(PAUSE_MS);
      pausedMs += Date.now() - from;
      await resume();
      await expect(paused).toBeHidden();
    };

    await page.keyboard.press('Escape');
    await holdPause(() => page.keyboard.press('Escape'));

    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await holdPause(async () => {
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      });
      await paused.getByRole('button', { name: 'Reanudar' }).click();
    });

    // Win by playing the game for real: it reports its active clock.
    await playSolution(page, keyboardShot);
    await expect(page.getByTestId('result-win')).toBeVisible();
    const totalMs = Date.now() - startedAt;
    const { activeTimeMs } = (await readSave(page)).levels.siege;
    expect(activeTimeMs).toBeGreaterThan(0);
    expect(activeTimeMs).toBeLessThanOrEqual(totalMs - pausedMs + MARGIN_MS);
  });

  test('entering and leaving a game ten times leaks no engine, listener or timer', async ({ page }) => {
    await page.goto('./');
    const probe = () =>
      page.evaluate(() => ({
        listeners: window.__probe.listeners(),
        timers: window.__probe.timers(),
        engines: window.__destressTest!.engines(),
        canvases: document.querySelectorAll('canvas').length,
      }));
    const cycle = async () => {
      await page.getByRole('button', { name: 'Jugar: Asedio medieval' }).click();
      await startLevel(page);
      expect(await probe()).toMatchObject({ engines: 1, canvases: 1 });
      await page.getByRole('button', { name: 'Volver al menú' }).click();
      await expect(page.getByRole('button', { name: 'Comenzar desafío' })).toBeVisible();
      await expect.poll(async () => (await probe()).engines).toBe(0);
    };

    await cycle();
    const baseline = await probe();
    for (let i = 0; i < 9; i++) await cycle();
    const after = await probe();
    expect(after).toEqual({ ...baseline, engines: 0, canvases: 0 });
  });
});

test.describe('quick pause, statistics and settings', () => {
  test('«Pausa rápida» plays the game the rules pick and leaving it changes nothing', async ({ page }) => {
    await page.goto('./');
    const quick = page.getByTestId('quick-entry');
    // Fresh: none of the relaxing games is built, so the only unlocked one.
    await expect(quick).toContainText('Asedio medieval');
    const before = await readSave(page);
    expect(before).not.toBeNull();

    // Leave from the instructions: straight home, no confirmation.
    await quick.getByRole('button', { name: 'Pausa rápida' }).click();
    await expect(page).toHaveURL(/#\/quick$/);
    await expect(page.getByRole('heading', { name: 'Asedio medieval', level: 2 })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Volver al menú' }).click();
    await expect(page).toHaveURL(/#\/$/);
    expect(await readSave(page)).toEqual(before);

    // Lose, retry and leave mid-match.
    await quick.getByRole('button', { name: 'Pausa rápida' }).click();
    await startLevel(page);
    await expect(page.getByText(t.quick.badge, { exact: true })).toBeVisible();
    expect(await page.evaluate(() => window.__destressTest!.options())).toMatchObject({ mode: 'quick', assists: [] });
    for (let i = 0; i < 3; i++) {
      await finishWith(page, 'lose');
      await page.getByTestId('result-lose').getByRole('button', { name: 'Reintentar' }).click();
    }
    await expect(page.getByTestId('assist-offer')).toHaveCount(0);
    await page.getByRole('button', { name: 'Volver al menú' }).click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await readSave(page)).toEqual(before);

    // Even a win leaves the challenge untouched, and continuing goes home.
    await quick.getByRole('button', { name: 'Pausa rápida' }).click();
    await startLevel(page);
    await finishWith(page, 'win', { score: 5000, stars: 3 });
    await expect(page.getByText('¡Nuevo récord!')).toHaveCount(0);
    await page.getByTestId('result-win').getByRole('button', { name: 'Continuar' }).click();
    await expect(page).toHaveURL(/#\/$/);
    expect(await readSave(page)).toEqual(before);
    await expect(page.getByTestId('status-siege')).toHaveText('Disponible');
  });

  test('with the 1.0 games completed, «Pausa rápida» picks Presión extrema and leaves the progress untouched', async ({ page }) => {
    await seedSave(page, V1_FINISHED);
    const before = await readSave(page);
    await expect(page.getByTestId('quick-entry')).toContainText('Presión extrema');
    await page.getByTestId('quick-entry').getByRole('button', { name: 'Pausa rápida' }).click();
    await expect(page.getByRole('heading', { name: 'Presión extrema', level: 2 })).toBeVisible();
    await startLevel(page);
    expect(await page.evaluate(() => window.__destressTest!.options())).toMatchObject({ mode: 'quick' });
    // A real stroke of the press, then the match ends.
    await page.locator('[data-testid="stage"] canvas').click();
    await finishWith(page, 'win', { score: 5000, stars: 3 });
    await expect(page.getByText('¡Nuevo récord!')).toHaveCount(0);
    await page.getByTestId('result-win').getByRole('button', { name: 'Continuar' }).click();
    await expect(page).toHaveURL(/#\/$/);
    expect(await readSave(page)).toEqual(before);
    await expect(page.getByTestId('status-pressure')).toHaveText('Disponible');
  });

  test('settings and statistics open from the home and from the top bar', async ({ page }) => {
    await page.goto('./');
    const settings = page.getByRole('dialog', { name: 'Ajustes' });
    for (const opener of [page.getByRole('button', { name: 'Configuración' }), page.getByRole('button', { name: 'Ajustes' })]) {
      await opener.click();
      await expect(settings).toBeVisible();
      await settings.getByRole('button', { name: 'Cerrar' }).click();
      await expect(settings).toBeHidden();
    }
    for (const opener of ['Ver estadísticas', 'Estadísticas']) {
      await page.getByRole('button', { name: opener, exact: true }).click();
      await expect(page).toHaveURL(/#\/stats$/);
      await expect(page.getByRole('heading', { name: 'Estadísticas', level: 1 })).toBeVisible();
      await expect(page.getByTestId('stats-siege')).toBeVisible();
      await page.getByRole('button', { name: 'Volver al inicio' }).click();
      await expect(page).toHaveURL(/#\/$/);
    }
  });

  test('statistics show what the save keeps per game', async ({ page }) => {
    await seedSave(page, V1_FINISHED);
    await page.goto('./#/stats');
    await expect(page.locator('li[data-testid^="stats-"]')).toHaveCount(6);
    const siege = page.getByTestId('stats-siege');
    await expect(siege).toContainText('3 de 3 estrellas');
    await expect(page.getByTestId('stats-best-siege')).toHaveText('1.000');
    await expect(page.getByTestId('stats-assisted-siege')).toHaveText('—');
    await expect(page.getByTestId('stats-attempts-siege')).toHaveText('1');
    await expect(siege).toContainText('20 s');
  });
});

test.describe('sound and settings', () => {
  test('no sound before the first interaction; audio settings persist', async ({ page }) => {
    await page.goto('./');
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.__probe.audioContexts)).toBe(0);

    await page.getByRole('button', { name: 'Ajustes' }).click();
    expect(await page.evaluate(() => window.__probe.audioContexts)).toBe(1);
    const dialog = page.getByRole('dialog', { name: 'Ajustes' });
    await dialog.getByLabel('Modo silencioso').check();
    await dialog.getByLabel('Volumen general').fill('30');
    await dialog.getByLabel('Música').fill('50');
    await dialog.getByLabel('Efectos').fill('40');
    await dialog.getByLabel('Ambiente').fill('20');
    await dialog.getByLabel('Movimiento reducido').selectOption('on');
    await dialog.getByLabel('Sacudida de pantalla').uncheck();
    await dialog.getByLabel('Calidad gráfica').selectOption('high');
    await expect(dialog.getByText(t.settings.graphicsQualityHints.high)).toBeVisible();

    await page.reload();
    expect(await page.evaluate(() => window.__probe.audioContexts)).toBe(0);
    await expect(page.getByRole('button', { name: 'Activar sonido' })).toBeVisible();
    await page.getByRole('button', { name: 'Ajustes' }).click();
    await expect(dialog.getByLabel('Modo silencioso')).toBeChecked();
    await expect(dialog.getByLabel('Volumen general')).toHaveValue('30');
    await expect(dialog.getByLabel('Música')).toHaveValue('50');
    await expect(dialog.getByLabel('Efectos')).toHaveValue('40');
    await expect(dialog.getByLabel('Ambiente')).toHaveValue('20');
    await expect(dialog.getByLabel('Movimiento reducido')).toHaveValue('on');
    await expect(dialog.getByLabel('Sacudida de pantalla')).not.toBeChecked();
    await expect(dialog.getByLabel('Calidad gráfica')).toHaveValue('high');
    expect(await page.evaluate(() => document.documentElement.dataset.motion)).toBe('reduced');

    await dialog.getByRole('button', { name: 'Cerrar' }).click();
    await page.getByRole('button', { name: 'Activar sonido' }).click();
    await expect(page.getByRole('button', { name: 'Silenciar sonido' })).toBeVisible();
    const { settings } = await readSave(page);
    expect(settings).toEqual({
      silent: false,
      masterVolume: 0.3,
      musicVolume: 0.5,
      effectsVolume: 0.4,
      ambienceVolume: 0.2,
      graphicsQuality: 'high',
      reducedMotion: true,
      screenShake: false,
    });
    await page.getByRole('button', { name: 'Silenciar sonido' }).click();
    expect((await readSave(page)).settings).toMatchObject({ silent: true, masterVolume: 0.3, effectsVolume: 0.4 });

    // The graphics quality reaches the game in its environment.
    await page.goto('./#/play/siege');
    await startLevel(page);
    expect(await page.evaluate(() => window.__destressTest!.env())).toMatchObject({ graphicsQuality: 'high' });
  });

  test('a migrated 1.0 save keeps its volume and its mute', async ({ page }) => {
    await seedSave(page, { ...V1_FINISHED, settings: { ...V1_FINISHED.settings, muted: true, volume: 0.4 } });
    await expect(page.getByRole('button', { name: 'Activar sonido' })).toBeVisible();
    await page.getByRole('button', { name: 'Ajustes' }).click();
    const dialog = page.getByRole('dialog', { name: 'Ajustes' });
    await expect(dialog.getByLabel('Modo silencioso')).toBeChecked();
    await expect(dialog.getByLabel('Volumen general')).toHaveValue('40');
  });

  test('a game downloads only its recorded sounds; the home downloads none', async ({ page }) => {
    const audio: string[] = [];
    page.on('request', (r) => {
      if (/\.(wav|mp3|m4a)$/.test(r.url())) audio.push(new URL(r.url()).pathname.split('/').pop()!);
    });
    await page.goto('./');
    await page.getByRole('button', { name: 'Ajustes' }).click();
    await page.getByRole('button', { name: 'Cerrar' }).click();
    await page.waitForTimeout(500);
    expect(audio).toEqual([]);

    await page.goto('./#/free/sound-test');
    await page.getByRole('button', { name: '¡A jugar!' }).click();
    await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeEnabled();
    await page.getByTestId('stage').click();
    await expect.poll(() => [...audio].sort()).toEqual([expect.stringMatching(/^tap-[\w-]+\.wav$/), expect.stringMatching(/^wind-[\w-]+\.wav$/)]);
    expect(audio).toHaveLength(2);
  });

  test('a recorded file that is not found leaves the game playable and the console clean', async ({ page, consoleErrors }) => {
    await page.route(/\/tap-[\w-]+\.wav$/, (route) => route.fulfill({ status: 404 }));
    await page.goto('./#/free/sound-test');
    await page.getByRole('button', { name: '¡A jugar!' }).click();
    await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeEnabled();
    await page.getByTestId('stage').click();
    await page.getByRole('button', { name: 'Pausar', exact: true }).click();
    await page.getByRole('dialog', { name: 'En pausa' }).getByRole('button', { name: 'Reanudar' }).click();
    await page.getByTestId('stage').click();
    await finishWith(page, 'win');
    await expect(page.getByTestId('result-win')).toBeVisible();
    // The browser's own network log of the 404 is not an app error: drop only that line.
    const notFound = consoleErrors.findIndex((e) => e.includes('404'));
    expect(notFound).toBeGreaterThanOrEqual(0);
    consoleErrors.splice(notFound, 1);
  });

  test('reduced motion follows the system by default', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./');
    expect(await page.evaluate(() => document.documentElement.dataset.motion)).toBe('reduced');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.motion)).toBe('full');
  });

  test('fullscreen is offered when the browser supports it', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('button', { name: 'Ajustes' }).click();
    const supported = await page.evaluate(() => document.fullscreenEnabled);
    await expect(page.getByRole('button', { name: 'Pantalla completa' })).toHaveCount(supported ? 1 : 0);
  });

  test('resetting progress asks for confirmation', async ({ page }) => {
    await page.goto('./#/play/siege');
    await startLevel(page);
    await finishWith(page, 'win');
    await page.getByRole('button', { name: 'Repetir' }).click();
    await page.getByRole('button', { name: 'Volver al menú' }).click();
    await expect(page.getByTestId('status-siege')).toHaveText('Completado');

    await page.getByRole('button', { name: 'Ajustes' }).click();
    await page.getByRole('button', { name: 'Reiniciar progreso' }).click();
    await page.getByRole('dialog', { name: '¿Reiniciar todo el progreso?' }).getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.getByRole('dialog', { name: 'Ajustes' })).toBeVisible();
    await page.getByRole('button', { name: 'Cerrar' }).click();
    await expect(page.getByTestId('status-siege')).toHaveText('Completado');

    await page.getByRole('button', { name: 'Ajustes' }).click();
    await page.getByRole('button', { name: 'Reiniciar progreso' }).click();
    await page.getByRole('button', { name: 'Sí, reiniciar' }).click();
    await page.getByRole('button', { name: 'Cerrar' }).click();
    await expect(page.getByTestId('status-siege')).toHaveText('Disponible');
    await expect(page.getByRole('button', { name: 'Continuar jugando' })).toHaveCount(0);
  });

  test('corrupt saved data starts cleanly; unavailable storage warns and still plays', async ({ page, context }) => {
    await context.addInitScript(() => {
      if (sessionStorage.getItem('phase') === 'blocked') {
        Object.defineProperty(window, 'localStorage', {
          get() {
            throw new DOMException('denied', 'SecurityError');
          },
        });
      }
    });
    await page.goto('./');
    await page.evaluate(() => localStorage.setItem('destress:save', '{"levels": [oops'));
    await page.reload();
    await expect(page.getByTestId('status-siege')).toHaveText('Disponible');
    await expect(page.getByText(t.app.storageUnavailable)).toHaveCount(0);
    // The unreadable text is kept untouched in the backup key.
    expect(await page.evaluate(() => localStorage.getItem('destress:save:backup'))).toBe('{"levels": [oops');

    await page.evaluate(() => sessionStorage.setItem('phase', 'blocked'));
    await page.reload();
    await expect(page.getByText(t.app.storageUnavailable)).toBeVisible();
    await page.getByRole('button', { name: 'Comenzar desafío' }).click();
    await startLevel(page);
    await finishWith(page, 'win');
    await page.getByTestId('result-win').getByRole('button', { name: 'Continuar' }).click();
    await expect(page).toHaveURL(/#\/play\/office$/);
  });
});

test.describe('accessibility and layout', () => {
  test('menus can be used with the keyboard and focus is visible', async ({ page }) => {
    await page.goto('./');
    const reached = new Set<string>();
    for (let i = 0; i < 15; i++) {
      await page.keyboard.press('Tab');
      const info = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        if (el === document.body) return null;
        return { label: el.getAttribute('aria-label') ?? el.textContent?.trim() ?? '', shadow: getComputedStyle(el).boxShadow };
      });
      if (!info) break;
      reached.add(info.label);
      expect(info.shadow, `focus ring on ${info.label}`).not.toBe('none');
    }
    for (const label of ['Instrucciones', 'Ajustes', 'Comenzar desafío', 'Jugar: Asedio medieval']) {
      expect([...reached]).toContain(label);
    }

    // Start a level from the keyboard only.
    await page.getByRole('button', { name: 'Jugar: Asedio medieval' }).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => page.evaluate(() => document.activeElement?.textContent?.trim())).toBe('¡A jugar!');
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="stage"] canvas')).toBeVisible();
  });

  for (const width of [360, 768, 1440]) {
    test(`no horizontal scroll, no cut text and 44px targets at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const check = async () => {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow).toBeLessThanOrEqual(0);
        const cut = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>('h1, h2, h3, p, li, button, dt, dd')]
            .filter((e) => e.offsetParent && !e.closest('.visually-hidden') && e.scrollWidth > e.clientWidth + 1)
            .map((e) => e.outerHTML.slice(0, 80)),
        );
        expect(cut, 'text cut or overflowing').toEqual([]);
        for (const box of await page.getByRole('button').evaluateAll((els) =>
          // Layout size: ignores the scale of the dialogs' opening animation.
          (els as HTMLElement[]).filter((e) => e.offsetParent).map((e) => ({ width: e.offsetWidth, height: e.offsetHeight })),
        )) {
          expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
        }
      };
      // With progress, so the cards show stars and records too.
      await seedSave(page, V1_FINISHED);
      await expect(page.getByTestId('status-siege')).toHaveText('Completado');
      await check();
      const shot = test.info().outputPath(`home-${width}.png`);
      await page.screenshot({ path: shot, fullPage: true });
      await test.info().attach(`home-${width}`, { path: shot, contentType: 'image/png' });
      await page.getByRole('button', { name: 'Ajustes' }).click();
      await check();
      await page.getByRole('button', { name: 'Cerrar' }).click();
      await page.getByRole('button', { name: 'Comenzar desafío' }).click();
      await check();
      await page.getByRole('button', { name: '¡A jugar!' }).click();
      await expect(page.locator('[data-testid="stage"] canvas')).toBeVisible();
      await check();
    });
  }
});

test.describe('achievements, congratulations and free mode', () => {
  const titles = ['Asedio medieval', 'Oficina en crisis', 'Reacción en cadena'];

  /** Whoever finished 1.0 keeps the congratulations and free mode. */
  async function finishedIn1_0(page: Page) {
    await seedSave(page, V1_FINISHED);
    await page.goto('./#/congrats');
  }

  test('free mode and congratulations stay locked until the challenge is finished', async ({ page }) => {
    await page.goto('./');
    const entry = page.getByTestId('free-mode-entry');
    await expect(entry.getByRole('button', { name: 'Modo libre' })).toBeDisabled();
    await expect(entry.getByText(t.free.locked)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ver felicitaciones' })).toHaveCount(0);
    for (const path of ['free', 'free/siege', 'congrats', 'play/zen']) {
      await page.goto(`./#/${path}`);
      await expect(page.getByText(path === 'play/zen' ? t.app.lockedLevel : t.free.lockedNotice)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Comenzar desafío' })).toBeVisible();
      await expect(page.getByTestId('stage')).toHaveCount(0);
      expect(new URL(page.url()).hash).toBe('#/');
    }
  });

  test('an achievement is announced without a blocking dialog and listed after a reload', async ({ page }) => {
    await page.goto('./#/play/siege');
    await startLevel(page);
    await finishWith(page, 'lose', { stats: { destructionPercent: 97 } });
    const toast = page.getByTestId('result-lose').getByTestId('achievement-toast');
    await expect(toast).toHaveText(/Destructor de castillos/);
    await expect(toast).toHaveAttribute('role', 'status');

    await page.reload();
    await page.goto('./#/');
    await page.getByRole('button', { name: /Ver logros/ }).click();
    await expect(page.getByRole('heading', { name: 'Logros', level: 1 })).toBeVisible();
    await expect(page.getByText('1 de 9 logros')).toBeVisible();
    await expect(page.locator('[data-testid^="achievement-"]')).toHaveCount(9);
    const earned = page.getByTestId('achievement-castleDestroyer');
    await expect(earned).toContainText('Obtenido');
    await expect(earned).toContainText(t.achievements.items.castleDestroyer.condition);
    await expect(page.getByTestId('achievement-champion')).toContainText('Pendiente');
    await page.getByRole('button', { name: 'Volver al inicio' }).click();
    await expect(page.getByRole('button', { name: 'Comenzar desafío' })).toBeVisible();
  });

  test('finished 1.0 save → congratulations → free mode for the 1.0 games → choose a game → home', async ({ page }) => {
    await finishedIn1_0(page);
    // Migrated, with the original 1.0 text kept apart.
    expect(await page.evaluate(() => localStorage.getItem('destress:save:backup'))).toBe(JSON.stringify(V1_FINISHED));
    expect((await readSave(page)).version).toBe(2);

    // Congratulations: text, email, summary, achievements.
    await expect(page).toHaveURL(/#\/congrats$/);
    await expect(page.getByRole('heading', { name: '¡Felicitaciones! ¡Sos un campeón de DeStress!' })).toBeVisible();
    for (const p of [
      'Superaste los tres desafíos de nuestra primera versión.',
      'Destruiste castillos, sobreviviste al caos de la oficina y dominaste las reacciones en cadena.',
      '¿Te quedaste con ganas de más?',
      '¡Ayudanos a hacer realidad DeStress 2.0!',
      'Si querés nuevos desafíos, más minijuegos y nuevas formas de liberar estrés, escribinos a:',
      'Contanos qué nuevos juegos te gustaría encontrar en la próxima versión.',
    ]) {
      await expect(page.getByText(p, { exact: true })).toBeVisible();
    }
    await expect(page.getByRole('link', { name: 'luis.rogero@tallertechnologies.net' })).toBeVisible();
    const want = page.getByRole('link', { name: '¡Quiero DeStress 2.0!' });
    await expect(want).toHaveAttribute('href', /^mailto:luis\.rogero@tallertechnologies\.net\?subject=/);
    await expect(page.getByTestId('total-score')).toHaveText('6.000');
    await expect(page.getByTestId('total-time')).toHaveText('1 min 0 s');
    await expect(page.getByTestId('total-attempts')).toHaveText('3');
    await expect(page.getByTestId('total-stars')).toHaveText('9 de 9');
    for (const title of titles) await expect(page.locator('.congrats-list').getByText(title)).toBeVisible();
    for (const name of ['Maestro de la catapulta', 'Estrés eliminado', 'Campeón de DeStress']) {
      await expect(page.locator('.congrats-list').getByText(name)).toBeVisible();
    }

    // The 2.0 home: 3 of 8, free mode open, level 4 available with its cover, levels 5 and 6 locked.
    await page.getByRole('button', { name: 'Volver al inicio' }).click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '3');
    await expect(page.getByText('3 de 8 niveles completados')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continuar jugando' })).toBeVisible();
    await expect(page.getByTestId('status-pressure')).toHaveText('Disponible');
    await expect(page.getByTestId('card-pressure').locator('.card-art img')).toBeVisible();
    await expect(page.getByTestId('status-cleaning')).toHaveText('Bloqueado');
    await expect(page.getByTestId('status-demolition')).toHaveText('Bloqueado');
    await expect(page.getByTestId('free-mode-entry').getByRole('button', { name: 'Modo libre' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Ver felicitaciones' })).toHaveCount(0);
    for (const id of ['siege', 'office', 'chain']) {
      await expect(page.getByTestId(`card-${id}`).locator('.stars-inline')).toBeVisible();
      await expect(page.getByTestId(`card-${id}`)).toContainText('Récord:');
    }
    await page.goto('./#/congrats');
    await page.getByRole('button', { name: 'Volver a jugar' }).click();
    await expect(page).toHaveURL(/#\/play\/siege$/);
    await page.goto('./#/congrats');

    // Free mode: no limits, its own stats, challenge untouched.
    await page.getByRole('button', { name: 'Modo libre' }).click();
    await expect(page).toHaveURL(/#\/free$/);
    await expect(page.locator('[data-testid^="free-"]')).toHaveCount(3);
    for (const id of ['siege', 'office', 'chain']) await expect(page.getByTestId(`free-${id}`)).toBeVisible();
    const before = await readSave(page);
    await page.getByLabel('Sin límite de tiempo').check();
    await page.getByLabel('Sin límite de lanzamientos o acciones').check();
    await page.getByRole('button', { name: 'Jugar: Oficina en crisis' }).click();
    await expect(page).toHaveURL(/#\/free\/office$/);
    await expect(page.getByText(t.free.badge)).toBeVisible();
    await startLevel(page);
    expect(await page.evaluate(() => window.__destressTest!.options())).toEqual({
      mode: 'free',
      timeLimit: false,
      attemptLimit: false,
      assist: false,
      assists: [],
    });
    await finishWith(page, 'win', { score: 9999, stars: 3, activeTimeMs: 5000, stats: { maxCombo: 50 } });
    await expect(page.getByTestId('result-win')).toBeVisible();
    await expect(page.getByTestId('achievement-toast')).toHaveCount(0);
    await expect(page.getByText('¡Nuevo récord!')).toHaveCount(0);
    await page.getByTestId('result-win').getByRole('button', { name: 'Continuar' }).click();
    await expect(page).toHaveURL(/#\/free$/);
    const card = page.getByTestId('free-office');
    await expect(card).toContainText('1 partida');
    await expect(card).toContainText('Tiempo: 5 s');
    await expect(card).toContainText('Mejor puntuación: 9.999');
    const after = await readSave(page);
    expect(after.levels).toEqual(before.levels);
    expect(after.achievements).toEqual(before.achievements);
    expect(after.challengeTotals).toEqual(before.challengeTotals);
    expect(after.freeModeStats).toEqual({ office: { plays: 1, activeTimeMs: 5000, bestScore: 9999 } });

    await page.getByRole('button', { name: 'Volver al inicio' }).click();
    await expect(page.getByRole('button', { name: 'Comenzar desafío' })).toBeVisible();
    await expect(page.getByTestId('free-mode-entry').getByRole('button', { name: 'Modo libre' })).toBeEnabled();

    // Level 4 is open for whoever finished 1.0, but free mode keeps only the 1.0 games; a locked or «Próximamente» level never opens.
    await expect(page.getByTestId('status-pressure')).toHaveText('Disponible');
    await expect(page.getByTestId('status-zen')).toHaveText('Próximamente');
    for (const path of ['free/pressure', 'play/cleaning', 'free/cleaning', 'play/zen', 'free/zen']) {
      await page.goto(`./#/${path}`);
      await expect(page.getByTestId('stage')).toHaveCount(0);
      expect(new URL(page.url()).hash).toBe('#/');
    }
    await page.getByRole('button', { name: 'Continuar jugando' }).click();
    await expect(page).toHaveURL(/#\/play\/pressure$/);
    await expect(page.getByRole('heading', { name: 'Presión extrema', level: 2 })).toBeVisible();
  });

  for (const [label, clipboardWorks, expected] of [
    ['copies the link and confirms', true, t.congrats.shareCopied],
    ['shows the link when copying fails', false, t.congrats.shareManual],
  ] as const) {
    test(`without native share, «Compartir DeStress» ${label}`, async ({ page }) => {
      await page.addInitScript((works) => {
        Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: undefined });
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText: () => (works ? Promise.resolve() : Promise.reject(new Error('denied'))) },
        });
      }, clipboardWorks);
      await finishedIn1_0(page);
      await page.getByRole('button', { name: 'Compartir DeStress' }).click();
      await expect(page.getByText(expected)).toBeVisible();
      await expect(page.getByLabel(t.congrats.shareLinkLabel)).toHaveCount(clipboardWorks ? 0 : 1);
    });
  }

  test('with native share, «Compartir DeStress» opens it', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'share', {
        configurable: true,
        value: (data: ShareData) => {
          (window as unknown as { shared: ShareData }).shared = data;
          return Promise.resolve();
        },
      });
    });
    await finishedIn1_0(page);
    await page.getByRole('button', { name: 'Compartir DeStress' }).click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { shared?: ShareData }).shared?.title))
      .toBe('DeStress');
  });
});
