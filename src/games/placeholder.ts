/**
 * Provisional game used by every level until its real implementation lands.
 * It honours the whole contract (a real Matter sandbox, fixed step, active
 * clock, effects) and lets you win or lose with a button.
 */
import { ActiveClock } from '../engine/ActiveClock';
import { MATERIALS, materialBody, type MaterialName } from '../engine/materials';
import { createEngine, Effects, FixedStepScene, Phaser } from '../engine/phaser';
import { t } from '../i18n/es';
import type { GameInstance, GameModule, GameResult, GameStats, Stars } from './contract';

export type PlaceholderConfig<S extends GameStats> = {
  color: number;
  /** Active time (ms) at or under which a win earns 3 and 2 stars. */
  starTimesMs: readonly [number, number];
  scorePerStar: number;
  winStats: S;
  loseStats: S;
};

const WIDTH = 960;
const HEIGHT = 540;
const MATERIAL_ORDER: MaterialName[] = ['stone', 'wood', 'iron', 'light'];
const MATERIAL_COLORS: Record<MaterialName, number> = {
  stone: 0x9aa5b8,
  wood: 0xc98b4e,
  iron: 0x6f7d94,
  light: 0xf4f1e8,
};

export function createPlaceholderGame<S extends GameStats>(cfg: PlaceholderConfig<S>): GameModule {
  return {
    async init(ctx) {
      const root = document.createElement('div');
      root.className = 'placeholder-game';
      const stage = document.createElement('div');
      stage.className = 'placeholder-stage';
      const bar = document.createElement('div');
      bar.className = 'placeholder-bar';
      const notice = document.createElement('p');
      notice.textContent = t.placeholder.notice;
      const winButton = document.createElement('button');
      winButton.className = 'btn btn-primary';
      winButton.textContent = t.placeholder.win;
      const loseButton = document.createElement('button');
      loseButton.className = 'btn btn-ghost';
      loseButton.textContent = t.placeholder.lose;
      bar.append(notice, winButton, loseButton);
      root.append(stage, bar);
      ctx.container.append(root);

      const clock = new ActiveClock();
      let finished = false;
      let spawned = 0;
      let onReady: () => void = () => {};
      const ready = new Promise<void>((resolve) => (onReady = resolve));

      class Sandbox extends FixedStepScene {
        private effects!: Effects;

        create() {
          this.matter.world.setBounds(0, -HEIGHT, WIDTH, HEIGHT * 2, 64);
          this.effects = new Effects(this, ctx.env);
          this.add.rectangle(WIDTH / 2, HEIGHT - 4, WIDTH, 8, cfg.color);
          for (let row = 0; row < 5; row++) {
            for (let col = 0; col < 3; col++) {
              this.spawn(WIDTH * 0.62 + col * 62, HEIGHT - 30 - row * 52, MATERIAL_ORDER[(row + col) % 4]!);
            }
          }
          this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => {
            if (finished) return;
            const material = MATERIAL_ORDER[spawned++ % MATERIAL_ORDER.length]!;
            this.spawn(p.worldX, p.worldY, material);
            this.effects.burst(p.worldX, p.worldY, cfg.color);
            this.effects.shake(0.5);
            ctx.sound.play(MATERIALS[material].impactSound);
          });
          onReady();
        }

        private spawn(x: number, y: number, material: MaterialName) {
          const block = this.add.rectangle(x, y, 56, 48, MATERIAL_COLORS[material]);
          block.setStrokeStyle(3, 0x0b1530, 0.6);
          this.matter.add.gameObject(block, { ...materialBody(material), chamfer: { radius: 6 } });
        }
      }

      const scene = new Sandbox('sandbox');
      const game = createEngine({ container: stage, scene, width: WIDTH, height: HEIGHT, backgroundColor: '#101d3d' });
      await ready;
      game.pause();

      const stars = (): Stars => {
        const ms = clock.elapsedMs;
        return ms <= cfg.starTimesMs[0] ? 3 : ms <= cfg.starTimesMs[1] ? 2 : 1;
      };

      const instance: GameInstance = {
        start() {
          finished = false;
          clock.start();
          scene.stepper.reset();
          game.resume();
        },
        pause() {
          clock.pause();
          game.pause();
        },
        resume() {
          if (finished) return;
          scene.stepper.reset();
          clock.start();
          game.resume();
        },
        restart() {
          clock.reset();
          spawned = 0;
          scene.scene.restart();
          instance.start();
        },
        finish(result: GameResult) {
          if (finished) return;
          finished = true;
          clock.pause();
          game.pause();
          ctx.onFinish(result);
        },
        destroy() {
          finished = true;
          game.destroy(true);
          root.remove();
        },
      };

      winButton.addEventListener('click', () => {
        const s = stars();
        ctx.sound.play('explosion');
        instance.finish({
          outcome: 'win',
          score: s * cfg.scorePerStar + spawned * 10,
          stars: s,
          activeTimeMs: clock.elapsedMs,
          stats: cfg.winStats,
        });
      });
      loseButton.addEventListener('click', () => {
        ctx.sound.play('funny-slide');
        instance.finish({
          outcome: 'lose',
          score: spawned * 10,
          stars: 0,
          activeTimeMs: clock.elapsedMs,
          hint: t.placeholder.hint,
          stats: cfg.loseStats,
        });
      });

      return instance;
    },
  };
}
