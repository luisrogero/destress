/** Pure rules of "Asedio medieval": no physics engine, no rendering. */
import type { Stars } from '../contract';
import type { Shot } from './castle';
import { SIEGE } from './config';
import { TEXTS } from './texts';

export type PieceState = {
  structural: boolean;
  broken: boolean;
  outOfStage: boolean;
  /** Largest distance (px) the piece has ever been from its rest position. */
  maxDisplacement: number;
};

export function isDestroyed(p: PieceState, displacedPx: number = SIEGE.rules.displacedPx) {
  return p.broken || p.outOfStage || p.maxDisplacement > displacedPx;
}

/** Share (0–100) of structural pieces destroyed; each piece counts once, whatever happened to it. */
export function destructionPercent(pieces: readonly PieceState[], displacedPx: number = SIEGE.rules.displacedPx) {
  const structural = pieces.filter((p) => p.structural);
  if (structural.length === 0) return 0;
  const destroyed = structural.filter((p) => isDestroyed(p, displacedPx)).length;
  return (destroyed / structural.length) * 100;
}

/** Shots available in a match, or Infinity without attempt limit. */
export function shotLimit(options: { attemptLimit: boolean; assist: boolean }) {
  if (!options.attemptLimit) return Infinity;
  return SIEGE.rules.shots + (options.assist ? SIEGE.rules.assistExtraShots : 0);
}

/** Decided once the scene has settled after a shot. */
export function turnOutcome(percent: number, shotsUsed: number, limit: number): 'win' | 'lose' | 'continue' {
  if (percent >= SIEGE.rules.targetPercent) return 'win';
  return shotsUsed >= limit ? 'lose' : 'continue';
}

export function starsFor(win: boolean, shotsUsed: number): Stars {
  if (!win) return 0;
  if (shotsUsed <= SIEGE.rules.threeStarsMaxShots) return 3;
  if (shotsUsed <= SIEGE.rules.twoStarsMaxShots) return 2;
  return 1;
}

export function scoreFor(percent: number, win: boolean, unusedShots: number) {
  return Math.round(percent * SIEGE.score.perPercent) + (win ? unusedShots * SIEGE.score.perUnusedShot : 0);
}

/** Where the projectile went, relative to the castle. */
export type ShotReach = 'short' | 'long' | 'hit';

/**
 * One of the brief's six messages for a shot. `collapseShare` (0–1) is the part
 * of the gain that came from pieces falling or being pushed rather than broken.
 * Weak shots get the gentlest message; the correction tip follows it.
 */
export function shotMessage(gain: number, projectile: Shot['projectile'], reach: ShotReach, collapseShare: number) {
  const m = TEXTS.shotMessages;
  if (gain >= 40) return m.huge;
  if (gain >= 25) return m.great;
  if (projectile === 'knight') return m.knight;
  if (gain < 10 || collapseShare > 0.5) return m.gravity;
  if (reach === 'hit' && collapseShare === 0) return m.perfect;
  return m.good;
}

/** Short tip after a shot that added little or nothing. */
export function correctionTip(gain: number, reach: ShotReach) {
  if (gain >= 10) return null;
  if (reach === 'short') return TEXTS.tips.short;
  if (reach === 'long') return TEXTS.tips.long;
  return TEXTS.tips.base;
}

/** Hint attached to a defeat; with assist it names a concrete shot that works. */
export function defeatHint(assist: boolean, lastReach: ShotReach | null, solution: readonly Shot[]) {
  const first = solution[0];
  if (assist && first) return TEXTS.hints.concrete(first);
  if (lastReach === 'short') return TEXTS.hints.short;
  if (lastReach === 'long') return TEXTS.hints.long;
  return TEXTS.hints.generic;
}
