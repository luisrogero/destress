/**
 * Scenarios are plain data: adding one means adding another `Scenario`, not
 * touching the game logic. Coordinates are px in a 960×540 world (y down);
 * rectangles are given by their centre.
 */
export type ElementType = 'ramp' | 'platform' | 'ball' | 'domino' | 'box' | 'barrel' | 'block' | 'bridge' | 'pendulum';

export type ElementDef = {
  id: string;
  type: ElementType;
  /** Centre; for a pendulum, its pivot. */
  x: number;
  y: number;
  /** Size of ramps, platforms, blocks and bridges (other types take it from the config). */
  w?: number;
  h?: number;
  /** Radians. For a pendulum, the starting angle from the vertical (negative = to the left). */
  angle?: number;
  /** Pendulum rope length. */
  length?: number;
  /** Counts towards the goal when activated (moved, toppled) or destroyed (left the stage). */
  target?: boolean;
};

export type ActionKind = 'release' | 'push' | 'remove';

export type ActivableDef = {
  /** The element acted on; it is also the activable's id. */
  element: string;
  action: ActionKind;
  /** For a push: +1 to the right, -1 to the left. */
  direction?: 1 | -1;
  /** Accessible name of the action. */
  label: string;
};

export type Scenario = {
  id: string;
  elements: ElementDef[];
  activables: ActivableDef[];
  /**
   * Documented solutions (activable ids in order, each one played once the
   * scene is still). Tests run them; the assist highlights `threeStars[0]`.
   */
  solutions: { win: string[]; threeStars: string[]; lose: string[] };
  /** Tip shown after a defeat: what to observe. */
  hint: string;
};

/**
 * "El taller" (9 targets: 80 % means 8). On the left, a held ball rolls down
 * a ramp into a domino line that topples a four-box tower. On the right, a
 * pendulum sweeps two barrels off a ledge and then hits a tower standing on a
 * bridge; removing the bridge's right support only drops that tower.
 *
 * Solutions (each action played once the scene is still; verified by tests):
 * - Three stars (100 %, 2 actions): push the domino, then release the pendulum.
 * - Win (100 %, 3 actions, one star): remove the support, push the domino,
 *   release the pendulum.
 * - Defeat (78 %): push the domino, remove the support, release the ball: the
 *   ledge barrels are never touched.
 */
export const WORKSHOP: Scenario = {
  id: 'workshop',
  elements: [
    { id: 'floor', type: 'platform', x: 480, y: 530, w: 960, h: 20 },
    // Left: a held ball on a ramp that ends on a shelf of dominoes.
    { id: 'ramp', type: 'ramp', x: 80, y: 356, w: 179, h: 12, angle: 0.675 },
    { id: 'ball', type: 'ball', x: 40, y: 293 },
    { id: 'shelf-b', type: 'platform', x: 205, y: 426, w: 210, h: 12 },
    { id: 'domino-1', type: 'domino', x: 180, y: 390 },
    { id: 'domino-2', type: 'domino', x: 210, y: 390 },
    { id: 'domino-3', type: 'domino', x: 240, y: 390 },
    { id: 'domino-4', type: 'domino', x: 270, y: 390 },
    { id: 'domino-5', type: 'domino', x: 300, y: 390 },
    { id: 'tower-b1', type: 'box', x: 340, y: 500, target: true },
    { id: 'tower-b2', type: 'box', x: 340, y: 460, target: true },
    { id: 'tower-b3', type: 'box', x: 340, y: 420, target: true },
    { id: 'tower-b4', type: 'box', x: 340, y: 380, target: true },
    // Right: a pendulum that sweeps a ledge with two barrels and then a tower
    // standing on a bridge held by two supports.
    { id: 'pendulum', type: 'pendulum', x: 790, y: 30, length: 250, angle: -1.1 },
    { id: 'ledge', type: 'platform', x: 650, y: 296, w: 44, h: 12 },
    { id: 'barrel-1', type: 'barrel', x: 650, y: 268, target: true },
    { id: 'barrel-2', type: 'barrel', x: 650, y: 224, target: true },
    { id: 'support-l', type: 'block', x: 760, y: 428, w: 24, h: 184 },
    { id: 'support-r', type: 'block', x: 900, y: 428, w: 24, h: 184 },
    { id: 'bridge', type: 'bridge', x: 830, y: 330, w: 180 },
    { id: 'tower-d1', type: 'box', x: 815, y: 304, target: true },
    { id: 'tower-d2', type: 'box', x: 815, y: 264, target: true },
    { id: 'tower-d3', type: 'box', x: 815, y: 224, target: true },
  ],
  activables: [
    { element: 'ball', action: 'release', label: 'Soltar la bola de la rampa' },
    { element: 'domino-1', action: 'push', direction: 1, label: 'Empujar la primera ficha de dominó' },
    { element: 'support-r', action: 'remove', label: 'Quitar el soporte derecho del puente' },
    { element: 'pendulum', action: 'release', label: 'Soltar el péndulo' },
  ],
  solutions: {
    threeStars: ['domino-1', 'pendulum'],
    win: ['support-r', 'domino-1', 'pendulum'],
    lose: ['domino-1', 'support-r', 'ball'],
  },
  hint: 'Seguí con la vista el recorrido del péndulo: toca más cosas de las que parece. Quitar un soporte solo derriba lo que tiene encima.',
};
