import { CONFIG } from '../config';
import type { GameDefinition, GameMode, GameResult, Stars } from '../games/contract';
import { createInitialSave, initialLevel, type LevelProgress, type SaveData } from './save';

export type LevelStatus = 'locked' | 'available' | 'completed';

/** A finished match, as handed to progression (and to achievements). */
export type MatchRecord = { gameId: string; mode: GameMode; result: GameResult };

export const getLevel = (save: SaveData, id: string): LevelProgress => save.levels[id] ?? initialLevel;

/** The first game is always open; every other one opens when the previous one is completed. */
export function levelStatus(games: GameDefinition[], save: SaveData, id: string): LevelStatus {
  if (getLevel(save, id).completed) return 'completed';
  const index = games.findIndex((g) => g.id === id);
  if (index < 0) return 'locked';
  const previous = games[index - 1];
  return !previous || getLevel(save, previous.id).completed ? 'available' : 'locked';
}

export const hasProgress = (save: SaveData) =>
  Object.values(save.levels).some((l) => l.attempts > 0 || l.completed);

export const firstUnfinished = (games: GameDefinition[], save: SaveData) =>
  games.find((g) => levelStatus(games, save, g.id) === 'available');

export function nextGame(games: GameDefinition[], id: string): GameDefinition | undefined {
  const index = games.findIndex((g) => g.id === id);
  return index < 0 ? undefined : games[index + 1];
}

export const completedCount = (games: GameDefinition[], save: SaveData) =>
  games.filter((g) => getLevel(save, g.id).completed).length;

export function shouldOfferAssist(save: SaveData, id: string): boolean {
  const level = getLevel(save, id);
  return !level.assist && level.consecutiveDefeats >= CONFIG.progression.defeatsBeforeAssistOffer;
}

/**
 * Records a finished match. Free matches only feed the free mode stats; the
 * challenge (progress, records, attempts, time, totals) never sees them.
 */
export function applyResult(save: SaveData, { gameId, mode, result }: MatchRecord): SaveData {
  if (mode === 'free') {
    const free = save.freeModeStats[gameId] ?? {};
    const updatedFree = {
      plays: (free.plays ?? 0) + 1,
      activeTimeMs: (free.activeTimeMs ?? 0) + result.activeTimeMs,
      bestScore: Math.max(free.bestScore ?? 0, result.score),
    };
    return { ...save, freeModeStats: { ...save.freeModeStats, [gameId]: updatedFree } };
  }
  const level = getLevel(save, gameId);
  const updated: LevelProgress = {
    ...level,
    attempts: level.attempts + 1,
    activeTimeMs: level.activeTimeMs + result.activeTimeMs,
  };
  if (result.outcome === 'win') {
    updated.completed = true;
    updated.bestScore = Math.max(level.bestScore, result.score);
    updated.bestStars = Math.max(level.bestStars, result.stars) as Stars;
    updated.consecutiveDefeats = 0;
  } else {
    updated.consecutiveDefeats = level.consecutiveDefeats + 1;
  }
  const totals = { ...save.challengeTotals[gameId] };
  for (const [name, value] of Object.entries(result.stats)) totals[name] = (totals[name] ?? 0) + value;
  return {
    ...save,
    levels: { ...save.levels, [gameId]: updated },
    challengeTotals: { ...save.challengeTotals, [gameId]: totals },
  };
}

export const isNewRecord = (before: SaveData, { gameId, mode, result }: MatchRecord) =>
  mode === 'challenge' && result.outcome === 'win' && result.score > getLevel(before, gameId).bestScore;

export const setAssist = (save: SaveData, id: string, assist: boolean): SaveData => ({
  ...save,
  levels: { ...save.levels, [id]: { ...getLevel(save, id), assist } },
});

export const allCompleted = (games: GameDefinition[], save: SaveData) => completedCount(games, save) === games.length;

/** Sum of the best score of every level. */
export const totalScore = (save: SaveData) => Object.values(save.levels).reduce((sum, l) => sum + l.bestScore, 0);

/** Back to the initial state (achievements and free mode stats included), keeping the user's settings. */
export const resetProgress = (save: SaveData): SaveData => ({ ...createInitialSave(), settings: save.settings });
