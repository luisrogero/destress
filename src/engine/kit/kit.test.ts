import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

// Phaser probes a 2D canvas when loaded; jsdom has none. The simulation only
// uses Phaser's bundled Matter, never its renderer.
vi.hoisted(() => {
  const ctx = new Proxy({}, { get: (_t, k) => (k === 'getImageData' ? () => ({ data: [0, 0, 0, 0] }) : () => {}), set: () => true });
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
});

import credits from '../../assets/credits.json';
import { CONFIG } from '../../config';
import type { GraphicsQuality } from '../../games/contract';
import { KIT_MATERIAL_NAMES, KIT_MATERIALS, MATERIAL_SOUNDS } from './materials';
import { KitSim } from './sim';
import { particleCount } from './stage';

const QUALITIES: GraphicsQuality[] = ['low', 'medium', 'high'];

/** A scene with every material: pieces fall, some into water, get pushed and struck. Views consume the events at `quality`. */
function run(quality: GraphicsQuality) {
  const sim = new KitSim();
  sim.addStatic(640, 700, 1400, 40);
  sim.add('water', 1000, 620, { kind: 'box', w: 300, h: 120 }, { isStatic: true });
  KIT_MATERIAL_NAMES.filter((m) => m !== 'water').forEach((m, i) => {
    sim.add(m, 120 + i * 110, 300, { kind: 'box', w: 50, h: 70 }, { seed: i });
    sim.add(m, 140 + i * 110, 150, { kind: 'circle', r: 22 }, { seed: 10 + i, angle: 0.3 });
  });
  sim.add('wood', 980, 400, { kind: 'box', w: 60, h: 30 }, { seed: 99 });
  let particles = 0;
  for (let s = 0; s < 360; s++) {
    if (s === 120) sim.push(400, 650, 250, 8);
    if (s === 200) for (const p of sim.bodies.slice(2, 6)) sim.strike(p, 1);
    if (s === 240) for (const p of sim.bodies.slice(6, 10)) sim.strike(p, 0.2);
    sim.step();
    for (const e of sim.drainEvents()) particles += particleCount(KIT_MATERIALS[e.material].particles[e.type], e.strength, quality);
  }
  const positions = sim.bodies.map((p) => [p.id, p.body.position.x, p.body.position.y, p.body.angle]);
  return { positions, particles };
}

describe('material kit', () => {
  it('ends with the same body positions in every graphics quality', () => {
    const [low, medium, high] = QUALITIES.map(run);
    expect(low!.positions.length).toBeGreaterThan(10);
    expect(medium!.positions).toEqual(low!.positions);
    expect(high!.positions).toEqual(low!.positions);
    // Only the drawing changes: fewer particles in low quality.
    expect(low!.particles).toBeLessThan(high!.particles);
  });

  it('keeps every quality under the shared particle cap', () => {
    for (const q of QUALITIES) expect(CONFIG.kit.quality[q].maxParticles).toBeLessThanOrEqual(CONFIG.effects.maxAliveParticles);
  });

  it('declares impacts with 3+ variants and breaks for each material, with credited files', () => {
    for (const m of KIT_MATERIAL_NAMES) {
      expect(MATERIAL_SOUNDS[`${m}-impact`].files.length).toBeGreaterThanOrEqual(3);
      expect(MATERIAL_SOUNDS[`${m}-break`].files.length).toBeGreaterThanOrEqual(1);
    }
    for (const { files } of Object.values(MATERIAL_SOUNDS)) {
      for (const f of files) {
        const path = resolve(__dirname, '../../assets', f);
        expect(existsSync(path), f).toBe(true);
        expect(statSync(path).size).toBeLessThanOrEqual(CONFIG.assets.maxFileBytes);
        expect((credits as Record<string, unknown>)[f], f).toBeDefined();
      }
    }
  });
});
