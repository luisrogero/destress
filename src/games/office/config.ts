import type { SoundName } from '../../audio/sounds';
import type { MaterialName } from '../../engine/materials';

/** Where an object can stand in the office. */
export type Place = 'desk' | 'floor' | 'wall';

/** How the fragments of a broken object leave the scene. */
export type BreakStyle = 'shatter' | 'keys' | 'papers' | 'apart' | 'sparks' | 'squash';

export type ObjectSpec = {
  name: string;
  place: Place;
  /** Hits needed to break it. */
  hp: number;
  /** Points for the breaking hit (before multipliers). */
  points: number;
  material: MaterialName;
  sound: SoundName;
  breakStyle: BreakStyle;
};

export type SpecialSpec = ObjectSpec & {
  /** Extra points on breaking it, or a temporary multiplier of every point. */
  effect: { bonus: number } | { boost: number; boostMs: number };
  /** Humorous message shown on breaking it. */
  message: string;
};

/** Every tunable value of "Oficina en crisis". */
export const OFFICE = {
  /** Match length with the time limit on (ms). */
  durationMs: 75_000,
  /** Extra time with the assist on. */
  assistExtraMs: 15_000,
  goal: 1500,
  /** Scores for 1, 2 and 3 stars. */
  stars: [1500, 2200, 3000],
  /** Points for a hit that damages without breaking. */
  chipPoints: 4,
  combo: {
    /** Multiplier added per consecutive hit after the first. */
    step: 0.05,
    maxMultiplier: 2.5,
  },
  /** Final bonus: accurate hits × accuracy (0–1) × this. */
  accuracyBonusPerHit: 6,
  /** Below this accuracy, the defeat hint talks about aiming. */
  hintAccuracy: 0.7,
  spawn: {
    firstAtMs: 600,
    /** Interval between appearances, easing from start to end over rampMs. */
    startIntervalMs: 1150,
    endIntervalMs: 750,
    rampMs: 60_000,
    /** ± fraction of random variation of each interval. */
    jitter: 0.2,
    minIntervalMs: 600,
    /** Never more objects than this on screen. */
    maxObjects: 6,
    lifetimeMs: 5500,
    specialLifetimeMs: 4500,
    /** Every this many appearances (inclusive range) one is special. */
    specialEvery: [6, 9],
  },
  fx: {
    maxFragments: 90,
    fragmentLifetimeMs: 2600,
    messageMs: 1800,
    /** Physical fragments each break style throws. */
    fragments: { shatter: 8, keys: 14, papers: 10, apart: 6, sparks: 8, squash: 8 } satisfies Record<BreakStyle, number>,
    /** Particles of the spark bursts. */
    sparkParticles: 26,
  },
  /** Spots of the office scene (960×540): bottom centre of the object standing there. */
  slots: [
    { x: 150, y: 340, place: 'desk' },
    { x: 285, y: 340, place: 'desk' },
    { x: 420, y: 340, place: 'desk' },
    { x: 560, y: 340, place: 'desk' },
    { x: 695, y: 340, place: 'desk' },
    { x: 830, y: 340, place: 'desk' },
    { x: 120, y: 526, place: 'floor' },
    { x: 360, y: 526, place: 'floor' },
    { x: 600, y: 526, place: 'floor' },
    { x: 840, y: 526, place: 'floor' },
    { x: 250, y: 200, place: 'wall' },
    { x: 480, y: 200, place: 'wall' },
    { x: 710, y: 200, place: 'wall' },
  ] satisfies { x: number; y: number; place: Place }[],
  objects: {
    mug: { name: 'Taza', place: 'desk', hp: 1, points: 15, material: 'light', sound: 'impact-glass', breakStyle: 'shatter' },
    mouse: { name: 'Mouse', place: 'desk', hp: 1, points: 15, material: 'light', sound: 'impact-wood', breakStyle: 'apart' },
    papers: { name: 'Pila de papeles', place: 'desk', hp: 1, points: 15, material: 'light', sound: 'impact-paper', breakStyle: 'papers' },
    bug: { name: 'Bug', place: 'desk', hp: 1, points: 25, material: 'light', sound: 'funny-squeak', breakStyle: 'squash' },
    clock: { name: 'Reloj', place: 'wall', hp: 1, points: 20, material: 'wood', sound: 'impact-glass', breakStyle: 'apart' },
    phone: { name: 'Teléfono', place: 'desk', hp: 2, points: 30, material: 'wood', sound: 'impact-wood', breakStyle: 'apart' },
    keyboard: { name: 'Teclado', place: 'desk', hp: 2, points: 30, material: 'wood', sound: 'impact-wood', breakStyle: 'keys' },
    monitor: { name: 'Monitor', place: 'desk', hp: 3, points: 45, material: 'iron', sound: 'impact-glass', breakStyle: 'apart' },
    cabinet: { name: 'Archivador', place: 'floor', hp: 3, points: 45, material: 'iron', sound: 'impact-metal', breakStyle: 'papers' },
    printer: { name: 'Impresora', place: 'floor', hp: 4, points: 60, material: 'iron', sound: 'impact-metal', breakStyle: 'sparks' },
    server: { name: 'Servidor', place: 'floor', hp: 4, points: 60, material: 'iron', sound: 'impact-metal', breakStyle: 'sparks' },
  } satisfies Record<string, ObjectSpec>,
  specials: {
    meeting: {
      name: 'Reunión que pudo ser un email', place: 'wall', hp: 1, points: 30, material: 'light', sound: 'impact-paper', breakStyle: 'papers',
      effect: { bonus: 80 }, message: '¡Esa reunión ahora es un email de dos líneas!',
    },
    prodBug: {
      name: 'Bug en producción', place: 'desk', hp: 2, points: 40, material: 'light', sound: 'funny-squeak', breakStyle: 'squash',
      effect: { boost: 1.5, boostMs: 4000 }, message: 'Bug aplastado en producción. Nadie se enteró.',
    },
    failedDeploy: {
      name: 'Deploy fallido', place: 'floor', hp: 2, points: 40, material: 'iron', sound: 'impact-metal', breakStyle: 'sparks',
      effect: { bonus: 60 }, message: 'Rollback exitoso: como si nunca hubiera pasado.',
    },
    error500: {
      name: 'Error 500', place: 'wall', hp: 1, points: 30, material: 'iron', sound: 'impact-glass', breakStyle: 'apart',
      effect: { boost: 1.5, boostMs: 4000 }, message: 'Error 500 resuelto: era el servidor del vecino.',
    },
    urgentTicket: {
      name: 'Ticket urgente', place: 'desk', hp: 1, points: 30, material: 'light', sound: 'impact-paper', breakStyle: 'papers',
      effect: { bonus: 50 }, message: 'Ticket urgente cerrado. No era tan urgente.',
    },
    offlinePrinter: {
      name: 'Impresora sin conexión', place: 'floor', hp: 3, points: 50, material: 'iron', sound: 'impact-metal', breakStyle: 'sparks',
      effect: { bonus: 100 }, message: 'La impresora volvió a estar en línea… en pedacitos.',
    },
    deadline: {
      name: 'Deadline imposible', place: 'wall', hp: 2, points: 40, material: 'light', sound: 'impact-paper', breakStyle: 'papers',
      effect: { boost: 2, boostMs: 4000 }, message: '¡Deadline extendido! Puntos ×2 por un rato.',
    },
  } satisfies Record<string, SpecialSpec>,
} as const;

export type OfficeConfig = typeof OFFICE;
export type RegularKind = keyof typeof OFFICE.objects;
export type SpecialKind = keyof typeof OFFICE.specials;
export type ObjectKind = RegularKind | SpecialKind;

export function specOf(kind: ObjectKind): ObjectSpec | SpecialSpec {
  return kind in OFFICE.specials ? OFFICE.specials[kind as SpecialKind] : OFFICE.objects[kind as RegularKind];
}

export const isSpecial = (kind: ObjectKind): kind is SpecialKind => kind in OFFICE.specials;
