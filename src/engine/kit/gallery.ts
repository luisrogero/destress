/**
 * Material gallery, only in the test build (`npm run build:e2e`, route
 * `#/kit/<low|medium|high>[/reduced|/noshake]`): the 7 kit materials at rest,
 * hit and broken, driven by e2e through `window.__kitGallery`.
 */
import type { GameEnvironment, GraphicsQuality } from '../../games/contract';
import { createEngine, Effects, FixedStepScene } from '../phaser';
import { KIT_MATERIALS, KIT_MATERIAL_NAMES, type KitMaterialName, type MaterialSoundName } from './materials';
import { KitSim, type KitBody, type KitShape } from './sim';
import { depthLayer, KitStage } from './stage';

export type GalleryHook = {
  quality: GraphicsQuality;
  /** Hits the middle row below each material's toughness. */
  hit(): void;
  /** Breaks the bottom row. */
  break(): void;
  /** Adds `n` pieces and breaks them all in the same step, with shake and slow motion. */
  stress(n: number): void;
  stats(): {
    peakParticles: number;
    shook: boolean;
    slowedDown: boolean;
    sounds: Partial<Record<MaterialSoundName, number>>;
  };
};

declare global {
  interface Window {
    __kitGallery?: GalleryHook;
  }
}

const W = 1280;
const H = 720;
const ROWS = [
  { label: 'En reposo', floor: 250 },
  { label: 'Golpeado', floor: 470 },
  { label: 'Roto', floor: 690 },
];
const NAMES: Record<KitMaterialName, string> = {
  stone: 'Piedra',
  wood: 'Madera',
  glass: 'Vidrio',
  metal: 'Metal',
  plastic: 'Plástico',
  fruit: 'Fruta',
  water: 'Agua',
};
const SHAPES: Record<KitMaterialName, KitShape> = {
  stone: { kind: 'box', w: 76, h: 52 },
  wood: { kind: 'box', w: 100, h: 30 },
  glass: { kind: 'box', w: 52, h: 76 },
  metal: { kind: 'box', w: 68, h: 50 },
  plastic: { kind: 'box', w: 60, h: 60 },
  fruit: { kind: 'circle', r: 27 },
  water: { kind: 'box', w: 130, h: 64 },
};
const QUALITIES: readonly GraphicsQuality[] = ['low', 'medium', 'high'];

export function mountGallery(root: HTMLElement, hash: string) {
  const [, , q, flag] = hash.replace(/^#/, '').split('/');
  const quality = QUALITIES.find((x) => x === q) ?? 'medium';
  const env: GameEnvironment = { graphicsQuality: quality, reducedMotion: flag === 'reduced', screenShake: flag !== 'noshake' };
  const stage = document.createElement('div');
  stage.dataset.testid = 'kit-gallery';
  stage.style.cssText = 'width:100vw;height:100vh;background:#0b1424';
  root.replaceChildren(stage);

  const sim = new KitSim();
  const rows: KitBody[][] = [];
  const sounds: Partial<Record<MaterialSoundName, number>> = {};
  let shook = false;
  let slowedDown = false;

  class GalleryScene extends FixedStepScene {
    kit!: KitStage;
    effects!: Effects;

    create() {
      this.effects = new Effects(this, env);
      this.kit = new KitStage(this, sim, {
        env,
        sound: (name) => (sounds[name] = (sounds[name] ?? 0) + 1),
      });
      this.backdrop();
      ROWS.forEach((row, r) => {
        sim.addStatic(W / 2, row.floor + 10, W, 20);
        this.add.rectangle(W / 2, row.floor + 10, W - 40, 20, 0x3a2f28).setDepth(5);
        this.add.rectangle(W / 2, row.floor + 1, W - 40, 3, 0x6b5848).setDepth(5);
        this.add.text(24, row.floor - 120, row.label, { fontFamily: 'sans-serif', fontSize: '18px', color: '#dfe8f5' });
        rows.push(
          KIT_MATERIAL_NAMES.map((material, i) => {
            const shape = SHAPES[material];
            const half = shape.kind === 'box' ? shape.h / 2 : shape.r;
            return sim.add(material, 200 + i * 152, row.floor - half, shape, { seed: r * 7 + i + 1 });
          }),
        );
      });
      KIT_MATERIAL_NAMES.forEach((material, i) =>
        this.add.text(200 + i * 152, 18, NAMES[material], { fontFamily: 'sans-serif', fontSize: '18px', color: '#ffffff' }).setOrigin(0.5, 0),
      );
      stage.dataset.state = 'ready';
    }

    /** Far hills and mid pillars on their own depth layers (sparse: little overdraw). */
    private backdrop() {
      const far = depthLayer(this, 0.6);
      const hills = this.add.graphics().fillStyle(0x1b2c4a, 1);
      for (let x = -100; x < W + 100; x += 120) hills.fillTriangle(x, H, x + 60, H - 260 - (x % 7) * 12, x + 120, H);
      far.add(hills);
      const mid = depthLayer(this, 0.3);
      const pillars = this.add.graphics().fillStyle(0x16233a, 1);
      for (let x = 60; x < W; x += 170) pillars.fillRect(x, 30, 34, H);
      mid.add(pillars);
    }

    protected fixedUpdate(dt: number) {
      sim.step(dt);
    }

    update(time: number, delta: number) {
      super.update(time, delta);
      // A slow camera sway shows the parallax; none with reduced motion.
      if (!env.reducedMotion) this.cameras.main.scrollX = Math.sin(time / 2500) * 14;
      this.kit.update(delta);
      if (this.cameras.main.shakeEffect.isRunning) shook = true;
      if (this.stepper.timeScale !== 1) slowedDown = true;
    }
  }

  const scene = new GalleryScene('kit-gallery');
  createEngine({ container: stage, scene, width: W, height: H, backgroundColor: '#0b1424' });

  const strikeRow = (row: number, strength: (m: KitMaterialName) => number) => {
    for (const piece of [...rows[row]!]) {
      if (sim.bodies.includes(piece)) sim.strike(piece, strength(piece.material));
    }
  };

  window.__kitGallery = {
    quality,
    hit: () => strikeRow(1, (m) => (m === 'water' ? 0.4 : KIT_MATERIALS[m].toughness * 0.8)),
    break: () => strikeRow(2, () => 1),
    stress(n) {
      const solids = KIT_MATERIAL_NAMES.filter((m) => m !== 'water');
      const cols = 15;
      const pieces = Array.from({ length: n }, (_, i) =>
        sim.add(solids[i % solids.length]!, 120 + (i % cols) * 72, 60 + Math.floor(i / cols) * 34, { kind: 'box', w: 30, h: 26 }, { seed: 100 + i }),
      );
      for (const piece of pieces) sim.strike(piece, 1);
      scene.effects.shake(1);
      scene.effects.slowMotion();
    },
    stats: () => ({
      peakParticles: scene.kit.peakParticles,
      shook,
      slowedDown,
      sounds: { ...sounds },
    }),
  };
}
