/**
 * Test mode (only in `npm run build:e2e`, VITE_TEST_MODE=true): lets
 * navigation tests end the active match with a given result, without
 * depending on physics. Every call site is guarded by
 * `import.meta.env.VITE_TEST_MODE`, so production builds drop it entirely.
 */
import { engineStats } from '../engine/engineStats';
import type { GameEnvironment, GameInstance, GameResult, GameStartOptions } from '../games/contract';

let activeGame: GameInstance | null = null;
let activeOptions: GameStartOptions | null = null;
let activeEnv: GameEnvironment | null = null;

export function setTestGame(
  instance: GameInstance | null,
  options: GameStartOptions | null = null,
  env: GameEnvironment | null = null,
) {
  activeGame = instance;
  activeOptions = options;
  activeEnv = env;
}

export type TestHook = {
  /** Ends the active match. Missing fields get sensible defaults. */
  finish(outcome: GameResult['outcome'], overrides?: Partial<GameResult>): boolean;
  /** Live game engine instances. */
  engines(): number;
  /** Live WebGL contexts of the game engines. */
  webglContexts(): number;
  /** Game resources registered and not freed yet. */
  resources(): number;
  /** Start options the active game received. */
  options(): GameStartOptions | null;
  /** Environment the active game received. */
  env(): GameEnvironment | null;
};

declare global {
  interface Window {
    __destressTest?: TestHook;
  }
}

export function installTestHook() {
  window.__destressTest = {
    finish(outcome, overrides = {}) {
      if (!activeGame) return false;
      const win = outcome === 'win';
      activeGame.finish({
        outcome,
        score: win ? 1500 : 0,
        stars: win ? 2 : 0,
        activeTimeMs: 1000,
        stats: {},
        ...overrides,
      });
      return true;
    },
    engines: () => engineStats.live,
    webglContexts: () => engineStats.webgl,
    resources: () => engineStats.resources,
    options: () => activeOptions,
    env: () => activeEnv,
  };
}
