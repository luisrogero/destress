/**
 * "Demolición extrema": an excavator against a building of kit materials. The
 * rules and physics live in `DemolitionMatch` (headless, fixed step); this
 * module draws them, reads pointer, touch buttons and keyboard, and runs the
 * match on the platform contract.
 */
import groundUrl from '../../assets/demolition/ground.webp';
import { ActiveClock } from '../../engine/ActiveClock';
import { depthLayer, KitStage } from '../../engine/kit/stage';
import { createEngine, Effects, FixedStepScene, Phaser } from '../../engine/phaser';
import { GameResources } from '../../engine/resources';
import type { GameInstance, GameModule, GameResult } from '../contract';
import { DEMOLITION } from './config';
import { DemolitionMatch, scoreFor } from './match';
import './demolition.css';

const { width: W, height: H, groundY: GROUND } = DEMOLITION.world;
const M = DEMOLITION.machine;
const ARM = DEMOLITION.arm;
const OUTLINE = 0x1f2433;
const YELLOW = 0xf2b705;

const TEXTS = {
  destruction: 'Demolición',
  goal: (p: number) => `Meta: ${p} %`,
  time: 'Tiempo',
  free: 'Libre',
  score: 'Puntos',
  finish: 'Terminar',
  back: 'Retroceder',
  forward: 'Avanzar',
  keys: 'Mouse o dedo: la pala · A/D o ◀ ▶: la máquina · Flechas: la pala',
  canvas: 'Una excavadora frente a un edificio de piedra, madera, vidrio, metal y plástico',
};

declare global {
  interface Window {
    /** Test mode only: page coordinates of world points and time skips. */
    __demolitionTest?: {
      toPage(x: number, y: number): { x: number; y: number };
      state(): {
        percent: number;
        machineX: number;
        bucket: { x: number; y: number };
        remainingMs: number | null;
        collapses: number;
        shook: boolean;
      };
      skip(ms: number): void;
    };
  }
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const fmtTime = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const demolition: GameModule = {
  async init(ctx) {
    const resources = new GameResources();
    const challenge = ctx.options.timeLimit;
    const newMatch = () => new DemolitionMatch({ timeLimit: challenge, extraTime: ctx.options.assists.includes('extraTime') });
    let match = newMatch();

    // ---------- DOM: HUD around the canvas ----------
    const root = document.createElement('div');
    root.className = 'demolition';
    root.innerHTML = `
      <div class="demolition-hud" data-testid="demolition-hud">
        <div class="demolition-stat demolition-destruction">
          <span>${TEXTS.destruction}</span>
          <strong data-hud="percent">0 %</strong>
          <span class="demolition-meter"><i data-hud="meter"></i>${challenge ? `<b style="left:${DEMOLITION.targetPercent}%"></b>` : ''}</span>
          ${challenge ? `<small>${TEXTS.goal(DEMOLITION.targetPercent)}</small>` : ''}
        </div>
        <div class="demolition-stat"><span>${TEXTS.time}</span><strong data-hud="time"></strong></div>
        <div class="demolition-stat"><span>${TEXTS.score}</span><strong data-hud="score">0</strong></div>
        <button type="button" class="btn btn-primary demolition-finish" data-hud="finish" hidden>${TEXTS.finish}</button>
      </div>
      <div class="demolition-canvas"></div>
      <div class="demolition-bar">
        <button type="button" class="btn btn-secondary demolition-move" data-move="-1" aria-label="${TEXTS.back}">◀</button>
        <button type="button" class="btn btn-secondary demolition-move" data-move="1" aria-label="${TEXTS.forward}">▶</button>
        <p class="demolition-keys">${TEXTS.keys}</p>
      </div>`;
    ctx.container.append(root);
    resources.onRelease(() => root.remove());
    const canvasHost = root.querySelector<HTMLElement>('.demolition-canvas')!;
    const hud = (name: string) => root.querySelector<HTMLElement>(`[data-hud="${name}"]`)!;
    const finishButton = hud('finish') as HTMLButtonElement;

    // ---------- Match state ----------
    const clock = new ActiveClock();
    let paused = true;
    let finished = false;
    let buttonMove: -1 | 0 | 1 = 0;
    /** Seen by the test hook: collapses so far and whether the camera ever shook. */
    let collapses = 0;
    let shook = false;
    const keys = new Set<string>();

    const hudCache = new Map<string, string>();
    const setHud = (name: string, text: string) => {
      if (hudCache.get(name) === text) return;
      hudCache.set(name, text);
      hud(name).textContent = text;
    };
    const updateHud = () => {
      const percent = match.percent;
      setHud('percent', `${Math.round(percent)} %`);
      hud('meter').style.width = `${Math.min(100, percent)}%`;
      const left = match.remainingMs;
      setHud('time', left === null ? TEXTS.free : fmtTime(left));
      setHud('score', scoreFor(false, percent, 0).toLocaleString('es-AR'));
      finishButton.hidden = !match.canFinishEarly;
    };

    resources.listen(finishButton, 'click', () => {
      if (paused || finished) return;
      match.finishEarly();
      if (match.ended) instance.finish(match.result(clock.elapsedMs));
    });
    for (const b of root.querySelectorAll<HTMLButtonElement>('.demolition-move')) {
      const dir = Number(b.dataset.move) as -1 | 1;
      resources.listen(b, 'pointerdown', (e) => {
        (e as PointerEvent).preventDefault();
        buttonMove = dir;
      });
      for (const type of ['pointerup', 'pointerleave', 'pointercancel']) {
        resources.listen(b, type, () => {
          if (buttonMove === dir) buttonMove = 0;
        });
      }
    }

    let onReady: () => void = () => {};
    const ready = new Promise<void>((resolve) => (onReady = resolve));

    // ---------- Scene ----------
    class DemolitionScene extends FixedStepScene {
      private kit!: KitStage;
      private effects!: Effects;
      private g!: Phaser.GameObjects.Graphics;

      preload() {
        this.load.image('demolition-ground', groundUrl);
      }

      create() {
        this.drawBackdrop();
        this.kit = new KitStage(this, match.sim, { env: ctx.env, sound: (name, volume) => ctx.sound.play(name, { volume }) });
        this.effects = new Effects(this, ctx.env);
        this.g = this.add.graphics().setDepth(20);
        const aim = (p: Phaser.Input.Pointer) => {
          if (!paused && !finished) match.aim(p.worldX, p.worldY);
        };
        this.input.on(Phaser.Input.Events.POINTER_DOWN, aim);
        this.input.on(Phaser.Input.Events.POINTER_MOVE, aim);
        this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.kit.destroy());
        onReady();
      }

      protected fixedUpdate() {
        if (paused || finished || match.ended) return;
        const k = ARM.keySpeed;
        const kx = (keys.has('ArrowRight') ? k : 0) - (keys.has('ArrowLeft') ? k : 0);
        const ky = (keys.has('ArrowDown') ? k : 0) - (keys.has('ArrowUp') ? k : 0);
        if (kx || ky) match.nudge(kx, ky);
        const keyMove = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
        const move = (keyMove || buttonMove) as -1 | 0 | 1;
        const report = match.step(move);
        if (report.hydraulics) ctx.sound.play('hydraulics');
        if (report.collapse) {
          collapses++;
          ctx.sound.play('collapse');
          this.effects.shake(0.8);
        }
        if (match.ended) instance.finish(match.result(clock.elapsedMs));
      }

      update(time: number, delta: number) {
        super.update(time, delta);
        this.kit.update(delta);
        if (this.cameras.main.shakeEffect.isRunning) shook = true;
        this.drawMachine();
        updateHud();
      }

      private drawBackdrop() {
        const far = depthLayer(this, 0.6);
        const sky = this.add.graphics();
        sky.fillGradientStyle(0x7cc4f0, 0x7cc4f0, 0xf6e3c4, 0xf6e3c4, 1).fillRect(0, 0, W, GROUND);
        far.add(sky);
        const city = this.add.graphics();
        for (const [x, w, h] of [[40, 90, 180], [150, 70, 260], [240, 110, 150], [400, 80, 220], [1150, 100, 240], [1220, 70, 170]] as const) {
          city.fillStyle(0x9fb1c8, 0.8).fillRect(x, GROUND - h, w, h);
          city.fillStyle(0xd7e2ef, 0.6);
          for (let wy = GROUND - h + 16; wy < GROUND - 20; wy += 28) {
            for (let wx = x + 12; wx < x + w - 14; wx += 24) city.fillRect(wx, wy, 10, 14);
          }
        }
        far.add(city);
        this.add.tileSprite(W / 2, (GROUND + H) / 2, W, H - GROUND, 'demolition-ground').setDepth(-1);
        this.add.graphics().setDepth(-0.5).fillStyle(0x3b2a1e, 0.45).fillRect(0, GROUND, W, 6);
      }

      private drawMachine() {
        const g = this.g;
        const x = match.machineX;
        const top = GROUND - M.height;
        g.clear();
        // Tracks.
        g.fillStyle(0x2d3140).fillRoundedRect(x - M.width / 2, GROUND - 34, M.width, 34, 17);
        g.lineStyle(3, OUTLINE, 1).strokeRoundedRect(x - M.width / 2, GROUND - 34, M.width, 34, 17);
        const roll = (x * 0.25) % 24;
        g.fillStyle(0x596074);
        for (let wx = x - M.width / 2 + 16 + roll; wx < x + M.width / 2 - 12; wx += 24) g.fillCircle(wx, GROUND - 17, 7);
        // Body and cab.
        g.fillStyle(YELLOW).fillRect(x - M.width / 2 + 10, top + 46, M.width - 20, 44);
        g.lineStyle(3, OUTLINE, 1).strokeRect(x - M.width / 2 + 10, top + 46, M.width - 20, 44);
        g.fillStyle(YELLOW).fillRect(x - 30, top, 76, 50).strokeRect(x - 30, top, 76, 50);
        g.fillStyle(0xbfe3f5, 0.9).fillRect(x - 20, top + 8, 50, 30);
        g.fillStyle(0x2d3140).fillRect(x - 90, top + 30, 14, 18);
        // Arm: boom, stick and bucket.
        const p = match.pivot;
        const e = match.elbow;
        const b = match.bucket;
        for (const [from, to, w] of [[p, e, 26], [e, b, ARM.stickWidth]] as const) {
          g.lineStyle(w + 6, OUTLINE, 1).lineBetween(from.x, from.y, to.x, to.y);
          g.lineStyle(w, YELLOW, 1).lineBetween(from.x, from.y, to.x, to.y);
        }
        g.fillStyle(0x596074).fillCircle(p.x, p.y, 10).fillCircle(e.x, e.y, 9);
        const cos = Math.cos(match.bucketAngle);
        const sin = Math.sin(match.bucketAngle);
        const hw = ARM.bucket.w / 2;
        const hh = ARM.bucket.h / 2;
        const at = ([lx, ly]: readonly [number, number]) => new Phaser.Math.Vector2(b.x + lx * cos - ly * sin, b.y + lx * sin + ly * cos);
        const bucket = ([[-hw, -hh], [hw, -hh], [hw, hh * 0.4], [hw * 0.3, hh], [-hw, hh]] as const).map(at);
        g.fillStyle(0x596074).fillPoints(bucket, true).lineStyle(3, OUTLINE, 1).strokePoints(bucket, true);
        for (const lx of [-hw * 0.6, 0, hw * 0.6]) {
          const tip = at([lx, hh + 8]);
          const base = at([lx, hh]);
          g.lineStyle(5, OUTLINE, 1).lineBetween(base.x, base.y, tip.x, tip.y);
        }
        // Where the pointer asked the bucket to go.
        if (!finished && Math.hypot(match.target.x - b.x, match.target.y - b.y) > 6) {
          g.lineStyle(2, 0xffffff, 0.7).strokeCircle(match.target.x, match.target.y, 10);
        }
      }
    }

    const scene = new DemolitionScene('demolition');
    const engine = createEngine({ container: canvasHost, scene, width: W, height: H, backgroundColor: '#7cc4f0' });
    resources.onRelease(() => engine.destroy(true));
    await ready;
    engine.pause();
    engine.canvas.setAttribute('aria-label', TEXTS.canvas);
    engine.canvas.setAttribute('role', 'img');

    const keyName = (e: KeyboardEvent) => (e.key.length === 1 ? e.key.toLowerCase() : e.key);
    const HANDLED = new Set(['a', 'd', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
    resources.listen(window, 'keydown', (event) => {
      const e = event as KeyboardEvent;
      if (paused || finished || e.altKey || e.ctrlKey || e.metaKey) return;
      const key = keyName(e);
      if (!HANDLED.has(key)) return;
      keys.add(key);
      e.preventDefault();
    });
    resources.listen(window, 'keyup', (event) => keys.delete(keyName(event as KeyboardEvent)));
    resources.listen(window, 'blur', () => keys.clear());

    if (import.meta.env.VITE_TEST_MODE === 'true') {
      window.__demolitionTest = {
        toPage: (x, y) => {
          const rect = engine.canvas.getBoundingClientRect();
          const k = rect.width / W;
          return { x: rect.left + x * k, y: rect.top + y * k };
        },
        state: () => ({
          percent: match.percent,
          machineX: match.machineX,
          bucket: { ...match.bucket },
          remainingMs: match.remainingMs,
          collapses,
          shook,
        }),
        skip: (ms) => {
          match.skippedMs += clamp(ms, 0, match.remainingMs ?? 0);
        },
      };
      resources.onRelease(() => delete window.__demolitionTest);
    }
    updateHud();

    const stopInput = () => {
      keys.clear();
      buttonMove = 0;
    };

    const instance: GameInstance = {
      start() {
        finished = false;
        paused = false;
        clock.start();
        scene.stepper.reset();
        engine.resume();
        ctx.sound.play('engine');
      },
      pause() {
        paused = true;
        stopInput();
        clock.pause();
        engine.pause();
      },
      resume() {
        if (finished) return;
        paused = false;
        scene.stepper.reset();
        clock.start();
        engine.resume();
      },
      restart() {
        clock.reset();
        stopInput();
        match = newMatch();
        collapses = 0;
        hudCache.clear();
        scene.scene.restart();
        updateHud();
        instance.start();
      },
      finish(r: GameResult) {
        if (finished) return;
        finished = true;
        stopInput();
        finishButton.hidden = true;
        clock.pause();
        engine.pause();
        ctx.onFinish(r);
      },
      destroy() {
        finished = true;
        resources.dispose();
      },
    };
    return instance;
  },
};

export default demolition;
