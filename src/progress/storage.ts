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

/** `persistent: false` also means the stored data must not be overwritten. */
export type LoadResult = { data: SaveData; persistent: boolean };

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/**
 * Reads the save, migrating or repairing it. When the stored text is not
 * already a clean current save (1.0, unreadable, repaired), it is first copied
 * untouched to the backup key, once: a later load never replaces that copy. If
 * the copy cannot be made, the original is left alone (not persistent).
 */
export function loadSave(storage: KeyValueStorage | null): LoadResult {
  if (!storage) return { data: createInitialSave(), persistent: false };
  let text: string | null;
  try {
    text = storage.getItem(CONFIG.storage.key);
  } catch {
    return { data: createInitialSave(), persistent: false };
  }
  if (text === null) return { data: createInitialSave(), persistent: true };
  const data = normalizeSave(parse(text));
  try {
    if (JSON.stringify(data) !== text && storage.getItem(CONFIG.storage.backupKey) === null) {
      storage.setItem(CONFIG.storage.backupKey, text);
    }
    return { data, persistent: true };
  } catch {
    return { data, persistent: false };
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
