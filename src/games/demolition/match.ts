/**
 * Rules and physics of "Demolición extrema", headless and in fixed steps: the
 * building is made of kit pieces in a KitSim; the excavator is kinematic (it
 * goes exactly where the input says, so it never tips over nor gets stuck)
 * and its arm and bucket push and break what they touch. It draws nothing.
 */
import { CONFIG } from '../../config';
import { KIT_MATERIALS } from '../../engine/kit/materials';
import { KitSim, type KitBody } from '../../engine/kit/sim';
import { Phaser } from '../../engine/phaser';
import type { GameResult, Stars } from '../contract';
import { DEMOLITION } from './config';

const Matter = (Phaser.Physics.Matter as unknown as { Matter: typeof MatterJS }).Matter;
type Body = MatterJS.BodyType;
type Point = { x: number; y: number };

export type DemolitionStats = { destructionPercent: number; piecesBroken: number; timeLeftSeconds: number };

/** What happened in one step that the scene shows or plays. */
export type StepReport = { collapse: boolean; hydraulics: boolean };

const D = DEMOLITION;
const { groundY: GROUND, width: W } = D.world;
const STEP = CONFIG.physics.fixedStepMs;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

type Original = { piece: KitBody; x: number; y: number; angle: number; area: number; down: boolean };

export function starsFor(win: boolean, percent: number, timeLeftMs: number): Stars {
  if (!win) return 0;
  if (percent >= D.stars.threePercent && timeLeftMs >= D.stars.threeTimeLeftMs) return 3;
  return percent >= D.stars.twoPercent ? 2 : 1;
}

export function scoreFor(win: boolean, percent: number, timeLeftMs: number) {
  const left = win ? Math.floor(timeLeftMs / 1000) : 0;
  return Math.round(percent) * D.score.perPercent + left * D.score.perSecondLeft;
}

export function defeatHint(percent: number) {
  return percent < D.hintPercent
    ? 'Acercá la máquina al edificio y golpeá rápido con la pala: cuanto más veloz el golpe, más rompe.'
    : 'Atacá las columnas de abajo: sin apoyo, los pisos de arriba se vienen abajo solos.';
}

export class DemolitionMatch {
  readonly sim = new KitSim();
  readonly limitMs: number | null;
  machineX: number = D.machine.startX;
  /** Where the bucket goes (pointer or keyboard). */
  target: Point;
  bucket: Point;
  elbow: Point = { x: 0, y: 0 };
  bucketAngle = 0;
  steps = 0;
  /** Match time skipped without simulating (test mode only). */
  skippedMs = 0;
  ended = false;
  outcome: 'win' | 'lose' = 'lose';
  readonly chassis: Body;
  private readonly bucketBody: Body;
  private readonly stickBody: Body;
  private readonly originals: Original[] = [];
  private readonly totalArea: number;
  private downArea = 0;
  private recentDown: number[] = [];
  private lastCollapse = -Infinity;
  private lastHydraulics = -Infinity;
  private readonly hits = new Set<Body>();

  constructor(options: { timeLimit: boolean; extraTime: boolean }) {
    this.limitMs = options.timeLimit ? D.durationMs + (options.extraTime ? D.assistExtraMs : 0) : null;
    // Sleeping is off: a slab must fall as soon as its column breaks.
    this.sim.engine.enableSleeping = false;
    this.sim.engine.positionIterations = 14;
    this.sim.engine.velocityIterations = 10;
    this.sim.addStatic(W / 2, GROUND + 40, W * 2, 80);
    this.sim.addStatic(-20, GROUND / 2, 40, GROUND * 2);
    this.sim.addStatic(W + 20, GROUND / 2, 40, GROUND * 2);
    D.building.forEach((p, i) => {
      const piece = this.sim.add(p.material, p.x, p.y, { kind: 'box', w: p.w, h: p.h }, { seed: i + 1 });
      this.originals.push({ piece, x: p.x, y: p.y, angle: 0, area: p.w * p.h, down: false });
    });
    this.totalArea = this.originals.reduce((s, o) => s + o.area, 0);

    const pivot = this.pivot;
    this.bucket = { x: pivot.x + D.arm.boom * 0.9, y: GROUND - D.arm.groundClearance - 60 };
    this.target = { ...this.bucket };
    this.chassis = this.sim.addStatic(this.machineX, GROUND - D.machine.height / 2, D.machine.width, D.machine.height);
    this.bucketBody = this.sim.addStatic(this.bucket.x, this.bucket.y, D.arm.bucket.w, D.arm.bucket.h);
    this.stickBody = this.sim.addStatic(this.bucket.x, this.bucket.y, D.arm.stick, D.arm.stickWidth);
    this.placeArm(false);

    Matter.Events.on(this.sim.engine, 'collisionStart', (e: { pairs: { bodyA: Body; bodyB: Body }[] }) => {
      for (const { bodyA, bodyB } of e.pairs) {
        if (bodyA === this.bucketBody) this.hits.add(bodyB.parent ?? bodyB);
        else if (bodyB === this.bucketBody) this.hits.add(bodyA.parent ?? bodyA);
      }
    });
  }

  get pivot(): Point {
    return { x: this.machineX + D.machine.pivot.x, y: GROUND + D.machine.pivot.y };
  }

  /** 0–100, by area of the building's pieces that are broken, moved or turned. */
  get percent() {
    return (100 * this.downArea) / this.totalArea;
  }

  get elapsedMs() {
    return this.steps * STEP + this.skippedMs;
  }

  get remainingMs() {
    return this.limitMs === null ? null : Math.max(0, this.limitMs - this.elapsedMs);
  }

  get piecesBroken() {
    return this.originals.filter((o) => !this.sim.bodies.includes(o.piece)).length;
  }

  /** The bucket can finish early once the target is met (challenge only). */
  get canFinishEarly() {
    return !this.ended && this.limitMs !== null && this.percent >= D.targetPercent;
  }

  /** Points the bucket at a world position; it goes there as close as the arm reaches. */
  aim(x: number, y: number) {
    this.target = this.reachable({ x, y });
  }

  nudge(dx: number, dy: number) {
    this.aim(this.target.x + dx, this.target.y + dy);
  }

  finishEarly() {
    if (!this.canFinishEarly) return;
    this.ended = true;
    this.outcome = 'win';
  }

  /** One fixed step with the machine moving forward (1), back (-1) or still (0). */
  step(move: -1 | 0 | 1): StepReport {
    const report: StepReport = { collapse: false, hydraulics: false };
    if (this.ended) return report;
    this.machineX = clamp(this.machineX + move * D.machine.speed, D.machine.minX, D.machine.maxX);
    Matter.Body.setPosition(this.chassis, { x: this.machineX, y: GROUND - D.machine.height / 2 }, true);
    // The target stays put in the world, within what the arm reaches from where the machine is now.
    this.target = this.reachable(this.target);
    const dx = this.target.x - this.bucket.x;
    const dy = this.target.y - this.bucket.y;
    const d = Math.hypot(dx, dy);
    const k = d > D.arm.speed ? D.arm.speed / d : 1;
    this.bucket = this.reachable({ x: this.bucket.x + dx * k, y: this.bucket.y + dy * k });
    this.placeArm(true);

    const speed = Math.hypot(this.bucketBody.velocity.x, this.bucketBody.velocity.y);
    if (speed >= D.hydraulics.minSpeed && this.steps - this.lastHydraulics >= D.hydraulics.cooldownSteps) {
      this.lastHydraulics = this.steps;
      report.hydraulics = true;
    }

    this.hits.clear();
    this.sim.step(STEP);
    this.steps++;
    const strength = Math.min(1, (speed * D.arm.force) / CONFIG.kit.fullStrengthSpeed);
    for (const body of this.hits) {
      const piece = this.sim.bodies.find((p) => p.body === body);
      if (piece && !piece.fragment && strength >= KIT_MATERIALS[piece.material].toughness) this.sim.strike(piece, strength);
    }

    let fell = 0;
    for (const o of this.originals) {
      if (o.down) continue;
      const { position, angle } = o.piece.body;
      const gone = !this.sim.bodies.includes(o.piece);
      const dropped = position.y - o.y >= D.demolished.droppedPx;
      if (gone || dropped || Math.abs(angle - o.angle) >= D.demolished.turnedRad) {
        o.down = true;
        this.downArea += o.area;
        fell++;
      }
    }
    for (let i = 0; i < fell; i++) this.recentDown.push(this.steps);
    this.recentDown = this.recentDown.filter((s) => this.steps - s < D.collapse.windowSteps);
    if (this.recentDown.length >= D.collapse.pieces && this.steps - this.lastCollapse >= D.collapse.cooldownSteps) {
      this.lastCollapse = this.steps;
      this.recentDown = [];
      report.collapse = true;
    }

    if (this.percent >= D.completePercent - 1e-9) {
      this.ended = true;
      this.outcome = 'win';
    } else if (this.remainingMs === 0) {
      this.ended = true;
      this.outcome = this.percent >= D.targetPercent ? 'win' : 'lose';
    }
    return report;
  }

  result(activeTimeMs: number): GameResult<DemolitionStats> {
    const win = this.outcome === 'win';
    const percent = this.percent;
    const left = this.remainingMs ?? 0;
    return {
      outcome: this.outcome,
      score: scoreFor(win, percent, left),
      stars: starsFor(win, percent, left),
      activeTimeMs,
      hint: win ? undefined : defeatHint(percent),
      stats: { destructionPercent: Math.round(percent), piecesBroken: this.piecesBroken, timeLeftSeconds: Math.floor(left / 1000) },
    };
  }

  /** The closest point to `p` the bucket can reach: ahead of the pivot, above the ground, within the arm's length. */
  private reachable(p: Point): Point {
    const pivot = this.pivot;
    const floor = GROUND - D.arm.groundClearance;
    let x = Math.max(p.x, pivot.x + D.arm.minAhead);
    let y = Math.min(p.y, floor);
    const vx = x - pivot.x;
    const vy = y - pivot.y;
    const d = Math.hypot(vx, vy);
    const r = clamp(d, D.arm.minReach, D.arm.boom + D.arm.stick - 2);
    if (r !== d) {
      x = pivot.x + (vx / d) * r;
      y = Math.min(pivot.y + (vy / d) * r, floor);
    }
    return { x, y };
  }

  /** Two-link arm, elbow up, from the pivot to the bucket; moves the stick and bucket bodies there. */
  private placeArm(updateVelocity: boolean) {
    const pivot = this.pivot;
    const { boom, stick } = D.arm;
    const vx = this.bucket.x - pivot.x;
    const vy = this.bucket.y - pivot.y;
    const d = clamp(Math.hypot(vx, vy), Math.abs(boom - stick) + 1, boom + stick - 1);
    const base = Math.atan2(vy, vx);
    const bend = Math.acos(clamp((boom * boom + d * d - stick * stick) / (2 * boom * d), -1, 1));
    const a = base - bend;
    this.elbow = { x: pivot.x + Math.cos(a) * boom, y: pivot.y + Math.sin(a) * boom };
    const stickAngle = Math.atan2(this.bucket.y - this.elbow.y, this.bucket.x - this.elbow.x);
    this.bucketAngle = stickAngle - Math.PI / 2;
    const mid = { x: (this.elbow.x + this.bucket.x) / 2, y: (this.elbow.y + this.bucket.y) / 2 };
    Matter.Body.setPosition(this.stickBody, mid, updateVelocity);
    Matter.Body.setAngle(this.stickBody, stickAngle, updateVelocity);
    Matter.Body.setPosition(this.bucketBody, this.bucket, updateVelocity);
    Matter.Body.setAngle(this.bucketBody, this.bucketAngle, updateVelocity);
  }
}
