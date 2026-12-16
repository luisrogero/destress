/**
 * "Presión extrema": a hydraulic press over a conveyor belt. The logic lives
 * in `sim.ts`; this module draws it with Phaser and the material kit, reads
 * the pointer and keyboard and keeps the score on a DOM layer.
 */
import './pressure.css';
import beltUrl from '../../assets/pressure/belt-rubber.webp';
import plateUrl from '../../assets/pressure/diamond-plate.webp';
import { ActiveClock } from '../../engine/ActiveClock';
import { depthLayer, KitStage } from '../../engine/kit/stage';
import { createEngine, Effects, FixedStepScene, Phaser } from '../../engine/phaser';
import { GameResources } from '../../engine/resources';
import type { GameInstance, GameModule, GameResult } from '../contract';
import { PRESSURE_CONFIG as C } from './config';
import { PressureSim, starsFor, type PressureStats, type Stroke } from './sim';

const TEXT = {
  score: (n: number) => `Puntos: ${n}`,
  crushed: (n: number) => `Aplastados: ${n}`,
  group: (n: number, bonus: number) => `¡Grupo de ${n}! +${bonus}`,
  stage: 'Prensa hidráulica: mantené pulsado, o la barra espaciadora, para bajarla',
};

const KEYS = new Set([' ', 'ArrowDown']);
const STEEL = 0x56677a;
const STEEL_LIGHT = 0x9fb0c2;
const STEEL_DARK = 0x2b3644;
const HAZARD = 0xffc93c;
const ACCENT = 0x38bdf8;

const pressureGame: GameModule = {
  async init(ctx) {
    const { width: W, height: H } = C.world;
    const resources = new GameResources();

    const root = document.createElement('div');
    root.className = 'pressure-game';
    const stage = document.createElement('div');
    stage.className = 'pressure-stage';
    stage.dataset.testid = 'pressure-stage';
    stage.setAttribute('aria-label', TEXT.stage);
    const overlay = document.createElement('div');
    overlay.className = 'pressure-overlay';
    const hud = document.createElement('div');
    hud.className = 'pressure-hud';
    hud.setAttribute('role', 'status');
    const scoreLabel = document.createElement('span');
    scoreLabel.dataset.testid = 'pressure-score';
    const crushedLabel = document.createElement('span');
    crushedLabel.dataset.testid = 'pressure-crushed';
    hud.append(scoreLabel, crushedLabel);
    const toastLayer = document.createElement('div');
    toastLayer.className = 'pressure-toasts';
    toastLayer.setAttribute('aria-hidden', 'true');
    overlay.append(hud, toastLayer);
    stage.append(overlay);
    root.append(stage);
    ctx.container.append(root);

    const clock = new ActiveClock();
    let finished = false;
    let paused = true;
    let sim: PressureSim;
    let scene!: PressureScene;

    const updateHud = () => {
      const { objectsCrushed } = sim.result();
      scoreLabel.textContent = TEXT.score(sim.score);
      crushedLabel.textContent = TEXT.crushed(objectsCrushed);
      root.dataset.score = String(sim.score);
      root.dataset.crushed = String(objectsCrushed);
    };

    const reset = () => {
      // Free mode without time limit and «Pausa rápida»: the belt never stops; the person leaves when they want.
      sim = new PressureSim(!ctx.options.timeLimit || ctx.options.mode === 'quick');
      toastLayer.replaceChildren();
      updateHud();
    };

    const onStroke = (stroke: Stroke) => {
      const n = stroke.materials.length;
      if (n === 0) return;
      scene.effects.shake(0.3 + 0.25 * n);
      if (n >= 2) {
        ctx.sound.play('combo', { step: n - 1, volume: 0.7 });
        const toast = document.createElement('p');
        toast.className = 'pressure-toast';
        toast.textContent = TEXT.group(n, stroke.bonus);
        toast.addEventListener('animationend', () => toast.remove());
        toastLayer.replaceChildren(toast);
      }
      updateHud();
    };

    const hold = (on: boolean) => {
      if (on && (paused || finished)) return;
      sim.hold(on);
    };
    resources.listen(stage, 'pointerdown', (e) => {
      const p = e as PointerEvent;
      if (p.button !== 0) return;
      stage.setPointerCapture?.(p.pointerId);
      hold(true);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) resources.listen(stage, type, () => hold(false));
    resources.listen(window, 'keydown', (e) => {
      const k = e as KeyboardEvent;
      if (!KEYS.has(k.key) || k.altKey || k.ctrlKey || k.metaKey || paused || finished) return;
      k.preventDefault();
      if (!k.repeat) hold(true);
    });
    resources.listen(window, 'keyup', (e) => {
      if (KEYS.has((e as KeyboardEvent).key)) hold(false);
    });

    let onReady: () => void = () => {};
    const ready = new Promise<void>((resolve) => (onReady = resolve));

    class PressureScene extends FixedStepScene {
      effects!: Effects;
      kit!: KitStage;
      private belt!: Phaser.GameObjects.TileSprite;
      private head!: Phaser.GameObjects.TileSprite;
      private g!: Phaser.GameObjects.Graphics;

      preload() {
        this.load.image('pressure-plate', plateUrl);
        this.load.image('pressure-belt', beltUrl);
      }

      create() {
        this.effects = new Effects(this, ctx.env);
        this.backdrop();
        this.machine();
        this.g = this.add.graphics().setDepth(21);
        this.attach();
        onReady();
      }

      /** A new match's sim: the kit stage draws its pieces. */
      attach() {
        this.kit?.destroy();
        this.kit = new KitStage(this, sim.kit, { env: ctx.env, sound: (name, volume) => ctx.sound.play(name, { volume }) });
      }

      /** Factory wall with pipes and lamps, on far layers. */
      private backdrop() {
        const wall = this.add.graphics().setDepth(-200);
        wall.fillGradientStyle(0x1d2b45, 0x1d2b45, 0x0d1424, 0x0d1424, 1).fillRect(0, 0, W, H);
        const far = depthLayer(this, 0.6);
        const panels = this.add.graphics();
        for (let x = 0; x < W; x += 120) {
          panels.fillStyle(x % 240 ? 0x17233a : 0x1a2840, 1).fillRect(x + 4, 30, 112, C.belt.y - 60);
          panels.fillStyle(0x0f1828, 1).fillRect(x + 12, 40, 4, 4).fillRect(x + 104, 40, 4, 4);
        }
        far.add(panels);
        const mid = depthLayer(this, 0.3);
        const pipes = this.add.graphics();
        pipes.fillStyle(0x2a3a52, 1).fillRect(0, 60, W, 14).fillRect(0, 96, W, 8);
        for (let x = 40; x < W; x += 200) {
          pipes.fillStyle(0x34486a, 1).fillRect(x, 56, 10, 22);
          pipes.fillStyle(HAZARD, 0.18).fillCircle(x + 100, 150, 40);
          pipes.fillStyle(HAZARD, 0.8).fillCircle(x + 100, 150, 6);
        }
        mid.add(pipes);
        const floor = this.add.graphics().setDepth(-50);
        floor.fillStyle(0x121a29, 1).fillRect(0, C.belt.y + 40, W, H - C.belt.y - 40);
        for (let i = 0; i * 40 < W; i++) if (i % 2) floor.fillStyle(HAZARD, 0.7).fillRect(i * 40, C.belt.y + 54, 40, 8);
      }

      /** Belt, press frame and head; the head and rod move with the press. */
      private machine() {
        const { y } = C.belt;
        const frame = this.add.graphics().setDepth(4);
        frame.fillStyle(STEEL_DARK, 1).fillRect(0, y + 14, W, 28);
        // The zone the press reaches, marked on the belt's frame.
        frame.fillStyle(ACCENT, 0.9).fillRect(C.press.x - C.press.reach, y + 22, C.press.reach * 2, 4);
        this.belt = this.add.tileSprite(W / 2, y + 7, W, 14, 'pressure-belt').setDepth(5);
        const top = 30;
        const column = (x: number) =>
          this.add.tileSprite(x, (top + y + 40) / 2, 34, y + 40 - top, 'pressure-plate').setTint(0x8a96a6).setDepth(3);
        column(C.press.x - C.press.reach - 60);
        column(C.press.x + C.press.reach + 60);
        this.add.tileSprite(C.press.x, top + 24, C.press.reach * 2 + 160, 48, 'pressure-plate').setTint(0xb0bccb).setDepth(22);
        const cylinder = this.add.graphics().setDepth(22);
        cylinder.fillStyle(STEEL, 1).fillRect(C.press.x - 38, top + 48, 76, 70);
        cylinder.fillStyle(STEEL_LIGHT, 0.6).fillRect(C.press.x - 30, top + 48, 8, 70);
        cylinder.fillStyle(STEEL_DARK, 1).fillRect(C.press.x - 42, top + 112, 84, 10);
        this.head = this.add.tileSprite(C.press.x, 0, C.press.reach * 2, C.press.headHeight, 'pressure-plate').setDepth(20);
      }

      /** Bottom of the press head for the sim's depth. */
      private headBottom() {
        const low = C.belt.y - C.flattenedMetal.h;
        return low - C.press.raisedGap * (1 - sim.depth);
      }

      protected fixedUpdate(dt: number) {
        if (finished) return;
        const { started, stroke } = sim.step(dt);
        if (started) {
          ctx.sound.play('hiss', { volume: 0.7 });
          this.effects.burst(C.press.x - 46, 140, 0xdfe8f5, 6);
          this.effects.burst(C.press.x + 46, 140, 0xdfe8f5, 6);
        }
        if (stroke) onStroke(stroke);
        if (sim.done) finishWith();
      }

      update(time: number, delta: number) {
        super.update(time, delta);
        this.kit.update(delta);
        this.belt.tilePositionX = -sim.travelled;
        const bottom = this.headBottom();
        const headY = bottom - C.press.headHeight / 2;
        this.head.setY(headY);
        const rodTop = 30 + 122;
        const g = this.g.clear();
        g.fillStyle(STEEL_LIGHT, 1).fillRect(C.press.x - 13, rodTop, 26, headY - C.press.headHeight / 2 - rodTop);
        g.fillStyle(0xffffff, 0.35).fillRect(C.press.x - 8, rodTop, 4, headY - C.press.headHeight / 2 - rodTop);
        // Hazard stripes along the head's bottom edge.
        const left = C.press.x - C.press.reach;
        g.fillStyle(0x10151f, 1).fillRect(left, bottom - 8, C.press.reach * 2, 8);
        g.fillStyle(HAZARD, 1);
        for (let x = 0; x < C.press.reach * 2; x += 20) g.fillTriangle(left + x, bottom, left + x + 10, bottom - 8, left + x + 18, bottom - 8);
        // Rollers turn with the belt.
        const turn = sim.travelled / 9;
        for (let x = 30; x < W; x += 90) {
          g.fillStyle(0x3b4757, 1).fillCircle(x, C.belt.y + 28, 9);
          g.lineStyle(2, 0x8191a5, 1).lineBetween(x, C.belt.y + 28, x + Math.cos(turn) * 8, C.belt.y + 28 + Math.sin(turn) * 8);
        }
      }
    }

    const finishWith = () => {
      const result: GameResult<PressureStats> = {
        outcome: 'win',
        score: sim.score,
        stars: starsFor(sim.score),
        activeTimeMs: clock.elapsedMs,
        stats: sim.result(),
      };
      instance.finish(result);
    };

    reset();
    scene = new PressureScene('pressure');
    const game = createEngine({ container: stage, scene, width: W, height: H, backgroundColor: '#0d1424' });
    await ready;
    game.pause();

    const instance: GameInstance = {
      start() {
        finished = false;
        paused = false;
        clock.start();
        scene.stepper.reset();
        game.resume();
        ctx.sound.play('motor');
        ctx.sound.play('belt');
      },
      pause() {
        paused = true;
        sim.hold(false);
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
        clock.reset();
        reset();
        scene.attach();
        instance.start();
      },
      finish(result: GameResult) {
        if (finished) return;
        finished = true;
        paused = true;
        sim.hold(false);
        clock.pause();
        game.pause();
        ctx.onFinish(result);
      },
      destroy() {
        finished = true;
        resources.dispose();
        game.destroy(true);
        root.remove();
      },
    };
    return instance;
  },
};

export default pressureGame;
