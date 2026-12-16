/** Every tunable value of "Limpieza extrema". */
export const CLEANING_CONFIG = {
  world: { width: 960, height: 540 },
  /** Logical dirt grid: one cell per 10×10 px, the same at every graphics quality. */
  grid: { cols: 96, rows: 54 },
  /**
   * The scenario, a terrace: a brick facade with a wooden door over a paved
   * floor. Rects in world px; `dirt` is the thickest grime of each surface
   * (a cell is clean at 0), `texture` the clean surface underneath.
   */
  scenario: {
    seed: 5,
    surfaces: [
      { id: 'wall', x: 0, y: 0, w: 960, h: 330, texture: 'bricks', tile: 240, dirt: 0.8 },
      { id: 'door', x: 600, y: 90, w: 170, h: 240, texture: 'wood', tile: 240, dirt: 0.7 },
      { id: 'floor', x: 0, y: 330, w: 960, h: 210, texture: 'paving', tile: 260, dirt: 1 },
    ],
    /** Grime is never thinner than this share of a surface's `dirt`, so every cell starts dirty. */
    minDirt: 0.35,
    /** Size in cells of the blotches of the dirt noise. */
    blotchCells: 8,
  },
  jet: {
    /** Cells whose centre is within this distance (px) of the aim are cleaned… */
    radius: 40,
    /** …by up to this much dirt per second at the centre, fading to 0 at the edge. */
    strength: 2.6,
    /** A cell with less dirt than this is clean. */
    cleanBelow: 0.04,
    /** Keyboard aiming speed, px per second. */
    keySpeed: 460,
    /** Where the wand enters the picture (bottom centre). */
    wand: { x: 480, y: 560 },
  },
  rules: {
    /** Cleaned share that ends a match with a time limit. Without it only 100 % ends it. */
    goalPercent: 95,
    /** Match length with the time limit on; when it runs out the match still ends in victory. */
    durationMs: 180_000,
  },
  stars: {
    /** Reaching the goal this fast earns three stars… */
    threeStarsMs: 120_000,
    /** …and cleaning at least this share earns two. One star otherwise. */
    twoStarsPercent: 75,
  },
  score: { perPercent: 10, perSecondLeft: 5 },
  /** A splash and a cheer every time the cleaned share crosses one of these. */
  milestones: [25, 50, 75],
  /** Particles per second while the jet hits the surface, at high quality (see kit `particles`). */
  spray: { dropsPerSecond: 90, muddyShare: 0.45 },
} as const;
