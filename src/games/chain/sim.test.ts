import { beforeAll, describe, expect, it } from 'vitest';
import { CONFIG } from '../../config';
import type { Scenario } from './scenario';

// jsdom has no 2D canvas and Phaser probes one on import: stub it, then load
// the modules that import Phaser.
const canvas = new Proxy({}, {
  get: (_t, k) => (k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : () => {}),
  set: () => true,
});
HTMLCanvasElement.prototype.getContext = (() => canvas) as unknown as typeof HTMLCanvasElement.prototype.getContext;

let sim: typeof import('./sim');
let WORKSHOP: Scenario;
let C: typeof import('./config').CHAIN_CONFIG;

beforeAll(async () => {
  sim = await import('./sim');
  WORKSHOP = (await import('./scenario')).WORKSHOP;
  C = (await import('./config')).CHAIN_CONFIG;
});

/** Plays a sequence, letting the scene settle after each action. */
function play(seq: readonly string[], attemptLimit = true, scenario = WORKSHOP) {
  const s = new sim.ChainSim(scenario, attemptLimit);
  for (const id of seq) {
    expect(s.activate(id)).toBe(true);
    s.settle();
  }
  return s;
}

describe('scenario', () => {
  it('uses at least 6 element types and 4 activables of distinct elements, with every kind of action', () => {
    expect(new Set(WORKSHOP.elements.map((e) => e.type)).size).toBeGreaterThanOrEqual(6);
    expect(new Set(WORKSHOP.activables.map((a) => a.element)).size).toBeGreaterThanOrEqual(4);
    expect(new Set(WORKSHOP.activables.map((a) => a.action))).toEqual(new Set(['release', 'push', 'remove']));
  });

  it('stays still until the first action', () => {
    const s = new sim.ChainSim(WORKSHOP);
    for (let i = 0; i < 300; i++) s.step();
    for (const el of s.elements) {
      expect(el.body.position).toEqual({ x: el.start.x, y: el.start.y });
      expect(el.body.angle).toBe(el.start.angle);
    }
    expect(s.targetsHit).toBe(0);
    expect(s.outcome()).toBeNull();
  });

  it('documents a 3-star solution', () => {
    const s = play(WORKSHOP.solutions.threeStars);
    expect(s.outcome()).toBe('win');
    expect(s.targetsPercent).toBe(100);
    expect(s.actionsUsed).toBeLessThanOrEqual(2);
    expect(sim.starsFor(s.targetsPercent, s.actionsUsed)).toBe(3);
  });

  it('documents a winning solution of at most 3 actions', () => {
    const s = play(WORKSHOP.solutions.win);
    expect(WORKSHOP.solutions.win.length).toBeLessThanOrEqual(C.rules.maxActions);
    expect(s.outcome()).toBe('win');
    expect(s.targetsPercent).toBeGreaterThanOrEqual(C.rules.winPercent);
  });

  it('loses with a 3-action sequence that stays under the win percent', () => {
    const s = play(WORKSHOP.solutions.lose);
    expect(WORKSHOP.solutions.lose).toHaveLength(3);
    expect(s.targetsPercent).toBeLessThan(C.rules.winPercent);
    expect(s.outcome()).toBe('lose');
  });

  it('is deterministic: the same actions give exactly the same world', () => {
    const snapshot = (s: InstanceType<typeof sim.ChainSim>) =>
      s.elements.map((el) => [el.body.position.x, el.body.position.y, el.body.angle, el.counted, el.removed]);
    const a = play(WORKSHOP.solutions.win);
    const b = play(WORKSHOP.solutions.win);
    expect(snapshot(a)).toEqual(snapshot(b));
    expect(a.stats()).toEqual(b.stats());
    expect(a.score()).toBe(b.score());
  });
});

describe('rules', () => {
  it('awards stars: 1 for a win, 2 with ≤2 actions, 3 for 100% with ≤2 actions', () => {
    expect(sim.starsFor(80, 3)).toBe(1);
    expect(sim.starsFor(100, 3)).toBe(1);
    expect(sim.starsFor(89, 2)).toBe(2);
    expect(sim.starsFor(80, 1)).toBe(2);
    expect(sim.starsFor(100, 2)).toBe(3);
    expect(sim.starsFor(100, 1)).toBe(3);
  });

  it('never ends while the reaction runs, and every reaction ends within the max wait', () => {
    const s = new sim.ChainSim(WORKSHOP);
    s.activate('pendulum');
    let steps = 0;
    while (s.running) {
      expect(s.outcome()).toBeNull();
      s.step();
      steps++;
    }
    expect(steps * CONFIG.physics.fixedStepMs).toBeLessThanOrEqual(C.reaction.maxWaitMs + CONFIG.physics.fixedStepMs);
  });

  it('counts each target once and refuses used activables or a 4th action', () => {
    const hits: string[] = [];
    const s = new sim.ChainSim(WORKSHOP, true, { onTarget: (el) => hits.push(el.def.id) });
    for (const id of WORKSHOP.solutions.lose) {
      s.activate(id);
      s.settle();
    }
    expect(new Set(hits).size).toBe(hits.length);
    expect(hits).toHaveLength(s.targetsHit);
    expect(s.activate('domino-1')).toBe(false);
    expect(s.activate('pendulum')).toBe(false);
    expect(s.actionsLeft).toBe(0);
  });

  it('free mode without attempt limit allows every action and never ends in defeat', () => {
    const s = play(WORKSHOP.solutions.lose, false);
    expect(s.actionsLeft).toBe(Infinity);
    expect(s.targetsPercent).toBeLessThan(C.rules.winPercent);
    expect(s.outcome()).toBeNull();
    expect(s.activate('pendulum')).toBe(true);
    s.settle();
    expect(s.actionsUsed).toBe(4);
  });
});

describe('limits', () => {
  it('rejects scenarios over the body cap', () => {
    const elements = Array.from({ length: C.limits.maxBodies + 1 }, (_, i) => ({ id: `b${i}`, type: 'box' as const, x: 20 * i, y: 100 }));
    expect(() => new sim.ChainSim({ ...WORKSHOP, elements, activables: [] })).toThrow();
  });

  it('keeps the body count within the cap during the reaction', () => {
    const s = new sim.ChainSim(WORKSHOP);
    s.activate('domino-1');
    while (s.running) {
      s.step();
      expect(s.bodyCount).toBeLessThanOrEqual(C.limits.maxBodies);
    }
  });

  it('removes elements that leave the stage, counting targets among them', () => {
    const scenario: Scenario = {
      ...WORKSHOP,
      elements: [{ id: 'stray', type: 'ball', x: C.world.width + C.limits.offStageMargin + 40, y: 100, target: true }],
      activables: [{ element: 'stray', action: 'release', label: 'x' }],
    };
    const s = play(['stray'], true, scenario);
    expect(s.element('stray').removed).toBe(true);
    expect(s.element('stray').counted).toBe(true);
    expect(s.bodyCount).toBe(0);
  });
});

