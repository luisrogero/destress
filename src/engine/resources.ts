import { engineStats } from './engineStats';

/** Anything a game creates that must be freed: Three.js objects have dispose(), Phaser ones destroy(). */
export type Disposable = { dispose(): void } | { destroy(): void };

/**
 * Everything a game creates, freed all at once by `dispose()` (call it from
 * the game's `destroy()`). It does not depend on any engine, so Phaser and
 * Three.js games use it alike. Resources are freed newest first.
 */
export class GameResources {
  private readonly releases = new Set<() => void>();

  /** Number of registered resources not freed yet. */
  get pending() {
    return this.releases.size;
  }

  /** Runs `release` on dispose(). Returns a function that runs it now instead. */
  onRelease(release: () => void): () => void {
    let done = false;
    const run = () => {
      if (done) return;
      done = true;
      this.releases.delete(run);
      engineStats.resources--;
      release();
    };
    this.releases.add(run);
    engineStats.resources++;
    return run;
  }

  /** Textures, geometries, materials, render targets, Phaser objects… */
  add<T extends Disposable>(resource: T): T {
    this.onRelease(() => ('dispose' in resource ? resource.dispose() : resource.destroy()));
    return resource;
  }

  /** addEventListener that is removed on dispose(). */
  listen(
    target: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ) {
    target.addEventListener(type, listener, options);
    this.onRelease(() => target.removeEventListener(type, listener, options));
  }

  /** setTimeout that is cleared on dispose(); once it runs it is no longer pending. */
  timeout(callback: () => void, ms: number) {
    const id = window.setTimeout(() => {
      clear();
      callback();
    }, ms);
    const clear = this.onRelease(() => window.clearTimeout(id));
  }

  /** setInterval that is cleared on dispose(). */
  interval(callback: () => void, ms: number) {
    const id = window.setInterval(callback, ms);
    this.onRelease(() => window.clearInterval(id));
  }

  /** Frees every registered resource. Safe to call more than once. */
  dispose() {
    for (const release of [...this.releases].reverse()) release();
  }
}
