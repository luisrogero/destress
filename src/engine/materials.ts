import type { SoundName } from '../audio/sounds';

/**
 * Physical materials shared by every game. Values are Matter body options
 * (density in mass per px², friction 0–1, restitution = bounce 0–1).
 */
export type Material = {
  density: number;
  friction: number;
  frictionStatic: number;
  frictionAir: number;
  restitution: number;
  /** Sound played when a body of this material is hit. */
  impactSound: SoundName;
};

export const MATERIALS = {
  stone: { density: 0.006, friction: 0.8, frictionStatic: 1, frictionAir: 0.005, restitution: 0.05, impactSound: 'impact-stone' },
  wood: { density: 0.0018, friction: 0.6, frictionStatic: 0.8, frictionAir: 0.01, restitution: 0.15, impactSound: 'impact-wood' },
  iron: { density: 0.009, friction: 0.4, frictionStatic: 0.6, frictionAir: 0.004, restitution: 0.1, impactSound: 'impact-metal' },
  light: { density: 0.0006, friction: 0.3, frictionStatic: 0.4, frictionAir: 0.03, restitution: 0.35, impactSound: 'impact-paper' },
} as const satisfies Record<string, Material>;

export type MaterialName = keyof typeof MATERIALS;

/** Matter body options for a material (merge with shape options). */
export function materialBody(name: MaterialName) {
  const { density, friction, frictionStatic, frictionAir, restitution } = MATERIALS[name];
  return { density, friction, frictionStatic, frictionAir, restitution, label: name };
}
