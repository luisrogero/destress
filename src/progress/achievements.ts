import { CONFIG } from '../config';
import type { GameDefinition } from '../games/contract';
import { allCompleted, getLevel, type MatchRecord } from './progression';
import type { SaveData } from './save';

const A = CONFIG.achievements;

type Check = (save: SaveData, record: MatchRecord, games: GameDefinition[]) => boolean;

const stat = (record: MatchRecord, gameId: string, name: string) =>
  record.gameId === gameId ? (record.result.stats[name] ?? 0) : 0;
const total = (save: SaveData, gameId: string, name: string) => save.challengeTotals[gameId]?.[name] ?? 0;

/**
 * The nine achievements, in display order. Each check runs on the save after
 * the match was applied, so cumulative ones read the challenge totals.
 */
const CHECKS = {
  catapultMaster: (save) => getLevel(save, 'siege').bestStars === 3,
  castleDestroyer: (_, r) => stat(r, 'siege', 'destructionPercent') >= A.castleDestroyerPercent,
  chaosArchitect: (_, r) => stat(r, 'siege', 'bestShotPercent') >= A.chaosArchitectShotPercent,
  bugSpecialist: (save) => total(save, 'office', 'bugsSquashed') >= A.bugSpecialistTotal,
  printerDestroyer: (save) => total(save, 'office', 'printersDestroyed') >= A.printerDestroyerTotal,
  comboMaster: (_, r) => stat(r, 'office', 'maxCombo') >= A.comboMasterCombo,
  chainGenius: (_, r) => stat(r, 'chain', 'longestChain') >= A.chainGeniusChain,
  stressEliminated: (save, _, games) => allCompleted(games, save),
  champion: (save, _, games) => games.every((g) => getLevel(save, g.id).bestStars === 3),
} satisfies Record<string, Check>;

export type AchievementId = keyof typeof CHECKS;

export const ACHIEVEMENT_IDS = Object.keys(CHECKS) as AchievementId[];

/** Unlocks every achievement the match just earned. Free matches never unlock anything. */
export function unlockAchievements(
  save: SaveData,
  record: MatchRecord,
  games: GameDefinition[],
  now = Date.now(),
): { save: SaveData; unlocked: AchievementId[] } {
  if (record.mode !== 'challenge') return { save, unlocked: [] };
  const unlocked = ACHIEVEMENT_IDS.filter((id) => !save.achievements[id] && CHECKS[id](save, record, games));
  if (unlocked.length === 0) return { save, unlocked };
  const achievements = { ...save.achievements };
  for (const id of unlocked) achievements[id] = { unlockedAt: now };
  return { save: { ...save, achievements }, unlocked };
}
