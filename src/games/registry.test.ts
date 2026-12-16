import { describe, expect, it } from 'vitest';
import { applyResult, canStart, firstUnfinished, levelStatus, nextGame } from '../progress/progression';
import { createInitialSave, normalizeSave } from '../progress/save';
import { isPlayable, type PlayableGame } from './contract';
import { createRegistry, registry } from './registry';

const winResult = { outcome: 'win', score: 1, stars: 1, activeTimeMs: 1, stats: {} } as const;
const module = async () => ({
  init: async () => ({
    start() {},
    pause() {},
    resume() {},
    restart() {},
    finish() {},
    destroy() {},
  }),
});

describe('game registry', () => {
  it('registers the eight games in the order of the brief, with their data', () => {
    expect(
      registry.list().map((g) => [g.id, g.category, g.durationMin, g.difficulty, g.engine, g.status]),
    ).toEqual([
      ['siege', 'destruction', 3, 2, 'phaser', 'playable'],
      ['office', 'skill', 2, 1, 'phaser', 'playable'],
      ['chain', 'logic', 4, 2, 'phaser', 'playable'],
      ['pressure', 'relaxation', 2, 1, 'phaser', 'playable'],
      ['cleaning', 'relaxation', 3, 1, 'phaser', 'playable'],
      ['demolition', 'destruction', 4, 2, 'phaser', 'playable'],
      ['zen', 'precision', 3, 1, 'phaser', 'comingSoon'],
      ['blackhole', 'physics', 5, 3, 'three', 'comingSoon'],
    ]);
    for (const game of registry.list()) {
      expect(game.title).not.toBe('');
      expect(game.color).toMatch(/^#[0-9a-f]{6}$/i);
      if (isPlayable(game)) expect(typeof game.load).toBe('function');
      // «Próximamente»: nothing to load and no invented data.
      else for (const key of ['load', 'tagline', 'instructions']) expect(game).not.toHaveProperty(key);
    }
  });

  it('the three 1.0 games keep the assist they had', () => {
    expect(registry.list().slice(0, 3).map((g) => g.assists)).toEqual([
      [{ id: 'extraShot', changesConditions: true }],
      [{ id: 'extraTime', changesConditions: true }],
      [{ id: 'highlight', changesConditions: false }],
    ]);
  });

  it('rejects duplicated ids', () => {
    expect(() => createRegistry([...registry.list(), registry.get('siege')!])).toThrow();
  });

  it('a «Próximamente» level can be available but never started', () => {
    const games = registry.list();
    let save = createInitialSave();
    for (const id of ['siege', 'office', 'chain', 'pressure', 'cleaning', 'demolition']) {
      save = applyResult(save, { gameId: id, mode: 'challenge', result: winResult });
    }
    expect(levelStatus(games, save, 'zen')).toBe('available');
    expect(canStart(games, save, 'zen')).toBe(false);
    expect(firstUnfinished(games, save)).toBeUndefined();
    expect(levelStatus(games, save, 'blackhole')).toBe('locked');
  });

  it('whoever finished 1.0 can start level 4, Presión extrema, with no further migration', () => {
    const v1 = JSON.stringify({
      version: 1,
      levels: { siege: { completed: true }, office: { completed: true }, chain: { completed: true } },
    });
    const save = normalizeSave(JSON.parse(v1));
    const games = registry.list();
    expect(levelStatus(games, save, 'pressure')).toBe('available');
    expect(canStart(games, save, 'pressure')).toBe(true);
    expect(firstUnfinished(games, save)?.id).toBe('pressure');
    expect(nextGame(games, 'chain')?.id).toBe('pressure');
    expect(levelStatus(games, save, 'cleaning')).toBe('locked');
  });

  it('a «Próximamente» level starts as soon as it is registered as playable', () => {
    const zen = registry.get('zen')!;
    const built: PlayableGame = {
      ...zen,
      status: 'playable',
      tagline: 'Respirá y apuntá.',
      instructions: [{ icon: 'target', text: 'Apuntá.' }],
      load: module,
    };
    const games = createRegistry([...registry.list().filter((g) => g.id !== 'zen'), built]).list();
    expect(games.map((g) => g.id)).toEqual(registry.list().map((g) => g.id));
    let save = createInitialSave();
    for (const id of ['siege', 'office', 'chain', 'pressure', 'cleaning', 'demolition']) {
      save = applyResult(save, { gameId: id, mode: 'challenge', result: winResult });
    }
    expect(canStart(games, save, 'zen')).toBe(true);
    expect(firstUnfinished(games, save)?.id).toBe('zen');
    expect(nextGame(games, 'demolition')?.id).toBe('zen');
  });

  it('orders by the declared order, not by registration order', () => {
    const r = createRegistry([...registry.list()].reverse());
    expect(r.list().map((g) => g.id)).toEqual(registry.list().map((g) => g.id));
  });
});
