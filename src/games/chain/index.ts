/**
 * "Reacción en cadena": a physics puzzle. The simulation lives in `sim.ts`;
 * this module renders it with Phaser and adds the DOM layer (activables as
 * buttons, counters, chain meter) on top of the canvas.
 */
import './chain.css';
import { ActiveClock } from '../../engine/ActiveClock';
import { createEngine, Effects, FixedStepScene, Phaser } from '../../engine/phaser';
import type { ChainStats, GameInstance, GameModule, GameResult } from '../contract';
import { CHAIN_CONFIG as C } from './config';
import { WORKSHOP, type ActionKind, type ElementType } from './scenario';
import { ChainSim, starsFor, type SimElement } from './sim';

const TEXT = {
  targets: (hit: number, total: number) => `Objetivos: ${hit} de ${total}`,
  actions: (left: number) => (left === Infinity ? 'Acciones: sin límite' : `Acciones restantes: ${left}`),
  chain: (n: number) => `Cadena ×${n}`,
  celebrate: (n: number) => `¡Cadena de ${n}!`,
  recommended: 'Sugerido',
};

const ICONS: Record<ActionKind, string> = {
  release: 'M12 3v12m-5-5 5 5 5-5M5 20h14',
  push: 'M3 12h13m-5-5 5 5-5 5M20 4v16',
  remove: 'M6 6l12 12M18 6 6 18',
};

const COLORS: Record<ElementType, number> = {
  ramp: 0x2a3f7a,
  platform: 0x2a3f7a,
  ball: 0x8d9bb5,
  domino: 0xf4f1e8,
  box: 0xc98b4e,
  barrel: 0xa0613a,
  block: 0x9aa5b8,
  bridge: 0xb07a45,
  pendulum: 0x8d9bb5,
};
const TARGET = 0xffd166;
const TARGET_DONE = 0x3ee6b0;
const INK = 0x0b1530;
const ROPE = 0xa3b3d6;
const ACTIVE = 0x3ee6b0;

const pct = (v: number, of: number) => `${(v / of) * 100}%`;

const chainGame: GameModule = {
  async init(ctx) {
    const scenario = WORKSHOP;
    const { width: W, height: H } = C.world;

    const root = document.createElement('div');
    root.className = 'chain-game';
    root.dataset.state = 'idle';
    const stage = document.createElement('div');
    stage.className = 'chain-stage';
    const overlay = document.createElement('div');
    overlay.className = 'chain-overlay';
    const hud = document.createElement('div');
    hud.className = 'chain-hud';
    hud.setAttribute('role', 'status');
    const targetsLabel = document.createElement('span');
    targetsLabel.dataset.testid = 'chain-targets';
    const actionsLabel = document.createElement('span');
    actionsLabel.dataset.testid = 'chain-actions';
    hud.append(targetsLabel, actionsLabel);
    const meter = document.createElement('div');
    meter.className = 'chain-meter';
    meter.dataset.testid = 'chain-meter';
    meter.setAttribute('aria-hidden', 'true');
    const toastLayer = document.createElement('div');
    toastLayer.className = 'chain-toasts';
    toastLayer.setAttribute('aria-hidden', 'true');
    overlay.append(hud, meter, toastLayer);
    stage.append(overlay);
    root.append(stage);
    ctx.container.append(root);

    const clock = new ActiveClock();
    let finished = false;
    let paused = true;
    let sim: ChainSim;
    let scene!: ChainScene;
    const buttons = new Map<string, HTMLButtonElement>();

    const updateHud = () => {
      targetsLabel.textContent = TEXT.targets(sim.targetsHit, sim.targets.length);
      actionsLabel.textContent = TEXT.actions(sim.actionsLeft);
      meter.textContent = TEXT.chain(sim.chain);
      meter.style.setProperty('--links', String(Math.min(sim.chain, 20)));
      meter.hidden = sim.chain === 0;
      root.dataset.state = sim.running ? 'running' : 'idle';
      const canAct = sim.actionsLeft > 0;
      for (const [id, button] of buttons) {
        const used = sim.used.has(id);
        button.hidden = used;
        button.disabled = used || !canAct;
      }
    };

    const celebrate = (n: number, x: number, y: number) => {
      const toast = document.createElement('p');
      toast.className = 'chain-toast';
      toast.textContent = TEXT.celebrate(n);
      toast.addEventListener('animationend', () => toast.remove());
      toastLayer.replaceChildren(toast);
      scene.effects.shake(0.6);
      scene.effects.burst(x, y, TARGET, C.limits.burstParticles * 2);
    };

    const newSim = () =>
      new ChainSim(scenario, ctx.options.attemptLimit, {
        onLink(el: SimElement, chain: number) {
          ctx.sound.play('combo', { step: chain });
          const { x, y } = el.body.position;
          scene.effects.burst(x, y, COLORS[el.def.type], Math.ceil(C.limits.burstParticles / 2));
          if (chain === C.reaction.slowMotionLinks) scene.effects.slowMotion();
          if (chain % C.reaction.celebrateEvery === 0) celebrate(chain, x, y);
          updateHud();
        },
        onTarget(el: SimElement) {
          ctx.sound.play(sim.impactSound(el));
          scene.effects.burst(el.body.position.x, el.body.position.y, TARGET, C.limits.burstParticles);
          updateHud();
        },
      });

    const buildButtons = () => {
      for (const button of buttons.values()) button.remove();
      buttons.clear();
      const recommended = scenario.solutions.threeStars[0];
      for (const act of scenario.activables) {
        const { x, y } = sim.element(act.element).body.position;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'chain-act';
        button.dataset.act = act.element;
        button.setAttribute('aria-label', act.label);
        button.title = act.label;
        button.style.left = pct(x, W);
        button.style.top = pct(y, H);
        button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[act.action]}"/></svg>`;
        if (ctx.options.assist && act.element === recommended) {
          button.classList.add('is-recommended');
          const tag = document.createElement('span');
          tag.className = 'chain-act-tag';
          tag.textContent = TEXT.recommended;
          button.append(tag);
        }
        button.addEventListener('click', () => {
          if (finished || paused || !sim.activate(act.element)) return;
          ctx.sound.play('ui-click');
          updateHud();
        });
        overlay.append(button);
        buttons.set(act.element, button);
      }
    };

    const reset = () => {
      sim = newSim();
      toastLayer.replaceChildren();
      buildButtons();
      updateHud();
    };

    const finishWith = (outcome: GameResult['outcome']) => {
      const result: GameResult<ChainStats> = {
        outcome,
        score: sim.score(),
        stars: outcome === 'win' ? starsFor(sim.targetsPercent, sim.actionsUsed) : 0,
        activeTimeMs: clock.elapsedMs,
        hint: outcome === 'lose' ? scenario.hint : undefined,
        stats: sim.stats(),
      };
      instance.finish(result);
    };

    let onReady: () => void = () => {};
    const ready = new Promise<void>((resolve) => (onReady = resolve));

    class ChainScene extends FixedStepScene {
      effects!: Effects;
      private g!: Phaser.GameObjects.Graphics;

      create() {
        this.effects = new Effects(this, ctx.env);
        this.g = this.add.graphics();
        onReady();
      }

      protected fixedUpdate(dt: number) {
        if (finished || !sim.step(dt)) return;
        updateHud();
        const outcome = sim.outcome();
        if (outcome) finishWith(outcome);
      }

      update(time: number, delta: number) {
        super.update(time, delta);
        this.draw();
      }

      private draw() {
        const g = this.g.clear();
        for (const el of sim.elements) {
          if (el.removed) continue;
          const { body, def } = el;
          const points = body.vertices as unknown as Phaser.Math.Vector2[];
          if (el.rope) {
            g.lineStyle(3, ROPE, 0.9).lineBetween(def.x, def.y, body.position.x, body.position.y);
            g.fillStyle(ROPE).fillCircle(def.x, def.y, 5);
          }
          const fill = def.target ? (el.counted ? TARGET_DONE : TARGET) : COLORS[def.type];
          const activable = buttons.has(def.id) && !sim.used.has(def.id);
          g.fillStyle(fill).fillPoints(points, true);
          g.lineStyle(activable ? 4 : 2, activable ? ACTIVE : INK, activable ? 1 : 0.5).strokePoints(points, true, true);
          if (def.target) this.drawMark(el);
        }
      }

      /** Targets carry a bullseye that turns into a check once counted. */
      private drawMark(el: SimElement) {
        const g = this.g;
        const { x, y } = el.body.position;
        g.lineStyle(3, INK, 0.85);
        if (el.counted) {
          g.beginPath().moveTo(x - 8, y).lineTo(x - 2, y + 6).lineTo(x + 9, y - 7).strokePath();
        } else {
          g.strokeCircle(x, y, 10);
          g.fillStyle(INK, 0.85).fillCircle(x, y, 4);
        }
      }
    }

    reset();
    scene = new ChainScene('chain');
    const game = createEngine({ container: stage, scene, width: W, height: H, backgroundColor: '#101d3d' });
    await ready;
    game.pause();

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
        scene.stepper.timeScale = 1;
        scene.cameras.main.resetFX();
        reset();
        instance.start();
      },
      finish(result: GameResult) {
        if (finished) return;
        finished = true;
        paused = true;
        clock.pause();
        game.pause();
        updateHud();
        ctx.onFinish(result);
      },
      destroy() {
        finished = true;
        game.destroy(true);
        root.remove();
      },
    };
    return instance;
  },
};

export default chainGame;
