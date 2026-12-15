/**
 * Three.js helpers for the 3D games. Only those game modules import this
 * file, so Three.js is downloaded when such a game is entered: never on the
 * home screen nor with the Phaser games.
 */
import * as THREE from 'three';
import { CONFIG } from '../config';
import type { GraphicsQuality } from '../games/contract';
import { countWebGLContext, engineStats } from './engineStats';
import { FixedStepper } from './FixedStepper';
import type { GameResources } from './resources';

export { THREE };

export type ThreeEngineOptions = {
  container: HTMLElement;
  /** The renderer, its WebGL context, the loop and `scene` are freed with these resources. */
  resources: GameResources;
  quality: GraphicsQuality;
  /** Design size: the view keeps this aspect ratio, fitted and centred like the Phaser games. */
  width: number;
  height: number;
  backgroundColor: string;
  scene: THREE.Scene;
  camera: THREE.Camera;
  /** Deterministic game logic, run in fixed steps (ms) independent of the frame rate. */
  fixedUpdate(dt: number): void;
};

export type ThreeEngine = {
  renderer: THREE.WebGLRenderer;
  stepper: FixedStepper;
  /** Starts or resumes the loop; paused time never reaches the simulation. */
  resume(): void;
  pause(): void;
  /** Draws one frame now (e.g. after a restart while paused). */
  render(): void;
};

/** Creates a WebGL renderer inside `container` and a paused loop that steps `fixedUpdate`. */
export function createThreeEngine(o: ThreeEngineOptions): ThreeEngine {
  const quality = CONFIG.graphics.three[o.quality];
  const renderer = new THREE.WebGLRenderer({ antialias: quality.antialias });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.maxPixelRatio));
  renderer.shadowMap.enabled = quality.shadows;
  renderer.setClearColor(o.backgroundColor);
  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  o.container.append(canvas);
  engineStats.live++;
  countWebGLContext(canvas);
  // Freed newest first: the loop stops before the scene and the renderer go.
  o.resources.onRelease(() => {
    engineStats.live--;
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  });
  o.resources.onRelease(() => disposeScene(o.scene));

  const render = () => renderer.render(o.scene, o.camera);

  // Fit and centre, as Phaser's Scale.FIT with CENTER_BOTH.
  const observer = new ResizeObserver(() => {
    const { clientWidth: cw, clientHeight: ch } = o.container;
    const scale = Math.min(cw / o.width, ch / o.height);
    if (!(scale > 0)) return;
    const w = Math.floor(o.width * scale);
    const h = Math.floor(o.height * scale);
    renderer.setSize(w, h);
    canvas.style.marginLeft = `${(cw - w) / 2}px`;
    canvas.style.marginTop = `${(ch - h) / 2}px`;
    render();
  });
  observer.observe(o.container);
  o.resources.onRelease(() => observer.disconnect());

  const stepper = new FixedStepper();
  let frame = 0;
  let last: number | null = null;
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    if (last !== null) stepper.advance(now - last, o.fixedUpdate);
    last = now;
    render();
  };
  const pause = () => {
    cancelAnimationFrame(frame);
    frame = 0;
  };
  o.resources.onRelease(pause);

  return {
    renderer,
    stepper,
    resume() {
      if (frame) return;
      last = null;
      stepper.reset();
      frame = requestAnimationFrame(tick);
    },
    pause,
    render,
  };
}

/** Frees the geometries, materials, textures and light shadow maps of every object in `scene`, then empties it. */
export function disposeScene(scene: THREE.Scene) {
  const disposeTexture = (value: unknown) => {
    if (value instanceof THREE.Texture) value.dispose();
  };
  scene.traverse((object) => {
    if (object instanceof THREE.Light) object.dispose();
    const { geometry, material } = object as Partial<THREE.Mesh>;
    geometry?.dispose();
    for (const m of [material ?? []].flat()) {
      Object.values(m).forEach(disposeTexture);
      m.dispose();
    }
  });
  disposeTexture(scene.background);
  disposeTexture(scene.environment);
  scene.clear();
}
