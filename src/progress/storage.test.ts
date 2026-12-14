import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONFIG } from '../config';
import { applyResult } from './progression';
import { createInitialSave } from './save';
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

  it('recovers from invalid JSON', () => {
    expect(loadSave(memoryStorage('{not json')).data).toEqual(createInitialSave());
  });

  it.each([['null'], ['42'], ['"text"'], ['[1,2]']])('recovers from a non-object (%s)', (raw) => {
    expect(loadSave(memoryStorage(raw)).data).toEqual(createInitialSave());
  });

  it('repairs corrupt fields and keeps the valid ones', () => {
    const raw = JSON.stringify({
      version: 1,
      levels: { siege: { completed: true, bestScore: -5, bestStars: 7, attempts: 'many' }, office: 'broken' },
      settings: { muted: 'yes', volume: 9, music: true, reducedMotion: 'auto' },
      achievements: { ok: { unlockedAt: 3 }, bad: true },
      freeModeStats: { siege: { shotsUsed: 4, nope: 'x' } },
    });
    const { data } = loadSave(memoryStorage(raw));
    expect(data.levels).toEqual({
      siege: { completed: true, bestScore: 0, bestStars: 0, attempts: 0, activeTimeMs: 0, consecutiveDefeats: 0, assist: false },
    });
    expect(data.settings).toEqual({ muted: false, volume: 1, music: true, reducedMotion: null, screenShake: true });
    expect(data.achievements).toEqual({ ok: { unlockedAt: 3 } });
    expect(data.freeModeStats).toEqual({ siege: { shotsUsed: 4 } });
  });

  it('migrates data from an older version, keeping progress', () => {
    const raw = JSON.stringify({ version: 0, levels: { siege: { completed: true, bestScore: 800 } } });
    const { data } = loadSave(memoryStorage(raw));
    expect(data.version).toBe(CONFIG.storage.version);
    expect(data.levels.siege).toMatchObject({ completed: true, bestScore: 800 });
    expect(data.achievements).toEqual({});
    expect(data.freeModeStats).toEqual({});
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
    save = { ...save, settings: { ...save.settings, muted: true, volume: 0.35, music: true, reducedMotion: true } };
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
