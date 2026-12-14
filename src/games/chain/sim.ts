/**
 * The simulation of "Reacción en cadena", independent of rendering: a Matter
 * world built from a scenario and advanced in fixed steps, so the same
 * actions always produce the same reaction (and tests can run it headless).
 */
import { CONFIG } from '../../config';
import { MATERIALS, materialBody, type MaterialName } from '../../engine/materials';
import { Phaser } from '../../engine/phaser';
import type { ChainStats, Stars } from '../contract';
import { CHAIN_CONFIG as C } from './config';
import type { ActivableDef, ElementDef, Scenario } from './scenario';

type MatterLib = {
  Engine: typeof MatterJS.Engine;
  Bodies: typeof MatterJS.Bodies;
  Body: typeof MatterJS.Body;
  Composite: typeof MatterJS.Composite;
  Constraint: typeof MatterJS.Constraint;
};
const Matter = (Phaser.Physics.Matter as unknown as { Matter: MatterLib }).Matter;
const { Bodies, Body, Composite, Constraint, Engine } = Matter;

export type SimElement = {
  def: ElementDef;
  body: MatterJS.BodyType;
  material: MaterialName | null;
  /** Rope of a pendulum. */
  rope?: MatterJS.ConstraintType;
  start: { x: number; y: number; angle: number };
  /** Out of the world (left the stage or removed by an action). */
  removed: boolean;
  /** Target already counted. */
  counted: boolean;
  /** Already a link of the current reaction. */
  linked: boolean;
};

export type SimEvents = {
  onLink?(el: SimElement, chain: number): void;
  onTarget?(el: SimElement): void;
};

export function starsFor(percent: number, actions: number): Stars {
  if (percent >= C.stars.threeStarsPercent && actions <= C.stars.threeStarsMaxActions) return 3;
  return actions <= C.stars.twoStarsMaxActions ? 2 : 1;
}

export class ChainSim {
  readonly engine = Engine.create();
  private readonly world = this.engine.world as unknown as MatterJS.CompositeType;
  readonly elements: SimElement[] = [];
  readonly targets: SimElement[];
  readonly used = new Set<string>();
  actionsUsed = 0;
  /** Links of the current reaction. */
  chain = 0;
  longestChain = 0;
  totalLinks = 0;
  /** A reaction is running: the world steps until it settles. */
  running = false;
  private quietSteps = 0;
  private reactionMs = 0;

  constructor(
    readonly scenario: Scenario,
    /** Off (free mode): actions are unlimited and the match never ends in defeat. */
    readonly attemptLimit = true,
    private readonly events: SimEvents = {},
  ) {
    if (scenario.elements.length > C.limits.maxBodies) {
      throw new Error(`Scenario "${scenario.id}" has more than ${C.limits.maxBodies} bodies`);
    }
    for (const def of scenario.elements) this.elements.push(this.build(def));
    this.targets = this.elements.filter((el) => el.def.target);
  }

  private build(def: ElementDef): SimElement {
    const E = C.elements;
    let body: MatterJS.BodyType;
    let material: MaterialName | null = null;
    let rope: MatterJS.ConstraintType | undefined;
    const mat = (name: MaterialName) => ((material = name), materialBody(name));
    switch (def.type) {
      case 'ramp':
      case 'platform':
        body = Bodies.rectangle(def.x, def.y, def.w!, def.h!, { isStatic: true, angle: def.angle ?? 0 });
        break;
      case 'ball':
        body = Bodies.circle(def.x, def.y, E.ball.radius, mat(E.ball.material));
        break;
      case 'domino':
        body = Bodies.rectangle(def.x, def.y, E.domino.width, E.domino.height, { ...mat(E.domino.material), friction: E.domino.friction });
        break;
      case 'box':
        body = Bodies.rectangle(def.x, def.y, E.box.size, E.box.size, { ...mat(E.box.material), chamfer: { radius: 3 } });
        break;
      case 'barrel':
        body = Bodies.rectangle(def.x, def.y, E.barrel.width, E.barrel.height, { ...mat(E.barrel.material), chamfer: { radius: 8 } });
        break;
      case 'block':
        body = Bodies.rectangle(def.x, def.y, def.w!, def.h!, mat(E.block.material));
        break;
      case 'bridge':
        body = Bodies.rectangle(def.x, def.y, def.w!, E.bridge.height, mat(E.bridge.material));
        break;
      case 'pendulum': {
        const angle = def.angle ?? 0;
        const bx = def.x + Math.sin(angle) * def.length!;
        const by = def.y + Math.cos(angle) * def.length!;
        body = Bodies.circle(bx, by, E.pendulum.radius, { ...mat(E.pendulum.material), frictionAir: E.pendulum.frictionAir });
        rope = Constraint.create({ pointA: { x: def.x, y: def.y }, bodyB: body, length: def.length!, stiffness: 1 });
        break;
      }
    }
    Composite.add(this.world, body);
    if (rope) Composite.add(this.world, rope);
    // Elements released by an action wait in place until then.
    if (this.isHeld(def)) Body.setStatic(body, true);
    return {
      def,
      body,
      material,
      rope,
      start: { x: body.position.x, y: body.position.y, angle: body.angle },
      removed: false,
      counted: false,
      linked: false,
    };
  }

  private isHeld(def: ElementDef) {
    return this.scenario.activables.some((a) => a.element === def.id && a.action === 'release');
  }

  get bodyCount() {
    return Composite.allBodies(this.world).length;
  }

  get targetsHit() {
    return this.targets.filter((t) => t.counted).length;
  }

  get targetsPercent() {
    return Math.round((this.targetsHit / this.targets.length) * 100);
  }

  /** Activables still available (each one works once). */
  available(): ActivableDef[] {
    return this.scenario.activables.filter((a) => !this.used.has(a.element));
  }

  /** Actions left, or Infinity without the attempt limit. */
  get actionsLeft() {
    return this.attemptLimit ? Math.max(0, C.rules.maxActions - this.actionsUsed) : Infinity;
  }

  element(id: string) {
    return this.elements.find((el) => el.def.id === id)!;
  }

  /** Applies an action; returns false if it was already used or no actions are left. */
  activate(id: string): boolean {
    const act = this.scenario.activables.find((a) => a.element === id);
    if (!act || this.used.has(id) || this.actionsLeft === 0) return false;
    this.used.add(id);
    this.actionsUsed++;
    const el = this.element(id);
    if (act.action === 'release') {
      Body.setStatic(el.body, false);
    } else if (act.action === 'push') {
      const top = { x: el.body.position.x, y: el.body.bounds.min.y };
      Body.applyForce(el.body, top, { x: (act.direction ?? 1) * C.elements.push.force, y: 0 });
    } else {
      this.remove(el);
    }
    if (!this.running) {
      this.chain = 0;
      for (const e of this.elements) e.linked = false;
    }
    this.running = true;
    this.quietSteps = 0;
    this.reactionMs = 0;
    return true;
  }

  private remove(el: SimElement) {
    el.removed = true;
    Composite.remove(this.world, el.body);
    if (el.rope) Composite.remove(this.world, el.rope);
  }

  /** Advances one fixed step; returns true when the reaction just settled. */
  step(dt: number = CONFIG.physics.fixedStepMs): boolean {
    if (!this.running) return false;
    Engine.update(this.engine, dt);
    this.reactionMs += dt;
    const { width, height } = C.world;
    const m = C.limits.offStageMargin;
    let moving = false;
    for (const el of this.elements) {
      if (el.removed || el.body.isStatic) continue;
      const { body } = el;
      if (body.position.x < -m || body.position.x > width + m || body.position.y > height + m) this.remove(el);
      if (!el.removed && !el.linked && body.speed > C.reaction.linkSpeed) {
        el.linked = true;
        this.chain++;
        this.totalLinks++;
        this.longestChain = Math.max(this.longestChain, this.chain);
        this.events.onLink?.(el, this.chain);
      }
      if (el.def.target && !el.counted) {
        const moved = Math.hypot(body.position.x - el.start.x, body.position.y - el.start.y);
        if (el.removed || body.speed > C.target.activateSpeed || moved > C.target.moveDistance || Math.abs(body.angle - el.start.angle) > C.target.turnAngle) {
          el.counted = true;
          this.events.onTarget?.(el);
        }
      }
      if (!el.removed && (body.speed > C.reaction.settleSpeed || Math.abs(body.angularSpeed) > C.reaction.settleAngularSpeed)) {
        moving = true;
      }
    }
    this.quietSteps = moving ? 0 : this.quietSteps + 1;
    if (this.quietSteps >= C.reaction.settleSteps || this.reactionMs >= C.reaction.maxWaitMs) {
      this.running = false;
      return true;
    }
    return false;
  }

  /** Steps until the current reaction settles (tests and tools). */
  settle() {
    while (this.running) this.step();
  }

  /** Outcome once the scene is still, or null while the match goes on. */
  outcome(): 'win' | 'lose' | null {
    if (this.running || this.actionsUsed === 0) return null;
    if (this.targetsPercent >= C.rules.winPercent) return 'win';
    if (!this.attemptLimit) return null;
    return this.actionsLeft === 0 || this.available().length === 0 ? 'lose' : null;
  }

  stats(): ChainStats {
    return { targetsActivatedPercent: this.targetsPercent, actionsUsed: this.actionsUsed, longestChain: this.longestChain };
  }

  score() {
    return this.targetsHit * C.score.perTarget + this.totalLinks * C.score.perChainLink;
  }

  /** Impact sound of an element's material. */
  impactSound(el: SimElement) {
    return MATERIALS[el.material ?? 'stone'].impactSound;
  }
}
