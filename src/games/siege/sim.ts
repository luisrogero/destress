/**
 * Headless simulation of a siege: castle, projectiles, damage, destruction and
 * settling, on a Matter engine stepped by the caller with a fixed step. It
 * renders nothing, so tests can run whole matches without a browser.
 */
import { CONFIG } from '../../config';
import { materialBody, type MaterialName } from '../../engine/materials';
import { Phaser } from '../../engine/phaser';
import { isStructural, type CastleDef, type PieceDef, type Shot } from './castle';
import { SIEGE, type ProjectileKind } from './config';
import { destructionPercent, type PieceState, type ShotReach } from './rules';

const Matter = (Phaser.Physics.Matter as unknown as { Matter: typeof MatterJS }).Matter;
type Body = MatterJS.BodyType;
/** Matter 0.20 collision pair (Phaser's bundled typings predate it). */
type Pair = { bodyA: Body; bodyB: Body; collision: { normal: { x: number; y: number }; supports: { x: number; y: number }[] } };

const { width: W, height: H, groundY: GROUND } = SIEGE.world;
const LAUNCH = SIEGE.world.launch;
const STEP_MS = CONFIG.physics.fixedStepMs;

export type Piece = {
  def: PieceDef;
  body: Body;
  state: PieceState;
  rest: { x: number; y: number };
  damage: number;
  /** 0–1 share of its resistance already used up. */
  wear: number;
};

export type Projectile = { kind: ProjectileKind; body: Body; landed: boolean; exploded: boolean };
export type Fragment = { body: Body; material: MaterialName; expiresAt: number };

export type SimEvent =
  | { type: 'impact'; x: number; y: number; material: MaterialName; strength: number }
  | { type: 'break'; x: number; y: number; material: MaterialName; size: number }
  | { type: 'explosion'; x: number; y: number }
  | { type: 'knight-land'; x: number; y: number };

export function launchVelocity(shot: Shot) {
  const power = Math.min(1, Math.max(SIEGE.physics.minPower, shot.power));
  const angle = (Math.min(SIEGE.physics.maxAngleDeg, Math.max(SIEGE.physics.minAngleDeg, shot.angleDeg)) * Math.PI) / 180;
  const speed = power * SIEGE.physics.maxLaunchSpeed;
  return { x: Math.cos(angle) * speed, y: -Math.sin(angle) * speed };
}

/** Estimated path of a shot (ignores collisions), integrated like Matter does. */
export function trajectory(shot: Shot, steps: number = SIEGE.previewSteps) {
  const v = launchVelocity(shot);
  const air = 1 - SIEGE.projectiles[shot.projectile].frictionAir;
  const g = SIEGE.physics.gravity * 0.001 * STEP_MS * STEP_MS;
  const points: { x: number; y: number }[] = [];
  let { x, y } = LAUNCH;
  for (let i = 0; i < steps && y < GROUND; i++) {
    v.x *= air;
    v.y = v.y * air + g;
    x += v.x;
    y += v.y;
    points.push({ x, y });
  }
  return points;
}

export class SiegeSim {
  readonly engine = Matter.Engine.create({ enableSleeping: true });
  private readonly world = this.engine.world as unknown as MatterJS.CompositeType;
  readonly pieces: Piece[] = [];
  readonly projectiles: Projectile[] = [];
  readonly fragments: Fragment[] = [];
  readonly events: SimEvent[] = [];
  /** Simulation steps run since the castle was built. */
  steps = 0;
  private armed = false;
  private readonly owner = new Map<Body, Piece | Projectile>();
  private readonly pendingBreaks = new Set<Piece>();
  private pendingBlast: Projectile | null = null;
  private stepsSinceLaunch = 0;
  private restingSteps = 0;
  private shotReach: ShotReach = 'short';
  private readonly castleMinX: number;
  private readonly castleMaxX: number;

  constructor(readonly castle: CastleDef) {
    (this.engine as unknown as { gravity: { y: number } }).gravity.y = SIEGE.physics.gravity;
    const ground = Matter.Bodies.rectangle(W / 2, GROUND + 40, W, 80, { isStatic: true, friction: 1, label: 'ground' });
    Matter.Composite.add(this.world, ground);
    for (const def of castle.pieces) this.addPiece(def);
    this.castleMinX = Math.min(...castle.pieces.map((p) => p.x - p.w / 2));
    this.castleMaxX = Math.max(...castle.pieces.map((p) => p.x + p.w / 2));
    Matter.Events.on(this.engine, 'collisionStart', (e) => this.onCollisions(e.pairs as unknown as Pair[]));
    // Let the intact castle settle before anything counts.
    const presettle = Math.round(SIEGE.physics.presettleMs / STEP_MS);
    for (let i = 0; i < presettle; i++) this.step();
    for (const p of this.pieces) p.rest = { x: p.body.position.x, y: p.body.position.y };
    this.events.length = 0;
    this.armed = true;
  }

  get bodyCount() {
    return Matter.Composite.allBodies(this.world).filter((b) => !b.isStatic).length;
  }

  get percent() {
    return destructionPercent(this.pieces.map((p) => p.state));
  }

  /** Where the last shot went relative to the castle. */
  get reach() {
    return this.shotReach;
  }

  launch(shot: Shot) {
    const cfg = SIEGE.projectiles[shot.projectile];
    this.makeRoom(1);
    const body = Matter.Bodies.circle(LAUNCH.x, LAUNCH.y, cfg.radius, {
      density: cfg.density,
      restitution: cfg.restitution,
      friction: cfg.friction,
      frictionAir: cfg.frictionAir,
      label: `projectile-${shot.projectile}`,
    });
    Matter.Body.setVelocity(body, launchVelocity(shot));
    Matter.Body.setAngularVelocity(body, cfg.spin);
    const projectile: Projectile = { kind: shot.projectile, body, landed: false, exploded: false };
    this.projectiles.push(projectile);
    this.owner.set(body, projectile);
    Matter.Composite.add(this.world, body);
    this.stepsSinceLaunch = 0;
    this.restingSteps = 0;
    this.shotReach = 'short';
    return projectile;
  }

  /** True once every body rests (or the configured maximum wait has passed). */
  get settled() {
    return (
      this.restingSteps >= SIEGE.physics.restSteps ||
      this.stepsSinceLaunch * STEP_MS >= SIEGE.physics.maxSettleMs
    );
  }

  step() {
    Matter.Engine.update(this.engine, STEP_MS);
    this.steps++;
    this.stepsSinceLaunch++;
    if (this.pendingBlast) this.explode(this.pendingBlast);
    for (const piece of this.pendingBreaks) this.breakPiece(piece);
    this.pendingBreaks.clear();
    this.cleanup();

    let resting = true;
    for (const b of Matter.Composite.allBodies(this.world)) {
      if (b.isStatic || b.isSleeping) continue;
      if (b.speed > SIEGE.physics.restSpeed || b.angularSpeed > SIEGE.physics.restAngularSpeed) resting = false;
    }
    this.restingSteps = resting ? this.restingSteps + 1 : 0;
  }

  /** Runs until the scene settles after a shot; returns the steps it took. */
  runUntilSettled() {
    let n = 0;
    do {
      this.step();
      n++;
    } while (!this.settled);
    return n;
  }

  private addPiece(def: PieceDef) {
    const options = { ...materialBody(def.material), label: def.kind, chamfer: { radius: 2 } };
    let body: Body;
    if (def.kind === 'roof') {
      const bottom = def.y + def.h / 2;
      const verts = [
        { x: -def.w / 2, y: def.h / 2 },
        { x: def.w / 2, y: def.h / 2 },
        { x: 0, y: -def.h / 2 },
      ];
      // A triangle's centroid sits a third of its height above its base.
      body = Matter.Bodies.fromVertices(def.x, bottom - def.h / 3, [verts], { ...materialBody(def.material), label: def.kind });
    } else {
      body = Matter.Bodies.rectangle(def.x, def.y, def.w, def.h, options);
    }
    const piece: Piece = {
      def,
      body,
      rest: { x: def.x, y: def.y },
      damage: 0,
      wear: 0,
      state: { structural: isStructural(def.kind), broken: false, outOfStage: false, maxDisplacement: 0 },
    };
    this.pieces.push(piece);
    this.owner.set(body, piece);
    Matter.Composite.add(this.world, body);
  }

  private onCollisions(pairs: Pair[]) {
    if (!this.armed) return;
    for (const pair of pairs) {
      const a = pair.bodyA.parent;
      const b = pair.bodyB.parent;
      const n = pair.collision.normal;
      const vn = Math.abs((a.velocity.x - b.velocity.x) * n.x + (a.velocity.y - b.velocity.y) * n.y);
      const ma = a.isStatic ? Infinity : a.mass;
      const mb = b.isStatic ? Infinity : b.mass;
      const reduced = ma === Infinity ? mb : mb === Infinity ? ma : (ma * mb) / (ma + mb);
      const energy = 0.5 * reduced * vn * vn;
      const contact = pair.collision.supports[0] ?? a.position;
      this.touch(a, b, energy, contact);
      this.touch(b, a, energy, contact);
    }
  }

  /** `body` was hit by `other` with the given collision energy. */
  private touch(body: Body, other: Body, energy: number, at: { x: number; y: number }) {
    const owner = this.owner.get(body);
    if (!owner) return;
    if ('kind' in owner) {
      if (!owner.landed) {
        owner.landed = true;
        const hitPiece = this.owner.get(other) && 'def' in this.owner.get(other)!;
        this.shotReach = hitPiece ? 'hit' : at.x < this.castleMinX ? 'short' : at.x > this.castleMaxX ? 'long' : 'hit';
        if (owner.kind === 'knight') this.events.push({ type: 'knight-land', x: at.x, y: at.y });
      }
      if (owner.kind === 'barrel' && !owner.exploded) this.pendingBlast = owner;
      return;
    }
    const damage = energy / (owner.def.w * owner.def.h);
    if (damage < SIEGE.physics.minDamage) return;
    this.damage(owner, damage);
    this.events.push({ type: 'impact', x: at.x, y: at.y, material: owner.def.material, strength: damage });
  }

  private damage(piece: Piece, amount: number) {
    if (piece.state.broken) return;
    piece.damage += amount;
    const resistance = SIEGE.resistance[piece.def.material];
    piece.wear = Math.min(1, piece.damage / resistance);
    if (piece.damage >= resistance) this.pendingBreaks.add(piece);
  }

  private explode(projectile: Projectile) {
    this.pendingBlast = null;
    projectile.exploded = true;
    const { x, y } = projectile.body.position;
    const { blastRadius, blastSpeed, blastDamage } = SIEGE.projectiles.barrel;
    this.removeBody(projectile.body);
    this.events.push({ type: 'explosion', x, y });
    for (const b of Matter.Composite.allBodies(this.world)) {
      if (b.isStatic) continue;
      const dx = b.position.x - x;
      const dy = b.position.y - y;
      const d = Math.hypot(dx, dy);
      if (d > blastRadius) continue;
      const falloff = 1 - d / blastRadius;
      const dirX = d > 0 ? dx / d : 0;
      const dirY = d > 0 ? dy / d : -1;
      Matter.Sleeping.set(b, false);
      Matter.Body.setVelocity(b, {
        x: b.velocity.x + dirX * blastSpeed * falloff,
        y: b.velocity.y + (dirY - 1) * blastSpeed * falloff,
      });
      const owner = this.owner.get(b);
      if (owner && 'def' in owner) this.damage(owner, blastDamage * falloff);
    }
  }

  private breakPiece(piece: Piece) {
    if (piece.state.broken) return;
    piece.state.broken = true;
    const { x, y } = piece.body.position;
    this.removeBody(piece.body);
    this.events.push({ type: 'break', x, y, material: piece.def.material, size: Math.max(piece.def.w, piece.def.h) });
    this.wakeAll();
    const count = SIEGE.physics.fragmentsPerBreak;
    const size = Math.max(6, Math.min(piece.def.w, piece.def.h) / 3);
    for (let i = 0; i < count && this.bodyCount < SIEGE.physics.maxBodies; i++) {
      const angle = -Math.PI / 2 + ((i - (count - 1) / 2) * Math.PI) / 3;
      const body = Matter.Bodies.rectangle(x + Math.cos(angle) * size, y + Math.sin(angle) * size, size, size, {
        ...materialBody(piece.def.material),
        label: 'fragment',
      });
      Matter.Body.setVelocity(body, { x: Math.cos(angle) * 3, y: Math.sin(angle) * 3 });
      Matter.Body.setAngularVelocity(body, 0.1 * (i % 2 === 0 ? 1 : -1));
      Matter.Composite.add(this.world, body);
      this.fragments.push({
        body,
        material: piece.def.material,
        expiresAt: this.steps + Math.round(SIEGE.physics.fragmentLifeMs / STEP_MS),
      });
    }
  }

  /** Frees bodies (oldest fragments, then oldest landed projectiles) so `n` more fit under the cap. */
  private makeRoom(n: number) {
    while (this.bodyCount + n > SIEGE.physics.maxBodies) {
      const fragment = this.fragments.shift();
      if (fragment) {
        this.removeBody(fragment.body);
        continue;
      }
      const old = this.projectiles.findIndex((p) => p.landed);
      if (old < 0) return;
      this.removeBody(this.projectiles[old]!.body);
      this.projectiles.splice(old, 1);
    }
  }

  private cleanup() {
    for (let i = this.fragments.length - 1; i >= 0; i--) {
      const f = this.fragments[i]!;
      if (f.expiresAt <= this.steps || outOfStage(f.body)) {
        this.removeBody(f.body);
        this.fragments.splice(i, 1);
      }
    }
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i]!;
      if (p.exploded || outOfStage(p.body)) {
        if (!p.landed && p.body.position.x > W) this.shotReach = 'long';
        this.removeBody(p.body);
        this.projectiles.splice(i, 1);
      }
    }
    for (const piece of this.pieces) {
      const s = piece.state;
      if (s.broken || s.outOfStage) continue;
      if (outOfStage(piece.body)) {
        s.outOfStage = true;
        this.removeBody(piece.body);
        this.wakeAll();
        continue;
      }
      if (this.armed) {
        const d = Math.hypot(piece.body.position.x - piece.rest.x, piece.body.position.y - piece.rest.y);
        if (d > s.maxDisplacement) s.maxDisplacement = d;
      }
    }
  }

  private removeBody(body: Body) {
    Matter.Composite.remove(this.world, body);
    this.owner.delete(body);
  }

  /** Matter does not wake bodies whose support disappears: wake everything so they fall. */
  private wakeAll() {
    for (const b of Matter.Composite.allBodies(this.world)) if (b.isSleeping) Matter.Sleeping.set(b, false);
  }
}

function outOfStage(b: Body) {
  return b.position.x < -150 || b.position.x > W + 150 || b.position.y > H + 100;
}

