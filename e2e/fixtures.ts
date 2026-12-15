import { test as base, expect, type Page } from '@playwright/test';

declare global {
  interface Window {
    __probe: { listeners(): number; timers(): number; audioContexts: number };
  }
}

/**
 * Runs before any app code: counts window/document listeners, pending timers
 * and AudioContext instances, so tests can detect leaks and early sound.
 */
function installProbe() {
  const listeners = new Set<string>();
  const ids = new WeakMap<object, number>();
  let nextId = 0;
  const key = (target: EventTarget, type: string, fn: unknown, options: unknown) => {
    if (typeof fn !== 'function' && (typeof fn !== 'object' || fn === null)) return null;
    if (!ids.has(fn)) ids.set(fn, nextId++);
    const capture = typeof options === 'boolean' ? options : Boolean((options as { capture?: boolean } | undefined)?.capture);
    return `${target === window ? 'w' : 'd'}:${type}:${ids.get(fn)}:${capture}`;
  };
  const add = EventTarget.prototype.addEventListener;
  const remove = EventTarget.prototype.removeEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, options) {
    if (this === window || this === document) {
      const k = key(this, type, fn, options);
      if (k) listeners.add(k);
    }
    return add.call(this, type, fn, options);
  };
  EventTarget.prototype.removeEventListener = function (type, fn, options) {
    if (this === window || this === document) {
      const k = key(this, type, fn, options);
      if (k) listeners.delete(k);
    }
    return remove.call(this, type, fn, options);
  };

  const timers = new Set<number>();
  const { setTimeout: st, clearTimeout: ct, setInterval: si, clearInterval: ci } = window;
  window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: unknown[]) => {
    const id: number = st(
      (...a: unknown[]) => {
        timers.delete(id);
        if (typeof fn === 'function') fn(...a);
      },
      ms,
      ...args,
    );
    timers.add(id);
    return id;
  }) as typeof window.setTimeout;
  window.clearTimeout = ((id?: number) => {
    if (id !== undefined) timers.delete(id);
    ct(id);
  }) as typeof window.clearTimeout;
  window.setInterval = ((fn: TimerHandler, ms?: number, ...args: unknown[]) => {
    const id = si(fn, ms, ...args);
    timers.add(id);
    return id;
  }) as typeof window.setInterval;
  window.clearInterval = ((id?: number) => {
    if (id !== undefined) timers.delete(id);
    ci(id);
  }) as typeof window.clearInterval;

  const probe = { listeners: () => listeners.size, timers: () => timers.size, audioContexts: 0 };
  const Original = window.AudioContext;
  window.AudioContext = class extends Original {
    constructor(options?: AudioContextOptions) {
      super(options);
      probe.audioContexts++;
    }
  };
  window.__probe = probe;
}

export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text());
      });
      page.on('pageerror', (err) => errors.push(err.message));
      await page.addInitScript(installProbe);
      // THROTTLE=4 slows the page's CPU 4× (Chromium only), to check games on a slow device.
      if (process.env.THROTTLE) {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.THROTTLE) });
      }
      await use(errors);
      expect(errors, 'unexpected console errors').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

export async function startLevel(page: Page) {
  await expect(page.getByRole('dialog', { name: 'Antes de arrancar' })).toBeVisible();
  await page.getByRole('button', { name: '¡A jugar!' }).click();
  await expect(page.locator('[data-testid="stage"] canvas')).toBeVisible();
  // The pause button turns on once the match is actually running.
  await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeEnabled();
}

export async function finishWith(page: Page, outcome: 'win' | 'lose', overrides: Record<string, unknown> = {}) {
  await page.waitForFunction(() => window.__destressTest !== undefined);
  const ok = await page.evaluate(([o, extra]) => window.__destressTest!.finish(o, extra), [outcome, overrides] as const);
  expect(ok).toBe(true);
}

export const readSave = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('destress:save') ?? 'null'));

/** A real 1.0 save with the three levels completed: free mode and the congratulations stay open after migrating. */
export const V1_FINISHED = {
  version: 1,
  levels: {
    siege: { completed: true, bestScore: 1000, bestStars: 3, attempts: 1, activeTimeMs: 20000, consecutiveDefeats: 0, assist: false },
    office: { completed: true, bestScore: 2000, bestStars: 3, attempts: 1, activeTimeMs: 20000, consecutiveDefeats: 0, assist: false },
    chain: { completed: true, bestScore: 3000, bestStars: 3, attempts: 1, activeTimeMs: 20000, consecutiveDefeats: 0, assist: false },
  },
  settings: { muted: false, volume: 0.7, music: false, reducedMotion: null, screenShake: true },
  achievements: { catapultMaster: { unlockedAt: 1 }, stressEliminated: { unlockedAt: 2 }, champion: { unlockedAt: 3 } },
  freeModeStats: {},
  challengeTotals: {},
};

/** Stores `data` as the saved text and reloads, as if the app had been closed with it. */
export async function seedSave(page: Page, data: unknown) {
  await page.goto('./');
  await page.evaluate((text) => localStorage.setItem('destress:save', text), JSON.stringify(data));
  await page.reload();
}
