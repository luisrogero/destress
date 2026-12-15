import { CONFIG } from '../config';
import { isPlayable, type GameAssist, type GameDefinition, type GameMode, type GameResult, type PlayableGame, type Stars } from '../games/contract';
import { createInitialSave, initialLevel, type LevelProgress, type SaveData } from './save';

export type LevelStatus = 'locked' | 'available' | 'completed';

/**
 * A finished match, as handed to progression (and to achievements).
 * `assisted`: it ran with an assist that changes the conditions (see `assistedRecords`).
 */
export type MatchRecord = { gameId: string; mode: GameMode; result: GameResult; assisted?: boolean };

export const getLevel = (save: SaveData, id: string): LevelProgress => save.levels[id] ?? initialLevel;

/** The first game is always open; every other one opens when the previous one is completed. */
export function levelStatus(games: GameDefinition[], save: SaveData, id: string): LevelStatus {
  if (getLevel(save, id).completed) return 'completed';
  const index = games.findIndex((g) => g.id === id);
  if (index < 0) return 'locked';
  const previous = games[index - 1];
  return !previous || getLevel(save, previous.id).completed ? 'available' : 'locked';
}

/** A level can be played: unlocked and already built (not «Próximamente»). */
export function canStart(games: GameDefinition[], save: SaveData, id: string): boolean {
  const game = games.find((g) => g.id === id);
  return !!game && isPlayable(game) && levelStatus(games, save, id) !== 'locked';
}

export const hasProgress = (save: SaveData) =>
  Object.values(save.levels).some((l) => l.attempts > 0 || l.completed);

export const firstUnfinished = (games: GameDefinition[], save: SaveData) =>
  games.find((g) => levelStatus(games, save, g.id) === 'available' && canStart(games, save, g.id));

export function nextGame(games: GameDefinition[], id: string): GameDefinition | undefined {
  const index = games.findIndex((g) => g.id === id);
  return index < 0 ? undefined : games[index + 1];
}

export const completedCount = (games: GameDefinition[], save: SaveData) =>
  games.filter((g) => getLevel(save, g.id).completed).length;

/** The next assist of the game not accepted yet, once the level has enough defeats in a row. */
export function assistToOffer(game: GameDefinition, save: SaveData): GameAssist | undefined {
  const level = getLevel(save, game.id);
  if (level.consecutiveDefeats < CONFIG.progression.defeatsBeforeAssistOffer) return undefined;
  return game.assists.find((a) => !level.assists.includes(a.id));
}

export const acceptAssist = (save: SaveData, id: string, assistId: string): SaveData => {
  const level = getLevel(save, id);
  return { ...save, levels: { ...save.levels, [id]: { ...level, assists: [...level.assists, assistId] } } };
};

/** An accepted assist changes the conditions: this level's records go apart from the unassisted ones. */
export const assistedRecords = (game: GameDefinition, save: SaveData) =>
  game.assists.some((a) => a.changesConditions && getLevel(save, game.id).assists.includes(a.id));

/**
 * Records a finished match. Free matches only feed the free mode stats; the
 * challenge (progress, records, attempts, time, totals) never sees them.
 * Quick matches («Pausa rápida») leave the save untouched.
 */
export function applyResult(save: SaveData, { gameId, mode, result, assisted }: MatchRecord): SaveData {
  if (mode === 'quick') return save;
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
    if (assisted) {
      updated.assistedBestScore = Math.max(level.assistedBestScore, result.score);
      updated.assistedBestStars = Math.max(level.assistedBestStars, result.stars) as Stars;
    } else {
      updated.bestScore = Math.max(level.bestScore, result.score);
      updated.bestStars = Math.max(level.bestStars, result.stars) as Stars;
    }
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

export function isNewRecord(before: SaveData, { gameId, mode, result, assisted }: MatchRecord) {
  const level = getLevel(before, gameId);
  return mode === 'challenge' && result.outcome === 'win' && result.score > (assisted ? level.assistedBestScore : level.bestScore);
}

export const allCompleted = (games: GameDefinition[], save: SaveData) => completedCount(games, save) === games.length;

/** Free mode and the final screen open with every registered level completed, or for whoever finished 1.0. */
export const challengeFinished = (games: GameDefinition[], save: SaveData) =>
  allCompleted(games, save) || save.legacyFreeMode;

/** Games open in free mode: every playable one, or only the 1.0 games for whoever kept free mode from 1.0. */
export function freeModeGames(games: GameDefinition[], save: SaveData): PlayableGame[] {
  const playable = games.filter(isPlayable);
  if (allCompleted(games, save)) return playable;
  return save.legacyFreeMode ? playable.filter((g) => (CONFIG.legacyGames as readonly string[]).includes(g.id)) : [];
}

/**
 * The game «Pausa rápida» plays: the first unlocked, playable game of the
 * configured priority list; else the unlocked, playable one with the shortest
 * estimated duration.
 */
export function quickPauseGame(games: GameDefinition[], save: SaveData): PlayableGame | undefined {
  const open = games.filter((g): g is PlayableGame => canStart(games, save, g.id));
  for (const id of CONFIG.quickPause.priority) {
    const game = open.find((g) => g.id === id);
    if (game) return game;
  }
  return open.reduce<PlayableGame | undefined>((best, g) => (!best || g.durationMin < best.durationMin ? g : best), undefined);
}

/** Sum of the best score of every level. */
export const totalScore = (save: SaveData) => Object.values(save.levels).reduce((sum, l) => sum + l.bestScore, 0);

/** Back to the initial state (achievements and free mode stats included), keeping the user's settings. */
export const resetProgress = (save: SaveData): SaveData => ({ ...createInitialSave(), settings: save.settings });
