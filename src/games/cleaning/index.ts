/**
 * "Limpieza extrema": a pressure washer over a dirty terrace. The dirt is the
 * logical grid of `sim.ts`; this module draws it (clean textures underneath,
 * grime masked by the grid on top), the water jet and its particles, and adds
 * the DOM counters.
 */
import './cleaning.css';
import bricksUrl from '../../assets/cleaning/bricks.webp';
import grimeUrl from '../../assets/cleaning/grime.webp';
import pavingUrl from '../../assets/cleaning/paving.webp';
import woodUrl from '../../assets/cleaning/wood.webp';
import { CONFIG } from '../../config';
import { ActiveClock } from '../../engine/ActiveClock';
import { particleAtlas } from '../../engine/kit/look';
import { KIT_MATERIALS } from '../../engine/kit/materials';
import { createEngine, FixedStepScene, Phaser } from '../../engine/phaser';
import { GameResources } from '../../engine/resources';
import type { CleaningStats, GameInstance, GameModule, GameResult } from '../contract';
import { CLEANING_CONFIG as C } from './config';
import { CleaningSim, dirtMask, type Aim } from './sim';

declare global {
  interface Window {
    /** Test mode only: the cleaned share, the jet, page coordinates, and a shortcut that leaves dirt only inside a rect. */
    __cleaningTest?: {
      percent(): number;
      firing(): boolean;
      toPage(x: number, y: number): { x: number; y: number };
      dirtyOnly(x: number, y: number, w: number, h: number): void;
    };
  }
}

const TEXT = {
  clean: (percent: number) => `Limpio: ${percent} %`,
  time: (ms: number) => {
    const s = Math.ceil(ms / 1000);
    return `Tiempo: ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  },
  milestone: (percent: number) => `¡${percent} % limpio!`,
};

const TEXTURES = { bricks: bricksUrl, wood: woodUrl, paving: pavingUrl, grime: grimeUrl };
/** Colour multiplied over the grime of each surface. */
const GRIME_TINT: Record<string, string> = { wall: '#6f7a55', door: '#5a4a38', floor: '#7a6650' };
const MUD = [0x4a3b2a, 0x5d4a33, 0x6b5a3e];
/** Seconds a sprayed surface takes to dry. */
const DRY_SECONDS = 2.5;

const { width: W, height: H } = C.world;
const { cols: COLS, rows: ROWS } = C.grid;

const cleaningGame: GameModule = {
  async init(ctx) {
    const quality = ctx.env.graphicsQuality;
    const look = CONFIG.kit.quality[quality];
    const resources = new GameResources();

    const root = document.createElement('div');
    root.className = 'cleaning-game';
    root.dataset.firing = 'false';
    const stage = document.createElement('div');
    stage.className = 'cleaning-stage';
    const overlay = document.createElement('div');
    overlay.className = 'cleaning-overlay';
    const hud = document.createElement('div');
    hud.className = 'cleaning-hud';
    hud.setAttribute('role', 'status');
    const percentLabel = document.createElement('span');
    percentLabel.dataset.testid = 'cleaning-percent';
    const timeLabel = document.createElement('span');
    timeLabel.dataset.testid = 'cleaning-time';
    timeLabel.hidden = !ctx.options.timeLimit;
    hud.append(percentLabel, timeLabel);
    const toastLayer = document.createElement('div');
    toastLayer.className = 'cleaning-toasts';
    toastLayer.setAttribute('aria-hidden', 'true');
    overlay.append(hud, toastLayer);
    stage.append(overlay);
    root.append(stage);
    ctx.container.append(root);

    const clock = new ActiveClock();
    let finished = false;
    let paused = true;
    let sim: CleaningSim;
    let scene!: CleaningScene;
    const aim: Aim = { x: W / 2, y: H / 2 };
    let pointerDown = false;
    let spaceDown = false;
    const keys = new Set<string>();
    let firing = false;
    let shownPercent = -1;
    let shownSeconds = -1;
    let nextMilestone = 0;

    const updateHud = () => {
      const percent = Math.floor(sim.percent);
      if (percent !== shownPercent) percentLabel.textContent = TEXT.clean((shownPercent = percent));
      const seconds = Math.ceil(sim.timeLeftMs / 1000);
      if (seconds !== shownSeconds) timeLabel.textContent = TEXT.time((shownSeconds = seconds) * 1000);
    };

    /** The jet and the water hitting the surface sound only while firing. */
    const setFiring = (on: boolean) => {
      if (on === firing) return;
      firing = on;
      root.dataset.firing = String(on);
      if (on) {
        ctx.sound.play('jet');
        ctx.sound.play('spray');
        ctx.sound.play('water-impact', { volume: 0.6 });
      } else {
        ctx.sound.stop?.('jet');
        ctx.sound.stop?.('spray');
      }
    };

    const release = () => {
      pointerDown = false;
      spaceDown = false;
      keys.clear();
      setFiring(false);
    };

    const celebrate = (percent: number) => {
      const toast = document.createElement('p');
      toast.className = 'cleaning-toast';
      toast.textContent = TEXT.milestone(percent);
      toast.addEventListener('animationend', () => toast.remove());
      toastLayer.replaceChildren(toast);
      ctx.sound.play('water-break');
    };

    const reset = () => {
      sim = new CleaningSim(ctx.options.timeLimit);
      nextMilestone = 0;
      shownPercent = shownSeconds = -1;
      aim.x = W / 2;
      aim.y = H / 2;
      toastLayer.replaceChildren();
      updateHud();
    };

    const finishWith = (outcome: GameResult['outcome']) => {
      const result: GameResult<CleaningStats> = {
        outcome,
        score: sim.score(),
        stars: outcome === 'win' ? sim.stars() : 0,
        activeTimeMs: clock.elapsedMs,
        stats: sim.stats(),
      };
      instance.finish(result);
    };

    // Arrows move the jet, Space fires it (held).
    const onKey = (e: KeyboardEvent) => {
      if (paused || finished || e.altKey || e.ctrlKey || e.metaKey) return;
      const down = e.type === 'keydown';
      if (e.key === ' ') spaceDown = down;
      else if (e.key.startsWith('Arrow')) down ? keys.add(e.key) : keys.delete(e.key);
      else return;
      e.preventDefault();
    };
    resources.listen(window, 'keydown', onKey as EventListener);
    resources.listen(window, 'keyup', onKey as EventListener);

    let onReady: () => void = () => {};
    const ready = new Promise<void>((resolve) => (onReady = resolve));

    class CleaningScene extends FixedStepScene {
      private dirt!: Phaser.Textures.CanvasTexture;
      private dirtDirty = true;
      private grime!: HTMLCanvasElement;
      private readonly mask = new ImageData(COLS, ROWS);
      private readonly maskCanvas = document.createElement('canvas');
      private wet: Phaser.Textures.CanvasTexture | null = null;
      private readonly wetCells = new Float32Array(COLS * ROWS);
      private readonly wetImage = new ImageData(COLS, ROWS);
      private jet!: Phaser.GameObjects.Graphics;
      private water!: Phaser.GameObjects.Particles.ParticleEmitter;
      private mud!: Phaser.GameObjects.Particles.ParticleEmitter;
      private drops = 0;

      preload() {
        for (const [key, url] of Object.entries(TEXTURES)) this.load.image(key, url);
      }

      create() {
        this.drawSurfaces();
        this.createDirt();
        if (quality !== 'low') {
          this.wet = this.textures.createCanvas('cleaning:wet', COLS, ROWS)!;
          this.add.image(0, 0, 'cleaning:wet').setOrigin(0).setDisplaySize(W, H);
        }
        if (look.lightSteps > 0) this.createLight();

        const atlas = particleAtlas(this);
        const spec = KIT_MATERIALS.water.particles.impact;
        const emitter = (tint: readonly number[], speed: number, scale: number) =>
          this.add.particles(0, 0, atlas, {
            frame: spec.shape,
            emitting: false,
            lifespan: { min: spec.lifespanMs * 0.5, max: spec.lifespanMs },
            speed: { min: speed * 0.3, max: speed },
            angle: { min: 200, max: 340 },
            gravityY: spec.gravity,
            scale: { start: scale, end: scale * 0.3 },
            alpha: { start: 0.9, end: 0 },
            tint: [...tint],
            maxAliveParticles: Math.floor(look.maxParticles / 2),
          });
        this.mud = emitter(MUD, spec.speed * 0.7, spec.scale * 0.8);
        this.water = emitter(spec.colors, spec.speed, spec.scale);
        this.jet = this.add.graphics();

        this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
          if (paused || finished) return;
          pointerDown = true;
          this.aimAt(p);
        });
        this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
          if (pointerDown) this.aimAt(p);
        });
        this.input.on('pointerup', () => (pointerDown = false));
        this.input.on('pointerupoutside', () => (pointerDown = false));
        onReady();
      }

      private aimAt(p: Phaser.Input.Pointer) {
        aim.x = Phaser.Math.Clamp(p.worldX, 0, W);
        aim.y = Phaser.Math.Clamp(p.worldY, 0, H);
      }

      /** The clean terrace: textured surfaces, the door frame and a soft contact shadow. */
      private drawSurfaces() {
        for (const s of C.scenario.surfaces) {
          const size = this.textures.get(s.texture).getSourceImage().width;
          this.add.tileSprite(s.x, s.y, s.w, s.h, s.texture).setOrigin(0).setTileScale(s.tile / size);
        }
        const door = C.scenario.surfaces.find((s) => s.id === 'door')!;
        const floor = C.scenario.surfaces.find((s) => s.id === 'floor')!;
        const g = this.add.graphics();
        g.fillGradientStyle(0x000000, 0x000000, 0x000000, 0x000000, 0.35, 0.35, 0, 0).fillRect(0, floor.y, W, 26);
        g.fillStyle(0x8a8f96).fillRect(0, floor.y - 8, W, 8);
        g.fillStyle(0x000000, 0.25).fillRect(door.x - 10, door.y - 10, door.w + 20, 10);
        g.lineStyle(10, 0x3a2a1c).strokeRect(door.x - 5, door.y - 5, door.w + 10, door.h + 5);
        g.lineStyle(2, 0x2a1d12, 0.6);
        for (let x = door.x + door.w / 3; x < door.x + door.w; x += door.w / 3) g.lineBetween(x, door.y, x, door.y + door.h);
        g.fillStyle(0xd9b45a).fillCircle(door.x + door.w - 22, door.y + door.h * 0.55, 7);
      }

      /** The grime picture (tinted per surface) and the canvas it is masked into. */
      private createDirt() {
        const k = Math.min(1, look.textureScale);
        const w = Math.round(W * k);
        const h = Math.round(H * k);
        this.grime = document.createElement('canvas');
        this.grime.width = w;
        this.grime.height = h;
        const g = this.grime.getContext('2d')!;
        const image = this.textures.get('grime').getSourceImage() as CanvasImageSource & { width: number };
        const pattern = g.createPattern(image, 'repeat')!;
        pattern.setTransform(new DOMMatrix().scale((220 * k) / image.width));
        g.fillStyle = pattern;
        g.fillRect(0, 0, w, h);
        g.globalCompositeOperation = 'multiply';
        for (const s of C.scenario.surfaces) {
          g.fillStyle = GRIME_TINT[s.id]!;
          g.fillRect(s.x * k, s.y * k, s.w * k, s.h * k);
        }
        this.maskCanvas.width = COLS;
        this.maskCanvas.height = ROWS;
        this.dirt = this.textures.createCanvas('cleaning:dirt', w, h)!;
        this.add.image(0, 0, 'cleaning:dirt').setOrigin(0).setDisplaySize(W, H);
      }

      /** Warm light from the top left and a soft vignette, shared by every surface. */
      private createLight() {
        const light = this.textures.createCanvas('cleaning:light', W / 2, H / 2)!;
        const g = light.getContext();
        const dx = Math.cos(CONFIG.kit.lightAngle);
        const dy = Math.sin(CONFIG.kit.lightAngle);
        const linear = g.createLinearGradient(W / 4 + dx * (W / 4), H / 4 + dy * (H / 4), W / 4 - dx * (W / 4), H / 4 - dy * (H / 4));
        linear.addColorStop(0, 'rgba(255,236,200,0.22)');
        linear.addColorStop(0.5, 'rgba(255,236,200,0)');
        linear.addColorStop(1, 'rgba(10,16,40,0.28)');
        g.fillStyle = linear;
        g.fillRect(0, 0, W / 2, H / 2);
        const vignette = g.createRadialGradient(W / 4, H / 4, H / 6, W / 4, H / 4, W / 3);
        vignette.addColorStop(0, 'rgba(0,0,0,0)');
        vignette.addColorStop(1, 'rgba(0,0,0,0.3)');
        g.fillStyle = vignette;
        g.fillRect(0, 0, W / 2, H / 2);
        light.refresh();
        this.add.image(0, 0, 'cleaning:light').setOrigin(0).setDisplaySize(W, H);
      }

      reset() {
        this.wetCells.fill(0);
        this.dirtDirty = true;
        this.water.killAll();
        this.mud.killAll();
      }

      /** Test mode only: leaves dirt only inside the rect. */
      dirtyOnly(x: number, y: number, w: number, h: number) {
        sim.cells.forEach((_, i) => {
          const cx = ((i % COLS) + 0.5) * (W / COLS);
          const cy = (Math.floor(i / COLS) + 0.5) * (H / ROWS);
          if (cx < x || cx >= x + w || cy < y || cy >= y + h) sim.cells[i] = 0;
        });
        this.dirtDirty = true;
        updateHud();
      }

      protected fixedUpdate(dt: number) {
        if (finished) return;
        const dx = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
        const dy = (keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0);
        if (dx || dy) {
          const step = (C.jet.keySpeed * dt) / 1000 / Math.hypot(dx, dy);
          aim.x = Phaser.Math.Clamp(aim.x + dx * step, 0, W);
          aim.y = Phaser.Math.Clamp(aim.y + dy * step, 0, H);
        }
        setFiring(pointerDown || spaceDown);
        const removed = sim.step(dt, firing ? aim : null);
        if (firing) this.splash(dt, removed > 0);
        if (removed > 0) this.dirtDirty = true;
        this.dry(dt);
        updateHud();
        const percent = sim.percent;
        while (nextMilestone < C.milestones.length && percent >= C.milestones[nextMilestone]!) {
          celebrate(C.milestones[nextMilestone++]!);
        }
        if (sim.outcome()) finishWith('win');
      }

      /** Water drops bouncing off the surface; muddy ones while there is grime to wash away. */
      private splash(dt: number, dirty: boolean) {
        this.drops += ((C.spray.dropsPerSecond * look.particles * dt) / 1000) * (1 + Math.random() * 0.2);
        const n = Math.floor(this.drops);
        this.drops -= n;
        for (let i = 0; i < n; i++) {
          const angle = Math.random() * Math.PI * 2;
          const r = Math.random() * C.jet.radius * 0.5;
          const x = aim.x + Math.cos(angle) * r;
          const y = aim.y + Math.sin(angle) * r;
          (dirty && Math.random() < C.spray.muddyShare ? this.mud : this.water).explode(1, x, y);
        }
        if (!this.wet) return;
        const c0 = Math.max(0, Math.floor((aim.x - C.jet.radius) / (W / COLS)));
        const c1 = Math.min(COLS - 1, Math.floor((aim.x + C.jet.radius) / (W / COLS)));
        const r0 = Math.max(0, Math.floor((aim.y - C.jet.radius) / (H / ROWS)));
        const r1 = Math.min(ROWS - 1, Math.floor((aim.y + C.jet.radius) / (H / ROWS)));
        for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) this.wetCells[row * COLS + col] = 1;
      }

      private dry(dt: number) {
        if (!this.wet) return;
        const k = dt / 1000 / DRY_SECONDS;
        for (let i = 0; i < this.wetCells.length; i++) if (this.wetCells[i]! > 0) this.wetCells[i] = Math.max(0, this.wetCells[i]! - k);
      }

      update(time: number, delta: number) {
        super.update(time, delta);
        this.draw();
      }

      private draw() {
        if (this.dirtDirty) {
          this.dirtDirty = false;
          dirtMask(sim.cells, quality, this.mask.data);
          this.maskCanvas.getContext('2d')!.putImageData(this.mask, 0, 0);
          const g = this.dirt.getContext();
          g.globalCompositeOperation = 'copy';
          g.imageSmoothingEnabled = quality !== 'low';
          g.drawImage(this.maskCanvas, 0, 0, this.dirt.width, this.dirt.height);
          g.globalCompositeOperation = 'source-in';
          g.drawImage(this.grime, 0, 0);
          g.globalCompositeOperation = 'source-over';
          this.dirt.refresh();
        }
        if (this.wet) {
          const data = this.wetImage.data;
          this.wetCells.forEach((v, i) => {
            data[i * 4] = 8;
            data[i * 4 + 1] = 24;
            data[i * 4 + 2] = 48;
            data[i * 4 + 3] = v * 90;
          });
          this.wet.getContext().putImageData(this.wetImage, 0, 0);
          this.wet.refresh();
        }
        this.drawJet();
      }

      /** The lance from the bottom edge and, while firing, its stream and the splash where it hits. */
      private drawJet() {
        const g = this.jet.clear();
        const { x: wx, y: wy } = C.jet.wand;
        const angle = Math.atan2(aim.y - wy, aim.x - wx);
        const tipX = wx + Math.cos(angle) * 150;
        const tipY = wy + Math.sin(angle) * 150;
        if (firing) {
          const wobble = () => (Math.random() - 0.5) * 3;
          g.lineStyle(14, 0xbfe9ff, 0.25).lineBetween(tipX, tipY, aim.x + wobble(), aim.y + wobble());
          g.lineStyle(5, 0xffffff, 0.85).lineBetween(tipX, tipY, aim.x + wobble(), aim.y + wobble());
          g.fillStyle(0xffffff, 0.35).fillCircle(aim.x, aim.y, C.jet.radius * (0.45 + Math.random() * 0.1));
          g.fillStyle(0xbfe9ff, 0.18).fillCircle(aim.x, aim.y, C.jet.radius);
        } else {
          g.lineStyle(2, 0xffffff, 0.7).strokeCircle(aim.x, aim.y, C.jet.radius);
          g.fillStyle(0xffffff, 0.8).fillCircle(aim.x, aim.y, 3);
        }
        g.lineStyle(12, 0x2b2f36).lineBetween(wx, wy, tipX, tipY);
        g.lineStyle(4, 0x8a929e).lineBetween(wx, wy, tipX, tipY);
        g.lineStyle(20, 0xf2c14e).lineBetween(wx, wy, wx + Math.cos(angle) * 60, wy + Math.sin(angle) * 60);
        g.fillStyle(0x1b1e24).fillCircle(tipX, tipY, 7);
      }
    }

    reset();
    scene = new CleaningScene('cleaning');
    const game = createEngine({ container: stage, scene, width: W, height: H, backgroundColor: '#2a2f3a' });
    await ready;
    game.pause();

    if (import.meta.env.VITE_TEST_MODE === 'true') {
      window.__cleaningTest = {
        percent: () => sim.percent,
        firing: () => firing,
        toPage: (x, y) => {
          const rect = game.canvas.getBoundingClientRect();
          return { x: rect.left + (x / W) * rect.width, y: rect.top + (y / H) * rect.height };
        },
        dirtyOnly: (x, y, w, h) => scene.dirtyOnly(x, y, w, h),
      };
    }

    const instance: GameInstance = {
      start() {
        finished = false;
        paused = false;
        clock.start();
        scene.stepper.reset();
        game.resume();
      },
      pause() {
        paused = true;
        release();
        clock.pause();
        game.pause();
      },
      resume() {
        if (finished) return;
        paused = false;
        scene.stepper.reset();
        clock.start();
        game.resume();
      },
      restart() {
        release();
        clock.reset();
        reset();
        scene.reset();
        instance.start();
      },
      finish(result: GameResult) {
        if (finished) return;
        finished = true;
        paused = true;
        release();
        clock.pause();
        game.pause();
        updateHud();
        ctx.onFinish(result);
      },
      destroy() {
        finished = true;
        release();
        if (import.meta.env.VITE_TEST_MODE === 'true') delete window.__cleaningTest;
        resources.dispose();
        game.destroy(true);
        root.remove();
      },
    };
    return instance;
  },
};

export default cleaningGame;
