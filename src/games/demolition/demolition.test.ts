import { describe, expect, it, vi } from 'vitest';

// Phaser probes a 2D canvas when loaded; jsdom has none. The match only uses Phaser's bundled Matter.
vi.hoisted(() => {
  const ctx = new Proxy({}, { get: (_t, k) => (k === 'getImageData' ? () => ({ data: [0, 0, 0, 0] }) : () => {}), set: () => true });
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
});

import { CONFIG } from '../../config';
import { KIT_MATERIALS } from '../../engine/kit/materials';
import { particleCount } from '../../engine/kit/stage';
import { acceptAssist, applyResult, assistedRecords, assistToOffer, getLevel } from '../../progress/progression';
import { createInitialSave } from '../../progress/save';
import type { GraphicsQuality } from '../contract';
import { registry } from '../registry';
import { DEMOLITION } from './config';
import { DemolitionMatch, scoreFor, starsFor } from './match';

const D = DEMOLITION;
const challenge = (extraTime = false) => new DemolitionMatch({ timeLimit: true, extraTime });

/** A player sweeping the bucket up and down the building while driving up to it; `onStep` returning true stops. */
function sweep(m: DemolitionMatch, steps: number, onStep?: () => boolean | void) {
  for (let s = 0; s < steps && !m.ended; s++) {
    m.aim(Math.floor(s / 40) % 2 ? 1150 : 650, 300 + ((s * 7) % 340));
    m.step(m.machineX < 700 ? 1 : 0);
    if (onStep?.()) return;
  }
}

/** Plays until the time limit. */
function idle(m: DemolitionMatch) {
  while (!m.ended) m.step(0);
}

describe('Demolición extrema', () => {
  it('the building stands on its own until the arm touches it', { timeout: 60_000 }, () => {
    const m = challenge();
    for (let i = 0; i < 900; i++) m.step(0);
    expect(m.percent).toBe(0);
    expect(D.building.length).toBeGreaterThan(40);
    expect(new Set(D.building.map((p) => p.material))).toEqual(new Set(['stone', 'wood', 'glass', 'metal', 'plastic']));
  });

  it('demolishing the target and finishing early wins with stars by percent and time left', () => {
    const m = challenge();
    sweep(m, 60 * 60, () => {
      if (m.canFinishEarly) m.finishEarly();
    });
    expect(m.ended).toBe(true);
    const r = m.result(m.elapsedMs);
    expect(r.outcome).toBe('win');
    expect(r.stats.destructionPercent).toBeGreaterThanOrEqual(D.targetPercent);
    expect(r.stars).toBe(starsFor(true, m.percent, m.remainingMs!));
    expect(r.stars).toBeGreaterThanOrEqual(1);
    expect(r.score).toBe(scoreFor(true, m.percent, m.remainingMs!));
    expect(r.hint).toBeUndefined();
  });

  it('stars and score follow the percent and the time left', () => {
    expect(starsFor(false, 99, 200_000)).toBe(0);
    expect(starsFor(true, D.targetPercent, 200_000)).toBe(1);
    expect(starsFor(true, D.stars.twoPercent, 0)).toBe(2);
    expect(starsFor(true, D.stars.threePercent, D.stars.threeTimeLeftMs - 1)).toBe(2);
    expect(starsFor(true, D.stars.threePercent, D.stars.threeTimeLeftMs)).toBe(3);
    expect(scoreFor(true, 70, 30_500)).toBe(70 * D.score.perPercent + 30 * D.score.perSecondLeft);
    expect(scoreFor(false, 70, 30_500)).toBe(70 * D.score.perPercent);
  });

  it('not demolishing enough loses when time runs out, with a hint', () => {
    const m = challenge();
    // Stepped for real: the last stretch of the match, after skipping the wait.
    m.skippedMs = D.durationMs - 3000;
    idle(m);
    const r = m.result(m.elapsedMs);
    expect(m.elapsedMs).toBeCloseTo(D.durationMs, -2);
    expect(r).toMatchObject({ outcome: 'lose', stars: 0 });
    expect(r.hint).toMatch(/Acercá la máquina/);
    expect(m.canFinishEarly).toBe(false);
  }, 60_000);

  it('without a time limit the match goes on until the building is gone', () => {
    const m = new DemolitionMatch({ timeLimit: false, extraTime: false });
    expect(m.remainingMs).toBeNull();
    m.skippedMs = D.durationMs + 10_000;
    for (let i = 0; i < 60; i++) m.step(0);
    expect(m.ended).toBe(false);
    expect(m.canFinishEarly).toBe(false);
    sweep(m, 60 * 120);
    expect(m.ended).toBe(true);
    expect(m.result(0)).toMatchObject({ outcome: 'win', stats: { destructionPercent: 100 } });
  }, 60_000);

  it('the excavator never tips over nor gets stuck driving into piled debris for a whole match', () => {
    const m = challenge();
    // Knocks half the building down, so there is a pile and the match is still on.
    sweep(m, 60 * 60, () => m.percent >= 50);
    const debris = m.sim.bodies.filter((p) => !p.body.isStatic && p.body.position.x < D.machine.maxX + 200).length;
    expect(debris).toBeGreaterThan(10);
    let expected = m.machineX;
    let s = 0;
    while (!m.ended) {
      // Rams the pile forward and backs up, over and over, with the bucket pushing into it.
      const move = Math.floor(s / 150) % 2 ? -1 : 1;
      m.aim(m.machineX + 300, D.world.groundY - 30);
      m.step(move);
      expected = Math.min(D.machine.maxX, Math.max(D.machine.minX, expected + move * D.machine.speed));
      expect(m.machineX).toBeCloseTo(expected, 6);
      expect(m.chassis.angle).toBe(0);
      expect(m.chassis.position.y).toBe(D.world.groundY - D.machine.height / 2);
      s++;
    }
    // It ends by demolishing everything or by time: either way, after a long fight with the pile.
    expect(s).toBeGreaterThan(300);
  }, 60_000);

  it('the same input gives the same percent, score and stars in every graphics quality', () => {
    const run = (quality: GraphicsQuality) => {
      const m = challenge();
      let particles = 0;
      sweep(m, 60 * 25, () => {
        // What the views draw at this quality: it must not feed back into the match.
        for (const e of m.sim.drainEvents()) particles += particleCount(KIT_MATERIALS[e.material].particles[e.type], e.strength, quality);
      });
      const r = m.result(0);
      return { percent: m.percent, score: r.score, stars: r.stars, particles };
    };
    const [low, medium, high] = (['low', 'medium', 'high'] as const).map(run);
    expect(low!.percent).toBeGreaterThan(0);
    expect({ ...medium, particles: 0 }).toEqual({ ...low, particles: 0 });
    expect({ ...high, particles: 0 }).toEqual({ ...low, particles: 0 });
    expect(low!.particles).toBeLessThan(high!.particles);
  }, 60_000);

  it(`offers extra time after ${CONFIG.progression.defeatsBeforeAssistOffer} defeats: more time, records kept apart`, () => {
    const game = registry.get('demolition')!;
    const lost = challenge();
    lost.skippedMs = D.durationMs;
    lost.step(0);
    const defeat = lost.result(lost.elapsedMs);
    let save = createInitialSave();
    for (let i = 0; i < CONFIG.progression.defeatsBeforeAssistOffer; i++) {
      expect(assistToOffer(game, save)).toBeUndefined();
      save = applyResult(save, { gameId: 'demolition', mode: 'challenge', result: defeat });
    }
    expect(assistToOffer(game, save)).toEqual({ id: 'extraTime', changesConditions: true });
    save = acceptAssist(save, 'demolition', 'extraTime');
    const m = challenge(getLevel(save, 'demolition').assists.includes('extraTime'));
    expect(m.limitMs).toBe(D.durationMs + D.assistExtraMs);
    sweep(m, 60 * 60, () => {
      if (m.canFinishEarly) m.finishEarly();
    });
    const won = m.result(m.elapsedMs);
    expect(won.outcome).toBe('win');
    save = applyResult(save, { gameId: 'demolition', mode: 'challenge', result: won, assisted: assistedRecords(game, save) });
    expect(getLevel(save, 'demolition')).toMatchObject({ completed: true, bestScore: 0, assistedBestScore: won.score, assistedBestStars: won.stars });
  }, 60_000);
});
