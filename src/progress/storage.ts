import { CONFIG } from '../config';
import { createInitialSave, normalizeSave, type SaveData } from './save';

export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** localStorage if it can actually be used (it throws in some private modes). */
export function getBrowserStorage(): KeyValueStorage | null {
  try {
    const storage = window.localStorage;
    const probe = `${CONFIG.storage.key}:probe`;
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return storage;
  } catch {
    return null;
  }
}

export type LoadResult = { data: SaveData; persistent: boolean };

export function loadSave(storage: KeyValueStorage | null): LoadResult {
  if (!storage) return { data: createInitialSave(), persistent: false };
  try {
    const text = storage.getItem(CONFIG.storage.key);
    return { data: text === null ? createInitialSave() : normalizeSave(JSON.parse(text)), persistent: true };
  } catch {
    return { data: createInitialSave(), persistent: true };
  }
}

/** Returns false when the data could not be stored (quota, disabled storage…). */
export function writeSave(storage: KeyValueStorage | null, data: SaveData): boolean {
  if (!storage) return false;
  try {
    storage.setItem(CONFIG.storage.key, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}
