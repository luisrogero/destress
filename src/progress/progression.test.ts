import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import type { GameResult } from '../games/contract';
import { registry } from '../games/registry';
import {
  applyResult,
  completedCount,
  firstUnfinished,
  getLevel,
  hasProgress,
  isNewRecord,
  levelStatus,
  nextGame,
  resetProgress,
  setAssist,
  shouldOfferAssist,
} from './progression';
import { createInitialSave, type SaveData } from './save';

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
  it('orders the three games and only opens the first one', () => {
    const save = createInitialSave();
    expect(games.map((g) => g.id)).toEqual(['siege', 'office', 'chain']);
    expect(games.map((g) => levelStatus(games, save, g.id))).toEqual(['available', 'locked', 'locked']);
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
    expect(nextGame(games, 'chain')).toBeUndefined();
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
    expect(completedCount(games, save)).toBe(3);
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

  it('free mode matches count attempts and time but do not touch progression', () => {
    const save = applyResult(createInitialSave(), { gameId: 'siege', mode: 'free', result: win(5000, 3) });
    expect(getLevel(save, 'siege')).toMatchObject({ completed: false, bestScore: 0, attempts: 1, activeTimeMs: 5000 });
  });

  it('does not mutate the previous save', () => {
    const before = createInitialSave();
    play(before, 'siege', win(100));
    expect(before.levels).toEqual({});
  });
});

describe('optional assist', () => {
  it(`is offered after ${CONFIG.progression.defeatsBeforeAssistOffer} defeats in a row`, () => {
    let save = createInitialSave();
    for (let i = 1; i < CONFIG.progression.defeatsBeforeAssistOffer; i++) save = play(save, 'siege', lose);
    expect(shouldOfferAssist(save, 'siege')).toBe(false);
    save = play(save, 'siege', lose);
    expect(shouldOfferAssist(save, 'siege')).toBe(true);
    expect(shouldOfferAssist(setAssist(save, 'siege', true), 'siege')).toBe(false);
    expect(getLevel(play(save, 'siege', win(10)), 'siege').consecutiveDefeats).toBe(0);
  });
});

describe('reset', () => {
  it('returns to the initial progress and keeps the settings', () => {
    let save = play(createInitialSave(), 'siege', win(100));
    save = { ...save, settings: { ...save.settings, volume: 0.2 }, achievements: { first: { unlockedAt: 1 } } };
    const reset = resetProgress(save);
    expect(reset).toEqual({ ...createInitialSave(), settings: save.settings });
  });
});
