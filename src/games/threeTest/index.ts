/**
 * Test-only game, registered only in the e2e build (`npm run build:e2e`): a
 * spinning cube that drives the Three.js adapter and the resource registry
 * through the common game contract. `data-sim-ms` shows the simulated time,
 * so tests can compare it with real time.
 */
import { ActiveClock } from '../../engine/ActiveClock';
import { GameResources } from '../../engine/resources';
import { createThreeEngine, THREE } from '../../engine/three';
import type { GameInstance, GameModule, GameResult } from '../contract';

const W = 960;
const H = 540;
/** Cube spin, radians per simulated millisecond. */
const SPIN = 0.002;

const threeTest: GameModule = {
  async init(ctx) {
    const resources = new GameResources();
    const root = document.createElement('div');
    root.className = 'three-test';
    root.style.cssText = 'position: relative; width: 100%; aspect-ratio: 16 / 9';
    root.dataset.simMs = '0';
    const hud = document.createElement('p');
    hud.style.cssText = 'position: absolute; top: 10px; left: 10px; margin: 0';
    root.append(hud);
    ctx.container.append(root);
    // The first registered is the last freed: the element goes after the engine.
    resources.onRelease(() => root.remove());

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, W / H, 0.1, 100);
    camera.position.set(0, 1.5, 4);
    camera.lookAt(0, 0, 0);
    const checker = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255, 90, 90, 90, 255, 90, 90, 90, 255, 255, 255, 255, 255]), 2, 2);
    checker.needsUpdate = true;
    const cubeMaterial = new THREE.MeshStandardMaterial({ color: 0x818cf8, map: checker });
    const cube = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), cubeMaterial);
    cube.castShadow = true;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshStandardMaterial({ color: 0x1b2a55 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.8;
    floor.receiveShadow = true;
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(2, 4, 3);
    sun.castShadow = true;
    scene.add(cube, floor, sun, new THREE.AmbientLight(0xffffff, 0.4));

    let simMs = 0;
    const engine = createThreeEngine({
      container: root,
      resources,
      quality: ctx.env.graphicsQuality,
      width: W,
      height: H,
      backgroundColor: '#101d3d',
      scene,
      camera,
      fixedUpdate(dt) {
        simMs += dt;
        cube.rotation.y = simMs * SPIN;
        root.dataset.simMs = String(Math.round(simMs));
      },
    });

    // A DOM listener and a timer, both freed with the resources.
    resources.listen(window, 'keydown', (e) => {
      if ((e as KeyboardEvent).key === ' ') cubeMaterial.color.offsetHSL(0.1, 0, 0);
    });
    const clock = new ActiveClock();
    resources.interval(() => {
      hud.textContent = `${Math.floor(clock.elapsedMs / 1000)} s`;
    }, 250);

    let finished = false;
    const instance: GameInstance = {
      start() {
        finished = false;
        clock.start();
        engine.resume();
      },
      pause() {
        clock.pause();
        engine.pause();
      },
      resume() {
        if (finished) return;
        clock.start();
        engine.resume();
      },
      restart() {
        clock.reset();
        simMs = 0;
        cube.rotation.y = 0;
        root.dataset.simMs = '0';
        engine.render();
        instance.start();
      },
      finish(result: GameResult) {
        if (finished) return;
        finished = true;
        clock.pause();
        engine.pause();
        ctx.onFinish(result);
      },
      destroy() {
        finished = true;
        resources.dispose();
      },
    };
    return instance;
  },
};

export default threeTest;
