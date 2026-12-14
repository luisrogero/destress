/**
 * Original cartoon drawings of the office, built with vector shapes and baked
 * into textures once. `colors` feed the fragments each object breaks into.
 */
import type { Phaser } from '../../engine/phaser';
import type { ObjectKind } from './config';

type G = Phaser.GameObjects.Graphics;

export const INK = 0x1b2440;

const rr = (g: G, x: number, y: number, w: number, h: number, fill: number, r = 6) =>
  g.fillStyle(fill).fillRoundedRect(x, y, w, h, r).lineStyle(3, INK).strokeRoundedRect(x, y, w, h, r);
const circle = (g: G, x: number, y: number, r: number, fill: number) =>
  g.fillStyle(fill).fillCircle(x, y, r).lineStyle(3, INK).strokeCircle(x, y, r);
const ellipse = (g: G, x: number, y: number, w: number, h: number, fill: number) =>
  g.fillStyle(fill).fillEllipse(x, y, w, h).lineStyle(3, INK).strokeEllipse(x, y, w, h);
const tri = (g: G, x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, fill: number) =>
  g.fillStyle(fill).fillTriangle(x0, y0, x1, y1, x2, y2).lineStyle(3, INK).strokeTriangle(x0, y0, x1, y1, x2, y2);
const line = (g: G, x0: number, y0: number, x1: number, y1: number, width = 3, color = INK) =>
  g.lineStyle(width, color).lineBetween(x0, y0, x1, y1);

/** Cute eyes; `mood` bends the brows. */
function eyes(g: G, x: number, y: number, gap: number, mood: 'happy' | 'angry' | 'dizzy' = 'happy') {
  for (const dx of [-gap / 2, gap / 2]) {
    if (mood === 'dizzy') {
      line(g, x + dx - 5, y - 5, x + dx + 5, y + 5);
      line(g, x + dx - 5, y + 5, x + dx + 5, y - 5);
      continue;
    }
    circle(g, x + dx, y, 7, 0xffffff);
    g.fillStyle(INK).fillCircle(x + dx + 1, y + 1, 3.5);
    if (mood === 'angry') line(g, x + dx - 8, y - 12 + (dx < 0 ? -3 : 3), x + dx + 8, y - 12 + (dx < 0 ? 3 : -3));
  }
}

function smile(g: G, x: number, y: number, r: number, frown = false) {
  g.lineStyle(3, INK).beginPath();
  if (frown) g.arc(x, y + r, r, Math.PI * 1.15, Math.PI * 1.85);
  else g.arc(x, y - r * 0.4, r, Math.PI * 0.15, Math.PI * 0.85);
  g.strokePath();
}

function drawPrinter(g: G, oy = 0) {
  rr(g, 22, oy + 4, 80, 26, 0xcfd5e0);
  rr(g, 34, oy - 2, 56, 12, 0xffffff, 2);
  rr(g, 4, oy + 26, 116, 62, 0xe9ecf2, 10);
  rr(g, 26, oy + 70, 72, 20, 0xffffff, 2);
  line(g, 36, oy + 78, 86, oy + 78, 2, 0x9aa5b8);
  line(g, 36, oy + 84, 76, oy + 84, 2, 0x9aa5b8);
  eyes(g, 46, oy + 48, 26, 'angry');
  circle(g, 104, oy + 40, 5, 0x51cf66);
}

function drawBug(g: G, body: number, w: number, h: number) {
  const cx = w / 2;
  for (const s of [-1, 1]) {
    for (const k of [0, 1, 2]) line(g, cx + s * 10, h * 0.55 + k * 8, cx + s * (w / 2 - 3), h * 0.45 + k * 12, 3);
    line(g, cx + s * 6, h * 0.25, cx + s * 14, 4, 3);
    circle(g, cx + s * 14, 5, 3, 0xffd43b);
  }
  ellipse(g, cx, h * 0.62, w * 0.62, h * 0.66, body);
  line(g, cx, h * 0.4, cx, h * 0.92, 2);
  circle(g, cx, h * 0.3, h * 0.2, body);
}

type Art = { w: number; h: number; colors: number[]; draw(g: G): void };

export const ART: Record<ObjectKind, Art> = {
  mug: {
    w: 52, h: 54, colors: [0xf4f1e8, 0xff6b9a, 0x6b3e1e],
    draw(g) {
      g.lineStyle(9, INK).strokeCircle(38, 30, 10);
      g.lineStyle(4, 0xf4f1e8).strokeCircle(38, 30, 10);
      rr(g, 4, 10, 34, 42, 0xf4f1e8, 6);
      ellipse(g, 21, 13, 30, 8, 0x6b3e1e);
      g.fillStyle(0xff6b9a).fillRect(6, 30, 30, 8);
      smile(g, 21, 44, 5);
    },
  },
  mouse: {
    w: 40, h: 56, colors: [0xd9dee8, 0x9aa5b8],
    draw(g) {
      line(g, 20, 2, 20, 14, 3);
      ellipse(g, 20, 34, 32, 40, 0xd9dee8);
      line(g, 20, 15, 20, 32, 2);
      line(g, 6, 32, 34, 32, 2);
      rr(g, 17, 20, 6, 9, 0x9aa5b8, 2);
    },
  },
  papers: {
    w: 74, h: 66, colors: [0xffffff, 0xfff3bf, 0xd0ebff],
    draw(g) {
      [0xd0ebff, 0xfff3bf, 0xffffff, 0xffffff].forEach((c, i) => rr(g, 4 + (i % 2) * 6, 4 + i * 6, 58, 40, c, 3));
      for (let i = 0; i < 3; i++) line(g, 16, 36 + i * 7, 56, 36 + i * 7, 2, 0x9aa5b8);
      g.lineStyle(3, 0x748ffc).strokeRoundedRect(52, 18, 8, 18, 4);
    },
  },
  bug: {
    w: 64, h: 54, colors: [0x7bd88f, 0xffd43b, 0xa78bfa],
    draw(g) {
      drawBug(g, 0x7bd88f, 64, 54);
      eyes(g, 32, 16, 12);
      for (const [x, y] of [[24, 34], [40, 38], [30, 44]] as const) g.fillStyle(0xa78bfa).fillCircle(x, y, 3);
    },
  },
  clock: {
    w: 70, h: 70, colors: [0xff6b6b, 0xffffff, 0xffd43b],
    draw(g) {
      circle(g, 35, 35, 32, 0xff6b6b);
      circle(g, 35, 35, 24, 0xffffff);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        line(g, 35 + Math.cos(a) * 19, 35 + Math.sin(a) * 19, 35 + Math.cos(a) * 22, 35 + Math.sin(a) * 22, 2);
      }
      line(g, 35, 35, 35, 18, 4);
      line(g, 35, 35, 48, 40, 3, 0xff6b6b);
      circle(g, 35, 35, 3, 0xffd43b);
    },
  },
  phone: {
    w: 84, h: 60, colors: [0x5b6b8c, 0x3d4a66, 0xffd43b],
    draw(g) {
      rr(g, 6, 20, 72, 38, 0x5b6b8c, 10);
      rr(g, 2, 6, 80, 16, 0x3d4a66, 8);
      for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) circle(g, 24 + c * 12, 34 + r * 12, 3.5, 0xffd43b);
    },
  },
  keyboard: {
    w: 120, h: 46, colors: [0xc8cfdc, 0xf4f6fb, 0x748ffc],
    draw(g) {
      rr(g, 3, 4, 114, 40, 0xc8cfdc, 8);
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 9; c++) {
          g.fillStyle(r === 1 && c === 4 ? 0x748ffc : 0xf4f6fb).fillRoundedRect(10 + c * 11.5, 9 + r * 9, 9, 7, 2);
        }
      }
      g.fillStyle(0xf4f6fb).fillRoundedRect(34, 36, 52, 5, 2);
    },
  },
  monitor: {
    w: 104, h: 96, colors: [0x2b3550, 0x4dabf7, 0x9aa5b8],
    draw(g) {
      rr(g, 30, 82, 44, 12, 0x9aa5b8, 4);
      rr(g, 46, 64, 12, 22, 0x9aa5b8, 2);
      rr(g, 3, 3, 98, 66, 0x2b3550, 8);
      rr(g, 11, 10, 82, 50, 0x4dabf7, 4);
      const code = [0xffd43b, 0xffffff, 0xff6b9a, 0xffffff];
      code.forEach((c, i) => g.fillStyle(c).fillRect(18 + (i % 2) * 8, 18 + i * 9, 30 + ((i * 17) % 28), 4));
      g.fillStyle(0xffffff).fillRect(70, 46, 10, 4);
    },
  },
  cabinet: {
    w: 82, h: 126, colors: [0x9aa5b8, 0xffffff, 0x6f7d94],
    draw(g) {
      rr(g, 3, 3, 76, 120, 0x9aa5b8, 6);
      for (let i = 0; i < 3; i++) {
        rr(g, 10, 10 + i * 37, 62, 32, 0xb4bdcc, 4);
        rr(g, 30, 16 + i * 37, 22, 8, 0xffffff, 2);
        rr(g, 32, 30 + i * 37, 18, 6, 0x6f7d94, 3);
      }
    },
  },
  printer: {
    w: 124, h: 96, colors: [0xe9ecf2, 0xcfd5e0, 0xffffff],
    draw(g) {
      drawPrinter(g, 6);
    },
  },
  server: {
    w: 82, h: 134, colors: [0x2b3550, 0x3d4a66, 0x51cf66],
    draw(g) {
      rr(g, 3, 3, 76, 128, 0x2b3550, 6);
      for (let i = 0; i < 5; i++) {
        rr(g, 10, 10 + i * 24, 62, 18, 0x3d4a66, 3);
        g.fillStyle(i % 2 ? 0xffd43b : 0x51cf66).fillCircle(20, 19 + i * 24, 3.5);
        g.fillStyle(0x51cf66).fillCircle(30, 19 + i * 24, 3.5);
        line(g, 42, 19 + i * 24, 64, 19 + i * 24, 3, 0x1b2440);
      }
    },
  },
  meeting: {
    w: 108, h: 88, colors: [0xffffff, 0x4dabf7, 0xffd43b],
    draw(g) {
      rr(g, 3, 3, 96, 74, 0xffffff, 8);
      g.fillStyle(0x4dabf7).fillRoundedRect(5, 5, 92, 16, { tl: 6, tr: 6, bl: 0, br: 0 });
      [0xff6b9a, 0xffa94d, 0xa78bfa].forEach((c, i) => {
        circle(g, 26 + i * 25, 40, 8, c);
        g.fillStyle(c).fillRoundedRect(16 + i * 25, 52, 20, 18, 8);
        g.lineStyle(3, INK).strokeRoundedRect(16 + i * 25, 52, 20, 18, 8);
      });
      rr(g, 72, 58, 34, 26, 0xffd43b, 3);
      line(g, 72, 58, 89, 72);
      line(g, 106, 58, 89, 72);
    },
  },
  prodBug: {
    w: 80, h: 70, colors: [0xff6b6b, 0xffd43b, 0xffffff],
    draw(g) {
      g.translateCanvas(0, 8);
      drawBug(g, 0xff6b6b, 80, 60);
      eyes(g, 40, 18, 14, 'angry');
      g.translateCanvas(0, -8);
      g.fillStyle(0xffd43b).fillEllipse(40, 10, 34, 14);
      g.lineStyle(3, INK).strokeEllipse(40, 10, 34, 14);
      line(g, 66, 26, 66, 2, 2);
      tri(g, 66, 2, 78, 7, 66, 12, 0xffffff);
    },
  },
  failedDeploy: {
    w: 84, h: 124, colors: [0xffffff, 0xff6b6b, 0x9aa5b8],
    draw(g) {
      for (const [x, y, r] of [[22, 108, 14], [42, 114, 12], [62, 106, 14], [32, 96, 10], [54, 94, 10]] as const) circle(g, x, y, r, 0xced4da);
      tri(g, 22, 70, 12, 96, 30, 88, 0xff6b6b);
      tri(g, 62, 70, 72, 96, 54, 88, 0xff6b6b);
      rr(g, 24, 26, 36, 66, 0xffffff, 16);
      tri(g, 24, 34, 42, 2, 60, 34, 0xff6b6b);
      circle(g, 42, 52, 10, 0x4dabf7);
      line(g, 37, 47, 47, 57, 2);
      line(g, 47, 47, 37, 57, 2);
      // A comic bandage: it did not go well.
      g.fillStyle(0xffe066).fillRect(26, 72, 32, 7);
      g.lineStyle(2, INK).strokeRect(26, 72, 32, 7);
    },
  },
  error500: {
    w: 108, h: 80, colors: [0xffffff, 0xff6b6b, 0x2b3550],
    draw(g) {
      rr(g, 3, 3, 102, 74, 0xffffff, 8);
      g.fillStyle(0xff6b6b).fillRoundedRect(5, 5, 98, 16, { tl: 6, tr: 6, bl: 0, br: 0 });
      [0, 1, 2].forEach((i) => circle(g, 16 + i * 11, 13, 3, 0xffffff));
      eyes(g, 54, 40, 26, 'dizzy');
      smile(g, 54, 54, 10, true);
    },
  },
  urgentTicket: {
    w: 92, h: 72, colors: [0xffd43b, 0xff6b6b, 0xffa94d],
    draw(g) {
      for (const x of [22, 46, 70]) tri(g, x - 10, 22, x, 2, x + 10, 22, 0xffa94d);
      rr(g, 3, 18, 86, 50, 0xffd43b, 6);
      g.lineStyle(2, INK);
      for (let y = 22; y < 66; y += 8) g.lineBetween(64, y, 64, y + 4);
      rr(g, 28, 26, 10, 24, 0xff6b6b, 4);
      circle(g, 33, 58, 4, 0xff6b6b);
    },
  },
  offlinePrinter: {
    w: 124, h: 110, colors: [0xe9ecf2, 0xff6b6b, 0xcfd5e0],
    draw(g) {
      drawPrinter(g, 20);
      line(g, 120, 60, 112, 100, 4);
      rr(g, 104, 98, 16, 10, 0x9aa5b8, 2);
      circle(g, 104, 16, 14, 0xff6b6b);
      line(g, 98, 10, 110, 22, 4, 0xffffff);
      line(g, 110, 10, 98, 22, 4, 0xffffff);
    },
  },
  deadline: {
    w: 92, h: 104, colors: [0xffffff, 0xff6b6b, 0xffa94d],
    draw(g) {
      for (const x of [18, 38, 58, 76]) tri(g, x - 10, 100, x, 76, x + 10, 100, 0xffa94d);
      rr(g, 8, 10, 76, 80, 0xffffff, 6);
      g.fillStyle(0xff6b6b).fillRoundedRect(10, 12, 72, 18, { tl: 4, tr: 4, bl: 0, br: 0 });
      for (const x of [26, 66]) rr(g, x - 3, 2, 6, 16, 0x9aa5b8, 3);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) g.fillStyle(0xced4da).fillRect(18 + c * 16, 38 + r * 14, 8, 6);
      g.lineStyle(4, 0xff6b6b).strokeCircle(58, 66, 11);
      // A drop of sweat.
      g.fillStyle(0x74c0fc).fillCircle(84, 30, 5).fillTriangle(79, 29, 89, 29, 84, 20);
    },
  },
};

/** The giant hammer: head on the left, grip at the right edge. */
export const HAMMER = { key: 'office-hammer', w: 160, h: 70 };

function drawHammer(g: G) {
  rr(g, 60, 28, 98, 14, 0xc98b4e, 6);
  rr(g, 120, 26, 38, 18, 0x8f5b2e, 6);
  rr(g, 4, 4, 62, 62, 0xff6b6b, 12);
  g.fillStyle(0xffffff, 0.35).fillRoundedRect(10, 10, 14, 50, 6);
  rr(g, 0, 14, 10, 42, 0xc92a2a, 4);
  rr(g, 60, 14, 10, 42, 0xc92a2a, 4);
}

/** Bakes every texture once; later restarts reuse them. */
export function bakeTextures(scene: Phaser.Scene) {
  const bake = (key: string, w: number, h: number, draw: (g: G) => void) => {
    if (scene.textures.exists(key)) return;
    const g = scene.make.graphics({}, false);
    draw(g);
    g.generateTexture(key, w, h);
    g.destroy();
  };
  for (const [kind, art] of Object.entries(ART)) bake(textureKey(kind as ObjectKind), art.w, art.h, art.draw);
  bake(HAMMER.key, HAMMER.w, HAMMER.h, drawHammer);
}

export const textureKey = (kind: ObjectKind) => `office-${kind}`;
