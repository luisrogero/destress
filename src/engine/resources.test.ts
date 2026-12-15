import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { countWebGLContext, engineStats } from './engineStats';
import { GameResources } from './resources';
import { disposeScene } from './three';

/** Resolves to true once the Three.js object has been disposed. */
const disposed = (object: THREE.EventDispatcher<{ dispose: object }>) => {
  let done = false;
  object.addEventListener('dispose', () => (done = true));
  return () => done;
};

afterEach(() => {
  vi.useRealTimers();
});

describe('GameResources', () => {
  it('frees textures, geometries, materials and render targets on dispose()', () => {
    const resources = new GameResources();
    const items = [
      resources.add(new THREE.Texture()),
      resources.add(new THREE.BoxGeometry()),
      resources.add(new THREE.MeshStandardMaterial()),
      resources.add(new THREE.WebGLRenderTarget(8, 8)),
    ];
    const checks = items.map(disposed);
    expect(resources.pending).toBe(4);
    resources.dispose();
    expect(checks.map((isDisposed) => isDisposed())).toEqual([true, true, true, true]);
    expect(resources.pending).toBe(0);
  });

  it('destroys Phaser-style objects (scenes, textures, game objects)', () => {
    const resources = new GameResources();
    const destroy = vi.fn();
    resources.add({ destroy });
    resources.dispose();
    expect(destroy).toHaveBeenCalledOnce();
  });

  it('frees a Three.js scene: its geometries, materials, textures and shadow maps', () => {
    const scene = new THREE.Scene();
    const texture = new THREE.Texture();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map: texture }));
    const light = new THREE.DirectionalLight();
    scene.add(mesh, light);
    const checks = [mesh.geometry, mesh.material, texture].map(disposed);
    const shadow = vi.spyOn(light.shadow, 'dispose');
    const resources = new GameResources();
    resources.onRelease(() => disposeScene(scene));
    resources.dispose();
    expect(checks.map((isDisposed) => isDisposed())).toEqual([true, true, true]);
    expect(shadow).toHaveBeenCalled();
    expect(scene.children).toHaveLength(0);
  });

  it('removes DOM listeners on dispose()', () => {
    const resources = new GameResources();
    const onKey = vi.fn();
    resources.listen(window, 'keydown', onKey);
    window.dispatchEvent(new KeyboardEvent('keydown'));
    resources.dispose();
    window.dispatchEvent(new KeyboardEvent('keydown'));
    expect(onKey).toHaveBeenCalledOnce();
  });

  it('clears timeouts and intervals on dispose()', () => {
    vi.useFakeTimers();
    const resources = new GameResources();
    const onTimeout = vi.fn();
    const onInterval = vi.fn();
    resources.timeout(onTimeout, 100);
    resources.interval(onInterval, 100);
    resources.dispose();
    vi.advanceTimersByTime(1000);
    expect(onTimeout).not.toHaveBeenCalled();
    expect(onInterval).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a timeout that already ran is no longer pending', () => {
    vi.useFakeTimers();
    const resources = new GameResources();
    const onTimeout = vi.fn();
    resources.timeout(onTimeout, 100);
    vi.advanceTimersByTime(100);
    expect(onTimeout).toHaveBeenCalledOnce();
    expect(resources.pending).toBe(0);
  });

  it('frees newest first, once, and keeps the global count', () => {
    const before = engineStats.resources;
    const resources = new GameResources();
    const order: string[] = [];
    resources.onRelease(() => order.push('engine'));
    resources.onRelease(() => order.push('loop'));
    expect(engineStats.resources).toBe(before + 2);
    resources.dispose();
    resources.dispose();
    expect(order).toEqual(['loop', 'engine']);
    expect(engineStats.resources).toBe(before);
  });
});

describe('engineStats', () => {
  it('counts a WebGL context as live until it is lost', () => {
    const canvas = document.createElement('canvas');
    const before = engineStats.webgl;
    countWebGLContext(canvas);
    expect(engineStats.webgl).toBe(before + 1);
    canvas.dispatchEvent(new Event('webglcontextlost'));
    canvas.dispatchEvent(new Event('webglcontextlost'));
    expect(engineStats.webgl).toBe(before);
  });
});
