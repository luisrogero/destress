import { describe, expect, it } from 'vitest';
import type { GraphicsQuality } from '../contract';
import { CLEANING_CONFIG as C } from './config';
import { CleaningSim, dirtMask, initialDirt, type Aim } from './sim';

const STEP = 1000 / 60;
const { width: W, height: H } = C.world;

/** Sprays `aim` for `ms` of simulated time. */
function spray(sim: CleaningSim, aim: Aim | null, ms: number) {
  for (let t = 0; t < ms; t += STEP) sim.step(STEP, aim);
}

/** Sweeps the whole stage row by row, like a player would; stops as soon as the match ends. */
function sweep(sim: CleaningSim, speed = 600, rowGap: number = C.jet.radius) {
  for (let y = rowGap / 2; y < H && !sim.outcome(); y += rowGap) {
    for (let x = 0; x <= W && !sim.outcome(); x += (speed * STEP) / 1000) sim.step(STEP, { x, y });
  }
}

describe('Limpieza extrema: dirt grid', () => {
  it('starts with every cell dirty, the same every match', () => {
    const cells = initialDirt();
    expect(cells).toHaveLength(C.grid.cols * C.grid.rows);
    expect(Math.min(...cells)).toBeGreaterThan(0);
    expect(initialDirt()).toEqual(cells);
    expect(new CleaningSim(true).percent).toBe(0);
  });

  it('the jet cleans only while firing and only around the aim', () => {
    const sim = new CleaningSim(true);
    spray(sim, null, 2000);
    expect(sim.percent).toBe(0);
    spray(sim, { x: 100, y: 100 }, 1000);
    const cell = (x: number, y: number) => sim.cells[Math.floor(y / 10) * C.grid.cols + Math.floor(x / 10)];
    expect(cell(100, 100)).toBe(0);
    expect(cell(400, 400)).toBe(initialDirt()[Math.floor(400 / 10) * C.grid.cols + 40]);
    expect(sim.percent).toBeGreaterThan(0);
  });

  it('spraying the same zone twice does not count twice', () => {
    const sim = new CleaningSim(true);
    spray(sim, { x: 300, y: 200 }, 30_000);
    const once = sim.percent;
    spray(sim, { x: 300, y: 200 }, 30_000);
    expect(sim.percent).toBe(once);
    spray(sim, { x: 300, y: 200 }, 0);
    expect(sim.score()).toBe(new CleaningSim(true).score() + Math.round(once * C.score.perPercent));
  });

  it('never goes over 100 %', () => {
    const sim = new CleaningSim(false);
    for (let pass = 0; pass < 6; pass++) sweep(sim, 300, C.jet.radius / 2);
    expect(sim.percent).toBe(100);
    sweep(sim);
    expect(sim.percent).toBe(100);
    expect(sim.cells.every((d) => d === 0)).toBe(true);
  });
});

describe('Limpieza extrema: end of the match', () => {
  it('with the time limit, reaching the goal wins at once with stars by speed', () => {
    const sim = new CleaningSim(true);
    for (let pass = 0; pass < 10 && !sim.outcome(); pass++) sweep(sim);
    expect(sim.outcome()).toBe('win');
    expect(sim.percent).toBeGreaterThanOrEqual(C.rules.goalPercent);
    expect(sim.elapsedMs).toBeLessThan(C.rules.durationMs);
    expect(sim.stars()).toBe(sim.elapsedMs <= C.stars.threeStarsMs ? 3 : 2);
    expect(sim.score()).toBeGreaterThan(Math.round(sim.percent * C.score.perPercent));
  });

  it('when the time runs out it is still a victory, with one or two stars', () => {
    const idle = new CleaningSim(true);
    spray(idle, null, C.rules.durationMs - 1000);
    expect(idle.outcome()).toBeNull();
    spray(idle, null, 1000);
    expect(idle.outcome()).toBe('win');
    expect(idle.stars()).toBe(1);
    expect(idle.score()).toBe(0);

    const half = new CleaningSim(true);
    sweep(half, 200, C.jet.radius / 2);
    spray(half, null, C.rules.durationMs);
    expect(half.outcome()).toBe('win');
    expect(half.stars()).toBe(half.percent >= C.stars.twoStarsPercent ? 2 : 1);
  });

  it('without the time limit it ends only once everything is clean', () => {
    const sim = new CleaningSim(false);
    spray(sim, null, C.rules.durationMs * 2);
    expect(sim.outcome()).toBeNull();
    for (let pass = 0; pass < 10 && sim.percent < C.rules.goalPercent; pass++) sweep(sim);
    expect(sim.percent).toBeGreaterThanOrEqual(C.rules.goalPercent);
    expect(sim.outcome()).toBeNull();
    for (let pass = 0; pass < 10 && !sim.outcome(); pass++) sweep(sim, 300, C.jet.radius / 2);
    expect(sim.percent).toBe(100);
    expect(sim.outcome()).toBe('win');
  });

  it('the same input gives the same percent, score and stars at every graphics quality', () => {
    const play = (quality: GraphicsQuality) => {
      const sim = new CleaningSim(true);
      const mask = new Uint8ClampedArray(sim.cells.length * 4);
      for (let i = 0; i < 6000 && !sim.outcome(); i++) {
        const t = i * STEP;
        sim.step(STEP, i % 400 < 330 ? { x: W / 2 + Math.sin(t / 900) * 460, y: H / 2 + Math.sin(t / 290) * 260 } : null);
        // The drawing path runs every frame, as in the game.
        dirtMask(sim.cells, quality, mask);
      }
      return { percent: sim.percent, score: sim.score(), stars: sim.stars(), stats: sim.stats(), outcome: sim.outcome() };
    };
    const low = play('low');
    expect(low.percent).toBeGreaterThan(30);
    expect(play('medium')).toEqual(low);
    expect(play('high')).toEqual(low);
  });

  it('the mask is opaque where there is dirt and clear where it is clean, at every quality', () => {
    const sim = new CleaningSim(true);
    spray(sim, { x: 5, y: 5 }, 1000);
    for (const q of ['low', 'medium', 'high'] as const) {
      const mask = dirtMask(sim.cells, q);
      expect(mask[3]).toBe(0);
      expect(mask[(C.grid.cols * C.grid.rows - 1) * 4 + 3]).toBeGreaterThan(100);
    }
  });
});
