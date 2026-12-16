import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { isPlayable, type GameDefinition, type GameResult, type PlayableGame } from '../games/contract';
import { createRegistry, registry } from '../games/registry';
import {
  acceptAssist,
  applyResult,
  assistedRecords,
  assistToOffer,
  challengeFinished,
  completedCount,
  firstUnfinished,
  freeModeGames,
  getLevel,
  hasProgress,
  isNewRecord,
  levelStatus,
  nextGame,
  quickPauseGame,
  resetProgress,
} from './progression';
import { createInitialSave, normalizeSave, type SaveData } from './save';

const games = registry.list();
const win = (score: number, stars: 1 | 2 | 3 = 2): GameResult => ({
  outcome: 'win',
  score,
  stars,
  activeTimeMs: 5000,
  stats: {},
});
const lose: GameResult = { outcome: 'lose', score: 0, stars: 0, activeTimeMs: 3000, stats: {}, hint: 'x' };
const play = (save: SaveData, gameId: string, result: GameResult) =>
  applyResult(save, { gameId, mode: 'challenge', result });

describe('initial state', () => {
  it('orders the eight games and only opens the first one', () => {
    const save = createInitialSave();
    expect(games.map((g) => g.id)).toEqual(['siege', 'office', 'chain', 'pressure', 'cleaning', 'demolition', 'zen', 'blackhole']);
    expect(games.map((g) => levelStatus(games, save, g.id))).toEqual(['available', ...Array(7).fill('locked')]);
    expect(hasProgress(save)).toBe(false);
    expect(completedCount(games, save)).toBe(0);
    expect(firstUnfinished(games, save)?.id).toBe('siege');
  });

  it('treats unknown ids as locked', () => {
    expect(levelStatus(games, createInitialSave(), 'nope')).toBe('locked');
  });
});

describe('locking and unlocking', () => {
  it('a win completes the level and unlocks the next one', () => {
    const save = play(createInitialSave(), 'siege', win(1000));
    expect(levelStatus(games, save, 'siege')).toBe('completed');
    expect(levelStatus(games, save, 'office')).toBe('available');
    expect(levelStatus(games, save, 'chain')).toBe('locked');
    expect(firstUnfinished(games, save)?.id).toBe('office');
    expect(nextGame(games, 'siege')?.id).toBe('office');
    expect(nextGame(games, 'blackhole')).toBeUndefined();
  });

  it('a defeat unlocks nothing but counts as progress', () => {
    const save = play(createInitialSave(), 'siege', lose);
    expect(levelStatus(games, save, 'office')).toBe('locked');
    expect(hasProgress(save)).toBe(true);
    expect(firstUnfinished(games, save)?.id).toBe('siege');
  });

  it('after the last level there is nothing left to continue', () => {
    let save = createInitialSave();
    for (const g of games) save = play(save, g.id, win(500));
    expect(completedCount(games, save)).toBe(8);
    expect(firstUnfinished(games, save)).toBeUndefined();
  });
});

describe('scores and records', () => {
  it('keeps the best score and stars, and records attempts and active time', () => {
    let save = play(createInitialSave(), 'siege', win(1000, 2));
    expect(isNewRecord(save, { gameId: 'siege', mode: 'challenge', result: win(800, 3) })).toBe(false);
    save = play(save, 'siege', win(800, 3));
    expect(getLevel(save, 'siege')).toMatchObject({ bestScore: 1000, bestStars: 3, attempts: 2, activeTimeMs: 10000 });
    expect(isNewRecord(save, { gameId: 'siege', mode: 'challenge', result: win(1200, 1) })).toBe(true);
    save = play(save, 'siege', win(1200, 1));
    expect(getLevel(save, 'siege')).toMatchObject({ bestScore: 1200, bestStars: 3, attempts: 3 });
  });

  it('a defeat never lowers a record', () => {
    const save = play(play(createInitialSave(), 'siege', win(900)), 'siege', lose);
    expect(getLevel(save, 'siege')).toMatchObject({ completed: true, bestScore: 900, attempts: 2 });
  });

  it('free mode matches do not touch the challenge, not even attempts or time', () => {
    const save = applyResult(createInitialSave(), { gameId: 'siege', mode: 'free', result: win(5000, 3) });
    expect(getLevel(save, 'siege')).toEqual(getLevel(createInitialSave(), 'siege'));
  });

  it('does not mutate the previous save', () => {
    const before = createInitialSave();
    play(before, 'siege', win(100));
    expect(before.levels).toEqual({});
  });
});

describe('optional assists', () => {
  const siege = registry.get('siege')!;
  const chain = registry.get('chain')!;
  const withAssist = (game: GameDefinition) => {
    let save = createInitialSave();
    for (let i = 0; i < CONFIG.progression.defeatsBeforeAssistOffer; i++) save = play(save, game.id, lose);
    return acceptAssist(save, game.id, assistToOffer(game, save)!.id);
  };
  const playWith = (save: SaveData, game: GameDefinition, result: GameResult) =>
    applyResult(save, { gameId: game.id, mode: 'challenge', result, assisted: assistedRecords(game, save) });

  it(`are offered after ${CONFIG.progression.defeatsBeforeAssistOffer} defeats in a row, one at a time`, () => {
    let save = createInitialSave();
    for (let i = 1; i < CONFIG.progression.defeatsBeforeAssistOffer; i++) save = play(save, 'siege', lose);
    expect(assistToOffer(siege, save)).toBeUndefined();
    save = play(save, 'siege', lose);
    expect(assistToOffer(siege, save)).toEqual({ id: 'extraShot', changesConditions: true });
    save = acceptAssist(save, 'siege', 'extraShot');
    expect(getLevel(save, 'siege').assists).toEqual(['extraShot']);
    expect(assistToOffer(siege, save)).toBeUndefined();
    expect(getLevel(play(save, 'siege', win(10)), 'siege').consecutiveDefeats).toBe(0);
  });

  it('an assist that changes the conditions keeps its records apart', () => {
    let save = playWith(createInitialSave(), siege, win(500, 1));
    save = { ...save, levels: { ...save.levels, siege: { ...getLevel(save, 'siege'), assists: ['extraShot'] } } };
    expect(assistedRecords(siege, save)).toBe(true);
    const record = { gameId: 'siege', mode: 'challenge', result: win(800, 3), assisted: true } as const;
    expect(isNewRecord(save, record)).toBe(true);
    save = playWith(save, siege, win(800, 3));
    expect(getLevel(save, 'siege')).toMatchObject({
      completed: true,
      bestScore: 500,
      bestStars: 1,
      assistedBestScore: 800,
      assistedBestStars: 3,
    });
    expect(isNewRecord(save, { ...record, result: win(600, 3) })).toBe(false);
    expect(isNewRecord(save, { ...record, result: win(600, 3), assisted: false })).toBe(true);
  });

  it('an assist that does not change the conditions shares the record', () => {
    let save = withAssist(chain);
    expect(assistedRecords(chain, save)).toBe(false);
    save = playWith(save, chain, win(700, 2));
    expect(getLevel(save, 'chain')).toMatchObject({ bestScore: 700, bestStars: 2, assistedBestScore: 0 });
  });

  it('a won level stays completed with or without assist', () => {
    const save = playWith(withAssist(siege), siege, win(100, 1));
    expect(levelStatus(games, save, 'siege')).toBe('completed');
    expect(levelStatus(games, save, 'office')).toBe('available');
  });
});

describe('free mode and the final screen', () => {
  const v1Finished = normalizeSave({
    version: 1,
    levels: { siege: { completed: true }, office: { completed: true }, chain: { completed: true } },
  });

  it('whoever finished 1.0 keeps free mode for the three 1.0 games', () => {
    expect(challengeFinished(games, v1Finished)).toBe(true);
    expect(freeModeGames(games, v1Finished).map((g) => g.id)).toEqual(['siege', 'office', 'chain']);
  });

  it('a new player does not open it by completing the first three games, only with all eight', () => {
    let save = createInitialSave();
    for (const id of ['siege', 'office', 'chain']) save = play(save, id, win(100));
    expect(challengeFinished(games, save)).toBe(false);
    expect(freeModeGames(games, save)).toEqual([]);
    for (const g of games.slice(3)) save = play(save, g.id, win(100));
    expect(challengeFinished(games, save)).toBe(true);
    expect(freeModeGames(games, save).map((g) => g.id)).toEqual(games.filter(isPlayable).map((g) => g.id));
  });

  it('a reset closes the 1.0 free mode too', () => {
    expect(resetProgress(v1Finished).legacyFreeMode).toBe(false);
  });
});

describe('Pausa rápida', () => {
  const build = (id: string): PlayableGame => ({
    ...registry.get(id)!,
    status: 'playable',
    tagline: 'x',
    instructions: [],
    load: async () => ({ init: async () => ({ start() {}, pause() {}, resume() {}, restart() {}, finish() {}, destroy() {} }) }),
  });
  const withBuilt = (...ids: string[]) =>
    createRegistry(registry.list().map((g) => (ids.includes(g.id) ? build(g.id) : g))).list();
  const completed = (gs: GameDefinition[], n: number) => {
    let save = createInitialSave();
    for (const g of gs.slice(0, n)) save = play(save, g.id, win(1));
    return save;
  };

  it('without any of the priority games, picks the unlocked one with the shortest duration', () => {
    expect(quickPauseGame(games, createInitialSave())?.id).toBe('siege');
    // Siege 3 min, office 2 min, chain 4 min.
    expect(quickPauseGame(games, completed(games, 2))?.id).toBe('office');
  });

  it('prefers Limpieza extrema, Tiro zen and Presión extrema, in that order, when unlocked and playable', () => {
    const all = withBuilt('zen');
    expect(quickPauseGame(all, completed(all, 3))?.id).toBe('pressure');
    expect(quickPauseGame(all, completed(all, 4))?.id).toBe('cleaning');
    expect(quickPauseGame(all, completed(all, 8))?.id).toBe('cleaning');
    const noCleaning = createRegistry(all.filter((g) => g.id !== 'cleaning')).list();
    expect(quickPauseGame(noCleaning, completed(noCleaning, 7))?.id).toBe('zen');
    // Unlocked but still «Próximamente» (Tiro zen) does not count: Limpieza and Presión are built.
    expect(quickPauseGame(games, completed(games, 3))?.id).toBe('pressure');
    expect(quickPauseGame(games, completed(games, 8))?.id).toBe('cleaning');
    const comingSoon = createRegistry(games.filter((g) => g.id !== 'cleaning' && g.id !== 'pressure')).list();
    expect(quickPauseGame(comingSoon, completed(comingSoon, 6))?.id).toBe('office');
  });

  it('a quick match adds no attempts, defeats, records or challenge progress', () => {
    const before = play(createInitialSave(), 'siege', lose);
    for (const result of [win(9000, 3), lose]) {
      const after = applyResult(before, { gameId: 'siege', mode: 'quick', result });
      expect(after).toEqual(before);
      expect(isNewRecord(before, { gameId: 'siege', mode: 'quick', result })).toBe(false);
    }
  });
});

describe('reset', () => {
  it('returns to the initial progress and keeps the settings', () => {
    let save = play(createInitialSave(), 'siege', win(100));
    save = { ...save, settings: { ...save.settings, masterVolume: 0.2 }, achievements: { first: { unlockedAt: 1 } } };
    const reset = resetProgress(save);
    expect(reset).toEqual({ ...createInitialSave(), settings: save.settings });
  });
});
