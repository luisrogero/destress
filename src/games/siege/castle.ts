/**
 * Castles are pure data: adding a castle means adding another `CastleDef`,
 * never changing the game logic. Coordinates are the centre of each piece's
 * bounding box, in world pixels (ground top at SIEGE.world.groundY = 640).
 */
import type { MaterialName } from '../../engine/materials';
import type { ProjectileKind } from './config';

export type PieceKind = 'block' | 'wall' | 'tower' | 'gate' | 'beam' | 'platform' | 'roof' | 'barrel' | 'flag' | 'decor';

export type PieceDef = {
  kind: PieceKind;
  material: MaterialName;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type Shot = { projectile: ProjectileKind; angleDeg: number; power: number };

export type CastleDef = {
  id: string;
  pieces: readonly PieceDef[];
  /** A documented sequence that wins this castle; also feeds the assist hint. */
  solution: readonly Shot[];
};

/** Barrels, the flag and decorations are props: they do not count towards destruction. */
export const isStructural = (kind: PieceKind) => kind !== 'barrel' && kind !== 'flag' && kind !== 'decor';

export const CASTLE_1: CastleDef = {
  id: 'castle-1',
  pieces: [
    // Left tower with its roof.
    { kind: 'tower', material: 'stone', x: 830, y: 610, w: 64, h: 60 },
    { kind: 'tower', material: 'stone', x: 830, y: 550, w: 64, h: 60 },
    { kind: 'tower', material: 'stone', x: 830, y: 490, w: 64, h: 60 },
    { kind: 'roof', material: 'wood', x: 830, y: 435, w: 84, h: 50 },
    // Gatehouse: two pillars, the gate, a beam and battlements.
    { kind: 'wall', material: 'stone', x: 895, y: 575, w: 28, h: 130 },
    { kind: 'wall', material: 'stone', x: 985, y: 575, w: 28, h: 130 },
    { kind: 'gate', material: 'wood', x: 940, y: 590, w: 58, h: 100 },
    { kind: 'beam', material: 'wood', x: 940, y: 501, w: 130, h: 18 },
    { kind: 'block', material: 'stone', x: 892, y: 479, w: 26, h: 26 },
    { kind: 'block', material: 'stone', x: 988, y: 479, w: 26, h: 26 },
    { kind: 'barrel', material: 'wood', x: 940, y: 477, w: 24, h: 30 },
    // Keep: walls, a wooden floor, an upper storey, a platform and its roof.
    { kind: 'wall', material: 'stone', x: 1045, y: 555, w: 30, h: 170 },
    { kind: 'wall', material: 'stone', x: 1155, y: 555, w: 30, h: 170 },
    { kind: 'beam', material: 'wood', x: 1100, y: 461, w: 150, h: 18 },
    { kind: 'block', material: 'stone', x: 1050, y: 422, w: 40, h: 60 },
    { kind: 'block', material: 'stone', x: 1150, y: 422, w: 40, h: 60 },
    { kind: 'platform', material: 'wood', x: 1100, y: 384, w: 150, h: 16 },
    { kind: 'roof', material: 'wood', x: 1100, y: 341, w: 170, h: 70 },
    { kind: 'barrel', material: 'wood', x: 1085, y: 625, w: 26, h: 30 },
    { kind: 'decor', material: 'light', x: 1120, y: 626, w: 26, h: 28 },
    // Right tower crowned by the flag.
    { kind: 'tower', material: 'stone', x: 1215, y: 610, w: 56, h: 60 },
    { kind: 'tower', material: 'stone', x: 1215, y: 550, w: 56, h: 60 },
    { kind: 'tower', material: 'stone', x: 1215, y: 490, w: 56, h: 60 },
    { kind: 'flag', material: 'light', x: 1215, y: 425, w: 8, h: 70 },
  ],
  // Iron ball at the gatehouse, then a low barrel into the keep: 2 shots, 3 stars.
  solution: [
    { projectile: 'iron', angleDeg: 30, power: 0.9 },
    { projectile: 'barrel', angleDeg: 15, power: 0.8 },
  ],
};
