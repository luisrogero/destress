/**
 * Procedural look of the kit, drawn on canvases once and cached as Phaser
 * textures: the material surface (colour, grain, wear) of each piece, the
 * light overlay that gives it volume, the soft shadow and the particle atlas.
 * Quality only changes the resolution and the detail.
 */
import { CONFIG } from '../../config';
import type { GraphicsQuality } from '../../games/contract';
import { Phaser } from '../phaser';
import { KIT_MATERIALS, type Grain, type KitMaterialName, type ParticleShape } from './materials';
import type { KitShape } from './sim';

type Ctx = CanvasRenderingContext2D;

/** Small deterministic random generator (mulberry32). */
export function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const css = (color: number, alpha = 1) => `rgba(${(color >> 16) & 255},${(color >> 8) & 255},${color & 255},${alpha})`;

/** Multiplies the channels of a colour (k > 1 lightens). */
export function shade(color: number, k: number) {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return (c((color >> 16) & 255) << 16) | (c((color >> 8) & 255) << 8) | c(color & 255);
}

/** Base colour of a piece: one of the palette, shifted by its seed's variant. */
export function pieceColor(material: KitMaterialName, seed: number) {
  const rnd = random((Math.abs(seed) % VARIANTS) + 1);
  const { palette } = KIT_MATERIALS[material].look;
  return shade(palette[Math.floor(rnd() * palette.length)]!, 0.9 + rnd() * 0.2);
}

const sizeOf = (s: KitShape) => (s.kind === 'box' ? [s.w, s.h] : [s.r * 2, s.r * 2]) as [number, number];
/** Textures are shared by pieces whose size rounds alike. */
const round4 = (v: number) => Math.max(4, Math.round(v / 4) * 4);
/** Different looks per material and size; seeds beyond that reuse them. */
const VARIANTS = 6;

/** A drawn image of the kit: a frame of one of the shared atlas pages. */
export type KitTexture = { key: string; frame: string };

/**
 * Every surface, light, shadow and glint goes into a few shared atlas pages
 * instead of a texture each: WebGL draws them in one batch with few texture
 * units, which keeps many pieces cheap on slow (software) GPUs.
 */
const PAGE = 1024;
type Page = { texture: Phaser.Textures.CanvasTexture; x: number; y: number; row: number; dirty: boolean };
const pages = new WeakMap<Phaser.Textures.TextureManager, Page[]>();

function canvas(scene: Phaser.Scene, name: string, w: number, h: number, draw: (ctx: Ctx, w: number, h: number) => void): KitTexture {
  const list = pages.get(scene.textures) ?? [];
  pages.set(scene.textures, list);
  const found = list.find((p) => p.texture.has(name));
  if (found) return { key: found.texture.key, frame: name };
  const fw = Math.min(PAGE - 2, Math.ceil(w));
  const fh = Math.min(PAGE - 2, Math.ceil(h));
  let page = list[list.length - 1];
  if (page && page.x + fw + 2 > PAGE) Object.assign(page, { x: 0, y: page.y + page.row, row: 0 });
  if (!page || page.y + fh + 2 > PAGE) {
    // Pages live as long as the texture manager; a destroyed one is replaced.
    const key = `kit:atlas:${list.length}`;
    if (scene.textures.exists(key)) scene.textures.remove(key);
    page = { texture: scene.textures.createCanvas(key, PAGE, PAGE)!, x: 0, y: 0, row: 0, dirty: false };
    list.push(page);
  }
  const ctx = page.texture.getContext();
  ctx.save();
  ctx.translate(page.x + 1, page.y + 1);
  ctx.beginPath();
  ctx.rect(0, 0, fw, fh);
  ctx.clip();
  draw(ctx, fw, fh);
  ctx.restore();
  page.texture.add(name, 0, page.x + 1, page.y + 1, fw, fh);
  page.x += fw + 2;
  page.row = Math.max(page.row, fh + 2);
  if (!page.dirty) {
    // Uploaded once before the next render, however many frames were drawn.
    const target = page;
    target.dirty = true;
    scene.sys.game.events.once(Phaser.Core.Events.PRE_RENDER, () => {
      target.dirty = false;
      target.texture.refresh();
    });
  }
  return { key: page.texture.key, frame: name };
}

function outline(ctx: Ctx, shape: KitShape['kind'], w: number, h: number, radius: number) {
  ctx.beginPath();
  if (shape === 'circle') ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else ctx.roundRect(0, 0, w, h, Math.min(radius, w / 2, h / 2));
}

/** A piece's surface; its display size is the shape's size. */
export function surfaceTexture(scene: Phaser.Scene, material: KitMaterialName, shape: KitShape, seed: number, quality: GraphicsQuality) {
  const [sw, sh] = sizeOf(shape).map(round4) as [number, number];
  const variant = Math.abs(seed) % VARIANTS;
  const scale = CONFIG.kit.quality[quality].textureScale;
  const key = `kit:${material}:${shape.kind}:${sw}x${sh}:${variant}:${quality}`;
  return canvas(scene, key, sw * scale, sh * scale, (ctx, w, h) => {
    const rnd = random(variant * 977 + sw * 31 + sh);
    const look = KIT_MATERIALS[material].look;
    const base = pieceColor(material, seed);
    const detail = scale;
    ctx.save();
    outline(ctx, shape.kind, w, h, look.grain === 'molded' ? 6 * scale : 2 * scale);
    ctx.clip();
    ctx.fillStyle = css(base, look.alpha);
    ctx.fillRect(0, 0, w, h);
    GRAIN[look.grain](ctx, w, h, rnd, base, detail);
    if (look.wear > 0) wear(ctx, w, h, rnd, base, look.wear * detail);
    ctx.restore();
    outline(ctx, shape.kind, w - 1, h - 1, 2 * scale);
    ctx.strokeStyle = css(shade(base, look.grain === 'clear' ? 1.25 : 0.55), look.grain === 'clear' ? 0.9 : 0.8);
    ctx.lineWidth = Math.max(1, scale);
    ctx.stroke();
  });
}

const GRAIN: Record<Grain, (ctx: Ctx, w: number, h: number, rnd: () => number, base: number, detail: number) => void> = {
  speckle(ctx, w, h, rnd, base, detail) {
    for (let i = 0; i < (w * h * detail) / 60; i++) {
      ctx.fillStyle = css(shade(base, 0.7 + rnd() * 0.6), 0.25 + rnd() * 0.3);
      ctx.beginPath();
      ctx.arc(rnd() * w, rnd() * h, (0.5 + rnd() * 2.2) * detail, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = css(shade(base, 0.55), 0.5);
    ctx.lineWidth = Math.max(1, detail * 0.8);
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      let x = rnd() * w;
      let y = 0;
      ctx.moveTo(x, y);
      while (y < h) ctx.lineTo((x += (rnd() - 0.5) * 10 * detail), (y += 6 * detail));
      ctx.stroke();
    }
  },
  rings(ctx, w, h, rnd, base, detail) {
    const along = w >= h;
    const [len, across] = along ? [w, h] : [h, w];
    const lines = Math.max(4, Math.round(across / (3 / detail)));
    for (let i = 0; i < lines; i++) {
      const p = (i + rnd() * 0.6) * (across / lines);
      const amp = 1 + rnd() * 2.5 * detail;
      ctx.strokeStyle = css(shade(base, 0.62 + rnd() * 0.25), 0.35 + rnd() * 0.35);
      ctx.lineWidth = Math.max(0.6, (0.6 + rnd()) * detail);
      ctx.beginPath();
      for (let t = 0; t <= len; t += 4) {
        const q = p + Math.sin(t / (14 + rnd() * 6) + i) * amp;
        if (along) ctx.lineTo(t, q);
        else ctx.lineTo(q, t);
      }
      ctx.stroke();
    }
    if (rnd() < 0.6) {
      const kx = along ? rnd() * w : w / 2;
      const ky = along ? h / 2 : rnd() * h;
      for (let r = 1; r < 4; r++) {
        ctx.strokeStyle = css(shade(base, 0.55), 0.5);
        ctx.beginPath();
        ctx.ellipse(kx, ky, r * 3 * detail, r * 1.6 * detail, along ? 0 : Math.PI / 2, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  },
  clear(ctx, w, h, rnd, _base, detail) {
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.moveTo(w * 0.15, 0);
    ctx.lineTo(w * 0.35, 0);
    ctx.lineTo(w * 0.05, h);
    ctx.lineTo(-w * 0.15, h);
    ctx.fill();
    for (let i = 0; i < 3 * detail; i++) {
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.arc(rnd() * w, rnd() * h, (0.6 + rnd()) * detail, 0, Math.PI * 2);
      ctx.stroke();
    }
  },
  brushed(ctx, w, h, rnd, base, detail) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, css(shade(base, 1.15)));
    g.addColorStop(0.5, css(base));
    g.addColorStop(1, css(shade(base, 0.85)));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 1.5 / detail) {
      ctx.strokeStyle = css(shade(base, 0.8 + rnd() * 0.45), 0.18);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y + (rnd() - 0.5));
      ctx.stroke();
    }
    const m = 5 * detail;
    if (w > 24 * detail && h > 24 * detail) {
      for (const [x, y] of [[m, m], [w - m, m], [m, h - m], [w - m, h - m]] as const) {
        ctx.fillStyle = css(shade(base, 0.6));
        ctx.beginPath();
        ctx.arc(x, y, 2 * detail, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = css(shade(base, 1.4), 0.8);
        ctx.fillRect(x - detail, y - detail, detail, detail);
      }
    }
  },
  molded(ctx, w, h, _rnd, base, detail) {
    ctx.strokeStyle = css(shade(base, 0.8), 0.6);
    ctx.lineWidth = Math.max(1, detail);
    ctx.strokeRect(3 * detail, 3 * detail, w - 6 * detail, h - 6 * detail);
    if (w > 20 && h > 20) {
      ctx.fillStyle = css(shade(base, 1.12));
      const r = Math.min(w, h) / 6;
      for (const fx of w >= h ? [0.3, 0.7] : [0.5]) {
        ctx.beginPath();
        ctx.arc(w * fx, h / 2, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  },
  skin(ctx, w, h, rnd, base, detail) {
    const g = ctx.createRadialGradient(w * 0.4, h * 0.38, 1, w / 2, h / 2, w / 2);
    g.addColorStop(0, css(shade(base, 1.2)));
    g.addColorStop(1, css(shade(base, 0.7)));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < (w * h * detail) / 40; i++) {
      ctx.fillStyle = css(shade(base, 1.35), 0.35);
      ctx.fillRect(rnd() * w, rnd() * h, detail, detail);
    }
    ctx.strokeStyle = 'rgba(80,50,20,0.9)';
    ctx.lineWidth = Math.max(1.5, 2 * detail);
    ctx.beginPath();
    ctx.moveTo(w / 2, h * 0.18);
    ctx.lineTo(w / 2 + 2 * detail, h * 0.02);
    ctx.stroke();
    ctx.fillStyle = 'rgba(70,150,60,0.95)';
    ctx.beginPath();
    ctx.ellipse(w / 2 + 6 * detail, h * 0.1, 5 * detail, 2.2 * detail, -0.5, 0, Math.PI * 2);
    ctx.fill();
  },
  liquid() {},
};

function wear(ctx: Ctx, w: number, h: number, rnd: () => number, base: number, amount: number) {
  ctx.strokeStyle = css(shade(base, 1.3), 0.35);
  ctx.lineWidth = 0.8;
  for (let i = 0; i < 3 * amount; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rnd() - 0.5) * 12, y + (rnd() - 0.5) * 6);
    ctx.stroke();
  }
  ctx.fillStyle = css(shade(base, 0.5), 0.3 * Math.min(1, amount));
  for (let i = 0; i < 4; i++) {
    if (rnd() > amount) continue;
    const cx = rnd() < 0.5 ? 0 : w;
    const cy = rnd() < 0.5 ? 0 : h;
    const s = 3 + rnd() * 5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + (cx ? -s : s), cy);
    ctx.lineTo(cx, cy + (cy ? -s : s));
    ctx.fill();
  }
}

/**
 * Light overlay of a shape, for the light seen from the piece rotated by
 * `step` of `steps` turns: lit side lighter, far side darker, bevelled edges.
 */
export function lightTexture(scene: Phaser.Scene, shape: KitShape, step: number, quality: GraphicsQuality) {
  const { textureScale: scale, lightSteps } = CONFIG.kit.quality[quality];
  const [sw, sh] = sizeOf(shape).map(round4) as [number, number];
  const key = `kit:light:${shape.kind}:${sw}x${sh}:${step}:${quality}`;
  return canvas(scene, key, sw * scale, sh * scale, (ctx, w, h) => {
    const a = CONFIG.kit.lightAngle - (step / lightSteps) * Math.PI * 2;
    const lx = Math.cos(a);
    const ly = Math.sin(a);
    outline(ctx, shape.kind, w, h, 2 * scale);
    ctx.clip();
    const r = Math.max(w, h) / 2;
    const g = ctx.createLinearGradient(w / 2 + lx * r, h / 2 + ly * r, w / 2 - lx * r, h / 2 - ly * r);
    g.addColorStop(0, 'rgba(255,250,235,0.32)');
    g.addColorStop(0.45, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(10,15,30,0.38)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    if (shape.kind === 'box') {
      const bevel = Math.max(1.5, 2.5 * scale);
      const edges = [
        [0, -1, 0, 0, w, bevel],
        [0, 1, 0, h - bevel, w, bevel],
        [-1, 0, 0, 0, bevel, h],
        [1, 0, w - bevel, 0, bevel, h],
      ] as const;
      for (const [nx, ny, x, y, ew, eh] of edges) {
        const facing = nx * lx + ny * ly;
        ctx.fillStyle = facing > 0 ? `rgba(255,255,240,${0.35 * facing})` : `rgba(0,0,20,${-0.3 * facing})`;
        ctx.fillRect(x, y, ew, eh);
      }
    }
  });
}

/** Soft blurred blob used as a cast shadow. */
export function shadowTexture(scene: Phaser.Scene) {
  return canvas(scene, 'kit:shadow', 64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
    g.addColorStop(0, 'rgba(0,0,0,0.55)');
    g.addColorStop(0.6, 'rgba(0,0,0,0.25)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  });
}

/** Small white highlight placed toward the light on glossy pieces. */
export function glintTexture(scene: Phaser.Scene) {
  return canvas(scene, 'kit:glint', 32, 32, (ctx) => {
    const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
  });
}

export const PARTICLE_ATLAS = 'kit:particles';

/** One white frame per particle shape (tinted when emitted). */
export function particleAtlas(scene: Phaser.Scene) {
  if (scene.textures.exists(PARTICLE_ATLAS)) return PARTICLE_ATLAS;
  const draw: Record<ParticleShape, (ctx: Ctx) => void> = {
    chip: (ctx) => {
      ctx.moveTo(3, 2);
      ctx.lineTo(13, 4);
      ctx.lineTo(11, 13);
      ctx.lineTo(2, 11);
    },
    splinter: (ctx) => {
      ctx.moveTo(1, 7);
      ctx.lineTo(15, 6);
      ctx.lineTo(14, 9);
      ctx.lineTo(2, 9);
    },
    shard: (ctx) => {
      ctx.moveTo(8, 0);
      ctx.lineTo(13, 14);
      ctx.lineTo(4, 10);
    },
    spark: (ctx) => {
      ctx.ellipse(8, 8, 7, 1.6, 0, 0, Math.PI * 2);
    },
    drop: (ctx) => {
      ctx.moveTo(8, 1);
      ctx.quadraticCurveTo(14, 10, 8, 15);
      ctx.quadraticCurveTo(2, 10, 8, 1);
    },
  };
  const shapes = Object.keys(draw) as ParticleShape[];
  const texture = scene.textures.createCanvas(PARTICLE_ATLAS, 16 * shapes.length, 16)!;
  const ctx = texture.getContext();
  shapes.forEach((shape, i) => {
    ctx.save();
    ctx.translate(i * 16, 0);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    draw[shape](ctx);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    texture.add(shape, 0, i * 16, 0, 16, 16);
  });
  texture.refresh();
  return PARTICLE_ATLAS;
}
