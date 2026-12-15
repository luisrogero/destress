/**
 * Follows the README guide «Cómo añadir un minijuego nuevo» with a minimal
 * example game: it only needs its own module and one registry entry; the
 * eight registered games are not touched.
 */
import { describe, expect, it, vi } from 'vitest';
import { applyResult, levelStatus } from '../progress/progression';
import { createInitialSave } from '../progress/save';
import type { GameModule, GameResult, PlayableGame } from './contract';
import { createRegistry, registry } from './registry';

// Step 1 · The game module (in a real game: src/games/<id>/index.ts).
const exampleGame: GameModule = {
  async init(ctx) {
    const button = document.createElement('button');
    button.textContent = 'Romper';
    ctx.container.append(button);
    let finished = false;
    const instance = {
      start() {
        finished = false;
      },
      pause() {},
      resume() {},
      restart() {
        instance.start();
      },
      finish(result: GameResult) {
        if (finished) return;
        finished = true;
        ctx.onFinish(result);
      },
      destroy() {
        finished = true;
        button.remove();
      },
    };
    button.addEventListener('click', () => {
      ctx.sound.play('impact-glass');
      instance.finish({ outcome: 'win', score: 100, stars: 3, activeTimeMs: 1000, stats: { hits: 1 } });
    });
    return instance;
  },
};

// Step 3 · Its registry entry (in a real game: one more item in registry.ts).
const example: PlayableGame = {
  id: 'example',
  order: 9,
  status: 'playable',
  title: 'Juego de ejemplo',
  tagline: 'Un botón, una victoria.',
  color: '#7dd3fc',
  category: 'skill',
  durationMin: 1,
  difficulty: 1,
  engine: 'phaser',
  assists: [{ id: 'hint', changesConditions: false }],
  instructions: [{ icon: 'target', text: 'Tocá el botón.' }],
  load: async () => exampleGame,
};

describe('adding a minigame (README guide)', () => {
  it('plays through the contract and joins the challenge after the existing games', async () => {
    const existing = registry.list();
    const games = createRegistry([...existing, example]).list();
    expect(existing).toHaveLength(8);
    expect(games.map((g) => g.id)).toEqual([...existing.map((g) => g.id), 'example']);
    // The eight existing definitions are the very same objects: nothing in them changed.
    existing.forEach((def, i) => expect(games[i]).toBe(def));

    const container = document.createElement('div');
    const onFinish = vi.fn();
    const play = vi.fn();
    const instance = await (await example.load()).init({
      container,
      options: { mode: 'challenge', timeLimit: true, attemptLimit: true, assist: false, assists: [] },
      env: { reducedMotion: false, screenShake: true, graphicsQuality: 'medium' },
      sound: { play },
      onFinish,
    });
    instance.start();
    container.querySelector('button')!.click();
    expect(play).toHaveBeenCalledWith('impact-glass');
    expect(onFinish).toHaveBeenCalledTimes(1);
    const result: GameResult = onFinish.mock.calls[0]![0];
    expect(result.outcome).toBe('win');
    instance.destroy();
    expect(container.childElementCount).toBe(0);

    // Unlocked only after the eight existing levels; its result is stored like theirs.
    let save = createInitialSave();
    expect(levelStatus(games, save, 'example')).toBe('locked');
    for (const { id } of existing) {
      save = applyResult(save, { gameId: id, mode: 'challenge', result: { ...result, stats: {} } });
    }
    expect(levelStatus(games, save, 'example')).toBe('available');
    save = applyResult(save, { gameId: 'example', mode: 'challenge', result });
    expect(save.levels.example).toMatchObject({ completed: true, bestScore: 100, bestStars: 3 });
  });
});
