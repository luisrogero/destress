import { describe, expect, it } from 'vitest';
import { applyResult, firstUnfinished, levelStatus, nextGame } from '../progress/progression';
import { createInitialSave } from '../progress/save';
import type { GameDefinition } from './contract';
import { createRegistry, registry } from './registry';

const fourth: GameDefinition = {
  id: 'garden',
  order: 4,
  title: 'Jardín zen',
  tagline: 'Rastrillá sin culpa.',
  color: '#7dd3fc',
  instructions: [{ icon: 'target', text: 'Rastrillá.' }],
  load: async () => ({
    init: async () => ({
      start() {},
      pause() {},
      resume() {},
      restart() {},
      finish() {},
      destroy() {},
    }),
  }),
};

describe('game registry', () => {
  it('registers the three games with stable ids and lazy loaders', () => {
    expect(registry.list().map((g) => g.id)).toEqual(['siege', 'office', 'chain']);
    for (const game of registry.list()) {
      expect(game.title).not.toBe('');
      expect(game.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(typeof game.load).toBe('function');
    }
  });

  it('rejects duplicated ids', () => {
    expect(() => createRegistry([...registry.list(), registry.get('siege')!])).toThrow();
  });

  it('a fourth game joins order and unlocking without touching the other games', () => {
    const extended = createRegistry(registry.list());
    extended.register(fourth);
    const games = extended.list();
    expect(games.map((g) => g.id)).toEqual(['siege', 'office', 'chain', 'garden']);
    // The existing definitions (and so their modules) are the very same objects.
    expect(games.slice(0, 3)).toEqual(registry.list());

    let save = createInitialSave();
    expect(levelStatus(games, save, 'garden')).toBe('locked');
    for (const id of ['siege', 'office', 'chain']) {
      save = applyResult(save, {
        gameId: id,
        mode: 'challenge',
        result: { outcome: 'win', score: 1, stars: 1, activeTimeMs: 1, stats: {} },
      });
    }
    expect(levelStatus(games, save, 'garden')).toBe('available');
    expect(nextGame(games, 'chain')?.id).toBe('garden');
    expect(firstUnfinished(games, save)?.id).toBe('garden');
  });

  it('orders by the declared order, not by registration order', () => {
    const r = createRegistry([fourth, ...registry.list()]);
    expect(r.list().at(-1)?.id).toBe('garden');
  });
});
