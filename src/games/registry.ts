import cleaningCover from '../assets/cleaning/cover.webp';
import type { GameDefinition } from './contract';
import { t } from '../i18n/es';
import { MATERIAL_SOUNDS, type KitMaterialName } from '../engine/kit/materials';

/** The kit's impact and break sounds of some materials. */
const pick = (sounds: typeof MATERIAL_SOUNDS, materials: KitMaterialName[]) =>
  Object.fromEntries(Object.entries(sounds).filter(([name]) => materials.some((m) => name.startsWith(`${m}-`))));

export type GameRegistry = {
  register(def: GameDefinition): void;
  /** Games sorted by their order in the challenge. */
  list(): GameDefinition[];
  get(id: string): GameDefinition | undefined;
};

export function createRegistry(defs: GameDefinition[] = []): GameRegistry {
  const games = new Map<string, GameDefinition>();
  const registry: GameRegistry = {
    register(def) {
      if (games.has(def.id)) throw new Error(`Game "${def.id}" is already registered`);
      games.set(def.id, def);
    },
    list: () => [...games.values()].sort((a, b) => a.order - b.order),
    get: (id) => games.get(id),
  };
  defs.forEach(registry.register);
  return registry;
}

/**
 * The central registry: order, data and lazy loading of every game. Duration
 * (minutes) and difficulty (1–3) are estimates each game adjusts once built.
 */
export const registry = createRegistry([
  {
    id: 'siege',
    order: 1,
    status: 'playable',
    title: t.games.siege.title,
    tagline: t.games.siege.tagline,
    instructions: t.games.siege.instructions,
    color: '#ffa94d',
    category: 'destruction',
    durationMin: 3,
    difficulty: 2,
    engine: 'phaser',
    assists: [{ id: 'extraShot', changesConditions: true }],
    load: () => import('./siege').then((m) => m.default),
  },
  {
    id: 'office',
    order: 2,
    status: 'playable',
    title: t.games.office.title,
    tagline: t.games.office.tagline,
    instructions: t.games.office.instructions,
    color: '#ff6b9a',
    category: 'skill',
    durationMin: 2,
    difficulty: 1,
    engine: 'phaser',
    assists: [{ id: 'extraTime', changesConditions: true }],
    load: () => import('./office').then((m) => m.default),
  },
  {
    id: 'chain',
    order: 3,
    status: 'playable',
    title: t.games.chain.title,
    tagline: t.games.chain.tagline,
    instructions: t.games.chain.instructions,
    color: '#a78bfa',
    category: 'logic',
    durationMin: 4,
    difficulty: 2,
    engine: 'phaser',
    assists: [{ id: 'highlight', changesConditions: false }],
    load: () => import('./chain').then((m) => m.default),
  },
  {
    id: 'pressure',
    order: 4,
    status: 'playable',
    title: t.games.pressure.title,
    tagline: t.games.pressure.tagline,
    instructions: t.games.pressure.instructions,
    color: '#38bdf8',
    category: 'relaxation',
    durationMin: 2,
    difficulty: 1,
    engine: 'phaser',
    // A plain asset URL: an import() would add a script chunk to the home.
    image: async () => new URL('../assets/pressure/cover.webp', import.meta.url).href,
    sounds: {
      ...MATERIAL_SOUNDS,
      hiss: { files: ['pressure/hiss-1.wav', 'pressure/hiss-2.wav', 'pressure/hiss-3.wav'], channel: 'effects', pitchVariation: 0.08 },
      motor: { files: ['pressure/motor-loop.wav'], channel: 'ambience', volume: 0.5 },
      belt: { files: ['pressure/belt-loop.wav'], channel: 'ambience', volume: 0.6 },
    },
    assists: [],
    load: () => import('./pressure').then((m) => m.default),
  },
  {
    id: 'cleaning',
    order: 5,
    status: 'playable',
    title: t.games.cleaning.title,
    tagline: t.games.cleaning.tagline,
    instructions: t.games.cleaning.instructions,
    color: '#34d399',
    category: 'relaxation',
    durationMin: 3,
    difficulty: 1,
    engine: 'phaser',
    // A plain URL: a dynamic import would add a script request to the home.
    image: async () => cleaningCover,
    sounds: {
      jet: { files: ['cleaning/jet.mp3'], channel: 'ambience', volume: 0.55 },
      spray: { files: ['cleaning/spray.mp3'], channel: 'ambience', volume: 0.7 },
      'water-impact': MATERIAL_SOUNDS['water-impact'],
      'water-break': MATERIAL_SOUNDS['water-break'],
    },
    assists: [],
    load: () => import('./cleaning').then((m) => m.default),
  },
  {
    id: 'demolition',
    order: 6,
    status: 'playable',
    title: t.games.demolition.title,
    tagline: t.games.demolition.tagline,
    instructions: t.games.demolition.instructions,
    color: '#f87171',
    category: 'destruction',
    durationMin: 4,
    difficulty: 2,
    engine: 'phaser',
    // A URL, not import(): a dynamic import would add a script chunk to the home.
    image: async () => new URL('../assets/demolition/cover.webp', import.meta.url).href,
    sounds: {
      engine: { files: ['demolition/engine-loop.mp3'], channel: 'ambience', volume: 0.35 },
      hydraulics: { files: ['demolition/hydraulics.mp3'], channel: 'effects', volume: 0.5, pitchVariation: 0.08 },
      collapse: { files: ['demolition/collapse.mp3'], channel: 'effects', volume: 0.8, pitchVariation: 0.06 },
      ...pick(MATERIAL_SOUNDS, ['stone', 'wood', 'glass', 'metal', 'plastic']),
    },
    assists: [{ id: 'extraTime', changesConditions: true }],
    load: () => import('./demolition').then((m) => m.default),
  },
  {
    id: 'zen',
    order: 7,
    status: 'comingSoon',
    title: t.games.zen.title,
    color: '#facc15',
    category: 'precision',
    durationMin: 3,
    difficulty: 1,
    engine: 'phaser',
    assists: [],
  },
  {
    id: 'blackhole',
    order: 8,
    status: 'comingSoon',
    title: t.games.blackhole.title,
    color: '#818cf8',
    category: 'physics',
    durationMin: 5,
    difficulty: 3,
    engine: 'three',
    assists: [],
  },
]);

/**
 * Games that only exist in the e2e build: opened by their address
 * (`#/play/<id>`) as a «Pausa rápida» match, never listed nor part of the
 * challenge. Production builds drop them, and their modules, entirely.
 */
export const testGames = createRegistry(
  import.meta.env.VITE_TEST_MODE === 'true'
    ? [
        {
          id: 'three-test',
          order: 0,
          status: 'playable',
          title: 'Prueba 3D',
          tagline: 'Un cubo que gira con Three.js.',
          instructions: [{ icon: 'star', text: 'Mirá girar el cubo.' }],
          color: '#818cf8',
          category: 'physics',
          durationMin: 1,
          difficulty: 1,
          engine: 'three',
          assists: [],
          load: () => import('./threeTest').then((m) => m.default),
        },
      ]
    : [],
);
