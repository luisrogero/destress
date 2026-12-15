import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONFIG } from '../config';
import { applyResult } from './progression';
import { createInitialSave, normalizeSave } from './save';
import { getBrowserStorage, loadSave, writeSave, type KeyValueStorage } from './storage';

function memoryStorage(initial?: string): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(CONFIG.storage.key, initial);
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

afterEach(() => vi.restoreAllMocks());

describe('loading saved data', () => {
  it('starts from the initial state when nothing is saved', () => {
    expect(loadSave(memoryStorage())).toEqual({ data: createInitialSave(), persistent: true });
  });

  it('recovers from invalid JSON, keeping the original text in the backup key', () => {
    const storage = memoryStorage('{not json');
    expect(loadSave(storage)).toEqual({ data: createInitialSave(), persistent: true });
    expect(storage.data.get(CONFIG.storage.backupKey)).toBe('{not json');
  });

  it.each([['null'], ['42'], ['"text"'], ['[1,2]']])('recovers from a non-object (%s)', (raw) => {
    expect(loadSave(memoryStorage(raw)).data).toEqual(createInitialSave());
  });

  it('repairs corrupt 1.0 fields and keeps the valid ones', () => {
    const raw = JSON.stringify({
      version: 1,
      levels: { siege: { completed: true, bestScore: -5, bestStars: 7, attempts: 'many', assist: 'yes' }, office: 'broken' },
      settings: { muted: 'yes', volume: 9, music: true, reducedMotion: 'auto' },
      achievements: { ok: { unlockedAt: 3 }, bad: true },
      freeModeStats: { siege: { shotsUsed: 4, nope: 'x' } },
    });
    const storage = memoryStorage(raw);
    const { data } = loadSave(storage);
    expect(data.levels).toEqual({
      siege: {
        completed: true,
        bestScore: 0,
        bestStars: 0,
        attempts: 0,
        activeTimeMs: 0,
        consecutiveDefeats: 0,
        assists: [],
        assistedBestScore: 0,
        assistedBestStars: 0,
      },
    });
    expect(data.settings).toEqual({
      masterVolume: 1,
      musicVolume: CONFIG.audio.musicOnVolume,
      effectsVolume: 1,
      ambienceVolume: 1,
      silent: false,
      graphicsQuality: 'medium',
      reducedMotion: null,
      screenShake: true,
    });
    expect(data.achievements).toEqual({ ok: { unlockedAt: 3 } });
    expect(data.freeModeStats).toEqual({ siege: { shotsUsed: 4 } });
    expect(data.legacyFreeMode).toBe(false);
    expect(storage.data.get(CONFIG.storage.backupKey)).toBe(raw);
  });

  it('repairs an unexpected type in any v2 field, keeping the rest, and backs up the original', () => {
    const valid = applyResult(createInitialSave(), {
      gameId: 'siege',
      mode: 'challenge',
      result: { outcome: 'win', score: 900, stars: 2, activeTimeMs: 4000, stats: { shotsUsed: 2 } },
    });
    for (const [field, junk] of [
      ['version', 'two'],
      ['levels', 'x'],
      ['settings', 7],
      ['achievements', []],
      ['freeModeStats', null],
      ['challengeTotals', 'x'],
      ['legacyFreeMode', 'yes'],
    ] as const) {
      const raw = JSON.stringify({ ...valid, [field]: junk });
      const storage = memoryStorage(raw);
      const { data } = loadSave(storage);
      expect(storage.data.get(CONFIG.storage.backupKey), field).toBe(raw);
      if (field !== 'levels') expect(data.levels, field).toEqual(valid.levels);
      if (field !== 'challengeTotals') expect(data.challengeTotals, field).toEqual(valid.challengeTotals);
    }
    const settings = { ...valid.settings, masterVolume: 'loud', graphicsQuality: 'ultra', silent: 1 };
    const { data } = loadSave(memoryStorage(JSON.stringify({ ...valid, settings })));
    expect(data.settings).toEqual(valid.settings);
  });

  it('keeps the progress of a level it does not know', () => {
    const raw = JSON.stringify({ ...createInitialSave(), levels: { future: { completed: true, bestScore: 5 } } });
    expect(loadSave(memoryStorage(raw)).data.levels.future).toMatchObject({ completed: true, bestScore: 5 });
  });

  it('never replaces the backup in later loads', () => {
    const storage = memoryStorage('{"version":1,"levels":{"siege":{"completed":true}}}');
    const original = storage.data.get(CONFIG.storage.key)!;
    const first = loadSave(storage);
    writeSave(storage, first.data);
    expect(loadSave(storage).data).toEqual(first.data);
    storage.setItem(CONFIG.storage.key, '{broken');
    loadSave(storage);
    storage.setItem(CONFIG.storage.key, JSON.stringify({ version: 1 }));
    loadSave(storage);
    expect(storage.data.get(CONFIG.storage.backupKey)).toBe(original);
  });

  it('a save that is already v2 does not change when loaded and needs no backup', () => {
    const storage = memoryStorage();
    const save = applyResult(createInitialSave(), {
      gameId: 'office',
      mode: 'challenge',
      result: { outcome: 'win', score: 300, stars: 1, activeTimeMs: 1000, stats: { bugsSquashed: 3 } },
    });
    writeSave(storage, save);
    const text = storage.data.get(CONFIG.storage.key);
    expect(loadSave(storage).data).toEqual(save);
    expect(storage.data.get(CONFIG.storage.key)).toBe(text);
    expect(storage.data.has(CONFIG.storage.backupKey)).toBe(false);
  });

  it('when the backup cannot be made, keeps what was read but marks it not persistent (nothing gets overwritten)', () => {
    const storage = memoryStorage('{"version":1,"levels":{"siege":{"completed":true}}}');
    storage.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    const { data, persistent } = loadSave(storage);
    expect(persistent).toBe(false);
    expect(data.levels.siege?.completed).toBe(true);
  });

  it('does not log errors while recovering', () => {
    const error = vi.spyOn(console, 'error');
    loadSave(memoryStorage('{oops'));
    loadSave(memoryStorage('{"levels":5}'));
    expect(error).not.toHaveBeenCalled();
  });
});

describe('saving', () => {
  it('round-trips progress and settings (survives a reload)', () => {
    const storage = memoryStorage();
    let save = applyResult(createInitialSave(), {
      gameId: 'siege',
      mode: 'challenge',
      result: { outcome: 'win', score: 1200, stars: 3, activeTimeMs: 4000, stats: {} },
    });
    save = {
      ...save,
      settings: { ...save.settings, silent: true, masterVolume: 0.35, musicVolume: 0.5, reducedMotion: true, graphicsQuality: 'high' },
    };
    expect(writeSave(storage, save)).toBe(true);
    expect(loadSave(storage)).toEqual({ data: save, persistent: true });
  });

  it('includes empty achievements and free mode sections from the start', () => {
    const storage = memoryStorage();
    writeSave(storage, createInitialSave());
    const stored = JSON.parse(storage.data.get(CONFIG.storage.key)!);
    expect(stored.achievements).toEqual({});
    expect(stored.freeModeStats).toEqual({});
  });

  it('reports a failed write (quota, disabled storage) instead of throwing', () => {
    const storage = memoryStorage();
    storage.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    expect(writeSave(storage, createInitialSave())).toBe(false);
  });
});

describe('storage unavailable', () => {
  it('plays on with the initial state, flagged as not persistent', () => {
    expect(loadSave(null)).toEqual({ data: createInitialSave(), persistent: false });
    expect(writeSave(null, createInitialSave())).toBe(false);
  });

  it('detects a localStorage that throws on access', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(getBrowserStorage()).toBeNull();
  });

  it('detects a localStorage that throws on write', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(getBrowserStorage()).toBeNull();
  });

  it('uses localStorage when it works', () => {
    expect(getBrowserStorage()).toBe(window.localStorage);
  });
});

describe('migrating a 1.0 save', () => {
  // A real 1.0 save: the three levels completed (office with the assist on), records, achievements, free mode, totals.
  const v1 = {
    version: 1,
    levels: {
      siege: { completed: true, bestScore: 2345, bestStars: 3, attempts: 4, activeTimeMs: 61000, consecutiveDefeats: 0, assist: false },
      office: { completed: true, bestScore: 1800, bestStars: 2, attempts: 6, activeTimeMs: 240000, consecutiveDefeats: 0, assist: true },
      chain: { completed: true, bestScore: 900, bestStars: 1, attempts: 2, activeTimeMs: 50000, consecutiveDefeats: 1, assist: false },
    },
    settings: { muted: true, volume: 0.4, music: true, reducedMotion: false, screenShake: false },
    achievements: { catapultMaster: { unlockedAt: 1700000000000 }, stressEliminated: { unlockedAt: 1700000500000 } },
    freeModeStats: { siege: { plays: 3, activeTimeMs: 9000, bestScore: 4000 } },
    challengeTotals: { office: { bugsSquashed: 12, printersDestroyed: 2 }, chain: { longestChain: 9 } },
  };

  it('keeps every value, field by field', () => {
    const storage = memoryStorage(JSON.stringify(v1));
    const { data } = loadSave(storage);
    expect(data.version).toBe(2);
    for (const [id, level] of Object.entries(v1.levels)) {
      const { assist, ...kept } = level;
      expect(data.levels[id], id).toEqual({
        ...kept,
        assists: assist ? ['extraTime'] : [],
        assistedBestScore: 0,
        assistedBestStars: 0,
      });
    }
    expect(data.settings).toEqual({
      masterVolume: 0.4,
      musicVolume: CONFIG.audio.musicOnVolume,
      effectsVolume: 1,
      ambienceVolume: 1,
      silent: true,
      graphicsQuality: 'medium',
      reducedMotion: false,
      screenShake: false,
    });
    expect(data.settings.musicVolume).toBeGreaterThan(0);
    expect(data.achievements).toEqual(v1.achievements);
    expect(data.freeModeStats).toEqual(v1.freeModeStats);
    expect(data.challengeTotals).toEqual(v1.challengeTotals);
    expect(data.legacyFreeMode).toBe(true);
    expect(storage.data.get(CONFIG.storage.backupKey)).toBe(JSON.stringify(v1));
  });

  it('music off in 1.0 is music volume 0; unfinished 1.0 does not keep free mode', () => {
    const data = normalizeSave({ ...v1, settings: { ...v1.settings, music: false }, levels: { siege: v1.levels.siege } });
    expect(data.settings.musicVolume).toBe(0);
    expect(data.legacyFreeMode).toBe(false);
  });

  it('migrating twice gives the same as migrating once', () => {
    const once = normalizeSave(v1);
    expect(normalizeSave(once)).toEqual(once);
    expect(normalizeSave(JSON.parse(JSON.stringify(once)))).toEqual(once);
  });
});
