/**
 * Headless physics of the material kit: Matter bodies made of kit materials,
 * their hits (impact or break by strength), the fragments of a break and the
 * drag and buoyancy of water. It draws nothing and knows no graphics quality:
 * views (stage.ts) only read it, so changing them never changes the result.
 */
import { CONFIG } from '../../config';
import { Phaser } from '../phaser';
import { KIT_MATERIALS, type KitMaterialName } from './materials';

const Matter = (Phaser.Physics.Matter as unknown as { Matter: typeof MatterJS }).Matter;
type Body = MatterJS.BodyType;
type Pair = { bodyA: Body; bodyB: Body; collision: { supports: { x: number; y: number }[] } };

export type KitShape = { kind: 'box'; w: number; h: number } | { kind: 'circle'; r: number };

export type KitBody = {
  readonly id: number;
  readonly material: KitMaterialName;
  readonly shape: KitShape;
  /** Picks the look variant, so two pieces never look identical. */
  readonly seed: number;
  readonly body: Body;
  readonly fragment: boolean;
};

export type KitEvent = {
  type: 'impact' | 'break';
  /** Id of the piece hit. */
  id: number;
  material: KitMaterialName;
  x: number;
  y: number;
  /** 0–1. */
  strength: number;
  /** Rough diameter of the piece, px. */
  size: number;
  seed: number;
};

const K = CONFIG.kit;
const area = (s: KitShape) => (s.kind === 'box' ? s.w * s.h : Math.PI * s.r * s.r);

export class KitSim {
  readonly engine = Matter.Engine.create({ enableSleeping: true });
  private readonly world = this.engine.world as unknown as MatterJS.CompositeType;
  /** Live pieces, in creation order. */
  readonly bodies: KitBody[] = [];
  private readonly byBody = new Map<Body, KitBody>();
  private readonly expiry = new Map<KitBody, number>();
  private readonly pendingBreaks = new Map<KitBody, number>();
  private events: KitEvent[] = [];
  private nextId = 1;
  steps = 0;

  constructor() {
    Matter.Events.on(this.engine, 'collisionStart', (e: { pairs: Pair[] }) => {
      for (const pair of e.pairs) this.onPair(pair);
    });
  }

  /** Adds a piece; water is always a still sensor region (box). */
  add(material: KitMaterialName, x: number, y: number, shape: KitShape, o: { isStatic?: boolean; seed?: number; angle?: number } = {}) {
    const water = material === 'water';
    const options = {
      ...KIT_MATERIALS[material].physics,
      label: material,
      isStatic: water || Boolean(o.isStatic),
      isSensor: water,
      angle: o.angle ?? 0,
      ...(shape.kind === 'box' && !water ? { chamfer: { radius: Math.min(3, shape.w / 6, shape.h / 6) } } : {}),
    };
    const body =
      shape.kind === 'box' ? Matter.Bodies.rectangle(x, y, shape.w, shape.h, options) : Matter.Bodies.circle(x, y, shape.r, options);
    return this.track({ id: this.nextId++, material, shape, seed: o.seed ?? this.nextId * 7919, body, fragment: false });
  }

  /** A static body with no material (floors, walls): the game draws it. */
  addStatic(x: number, y: number, w: number, h: number) {
    const body = Matter.Bodies.rectangle(x, y, w, h, { isStatic: true, friction: 0.8 });
    Matter.Composite.add(this.world, body);
    return body;
  }

  remove(piece: KitBody) {
    Matter.Composite.remove(this.world, piece.body);
    this.byBody.delete(piece.body);
    this.expiry.delete(piece);
    this.pendingBreaks.delete(piece);
    this.bodies.splice(this.bodies.indexOf(piece), 1);
  }

  /** Hits a piece directly with a strength 0–1 (at `x` on water): impact, or break if strong enough. */
  strike(piece: KitBody, strength: number, x = piece.body.position.x) {
    if (piece.material === 'water') this.splash(piece, x, strength);
    else if (strength >= KIT_MATERIALS[piece.material].toughness && !piece.fragment) this.break(piece, strength);
    else this.emit('impact', piece, piece.body.position, strength);
  }

  /** Pushes every moving piece within `radius` of a point away from it, up to `speed` px per step. */
  push(x: number, y: number, radius: number, speed: number) {
    for (const { body } of this.bodies) {
      if (body.isStatic) continue;
      const dx = body.position.x - x;
      const dy = body.position.y - y;
      const d = Math.hypot(dx, dy);
      if (d >= radius || d === 0) continue;
      const k = (speed * (1 - d / radius)) / d;
      Matter.Sleeping.set(body, false);
      Matter.Body.setVelocity(body, { x: body.velocity.x + dx * k, y: body.velocity.y + dy * k });
    }
  }

  step(dt: number = CONFIG.physics.fixedStepMs) {
    this.applyWater();
    Matter.Engine.update(this.engine, dt);
    for (const [piece, strength] of this.pendingBreaks) this.break(piece, strength);
    this.pendingBreaks.clear();
    this.steps++;
    for (const [piece, at] of this.expiry) if (this.steps >= at) this.remove(piece);
  }

  /** Events since the last call, oldest first. */
  drainEvents(): KitEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  private track(piece: KitBody) {
    Matter.Composite.add(this.world, piece.body);
    this.byBody.set(piece.body, piece);
    this.bodies.push(piece);
    return piece;
  }

  private emit(type: KitEvent['type'], piece: KitBody, at: { x: number; y: number }, strength: number) {
    const size = Math.sqrt(area(piece.shape));
    this.events.push({ type, id: piece.id, material: piece.material, x: at.x, y: at.y, strength: Math.min(1, strength), size, seed: piece.seed });
  }

  private splash(water: KitBody, x: number, strength: number) {
    const top = water.body.bounds.min.y;
    this.emit(strength >= KIT_MATERIALS.water.toughness ? 'break' : 'impact', water, { x, y: top }, strength);
  }

  private onPair(pair: Pair) {
    const a = this.byBody.get(pair.bodyA.parent ?? pair.bodyA);
    const b = this.byBody.get(pair.bodyB.parent ?? pair.bodyB);
    if (!a && !b) return;
    const water = a?.material === 'water' ? a : b?.material === 'water' ? b : undefined;
    if (water) {
      const other = water === a ? pair.bodyB : pair.bodyA;
      const strength = Math.hypot(other.velocity.x, other.velocity.y) / K.fullStrengthSpeed;
      if (!other.isStatic && strength >= K.minStrength) this.splash(water, other.position.x, strength);
      return;
    }
    const rel = Math.hypot(pair.bodyA.velocity.x - pair.bodyB.velocity.x, pair.bodyA.velocity.y - pair.bodyB.velocity.y);
    const strength = Math.min(1, rel / K.fullStrengthSpeed);
    if (strength < K.minStrength) return;
    const at = pair.collision.supports[0] ?? pair.bodyA.position;
    for (const piece of [a, b]) {
      if (!piece || piece.body.isStatic || piece.fragment) continue;
      if (strength >= KIT_MATERIALS[piece.material].toughness) this.pendingBreaks.set(piece, strength);
      else this.emit('impact', piece, at, strength);
    }
  }

  /** Replaces a piece with 2–4 fragments that fly apart and expire. */
  private break(piece: KitBody, strength: number) {
    const { body, shape } = piece;
    this.emit('break', piece, body.position, strength);
    this.remove(piece);
    const n = Math.max(2, Math.min(K.maxFragments, Math.round(area(shape) / K.fragmentArea)));
    const [w, h] = shape.kind === 'box' ? [shape.w, shape.h] : [shape.r * 2, shape.r * 2];
    const along = w >= h;
    const fw = along ? w / n : w;
    const fh = along ? h : h / n;
    const cos = Math.cos(body.angle);
    const sin = Math.sin(body.angle);
    for (let i = 0; i < n; i++) {
      const off = (i - (n - 1) / 2) * (along ? fw : fh);
      const lx = along ? off : 0;
      const ly = along ? 0 : off;
      const x = body.position.x + lx * cos - ly * sin;
      const y = body.position.y + lx * sin + ly * cos;
      const fragment = Matter.Bodies.rectangle(x, y, fw * 0.9, fh * 0.9, {
        ...KIT_MATERIALS[piece.material].physics,
        angle: body.angle,
        label: piece.material,
      });
      const len = Math.hypot(x - body.position.x, y - body.position.y) || 1;
      const kick = 2 + 4 * strength;
      Matter.Body.setVelocity(fragment, {
        x: body.velocity.x + ((x - body.position.x) / len) * kick,
        y: body.velocity.y + ((y - body.position.y) / len) * kick - 2 * strength,
      });
      Matter.Body.setAngularVelocity(fragment, (i % 2 ? 1 : -1) * 0.08 * strength);
      const shard = this.track({
        id: this.nextId++,
        material: piece.material,
        shape: { kind: 'box', w: fw * 0.9, h: fh * 0.9 },
        seed: piece.seed * 31 + i,
        body: fragment,
        fragment: true,
      });
      this.expiry.set(shard, this.steps + K.fragmentSteps);
    }
  }

  /** Bodies in water slow down and float or sink by their density. */
  private applyWater() {
    const g = (this.engine as unknown as { gravity: { x: number; y: number; scale: number } }).gravity;
    for (const water of this.bodies) {
      if (water.material !== 'water') continue;
      const { min, max } = water.body.bounds;
      for (const { body } of this.bodies) {
        if (body.isStatic || body.isSleeping) continue;
        const { x, y } = body.position;
        if (x < min.x || x > max.x || y > max.y) continue;
        const half = (body.bounds.max.y - body.bounds.min.y) / 2 || 1;
        const submerged = Math.max(0, Math.min(1, (y - min.y) / (2 * half) + 0.5));
        if (submerged === 0) continue;
        const lift = body.mass * g.y * g.scale * (KIT_MATERIALS.water.physics.density / body.density) * submerged;
        Matter.Body.applyForce(body, body.position, { x: 0, y: -lift });
        const keep = 1 - K.waterDrag * submerged;
        Matter.Body.setVelocity(body, { x: body.velocity.x * keep, y: body.velocity.y * keep });
        Matter.Body.setAngularVelocity(body, body.angularVelocity * keep);
      }
    }
  }
}
