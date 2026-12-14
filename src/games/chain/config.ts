import { CONFIG } from '../../config';
import type { MaterialName } from '../../engine/materials';

/** Every tunable value of "Reacción en cadena". */
export const CHAIN_CONFIG = {
  world: { width: 960, height: 540 },
  rules: {
    /** Share of targets (activated or destroyed) needed to win. */
    winPercent: 80,
    /** Actions allowed per match when the attempt limit is on. */
    maxActions: 3,
  },
  stars: {
    /** Winning with this many actions or fewer earns two stars. */
    twoStarsMaxActions: 2,
    /** Reaching this share of targets with `threeStarsMaxActions` or fewer earns three. */
    threeStarsPercent: 100,
    threeStarsMaxActions: 2,
  },
  score: {
    perTarget: 500,
    perChainLink: 40,
  },
  /** A target counts once it is hit (moves faster than `activateSpeed`, px per step), moves or turns this much, or leaves the stage. */
  target: { activateSpeed: 1.2, moveDistance: 24, turnAngle: 0.5 },
  reaction: {
    /** An element joins the chain the first time it moves faster than this (px per step). */
    linkSpeed: 0.8,
    /** The scene is settled when nothing moves faster than this for `settleSteps` steps. */
    settleSpeed: 0.12,
    settleAngularSpeed: 0.01,
    settleSteps: 45,
    /** A reaction never lasts longer than this (simulated time); then the scene counts as settled. */
    maxWaitMs: 10_000,
    /** Chain length that triggers slow motion (once per reaction). */
    slowMotionLinks: 10,
    /** A celebration every this many links. */
    celebrateEvery: 5,
  },
  limits: {
    /** Bodies in the world; scenarios with more are rejected. */
    maxBodies: 80,
    /** Live particles; enforced by the shared effects emitter (one pooled emitter). */
    maxParticles: CONFIG.effects.maxAliveParticles,
    /** Particles per burst, so a single burst never floods the pool. */
    burstParticles: 14,
    /** Bodies further than this outside the stage are removed. */
    offStageMargin: 80,
  },
  /** Physical properties of each element type. Sizes in px. */
  elements: {
    ball: { radius: 18, material: 'iron' as MaterialName },
    domino: { width: 10, height: 60, material: 'stone' as MaterialName, friction: 0.1 },
    box: { size: 40, material: 'wood' as MaterialName },
    barrel: { width: 34, height: 44, material: 'wood' as MaterialName },
    block: { material: 'stone' as MaterialName },
    bridge: { height: 12, material: 'wood' as MaterialName },
    pendulum: { radius: 26, material: 'iron' as MaterialName, frictionAir: 0.03 },
    /** Force applied to the top of a pushed element. */
    push: { force: 0.02 },
  },
} as const;
