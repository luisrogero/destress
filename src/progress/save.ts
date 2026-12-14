import { CONFIG } from '../config';
import type { Stars } from '../games/contract';

export type LevelProgress = {
  completed: boolean;
  bestScore: number;
  bestStars: Stars;
  /** Matches played in this level (wins and defeats, any mode). */
  attempts: number;
  /** Total played time in this level, excluding pauses. */
  activeTimeMs: number;
  consecutiveDefeats: number;
  assist: boolean;
};

export type Settings = {
  muted: boolean;
  volume: number;
  music: boolean;
  /** null follows the operating system preference. */
  reducedMotion: boolean | null;
  screenShake: boolean;
};

export type AchievementState = { unlockedAt: number };

export type SaveData = {
  version: number;
  levels: Record<string, LevelProgress>;
  settings: Settings;
  /** Filled by the achievements feature. */
  achievements: Record<string, AchievementState>;
  /** Per game in free mode: plays, activeTimeMs and bestScore. */
  freeModeStats: Record<string, Record<string, number>>;
  /** Named stats per game summed over every challenge match (cumulative achievements). */
  challengeTotals: Record<string, Record<string, number>>;
};

export const initialLevel: LevelProgress = {
  completed: false,
  bestScore: 0,
  bestStars: 0,
  attempts: 0,
  activeTimeMs: 0,
  consecutiveDefeats: 0,
  assist: false,
};

export const initialSettings: Settings = {
  muted: false,
  volume: CONFIG.audio.defaultVolume,
  music: false,
  reducedMotion: null,
  screenShake: true,
};

export function createInitialSave(): SaveData {
  return {
    version: CONFIG.storage.version,
    levels: {},
    settings: { ...initialSettings },
    achievements: {},
    freeModeStats: {},
    challengeTotals: {},
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const count = (v: unknown, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback;
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const stars = (v: unknown): Stars => (v === 1 || v === 2 || v === 3 ? v : 0);

function normalizeLevel(r: Record<string, unknown>): LevelProgress {
  return {
    completed: bool(r.completed, false),
    bestScore: count(r.bestScore, 0),
    bestStars: stars(r.bestStars),
    attempts: Math.floor(count(r.attempts, 0)),
    activeTimeMs: count(r.activeTimeMs, 0),
    consecutiveDefeats: Math.floor(count(r.consecutiveDefeats, 0)),
    assist: bool(r.assist, false),
  };
}

function normalizeSettings(raw: unknown): Settings {
  const r = isRecord(raw) ? raw : {};
  return {
    muted: bool(r.muted, initialSettings.muted),
    volume: Math.min(1, count(r.volume, initialSettings.volume)),
    music: bool(r.music, initialSettings.music),
    reducedMotion: typeof r.reducedMotion === 'boolean' ? r.reducedMotion : null,
    screenShake: bool(r.screenShake, initialSettings.screenShake),
  };
}

function normalizeMap<T>(raw: unknown, item: (v: unknown) => T | null): Record<string, T> {
  const out: Record<string, T> = {};
  if (!isRecord(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    const v = item(value);
    if (v !== null) out[key] = v;
  }
  return out;
}

const numberMap = (v: unknown) =>
  isRecord(v) ? normalizeMap(v, (n) => (typeof n === 'number' && Number.isFinite(n) ? n : null)) : null;

/**
 * Turns anything read from storage (missing, corrupt, from an older version)
 * into a valid save, keeping every field that is still valid. Older versions
 * share the same field names, so normalising is also the migration.
 */
export function normalizeSave(raw: unknown): SaveData {
  if (!isRecord(raw)) return createInitialSave();
  return {
    version: CONFIG.storage.version,
    levels: normalizeMap(raw.levels, (v) => (isRecord(v) ? normalizeLevel(v) : null)),
    settings: normalizeSettings(raw.settings),
    achievements: normalizeMap(raw.achievements, (v) =>
      isRecord(v) && typeof v.unlockedAt === 'number' ? { unlockedAt: v.unlockedAt } : null,
    ),
    freeModeStats: normalizeMap(raw.freeModeStats, numberMap),
    challengeTotals: normalizeMap(raw.challengeTotals, numberMap),
  };
}
