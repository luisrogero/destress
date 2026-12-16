import type { KitMaterialName } from '../../engine/kit/materials';

/** One piece of the building: kit material and box (centre and size, px of the 1280×720 world). */
export type BuildingPiece = { material: KitMaterialName; x: number; y: number; w: number; h: number };

const GROUND_Y = 640;
const COLUMNS = [700, 830, 960, 1090];
const COLUMN_W = 28;
const STORY_H = 110;
const SLAB_H = 16;
const BLOCK_H = 40;

/** Materials of each story, from the ground up. */
const STORIES: { column: KitMaterialName; block: KitMaterialName; pane: KitMaterialName; slab: KitMaterialName }[] = [
  { column: 'stone', block: 'stone', pane: 'glass', slab: 'wood' },
  { column: 'metal', block: 'stone', pane: 'glass', slab: 'metal' },
  { column: 'wood', block: 'plastic', pane: 'glass', slab: 'wood' },
];

/** A three-story building: columns, a wall block and two windows per bay, a slab on top of each bay, and a roof. */
function building(): BuildingPiece[] {
  const pieces: BuildingPiece[] = [];
  STORIES.forEach((s, i) => {
    const base = GROUND_Y - i * (STORY_H + SLAB_H);
    for (const x of COLUMNS) pieces.push({ material: s.column, x, y: base - STORY_H / 2, w: COLUMN_W, h: STORY_H });
    for (let b = 0; b < COLUMNS.length - 1; b++) {
      const left = COLUMNS[b]! + COLUMN_W / 2;
      const right = COLUMNS[b + 1]! - COLUMN_W / 2;
      const mid = (left + right) / 2;
      const inner = right - left - 2;
      pieces.push({ material: s.block, x: mid, y: base - BLOCK_H / 2, w: inner, h: BLOCK_H });
      const paneH = STORY_H - BLOCK_H;
      for (const k of [-1, 1]) pieces.push({ material: s.pane, x: mid + (k * inner) / 4, y: base - BLOCK_H - paneH / 2, w: inner / 2, h: paneH });
      // The outer slabs cover the outer columns whole, so the columns above stand on full support.
      const from = COLUMNS[b]! - (b === 0 ? COLUMN_W / 2 : 0);
      const to = COLUMNS[b + 1]! + (b === COLUMNS.length - 2 ? COLUMN_W / 2 : 0);
      pieces.push({ material: s.slab, x: (from + to) / 2, y: base - STORY_H - SLAB_H / 2, w: to - from - 2, h: SLAB_H });
    }
  });
  const roof = GROUND_Y - STORIES.length * (STORY_H + SLAB_H);
  for (const x of [740, 860, 990]) pieces.push({ material: 'plastic', x, y: roof - 18, w: 44, h: 36 });
  pieces.push({ material: 'metal', x: 1060, y: roof - 30, w: 40, h: 60 });
  return pieces;
}

/** Every tunable value of "Demolición extrema". */
export const DEMOLITION = {
  world: { width: 1280, height: 720, groundY: GROUND_Y },
  building: building(),
  /** A piece counts as demolished once broken, dropped this far (px) or turned this much (rad) from where it stood. */
  demolished: { droppedPx: 40, turnedRad: 0.6 },
  /** Match length with the time limit on (ms). */
  durationMs: 210_000,
  /** Extra time with the `extraTime` assist. */
  assistExtraMs: 30_000,
  /** Percent of the building to demolish to win. */
  targetPercent: 60,
  /** The match ends by itself when this much is demolished. */
  completePercent: 100,
  /** 2 stars from this percent; 3 stars from that percent with that much time left. */
  stars: { twoPercent: 80, threePercent: 90, threeTimeLeftMs: 45_000 },
  score: { perPercent: 10, perSecondLeft: 5 },
  /** Below this percent the defeat hint talks about getting close, above it about the columns. */
  hintPercent: 30,
  machine: {
    /** Centre of the chassis: start and travel range (px). */
    startX: 220,
    minX: 110,
    maxX: 760,
    /** px per fixed step. */
    speed: 3.2,
    /** Chassis box (tracks and cab) that pushes debris away. */
    width: 210,
    height: 120,
    /** Boom pivot, relative to the chassis centre at ground level. */
    pivot: { x: 60, y: -110 },
  },
  arm: {
    boom: 220,
    stick: 190,
    /** The bucket never comes closer to the pivot than this, nor behind it. */
    minReach: 110,
    minAhead: 70,
    /** Lowest point of the bucket centre above the ground. */
    groundClearance: 20,
    bucket: { w: 58, h: 46 },
    stickWidth: 22,
    /** Top speed of the bucket, px per fixed step. */
    speed: 15,
    /** Hit strength = bucket speed × force ÷ the kit's full-strength speed. */
    force: 1.6,
    /** px per fixed step the keyboard moves the bucket. */
    keySpeed: 7,
  },
  /** A big drop (sound of the collapse): this many building pieces demolished within `windowSteps`. */
  collapse: { pieces: 4, windowSteps: 30, cooldownSteps: 90 },
  /** The arm's hydraulics sound plays when the bucket moves at least this fast, at most once per `cooldownSteps`. */
  hydraulics: { minSpeed: 6, cooldownSteps: 150 },
} as const;
