/**
 * The dirt of "Limpieza extrema" as a logical grid, independent of drawing:
 * the cleaned share, the score and the stars come only from here, so the
 * graphics quality changes how the dirt looks, never how much is left.
 */
import type { CleaningStats, GraphicsQuality, Stars } from '../contract';
import { CLEANING_CONFIG as C } from './config';

const { cols: COLS, rows: ROWS } = C.grid;
const CELL_W = C.world.width / COLS;
const CELL_H = C.world.height / ROWS;

export type Aim = { x: number; y: number };

/** Deterministic random generator (mulberry32, as in the kit; that module needs Phaser). */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth value noise in 0–1 over the grid (deterministic for a seed). */
function noise(seed: number, size: number) {
  const rnd = random(seed);
  const w = Math.ceil(COLS / size) + 2;
  const h = Math.ceil(ROWS / size) + 2;
  const lattice = Array.from({ length: w * h }, rnd);
  const smooth = (t: number) => t * t * (3 - 2 * t);
  return (col: number, row: number) => {
    const x = col / size;
    const y = row / size;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const tx = smooth(x - x0);
    const ty = smooth(y - y0);
    const at = (dx: number, dy: number) => lattice[(y0 + dy) * w + x0 + dx]!;
    const top = at(0, 0) + (at(1, 0) - at(0, 0)) * tx;
    const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * tx;
    return top + (bottom - top) * ty;
  };
}

/** The grime of every cell at the start of a match. */
export function initialDirt(): Float32Array {
  const { seed, surfaces, minDirt, blotchCells } = C.scenario;
  const blotch = noise(seed, blotchCells);
  const grain = noise(seed + 1, 2);
  const rnd = random(seed + 2);
  const cells = new Float32Array(COLS * ROWS);
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const x = (col + 0.5) * CELL_W;
      const y = (row + 0.5) * CELL_H;
      // The last surface containing the cell is the one on top.
      const surface = surfaces.findLast((s) => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h)!;
      const n = 0.7 * blotch(col, row) + 0.2 * grain(col, row) + 0.1 * rnd();
      cells[row * COLS + col] = surface.dirt * (minDirt + (1 - minDirt) * n);
    }
  }
  return cells;
}

export class CleaningSim {
  readonly cells = initialDirt();
  private readonly initialTotal = this.cells.reduce((a, b) => a + b, 0);
  elapsedMs = 0;
  sprayMs = 0;

  /** `timeLimit` off: the match ends only once everything is clean. */
  constructor(readonly timeLimit: boolean) {}

  /** Advances the match; while `aim` is set the jet cleans around it. Returns the dirt removed. */
  step(dtMs: number, aim: Aim | null): number {
    this.elapsedMs += dtMs;
    if (!aim) return 0;
    this.sprayMs += dtMs;
    const { radius, strength, cleanBelow } = C.jet;
    const amount = (strength * dtMs) / 1000;
    let removed = 0;
    const c0 = Math.max(0, Math.floor((aim.x - radius) / CELL_W));
    const c1 = Math.min(COLS - 1, Math.floor((aim.x + radius) / CELL_W));
    const r0 = Math.max(0, Math.floor((aim.y - radius) / CELL_H));
    const r1 = Math.min(ROWS - 1, Math.floor((aim.y + radius) / CELL_H));
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        const i = row * COLS + col;
        const dirt = this.cells[i]!;
        if (dirt === 0) continue;
        const d = Math.hypot((col + 0.5) * CELL_W - aim.x, (row + 0.5) * CELL_H - aim.y);
        if (d >= radius) continue;
        let left = dirt - amount * (1 - d / radius);
        if (left < cleanBelow) left = 0;
        this.cells[i] = left;
        removed += dirt - left;
      }
    }
    return removed;
  }

  /** Cleaned share, 0–100: dirt already removed never counts again. */
  get percent() {
    let left = 0;
    for (const dirt of this.cells) left += dirt;
    return 100 * (1 - left / this.initialTotal);
  }

  /** Always a victory: reaching the goal or running out of time (with the time limit), or cleaning everything. */
  outcome(): 'win' | null {
    const percent = this.percent;
    if (percent >= 100) return 'win';
    if (this.timeLimit && (percent >= C.rules.goalPercent || this.elapsedMs >= C.rules.durationMs)) return 'win';
    return null;
  }

  get timeLeftMs() {
    return Math.max(0, C.rules.durationMs - this.elapsedMs);
  }

  stars(): Stars {
    const percent = this.percent;
    if (percent >= C.rules.goalPercent && this.elapsedMs <= C.stars.threeStarsMs) return 3;
    return percent >= C.stars.twoStarsPercent ? 2 : 1;
  }

  score() {
    const percent = this.percent;
    const bonus = this.timeLimit && percent >= C.rules.goalPercent ? (this.timeLeftMs / 1000) * C.score.perSecondLeft : 0;
    return Math.round(percent * C.score.perPercent + bonus);
  }

  stats(): CleaningStats {
    return { cleanPercent: Math.floor(this.percent), sprayMs: Math.round(this.sprayMs) };
  }
}

/**
 * The dirt mask drawn over the clean surfaces: one RGBA pixel per cell,
 * opaque where there is grime. Low quality draws it in a few flat steps;
 * the grid it reads is never changed.
 */
export function dirtMask(cells: Float32Array, quality: GraphicsQuality, out = new Uint8ClampedArray(cells.length * 4)) {
  const levels = quality === 'low' ? 4 : 0;
  cells.forEach((dirt, i) => {
    let alpha = dirt === 0 ? 0 : 0.5 + 0.5 * Math.min(1, dirt);
    if (levels && alpha > 0) alpha = Math.ceil(alpha * levels) / levels;
    out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 255;
    out[i * 4 + 3] = alpha * 255;
  });
  return out;
}
