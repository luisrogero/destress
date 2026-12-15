import { CONFIG } from '../config';
import type { GraphicsQuality, Stars } from '../games/contract';

export type LevelProgress = {
  completed: boolean;
  bestScore: number;
  bestStars: Stars;
  /** Matches played in this level (wins and defeats, any mode). */
  attempts: number;
  /** Total played time in this level, excluding pauses. */
  activeTimeMs: number;
  consecutiveDefeats: number;
  /** Ids of the assists accepted in this level. */
  assists: string[];
  /** Records of the wins with an assist that changes the match conditions, kept apart from the ones above. */
  assistedBestScore: number;
  assistedBestStars: Stars;
};

export type Settings = {
  /** Volumes, 0–1. */
  masterVolume: number;
  musicVolume: number;
  effectsVolume: number;
  ambienceVolume: number;
  silent: boolean;
  graphicsQuality: GraphicsQuality;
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
  /** Migrated from a 1.0 save with its three levels completed: free mode stays open for the 1.0 games. */
  legacyFreeMode: boolean;
};

export const initialLevel: LevelProgress = {
  completed: false,
  bestScore: 0,
  bestStars: 0,
  attempts: 0,
  activeTimeMs: 0,
  consecutiveDefeats: 0,
  assists: [],
  assistedBestScore: 0,
  assistedBestStars: 0,
};

export const initialSettings: Settings = {
  masterVolume: CONFIG.audio.defaultVolume,
  musicVolume: 0,
  effectsVolume: 1,
  ambienceVolume: 1,
  silent: false,
  graphicsQuality: CONFIG.graphics.defaultQuality,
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
    legacyFreeMode: false,
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const count = (v: unknown, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback;
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const stars = (v: unknown): Stars => (v === 1 || v === 2 || v === 3 ? v : 0);

const volume = (v: unknown, fallback: number) => Math.min(1, count(v, fallback));
const quality = (v: unknown): GraphicsQuality =>
  v === 'low' || v === 'medium' || v === 'high' ? v : initialSettings.graphicsQuality;

function normalizeLevel(r: Record<string, unknown>): LevelProgress {
  return {
    completed: bool(r.completed, false),
    bestScore: count(r.bestScore, 0),
    bestStars: stars(r.bestStars),
    attempts: Math.floor(count(r.attempts, 0)),
    activeTimeMs: count(r.activeTimeMs, 0),
    consecutiveDefeats: Math.floor(count(r.consecutiveDefeats, 0)),
    assists: Array.isArray(r.assists) ? r.assists.filter((a): a is string => typeof a === 'string') : [],
    assistedBestScore: count(r.assistedBestScore, 0),
    assistedBestStars: stars(r.assistedBestStars),
  };
}

function normalizeSettings(raw: unknown): Settings {
  const r = isRecord(raw) ? raw : {};
  return {
    masterVolume: volume(r.masterVolume, initialSettings.masterVolume),
    musicVolume: volume(r.musicVolume, initialSettings.musicVolume),
    effectsVolume: volume(r.effectsVolume, initialSettings.effectsVolume),
    ambienceVolume: volume(r.ambienceVolume, initialSettings.ambienceVolume),
    silent: bool(r.silent, initialSettings.silent),
    graphicsQuality: quality(r.graphicsQuality),
    reducedMotion: typeof r.reducedMotion === 'boolean' ? r.reducedMotion : null,
    screenShake: bool(r.screenShake, initialSettings.screenShake),
  };
}

function normalizeMap<T>(raw: unknown, item: (key: string, v: unknown) => T | null): Record<string, T> {
  const out: Record<string, T> = {};
  if (!isRecord(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    const v = item(key, value);
    if (v !== null) out[key] = v;
  }
  return out;
}

const numberMap = (_: string, v: unknown) =>
  isRecord(v) ? normalizeMap(v, (_, n) => (typeof n === 'number' && Number.isFinite(n) ? n : null)) : null;

/** The only assist each 1.0 game had (a boolean then). */
const V1_ASSISTS: Record<string, string> = { siege: 'extraShot', office: 'extraTime', chain: 'highlight' };

/** Renames the 1.0 fields to their v2 names; normalising does the rest. */
function fromV1(raw: Record<string, unknown>): Record<string, unknown> {
  const settings = isRecord(raw.settings) ? raw.settings : {};
  return {
    ...raw,
    settings: {
      ...settings,
      masterVolume: settings.volume,
      silent: settings.muted,
      musicVolume: settings.music === true ? CONFIG.audio.musicOnVolume : 0,
    },
    levels: normalizeMap(raw.levels, (id, v) =>
      isRecord(v) ? { ...v, assists: v.assist === true && V1_ASSISTS[id] ? [V1_ASSISTS[id]] : [] } : null,
    ),
  };
}

/**
 * Turns anything read from storage (missing, corrupt, 1.0 or v2) into a valid
 * v2 save, keeping every field that is still valid. Anything without version 2
 * or later is read as 1.0. Idempotent: a normalised save comes back equal.
 */
export function normalizeSave(input: unknown): SaveData {
  if (!isRecord(input)) return createInitialSave();
  const v1 = !(typeof input.version === 'number' && input.version >= 2);
  const raw = v1 ? fromV1(input) : input;
  const levels = normalizeMap(raw.levels, (_, v) => (isRecord(v) ? normalizeLevel(v) : null));
  return {
    version: CONFIG.storage.version,
    levels,
    settings: normalizeSettings(raw.settings),
    achievements: normalizeMap(raw.achievements, (_, v) =>
      isRecord(v) && typeof v.unlockedAt === 'number' ? { unlockedAt: v.unlockedAt } : null,
    ),
    freeModeStats: normalizeMap(raw.freeModeStats, numberMap),
    challengeTotals: normalizeMap(raw.challengeTotals, numberMap),
    legacyFreeMode: v1 ? CONFIG.legacyGames.every((id) => levels[id]?.completed) : bool(raw.legacyFreeMode, false),
  };
}
