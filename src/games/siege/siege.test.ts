import { describe, expect, it, vi } from 'vitest';

// Phaser probes a 2D canvas when loaded; jsdom has none. The simulation only
// uses Phaser's bundled Matter, never its renderer.
vi.hoisted(() => {
  const ctx = new Proxy({}, { get: (_t, k) => (k === 'getImageData' ? () => ({ data: [0, 0, 0, 0] }) : () => {}), set: () => true });
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
});

import { CASTLE_1, type CastleDef, type Shot } from './castle';
import { PROJECTILES, SIEGE } from './config';
import {
  correctionTip,
  defeatHint,
  destructionPercent,
  shotLimit,
  shotMessage,
  starsFor,
  turnOutcome,
  type PieceState,
} from './rules';
import { SiegeSim } from './sim';
import { TEXTS } from './texts';

const piece = (over: Partial<PieceState> = {}): PieceState => ({
  structural: true,
  broken: false,
  outOfStage: false,
  maxDisplacement: 0,
  ...over,
});

/** Positions and states of every piece: two equal fingerprints mean the same outcome. */
const fingerprint = (sim: SiegeSim) =>
  JSON.stringify(
    sim.pieces.map((p) => [p.state.broken, p.state.outOfStage, p.body.position.x.toFixed(3), p.body.position.y.toFixed(3)]),
  );

const play = (shots: readonly Shot[], castle: CastleDef = CASTLE_1) => {
  const sim = new SiegeSim(castle);
  for (const shot of shots) {
    sim.launch(shot);
    sim.runUntilSettled();
  }
  return sim;
};

describe('destruction percent (pure)', () => {
  it('counts broken, displaced and out-of-stage structural pieces', () => {
    const pieces = [
      piece({ broken: true }),
      piece({ outOfStage: true }),
      piece({ maxDisplacement: SIEGE.rules.displacedPx + 1 }),
      piece({ maxDisplacement: SIEGE.rules.displacedPx - 1 }),
    ];
    expect(destructionPercent(pieces)).toBe(75);
  });

  it('counts each piece once and ignores props', () => {
    const pieces = [
      piece({ broken: true, outOfStage: true, maxDisplacement: 500 }),
      piece(),
      piece({ structural: false, broken: true }),
      piece({ structural: false, outOfStage: true }),
    ];
    expect(destructionPercent(pieces)).toBe(50);
    expect(destructionPercent([])).toBe(0);
  });

  it('the intact castle starts at 0 % with every piece in place', () => {
    const sim = new SiegeSim(CASTLE_1);
    expect(sim.percent).toBe(0);
    expect(sim.pieces.every((p) => p.state.maxDisplacement === 0)).toBe(true);
  });
});

describe('rules', () => {
  it('stars follow the configured thresholds and a win always earns one', () => {
    expect(starsFor(true, SIEGE.rules.threeStarsMaxShots)).toBe(3);
    expect(starsFor(true, SIEGE.rules.twoStarsMaxShots)).toBe(2);
    expect(starsFor(true, SIEGE.rules.shots)).toBe(1);
    expect(starsFor(true, SIEGE.rules.shots + SIEGE.rules.assistExtraShots)).toBe(1);
    expect(starsFor(false, 1)).toBe(0);
  });

  it('wins at the target, loses only when shots run out, never without limit', () => {
    const limit = shotLimit({ attemptLimit: true, assist: false });
    expect(limit).toBe(6);
    expect(shotLimit({ attemptLimit: true, assist: true })).toBe(7);
    expect(turnOutcome(75, 6, limit)).toBe('win');
    expect(turnOutcome(74.9, 5, limit)).toBe('continue');
    expect(turnOutcome(74.9, 6, limit)).toBe('lose');
    const free = shotLimit({ attemptLimit: false, assist: false });
    expect(turnOutcome(10, 500, free)).toBe('continue');
  });

  it('every shot message is one of the six from the brief', () => {
    const brief = [
      '¡Eso tuvo que dolerle al arquitecto!',
      '¡Destrucción espectacular!',
      '¡Ese castillo tenía problemas estructurales!',
      '¡El caballero solicitó vacaciones!',
      '¡Impacto perfecto!',
      '¡La gravedad hizo el resto!',
    ];
    const seen = new Set<string>();
    for (const gain of [0, 3, 9.9, 10, 18, 25, 39, 40, 100])
      for (const projectile of PROJECTILES)
        for (const reach of ['short', 'long', 'hit'] as const)
          for (const collapse of [0, 0.3, 0.5, 0.8, 1]) {
            const message = shotMessage(gain, projectile, reach, collapse);
            expect(brief).toContain(message);
            seen.add(message);
          }
    expect(seen.size).toBe(6);
  });

  it('tips say what to correct and the assist hint names a concrete shot', () => {
    expect(correctionTip(0, 'short')).toBe(TEXTS.tips.short);
    expect(correctionTip(0, 'long')).toBe(TEXTS.tips.long);
    expect(correctionTip(30, 'hit')).toBeNull();
    const hint = defeatHint(true, 'short', CASTLE_1.solution);
    expect(hint).toContain(`${CASTLE_1.solution[0]!.angleDeg}°`);
    expect(defeatHint(false, 'long', CASTLE_1.solution)).toBe(TEXTS.hints.long);
  });
});

describe('simulation', () => {
  it('the same shot on the intact castle gives the same result', () => {
    const shot: Shot = { projectile: 'stone', angleDeg: 40, power: 0.85 };
    const a = play([shot]);
    const b = play([shot]);
    expect(fingerprint(b)).toBe(fingerprint(a));
    expect(b.percent).toBe(a.percent);
    expect(a.percent).toBeGreaterThan(0);
  });

  it('each projectile produces a different result with the same shot', () => {
    const results = PROJECTILES.map((projectile) => fingerprint(play([{ projectile, angleDeg: 30, power: 0.9 }])));
    expect(new Set(results).size).toBe(PROJECTILES.length);
    const p = SIEGE.projectiles;
    expect(p.iron.density).toBeGreaterThan(p.stone.density);
    expect(p.iron.restitution).toBeLessThan(p.stone.restitution);
    expect(p.knight.restitution).toBeGreaterThan(p.stone.restitution);
  });

  it('the barrel blast pushes several pieces at once', () => {
    const sim = new SiegeSim(CASTLE_1);
    sim.launch({ projectile: 'barrel', angleDeg: 50, power: 0.8 });
    const before = sim.pieces.map((p) => ({ ...p.body.position }));
    let exploded = false;
    while (!exploded && !sim.settled) {
      sim.step();
      exploded = sim.events.some((e) => e.type === 'explosion');
    }
    expect(exploded).toBe(true);
    const pushed = sim.pieces.filter((p) => !p.state.broken && p.body.speed > 1).length;
    expect(pushed).toBeGreaterThanOrEqual(3);
    sim.runUntilSettled();
    const moved = sim.pieces.filter((p, i) => Math.hypot(p.body.position.x - before[i]!.x, p.body.position.y - before[i]!.y) > 10);
    expect(moved.length).toBeGreaterThanOrEqual(3);
  });

  it('the documented sequence wins within six shots', () => {
    expect(CASTLE_1.solution.length).toBeLessThanOrEqual(SIEGE.rules.shots);
    const sim = play(CASTLE_1.solution);
    const outcome = turnOutcome(sim.percent, CASTLE_1.solution.length, shotLimit({ attemptLimit: true, assist: false }));
    expect(outcome).toBe('win');
  });

  it('a full-power shot hits a wall instead of passing through it', () => {
    const wall = { kind: 'wall', material: 'iron', x: 600, y: 440, w: 30, h: 400 } as const;
    const sim = new SiegeSim({ id: 'test-wall', pieces: [wall], solution: [] });
    const projectile = sim.launch({ projectile: 'iron', angleDeg: SIEGE.physics.minAngleDeg, power: 1 });
    let maxX = 0;
    for (let i = 0; i < 240; i++) {
      sim.step();
      maxX = Math.max(maxX, projectile.body.position.x);
    }
    expect(sim.reach).toBe('hit');
    expect(maxX).toBeLessThan(sim.pieces[0]!.body.position.x);
  });

  it('never exceeds the body cap and drops bodies that leave the stage', () => {
    const sim = new SiegeSim(CASTLE_1);
    const bounds = (b: { position: { x: number; y: number } }) =>
      b.position.x >= -150 && b.position.x <= SIEGE.world.width + 150 && b.position.y <= SIEGE.world.height + 100;
    for (let i = 0; i < 40; i++) {
      sim.launch({ projectile: PROJECTILES[i % 4]!, angleDeg: 20 + (i % 5) * 8, power: 0.75 + (i % 4) * 0.08 });
      do {
        sim.step();
        expect(sim.bodyCount).toBeLessThanOrEqual(SIEGE.physics.maxBodies);
      } while (!sim.settled);
      expect(sim.projectiles.every((p) => bounds(p.body))).toBe(true);
      expect(sim.pieces.filter((p) => !p.state.broken && !p.state.outOfStage).every((p) => bounds(p.body))).toBe(true);
    }
  }, 60_000);

  it('rebuilding the castle takes well under a second', () => {
    const from = performance.now();
    new SiegeSim(CASTLE_1);
    expect(performance.now() - from).toBeLessThan(1000);
  });
});
