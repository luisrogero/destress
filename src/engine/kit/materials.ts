import type { RecordedSound } from '../../games/contract';

/**
 * The shared material kit: for each material, its Matter physics, its
 * procedural look, its impact and break particles and its recorded sounds.
 * Pure data, no engine: `sim.ts` uses the physics, `look.ts` and `stage.ts`
 * the rest. The legacy materials of the 1.0 games stay in ../materials.ts.
 */
export type KitMaterialName = 'stone' | 'wood' | 'glass' | 'metal' | 'plastic' | 'fruit' | 'water';

export type MaterialSoundName = `${KitMaterialName}-${'impact' | 'break'}`;

export type Grain = 'speckle' | 'rings' | 'clear' | 'brushed' | 'molded' | 'skin' | 'liquid';

export type ParticleShape = 'chip' | 'splinter' | 'shard' | 'spark' | 'drop';

export type ParticleSpec = {
  shape: ParticleShape;
  /** Tints picked at random; without them, the body's own colour. */
  colors?: readonly number[];
  /** Particles of a full-strength hit at high quality. */
  count: number;
  /** Top speed in px/s of a full-strength hit. */
  speed: number;
  gravity: number;
  lifespanMs: number;
  scale: number;
};

export type KitMaterial = {
  physics: { density: number; friction: number; frictionStatic: number; frictionAir: number; restitution: number };
  /** Hit strength (0–1, see KitSim) at which a body breaks. Water never breaks: it splashes big. */
  toughness: number;
  look: {
    /** Base colours: each piece picks one by its seed and shifts it a little. */
    palette: readonly number[];
    grain: Grain;
    /** 0–1: size and strength of the light's glint. */
    gloss: number;
    /** 0–1: chips, scratches and dirt. */
    wear: number;
    alpha: number;
  };
  particles: { impact: ParticleSpec; break: ParticleSpec };
};

export const KIT_MATERIALS = {
  stone: {
    physics: { density: 0.006, friction: 0.8, frictionStatic: 1, frictionAir: 0.005, restitution: 0.05 },
    toughness: 0.75,
    look: { palette: [0x8d8a83, 0x9a9184, 0x7f8287], grain: 'speckle', gloss: 0.1, wear: 0.7, alpha: 1 },
    particles: {
      impact: { shape: 'chip', colors: [0x9b968c, 0x6e6a64, 0xb9b3a7], count: 10, speed: 220, gravity: 900, lifespanMs: 650, scale: 0.55 },
      break: { shape: 'chip', colors: [0x9b968c, 0x6e6a64, 0xc8c2b6], count: 30, speed: 320, gravity: 900, lifespanMs: 900, scale: 0.8 },
    },
  },
  wood: {
    physics: { density: 0.0018, friction: 0.6, frictionStatic: 0.8, frictionAir: 0.01, restitution: 0.15 },
    toughness: 0.6,
    look: { palette: [0xa8743f, 0x9a6635, 0xb98550], grain: 'rings', gloss: 0.15, wear: 0.4, alpha: 1 },
    particles: {
      impact: { shape: 'splinter', colors: [0xc8955c, 0x8a5a2b], count: 8, speed: 200, gravity: 800, lifespanMs: 700, scale: 0.6 },
      break: { shape: 'splinter', colors: [0xd6a46a, 0x8a5a2b, 0x6b4321], count: 26, speed: 300, gravity: 800, lifespanMs: 1000, scale: 0.9 },
    },
  },
  glass: {
    physics: { density: 0.005, friction: 0.3, frictionStatic: 0.4, frictionAir: 0.005, restitution: 0.1 },
    toughness: 0.35,
    look: { palette: [0xbfe6f0, 0xcdeee2, 0xd8e8f7], grain: 'clear', gloss: 1, wear: 0.1, alpha: 0.55 },
    particles: {
      impact: { shape: 'shard', colors: [0xe8fbff, 0xb7e3ee], count: 6, speed: 180, gravity: 900, lifespanMs: 500, scale: 0.45 },
      break: { shape: 'shard', colors: [0xffffff, 0xcff3fb, 0x9fd5e3], count: 36, speed: 340, gravity: 950, lifespanMs: 950, scale: 0.75 },
    },
  },
  metal: {
    physics: { density: 0.009, friction: 0.4, frictionStatic: 0.6, frictionAir: 0.004, restitution: 0.1 },
    toughness: 0.95,
    look: { palette: [0x8f99a3, 0x7c868f, 0xa0a6ab], grain: 'brushed', gloss: 0.8, wear: 0.35, alpha: 1 },
    particles: {
      impact: { shape: 'spark', colors: [0xfff2b0, 0xffc34d, 0xffffff], count: 12, speed: 360, gravity: 500, lifespanMs: 380, scale: 0.5 },
      break: { shape: 'spark', colors: [0xfff2b0, 0xffa630, 0xffffff], count: 30, speed: 420, gravity: 500, lifespanMs: 600, scale: 0.7 },
    },
  },
  plastic: {
    physics: { density: 0.0012, friction: 0.35, frictionStatic: 0.45, frictionAir: 0.012, restitution: 0.45 },
    toughness: 0.7,
    look: { palette: [0xe8483d, 0x2f7de1, 0xf2c230, 0x3fb56b], grain: 'molded', gloss: 0.6, wear: 0.15, alpha: 1 },
    particles: {
      impact: { shape: 'chip', count: 5, speed: 160, gravity: 900, lifespanMs: 450, scale: 0.4 },
      break: { shape: 'chip', count: 22, speed: 300, gravity: 900, lifespanMs: 850, scale: 0.7 },
    },
  },
  fruit: {
    physics: { density: 0.0016, friction: 0.7, frictionStatic: 0.9, frictionAir: 0.01, restitution: 0.2 },
    toughness: 0.45,
    look: { palette: [0xd62f2f, 0xf28a1d, 0x8cc63f, 0xf5d33a], grain: 'skin', gloss: 0.55, wear: 0.2, alpha: 1 },
    particles: {
      impact: { shape: 'drop', count: 8, speed: 180, gravity: 900, lifespanMs: 550, scale: 0.45 },
      break: { shape: 'drop', count: 36, speed: 320, gravity: 950, lifespanMs: 900, scale: 0.75 },
    },
  },
  water: {
    // A still sensor region: bodies inside get drag and buoyancy (see KitSim).
    physics: { density: 0.0025, friction: 0, frictionStatic: 0, frictionAir: 0, restitution: 0 },
    toughness: 0.55,
    look: { palette: [0x2d7fb8, 0x2a8fa8], grain: 'liquid', gloss: 0.9, wear: 0, alpha: 0.78 },
    particles: {
      impact: { shape: 'drop', colors: [0xbfe9ff, 0x7cc7ee, 0xffffff], count: 14, speed: 260, gravity: 900, lifespanMs: 650, scale: 0.5 },
      break: { shape: 'drop', colors: [0xd8f3ff, 0x7cc7ee, 0xffffff], count: 44, speed: 420, gravity: 950, lifespanMs: 1000, scale: 0.75 },
    },
  },
} as const satisfies Record<KitMaterialName, KitMaterial>;

export const KIT_MATERIAL_NAMES = Object.keys(KIT_MATERIALS) as KitMaterialName[];

const files = (name: MaterialSoundName, count: number) =>
  Array.from({ length: count }, (_, i) => `shared/materials/${name}-${i + 1}.mp3`);

/**
 * Shared sound manifest of the kit (paths under src/assets/, credited in
 * credits.json). Impacts and breaks of every material, each with variants.
 */
export const MATERIAL_SOUNDS = {
  'stone-impact': { files: files('stone-impact', 4), channel: 'effects', pitchVariation: 0.08 },
  'stone-break': { files: files('stone-break', 3), channel: 'effects', pitchVariation: 0.06 },
  'wood-impact': { files: files('wood-impact', 3), channel: 'effects', pitchVariation: 0.1 },
  'wood-break': { files: files('wood-break', 3), channel: 'effects', pitchVariation: 0.08 },
  'glass-impact': { files: files('glass-impact', 4), channel: 'effects', volume: 0.8, pitchVariation: 0.1 },
  'glass-break': { files: files('glass-break', 3), channel: 'effects', volume: 0.9, pitchVariation: 0.06 },
  'metal-impact': { files: files('metal-impact', 4), channel: 'effects', volume: 0.8, pitchVariation: 0.08 },
  'metal-break': { files: files('metal-break', 3), channel: 'effects', volume: 0.9, pitchVariation: 0.05 },
  'plastic-impact': { files: files('plastic-impact', 4), channel: 'effects', pitchVariation: 0.12 },
  'plastic-break': { files: files('plastic-break', 3), channel: 'effects', pitchVariation: 0.08 },
  'fruit-impact': { files: files('fruit-impact', 4), channel: 'effects', pitchVariation: 0.12 },
  'fruit-break': { files: files('fruit-break', 3), channel: 'effects', pitchVariation: 0.1 },
  'water-impact': { files: files('water-impact', 4), channel: 'effects', volume: 0.8, pitchVariation: 0.1 },
  'water-break': { files: files('water-break', 3), channel: 'effects', volume: 0.9, pitchVariation: 0.06 },
} as const satisfies Record<MaterialSoundName, RecordedSound>;
