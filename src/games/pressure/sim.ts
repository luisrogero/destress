/**
 * Logic of "Presión extrema", with no drawing: the belt brings the objects of
 * the sequence, the press goes down when asked and crushes what is under it.
 * The objects are pieces of a KitSim, so each material crushes its own way
 * (its kit events); score and stars never depend on the graphics quality.
 */
import { CONFIG } from '../../config';
import { Phaser } from '../../engine/phaser';
import { KitSim, type KitBody } from '../../engine/kit/sim';
import type { Stars } from '../contract';
import { PRESSURE_CONFIG as C, type PressMaterial } from './config';

const Matter = (Phaser.Physics.Matter as unknown as { Matter: typeof MatterJS }).Matter;

/** `slot`: its place in the sequence (counting repeats), which sets where it is on the belt. */
export type BeltItem = { piece: KitBody; material: PressMaterial; slot: number; x: number; crushed: boolean };

/** What one stroke of the press crushed. */
export type Stroke = { materials: PressMaterial[]; points: number; bonus: number };

export type PressureStats = { objectsCrushed: number; objectsMissed: number; biggestGroup: number; strokes: number };

const halfHeight = (m: PressMaterial) => {
  const s = C.shapes[m];
  return s.kind === 'box' ? s.h / 2 : s.r;
};

export const groupBonus = (n: number) => C.score.groupBonus[Math.min(n, C.score.groupBonus.length - 1)]!;

/** Best possible score: every group of neighbours crushed in one stroke. */
export function maxScore() {
  let total = 0;
  let group = 0;
  for (const slot of [...C.sequence, null]) {
    if (slot) {
      total += C.score.points[slot];
      group++;
    } else {
      total += groupBonus(group);
      group = 0;
    }
  }
  return total;
}

export function starsFor(score: number): Stars {
  const percent = (score / maxScore()) * 100;
  return percent >= C.stars.threePercent ? 3 : percent >= C.stars.twoPercent ? 2 : 1;
}

export class PressureSim {
  readonly kit = new KitSim();
  readonly items: BeltItem[] = [];
  /** 0: raised, 1: on the belt. */
  depth = 0;
  /** Belt travel so far, px. */
  travelled = 0;
  score = 0;
  private phase: 'idle' | 'down' | 'up' = 'idle';
  private holding = false;
  private requested = false;
  private nextSlot = 0;
  private readonly stats: PressureStats = { objectsCrushed: 0, objectsMissed: 0, biggestGroup: 0, strokes: 0 };

  /** `endless`: the sequence starts over instead of ending (no time limit). */
  constructor(private readonly endless: boolean) {
    const { width } = C.world;
    this.kit.addStatic(width / 2, C.belt.y + 20, width + 4 * C.belt.margin, 40);
  }

  /** Holding chains strokes; a tap shorter than a step still makes one. */
  hold(on: boolean) {
    this.holding = on;
    if (on) this.requested = true;
  }

  /** Every object of the sequence came and went (never with `endless`). */
  get done() {
    return !this.endless && this.nextSlot >= C.sequence.length && this.items.length === 0;
  }

  result() {
    return { ...this.stats };
  }

  /** One fixed step. Returns the press's stroke when it reaches the belt. */
  step(dt: number = CONFIG.physics.fixedStepMs): { started: boolean; stroke: Stroke | null } {
    const dx = (C.belt.speed * dt) / 1000;
    this.travelled += dx;
    this.spawn();
    this.moveItems();
    // Debris rides the belt too.
    for (const { body, fragment } of this.kit.bodies) if (fragment) Matter.Body.translate(body, { x: dx, y: 0 });
    let started = false;
    let stroke: Stroke | null = null;
    if (this.phase === 'idle' && (this.holding || this.requested)) {
      this.phase = 'down';
      this.stats.strokes++;
      started = true;
    }
    this.requested = false;
    if (this.phase === 'down') {
      this.depth = Math.min(1, this.depth + dt / C.press.downMs);
      if (this.depth === 1) {
        stroke = this.crush();
        this.phase = 'up';
      }
    } else if (this.phase === 'up') {
      this.depth = Math.max(0, this.depth - dt / C.press.upMs);
      if (this.depth === 0) this.phase = 'idle';
    }
    this.kit.step(dt);
    return { started, stroke };
  }

  private spawn() {
    const { slotPx, margin } = C.belt;
    const n = C.sequence.length;
    while ((this.endless || this.nextSlot < n) && this.travelled >= this.nextSlot * slotPx) {
      const material = C.sequence[this.nextSlot % n];
      if (material) {
        const x = -margin + this.travelled - this.nextSlot * slotPx;
        const piece = this.kit.add(material, x, C.belt.y - halfHeight(material), C.shapes[material], { isStatic: true, seed: this.nextSlot + 1 });
        this.items.push({ piece, material, slot: this.nextSlot, x, crushed: false });
      }
      this.nextSlot++;
    }
  }

  private moveItems() {
    for (const item of [...this.items]) {
      item.x = -C.belt.margin + this.travelled - item.slot * C.belt.slotPx;
      Matter.Body.setPosition(item.piece.body, { x: item.x, y: item.piece.body.position.y });
      if (item.x > C.world.width + C.belt.margin) {
        if (!item.crushed) this.stats.objectsMissed++;
        this.kit.remove(item.piece);
        this.items.splice(this.items.indexOf(item), 1);
      }
    }
  }

  /** The press hits the belt: each object under it breaks (metal flattens and rides on). */
  private crush(): Stroke {
    const under = this.items.filter((it) => !it.crushed && Math.abs(it.x - C.press.x) <= C.press.reach);
    for (const item of under) {
      this.kit.strike(item.piece, C.crush[item.material]);
      if (item.material === 'metal') {
        this.kit.remove(item.piece);
        const flat = C.flattenedMetal;
        item.piece = this.kit.add('metal', item.x, C.belt.y - flat.h / 2, flat, { isStatic: true, seed: item.piece.seed });
        item.crushed = true;
      } else {
        this.items.splice(this.items.indexOf(item), 1);
      }
    }
    const materials = under.map((it) => it.material);
    const points = materials.reduce((sum, m) => sum + C.score.points[m], 0);
    const bonus = groupBonus(materials.length);
    this.score += points + bonus;
    this.stats.objectsCrushed += materials.length;
    this.stats.biggestGroup = Math.max(this.stats.biggestGroup, materials.length);
    return { materials, points, bonus };
  }
}
