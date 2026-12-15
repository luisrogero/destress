/**
 * Drawing side of the material kit. A game builds its pieces in a KitSim and
 * a KitStage gives each one a view that follows its body (or the view the game
 * assigns), turns the sim's hits into particles and sounds, and adds the 2.5D
 * helpers: depth layers with parallax, soft cast shadows and one directional
 * light. Quality only changes what is drawn; the sim is never written to.
 */
import { CONFIG } from '../../config';
import type { GameEnvironment, GraphicsQuality } from '../../games/contract';
import { Phaser } from '../phaser';
import { glintTexture, type KitTexture, lightTexture, particleAtlas, pieceColor, shade, shadowTexture, surfaceTexture } from './look';
import { KIT_MATERIALS, type MaterialSoundName, type ParticleSpec } from './materials';
import type { KitBody, KitEvent, KitSim } from './sim';

/** Draws one piece; `sync` runs every rendered frame and only reads the body. */
export type BodyView = {
  sync(piece: KitBody, dtMs: number): void;
  destroy(): void;
};

export type KitStageOptions = {
  env: GameEnvironment;
  /** Plays a sound of MATERIAL_SOUNDS with a volume 0–1. */
  sound?: (name: MaterialSoundName, volume: number) => void;
  /** Depth of the pieces; shadows go just below, particles on top. */
  depth?: number;
};

const LIGHT = { x: Math.cos(CONFIG.kit.lightAngle), y: Math.sin(CONFIG.kit.lightAngle) };
/** Plays of one sound per frame: 60 pieces breaking at once sound like a crash, not like 60. */
const SOUNDS_PER_FRAME = 2;

/** Particles of a burst: more for a harder hit, fewer in lower quality. */
export function particleCount(spec: ParticleSpec, strength: number, quality: GraphicsQuality) {
  return Math.max(1, Math.round(spec.count * (0.35 + 0.65 * Math.min(1, strength)) * CONFIG.kit.quality[quality].particles));
}

/**
 * A depth layer of a 2.5D scene: 0 is the play plane, 1 the far background.
 * Farther layers draw behind and scroll less with the camera (parallax).
 */
export function depthLayer(scene: Phaser.Scene, distance: number) {
  return scene.add
    .container(0, 0)
    .setScrollFactor(1 - distance)
    .setDepth(-100 * distance);
}

const frameOf = (t: KitTexture) => [t.key, t.frame] as const;

export class KitStage {
  private readonly views = new Map<KitBody, BodyView>();
  private readonly emitter: Phaser.GameObjects.Particles.ParticleEmitter;
  private quality: GraphicsQuality;
  /** Most particles alive at once since the last reset. */
  peakParticles = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly sim: KitSim,
    private readonly options: KitStageOptions,
  ) {
    this.quality = options.env.graphicsQuality;
    // One emitter for every burst: never more than the quality's cap alive.
    this.emitter = scene.add.particles(0, 0, particleAtlas(scene), {
      emitting: false,
      frame: 'chip',
      speed: { min: 60, max: 300 },
      angle: { min: 0, max: 360 },
      rotate: { min: 0, max: 360 },
      lifespan: 600,
      scale: { start: 0.6, end: 0 },
      alpha: { start: 1, end: 0.2 },
      gravityY: 900,
      maxAliveParticles: this.cap(),
    });
    this.emitter.setDepth(1000);
  }

  get depth() {
    return this.options.depth ?? 10;
  }

  /** Replaces the view of a piece (the previous one is destroyed). */
  setView(piece: KitBody, view: BodyView) {
    this.views.get(piece)?.destroy();
    this.views.set(piece, view);
  }

  /** Redraws every piece in another quality; the simulation is not touched. */
  setQuality(quality: GraphicsQuality) {
    this.quality = quality;
    this.emitter.maxAliveParticles = this.cap();
    for (const view of this.views.values()) view.destroy();
    this.views.clear();
  }

  aliveParticles() {
    return this.emitter.getAliveParticleCount();
  }

  /** Call once per rendered frame, after the sim stepped. */
  update(dtMs: number) {
    const live = new Set(this.sim.bodies);
    for (const [piece, view] of this.views) {
      if (!live.has(piece)) {
        view.destroy();
        this.views.delete(piece);
      }
    }
    for (const piece of this.sim.bodies) {
      let view = this.views.get(piece);
      if (!view) {
        view = piece.material === 'water' ? new WaterView(this.scene, piece, this.quality, this.depth) : new MaterialView(this.scene, piece, this.quality, this.depth);
        this.views.set(piece, view);
      }
      view.sync(piece, dtMs);
    }
    const played = new Map<MaterialSoundName, number>();
    for (const event of this.sim.drainEvents()) {
      this.burst(event);
      const name: MaterialSoundName = `${event.material}-${event.type}`;
      const n = played.get(name) ?? 0;
      if (n < SOUNDS_PER_FRAME) this.options.sound?.(name, 0.35 + 0.65 * event.strength);
      played.set(name, n + 1);
      if (event.material === 'water') {
        for (const [piece, view] of this.views) {
          if (view instanceof WaterView && piece.id === event.id) view.disturb(event.x, event.strength * (event.type === 'break' ? 2 : 1));
        }
      }
    }
    this.peakParticles = Math.max(this.peakParticles, this.aliveParticles());
  }

  destroy() {
    for (const view of this.views.values()) view.destroy();
    this.views.clear();
    this.emitter.destroy();
  }

  private cap() {
    return Math.min(CONFIG.kit.quality[this.quality].maxParticles, CONFIG.effects.maxAliveParticles);
  }

  private burst(e: KitEvent) {
    const spec: ParticleSpec = KIT_MATERIALS[e.material].particles[e.type];
    const color = pieceColor(e.material, e.seed);
    const strength = Math.min(1, e.strength);
    const size = Math.max(0.6, Math.min(1.4, e.size / 50));
    this.emitter.updateConfig({
      frame: spec.shape,
      speed: { min: spec.speed * 0.2, max: spec.speed * (0.45 + 0.55 * strength) },
      // Water and juice splash upwards; the rest flies every way.
      angle: spec.shape === 'drop' ? { min: 200, max: 340 } : { min: 0, max: 360 },
      lifespan: { min: spec.lifespanMs * 0.55, max: spec.lifespanMs },
      scale: { start: spec.scale * size, end: spec.scale * size * 0.3 },
      gravityY: spec.gravity,
      tint: [...(spec.colors ?? [color, shade(color, 1.3), shade(color, 0.75)])],
    });
    this.emitter.explode(particleCount(spec, strength, this.quality), e.x, e.y);
  }
}

/** Default view: material surface, light overlay, glint and soft shadow (fragments: surface only). */
class MaterialView implements BodyView {
  private readonly image: Phaser.GameObjects.Image;
  private readonly light?: Phaser.GameObjects.Image;
  private readonly glint?: Phaser.GameObjects.Image;
  private readonly shadow?: Phaser.GameObjects.Image;
  private readonly w: number;
  private readonly h: number;
  private readonly offset: number;
  private readonly steps: number;
  private step = -1;

  constructor(
    private readonly scene: Phaser.Scene,
    piece: KitBody,
    private readonly quality: GraphicsQuality,
    depth: number,
  ) {
    const q = CONFIG.kit.quality[quality];
    const { shape, material, seed } = piece;
    [this.w, this.h] = shape.kind === 'box' ? [shape.w, shape.h] : [shape.r * 2, shape.r * 2];
    // Fragments are short-lived debris: only their surface, which keeps a big break cheap to draw.
    this.offset = piece.fragment ? 0 : q.shadow;
    this.steps = piece.fragment ? 0 : q.lightSteps;
    if (this.offset > 0) {
      this.shadow = scene.add
        .image(0, 0, ...frameOf(shadowTexture(scene)))
        .setDisplaySize(this.w * 1.3, this.h * 1.3)
        .setDepth(depth - 1);
    }
    this.image = scene.add.image(0, 0, ...frameOf(surfaceTexture(scene, material, shape, seed, quality))).setDisplaySize(this.w, this.h).setDepth(depth);
    if (this.steps > 0) {
      this.light = scene.add.image(0, 0, ...frameOf(lightTexture(scene, shape, 0, quality))).setDisplaySize(this.w, this.h).setDepth(depth + 0.01);
      const { gloss } = KIT_MATERIALS[material].look;
      if (gloss >= 0.3) {
        const s = Math.min(this.w, this.h) * (0.25 + 0.35 * gloss);
        this.glint = scene.add
          .image(0, 0, ...frameOf(glintTexture(scene)))
          .setDisplaySize(s, s)
          .setAlpha(0.35 + 0.5 * gloss)
          .setDepth(depth + 0.02);
      }
    }
  }

  sync(piece: KitBody, _dtMs: number) {
    const { x, y } = piece.body.position;
    const angle = piece.body.angle;
    this.image.setPosition(x, y).setRotation(angle);
    this.shadow?.setPosition(x - LIGHT.x * this.offset, y - LIGHT.y * this.offset).setRotation(angle);
    if (this.light) {
      // The light stays put while the piece turns: pick the overlay drawn for this angle.
      const circle = piece.shape.kind === 'circle';
      const turns = angle / (Math.PI * 2);
      const step = circle ? 0 : ((Math.round(turns * this.steps) % this.steps) + this.steps) % this.steps;
      if (step !== this.step) {
        this.step = step;
        this.light.setTexture(...frameOf(lightTexture(this.scene, piece.shape, step, this.quality))).setDisplaySize(this.w, this.h);
      }
      this.light.setPosition(x, y).setRotation(circle ? 0 : angle);
    }
    const r = Math.min(this.w, this.h) * 0.22;
    this.glint?.setPosition(x + LIGHT.x * r, y + LIGHT.y * r);
  }

  destroy() {
    this.image.destroy();
    this.light?.destroy();
    this.glint?.destroy();
    this.shadow?.destroy();
  }
}

/**
 * Water is not a fluid simulation: an animated surface of springs (visual
 * only) with idle waves and ripples where something hits it.
 */
class WaterView implements BodyView {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly spacing: number;
  private readonly height: number[];
  private readonly speed: number[];
  private readonly caustics: boolean;
  private left = 0;
  private time = 0;
  private carry = 0;

  constructor(scene: Phaser.Scene, piece: KitBody, quality: GraphicsQuality, depth: number) {
    const q = CONFIG.kit.quality[quality];
    const w = piece.shape.kind === 'box' ? piece.shape.w : piece.shape.r * 2;
    this.spacing = q.waterColumnPx;
    const n = Math.ceil(w / this.spacing) + 1;
    this.height = new Array<number>(n).fill(0);
    this.speed = new Array<number>(n).fill(0);
    this.caustics = quality === 'high';
    // In front of the pieces: what sinks is seen through the water.
    this.g = scene.add.graphics().setDepth(depth + 0.5);
  }

  disturb(x: number, strength: number) {
    const i = Math.round((x - this.left) / this.spacing);
    for (let j = i - 2; j <= i + 2; j++) {
      if (j >= 0 && j < this.speed.length) this.speed[j]! += strength * 7 * (1 - Math.abs(j - i) / 3);
    }
  }

  sync(piece: KitBody, dtMs: number) {
    const { min, max } = piece.body.bounds;
    this.left = min.x;
    this.time += dtMs;
    // Springs advance in 16 ms steps whatever the frame rate.
    for (this.carry += Math.min(dtMs, 100); this.carry >= 16; this.carry -= 16) this.relax();
    const g = this.g.clear();
    const look = KIT_MATERIALS.water.look;
    const top = look.palette[0]!;
    const deep = shade(top, 0.55);
    const points = [] as Phaser.Math.Vector2[];
    const n = this.height.length;
    for (let i = 0; i < n; i++) {
      const x = Math.min(max.x, min.x + i * this.spacing);
      const idle = Math.sin(this.time * 0.002 + x * 0.035) * 1.6 + Math.sin(this.time * 0.0013 + x * 0.08) * 0.8;
      points.push(new Phaser.Math.Vector2(x, min.y + this.height[i]! + idle));
    }
    g.fillGradientStyle(top, top, deep, deep, look.alpha, look.alpha, 0.92, 0.92);
    g.fillPoints([...points, new Phaser.Math.Vector2(max.x, max.y), new Phaser.Math.Vector2(min.x, max.y)], true);
    if (this.caustics) {
      g.lineStyle(1.5, 0xbfe9ff, 0.12);
      for (let k = 1; k <= 3; k++) {
        const y = min.y + ((max.y - min.y) * k) / 4;
        g.beginPath();
        for (let x = min.x; x <= max.x; x += 8) g.lineTo(x, y + Math.sin(this.time * 0.0015 * k + x * 0.05) * 3);
        g.strokePath();
      }
    }
    g.lineStyle(2, 0xe6f7ff, 0.8).strokePoints(points);
  }

  destroy() {
    this.g.destroy();
  }

  private relax() {
    const h = this.height;
    const v = this.speed;
    for (let i = 0; i < h.length; i++) {
      v[i]! += -0.03 * h[i]! - 0.04 * v[i]!;
      h[i]! += v[i]!;
    }
    for (let i = 0; i < h.length; i++) {
      const spread = 0.2 * ((h[i - 1] ?? h[i]!) + (h[i + 1] ?? h[i]!) - 2 * h[i]!);
      v[i]! += spread;
    }
  }
}
