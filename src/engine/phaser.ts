/**
 * Phaser helpers shared by every game. Only game modules import this file, so
 * the engine is downloaded when a game is entered, never on the home screen.
 */
import Phaser from 'phaser';
import { CONFIG } from '../config';
import type { GameEnvironment } from '../games/contract';
import { countWebGLContext, engineStats } from './engineStats';
import { FixedStepper } from './FixedStepper';

export { Phaser };

export type EngineOptions = {
  container: HTMLElement;
  scene: Phaser.Types.Scenes.SceneType;
  width: number;
  height: number;
  backgroundColor: string;
};

/** Creates a Phaser game with Matter physics stepped manually (see FixedStepScene). */
export function createEngine(o: EngineOptions): Phaser.Game {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: o.container,
    width: o.width,
    height: o.height,
    backgroundColor: o.backgroundColor,
    banner: false,
    // Every sound goes through the platform's Web Audio engine.
    audio: { noAudio: true },
    input: { keyboard: false },
    // Pass the real frame time on. Phaser's smoothing caps each frame at one
    // 60 Hz step for 120 frames after starting or resuming (and while the
    // window lacks focus), so a device drawing few frames per second played in
    // slow motion. FixedStepper already drops any backlog that is too large.
    fps: { smoothStep: false },
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    physics: { default: 'matter', matter: { autoUpdate: false, gravity: { x: 0, y: 1 } } },
    scene: o.scene,
  });
  engineStats.live++;
  const gl = game.renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer ? game.renderer.gl : null;
  if (gl) countWebGLContext(game.canvas);
  game.events.once(Phaser.Core.Events.DESTROY, () => {
    engineStats.live--;
    // Phaser only drops its references to the context; losing it frees it now
    // instead of whenever the browser collects it.
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  });
  return game;
}

/**
 * Scene whose Matter world advances in fixed steps, independent of the frame
 * rate. Put deterministic game logic in `fixedUpdate`.
 */
export class FixedStepScene extends Phaser.Scene {
  readonly stepper = new FixedStepper();

  update(_time: number, delta: number) {
    this.stepper.advance(delta, (dt) => {
      this.fixedUpdate(dt);
      this.matter.step(dt);
    });
  }

  protected fixedUpdate(_dt: number) {}
}

const DOT_TEXTURE = 'fx-dot';

/**
 * Juice shared by every game: pooled particles with a hard cap, screen shake
 * and slow motion. Shake and slow motion honour reduced motion and the
 * "screen shake off" setting.
 */
export class Effects {
  private readonly emitter: Phaser.GameObjects.Particles.ParticleEmitter;

  constructor(
    private readonly scene: FixedStepScene,
    private readonly env: GameEnvironment,
  ) {
    if (!scene.textures.exists(DOT_TEXTURE)) {
      const g = scene.make.graphics({}, false);
      g.fillStyle(0xffffff).fillCircle(8, 8, 8);
      g.generateTexture(DOT_TEXTURE, 16, 16);
      g.destroy();
    }
    // One emitter reused for every burst: dead particles are recycled and
    // never more than maxAliveParticles exist at once.
    this.emitter = scene.add.particles(0, 0, DOT_TEXTURE, {
      emitting: false,
      lifespan: { min: 350, max: 750 },
      speed: { min: 80, max: 340 },
      scale: { start: 0.7, end: 0 },
      alpha: { start: 1, end: 0 },
      gravityY: 500,
      maxAliveParticles: CONFIG.effects.maxAliveParticles,
    });
    this.emitter.setDepth(1000);
  }

  burst(x: number, y: number, color: number, count = 16) {
    this.emitter.setParticleTint(color);
    this.emitter.explode(count, x, y);
  }

  shake(strength = 1) {
    if (this.env.reducedMotion || !this.env.screenShake) return;
    this.scene.cameras.main.shake(CONFIG.effects.shakeDurationMs, CONFIG.effects.shakeIntensity * strength);
  }

  slowMotion() {
    if (this.env.reducedMotion) return;
    this.scene.stepper.timeScale = CONFIG.effects.slowMotionScale;
    this.scene.time.delayedCall(CONFIG.effects.slowMotionDurationMs, () => {
      this.scene.stepper.timeScale = 1;
    });
  }
}
