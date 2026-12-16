import type { KitMaterialName } from '../../engine/kit/materials';
import type { KitShape } from '../../engine/kit/sim';

export type PressMaterial = Exclude<KitMaterialName, 'stone' | 'water'>;

/**
 * The belt, slot by slot: each word is an object (one slot of `belt.slotPx`),
 * each dot an empty slot. Neighbouring objects form a group the press can
 * crush at once (at most 3: the width of the press). About two minutes long.
 */
const SEQUENCE = [
  'fruit . . . fruit . . . glass . . . wood . . .',
  'fruit fruit . . . plastic . . . glass glass . . .',
  'metal . . . wood wood . . . fruit . . plastic . . .',
  'glass fruit . . . metal . . . wood plastic glass . . .',
  'fruit fruit fruit . . . metal metal . . . glass . . .',
  'plastic plastic . . wood . . . glass wood fruit . . .',
  'metal . . fruit fruit . . . plastic glass plastic . . .',
  'wood wood wood . . . glass . . metal fruit . . .',
  'fruit . plastic . . . glass glass glass . . . metal . . .',
  'wood fruit metal . . . plastic . . fruit fruit . . .',
  'glass . . wood metal . . . fruit plastic wood . . .',
  'metal metal metal . . . fruit glass . . . plastic . . .',
].join(' ');

/** Every tunable value of "Presión extrema". */
export const PRESSURE_CONFIG = {
  world: { width: 960, height: 540 },
  belt: {
    /** Top of the belt, where objects rest. */
    y: 404,
    /** Belt speed, px per second. */
    speed: 110,
    /** Room each word of the sequence takes on the belt. */
    slotPx: 72,
    /** Objects enter at this x and leave past width + this margin. */
    margin: 60,
  },
  press: {
    x: 560,
    /** Objects whose centre is this close to the press's centre get crushed. */
    reach: 110,
    /** Head height (px) and gap between its bottom and the belt when raised. */
    headHeight: 40,
    raisedGap: 150,
    /** A stroke: down to the belt, then back up. Holding chains strokes. */
    downMs: 220,
    upMs: 380,
  },
  sequence: SEQUENCE.split(' ').map((w) => (w === '.' ? null : (w as PressMaterial))),
  /** Shape of each object on the belt; metal comes out flattened. */
  shapes: {
    fruit: { kind: 'circle', r: 24 },
    glass: { kind: 'box', w: 40, h: 64 },
    plastic: { kind: 'box', w: 54, h: 46 },
    wood: { kind: 'box', w: 64, h: 40 },
    metal: { kind: 'box', w: 56, h: 44 },
  } satisfies Record<PressMaterial, KitShape>,
  flattenedMetal: { kind: 'box', w: 70, h: 12 } satisfies KitShape,
  /** Hit strength of the press (0–1) on each material: below metal's toughness, so metal flattens instead of breaking. */
  crush: { fruit: 1, glass: 1, plastic: 1, wood: 1, metal: 0.8 } satisfies Record<PressMaterial, number>,
  score: {
    points: { fruit: 100, glass: 120, plastic: 80, wood: 100, metal: 150 } satisfies Record<PressMaterial, number>,
    /** Bonus for crushing 2, 3… objects in one stroke (index: objects crushed); more than listed uses the last. */
    groupBonus: [0, 0, 150, 400],
  },
  /** Share (%) of the best possible score for two and three stars; finishing always earns one. */
  stars: { twoPercent: 45, threePercent: 75 },
} as const;
