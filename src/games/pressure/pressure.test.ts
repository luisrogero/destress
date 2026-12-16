import { describe, expect, it, vi } from 'vitest';

// Phaser probes a 2D canvas when loaded; jsdom has none. The simulation only
// uses Phaser's bundled Matter, never its renderer.
vi.hoisted(() => {
  const ctx = new Proxy({}, { get: (_t, k) => (k === 'getImageData' ? () => ({ data: [0, 0, 0, 0] }) : () => {}), set: () => true });
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
});

import type { GraphicsQuality } from '../contract';
import { KIT_MATERIALS } from '../../engine/kit/materials';
import type { KitEvent } from '../../engine/kit/sim';
import { particleCount } from '../../engine/kit/stage';
import { PRESSURE_CONFIG as C, type PressMaterial } from './config';
import { groupBonus, maxScore, PressureSim, starsFor, type Stroke } from './sim';

const { slotPx, margin, speed } = C.belt;
/** Belt travel while the press goes down: press this much before the target reaches it. */
const LEAD = (speed * C.press.downMs) / 1000;

/** Centre (in slots) of each group of neighbouring objects in the sequence. */
function groups() {
  const out: { center: number; size: number }[] = [];
  let first = -1;
  C.sequence.forEach((slot, i) => {
    if (slot && first < 0) first = i;
    if (!C.sequence[i + 1] && first >= 0) {
      out.push({ center: (first + i) / 2, size: i - first + 1 });
      first = -1;
    }
  });
  return out;
}

const xOf = (sim: PressureSim, slot: number) => -margin + sim.travelled - slot * slotPx;

/** Taps the press once when the group centred on `slot` is about to be under it; returns that stroke. */
function crushAt(sim: PressureSim, slot: number, events: KitEvent[] = []): Stroke {
  while (xOf(sim, slot) < C.press.x - LEAD) sim.step();
  sim.hold(true);
  sim.hold(false);
  for (;;) {
    const { stroke } = sim.step();
    events.push(...sim.kit.drainEvents());
    if (stroke) return stroke;
  }
}

/** Plays the whole sequence; `play` decides each step whether the press is held. */
function playAll(sim: PressureSim, play: (step: number) => boolean | undefined, onEvents?: (e: KitEvent[]) => void) {
  for (let s = 0; !sim.done; s++) {
    const held = play(s);
    if (held !== undefined) sim.hold(held);
    sim.step();
    onEvents?.(sim.kit.drainEvents());
    if (s > 20_000) throw new Error('the sequence never ends');
  }
}

describe('scoring', () => {
  it('crushing a group in one stroke adds the group bonus', () => {
    const sim = new PressureSim(false);
    const trio = groups().find((g) => g.size === 3)!;
    const stroke = crushAt(sim, trio.center);
    expect(stroke.materials).toHaveLength(3);
    expect(stroke.bonus).toBe(groupBonus(3));
    expect(stroke.bonus).toBeGreaterThan(groupBonus(2));
    expect(groupBonus(1)).toBe(0);
    expect(sim.score).toBe(stroke.points + stroke.bonus);
  });

  it('objects that pass uncrushed score nothing and the match still ends in a win', () => {
    const sim = new PressureSim(false);
    playAll(sim, () => undefined);
    const objects = C.sequence.filter(Boolean).length;
    expect(sim.score).toBe(0);
    expect(sim.result()).toMatchObject({ objectsCrushed: 0, objectsMissed: objects });
    expect(starsFor(sim.score)).toBe(1);
  });

  it('a stroke on an empty belt scores nothing', () => {
    const sim = new PressureSim(false);
    const stroke = crushAt(sim, -10);
    expect(stroke).toEqual({ materials: [], points: 0, bonus: 0 });
  });

  it('crushing every group at once earns the best score and three stars; holding the press down wins too', () => {
    const perfect = new PressureSim(false);
    for (const g of groups()) crushAt(perfect, g.center);
    playAll(perfect, () => undefined);
    expect(perfect.score).toBe(maxScore());
    expect(starsFor(perfect.score)).toBe(3);

    const held = new PressureSim(false);
    playAll(held, () => true);
    expect(held.result().objectsCrushed).toBeGreaterThan(0);
    expect(starsFor(held.score)).toBeGreaterThanOrEqual(1);
    expect(held.score).toBeLessThan(maxScore());
  });

  it('the sequence lasts about two minutes', () => {
    const sim = new PressureSim(false);
    let steps = 0;
    playAll(sim, () => {
      steps++;
      return undefined;
    });
    const seconds = (steps * 1000) / 60 / 1000;
    expect(seconds).toBeGreaterThan(100);
    expect(seconds).toBeLessThan(140);
  });
});

describe('materials', () => {
  const single = (m: PressMaterial) => C.sequence.findIndex((s, i) => s === m && !C.sequence[i - 1] && !C.sequence[i + 1]);

  it.each(['fruit', 'glass', 'plastic', 'wood'] as const)('%s breaks into fragments with its kit effect', (m) => {
    const sim = new PressureSim(false);
    const events: KitEvent[] = [];
    const slot = single(m);
    crushAt(sim, slot, events);
    expect(events.map((e) => [e.type, e.material])).toContainEqual(['break', m]);
    expect(sim.kit.bodies.some((b) => b.fragment && b.material === m)).toBe(true);
    expect(sim.items.some((it) => it.slot === slot)).toBe(false);
  });

  it('metal flattens without breaking and rides on', () => {
    const sim = new PressureSim(false);
    const events: KitEvent[] = [];
    const slot = single('metal');
    const stroke = crushAt(sim, slot, events);
    expect(stroke.materials).toEqual(['metal']);
    expect(events.filter((e) => e.material === 'metal').map((e) => e.type)).toEqual(['impact']);
    expect(sim.kit.bodies.some((b) => b.fragment)).toBe(false);
    const item = sim.items.find((it) => it.slot === slot)!;
    expect(item.crushed).toBe(true);
    expect(item.piece.shape).toEqual(C.flattenedMetal);
    // It leaves the belt crushed: not counted as missed, nor crushed twice.
    playAll(sim, () => undefined);
    const { objectsCrushed, objectsMissed } = sim.result();
    expect(objectsCrushed).toBe(1);
    expect(objectsMissed).toBe(C.sequence.filter(Boolean).length - 1);
    expect(C.crush.metal).toBeLessThan(KIT_MATERIALS.metal.toughness);
  });
});

describe('determinism and modes', () => {
  it('the same input gives the same score and stars in every graphics quality', () => {
    const run = (quality: GraphicsQuality) => {
      const sim = new PressureSim(false);
      let particles = 0;
      // Taps every 40 steps, holds now and then.
      playAll(
        sim,
        (s) => s % 40 === 0 || s % 900 < 60,
        (events) => {
          for (const e of events) particles += particleCount(KIT_MATERIALS[e.material].particles[e.type], e.strength, quality);
        },
      );
      return { score: sim.score, stars: starsFor(sim.score), stats: sim.result(), particles };
    };
    const [low, medium, high] = (['low', 'medium', 'high'] as const).map(run);
    expect(low!.score).toBeGreaterThan(0);
    expect(medium).toMatchObject({ score: low!.score, stars: low!.stars, stats: low!.stats });
    expect(high).toMatchObject({ score: low!.score, stars: low!.stars, stats: low!.stats });
    // Only the drawing changes.
    expect(low!.particles).toBeLessThan(high!.particles);
  });

  it('without a time limit the belt keeps bringing objects', () => {
    const sim = new PressureSim(true);
    const sequenceSteps = Math.ceil(((C.sequence.length * slotPx) / speed) * 60);
    let crushed = 0;
    for (let s = 0; s < sequenceSteps * 2.5; s++) {
      sim.hold(s % 30 === 0);
      crushed += sim.step().stroke?.materials.length ?? 0;
      sim.kit.drainEvents();
    }
    expect(sim.done).toBe(false);
    expect(sim.items.length).toBeGreaterThan(0);
    expect(crushed).toBeGreaterThan(C.sequence.filter(Boolean).length);
  });
});
