import {
  closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

/** A campaign takes about 200 kB. Far beyond that, something is wrong. */
const MOST_SAVE = 32 * 1024 * 1024;
const MOST_PREFERENCE = 64 * 1024;
const MOST_PREFERENCES = 200;

/** Windows keeps these names for devices, with any ending. */
const DEVICES = /^(con|prn|aux|nul|com\d|lpt\d)$/;

/**
 * Save names become file names, so only the plainest pass.
 * @param {unknown} name
 * @returns {name is string}
 */
export const isSaveName = (name) =>
  typeof name === 'string' && /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(name) && !DEVICES.test(name);

/**
 * @param {unknown} key
 * @returns {key is string}
 */
export const isPreferenceKey = (key) => typeof key === 'string' && /^[a-z0-9][a-z0-9.-]{0,63}$/.test(key);

/**
 * Writes the whole file or nothing: a crash or a power cut never leaves half of it.
 * @param {string} path
 * @param {string} text
 * @param {string} [backup] where the version before goes
 */
export function writeSafely(path, text, backup) {
  mkdirSync(dirname(path), { recursive: true });
  const fresh = `${path}.new`;
  const file = openSync(fresh, 'w');
  try {
    writeFileSync(file, text);
    // Without this, Windows may rename before the content has reached the disk.
    fsyncSync(file);
  } finally {
    closeSync(file);
  }
  if (backup) {
    try {
      renameSync(path, backup);
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
  }
  renameSync(fresh, path);
}

/** @param {unknown} error */
const isMissing = (error) => error instanceof Error && 'code' in error && error.code === 'ENOENT';

/**
 * The text of a file, or null when there is none.
 * @param {string} path
 */
function textOf(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

/** @param {string} text */
function isJson(text) {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Campaigns as files, one for each name, and the version before next to it.
 * @param {string} folder
 */
export function savesIn(folder) {
  /** @param {unknown} name */
  const pathsOf = (name) => {
    if (!isSaveName(name)) throw new Error('Not a name for a save');
    return { path: join(folder, `${name}.json`), backup: join(folder, `${name}.backup.json`) };
  };
  return {
    /**
     * @param {unknown} name
     * @returns {string | null}
     */
    read(name) {
      const { path, backup } = pathsOf(name);
      const text = textOf(path);
      if (text !== null && isJson(text)) return text;
      // Lost or cut off in the middle: the version before is seconds old. The game judges the rest.
      const before = textOf(backup);
      return before !== null && isJson(before) ? before : text;
    },
    /**
     * @param {unknown} name
     * @param {unknown} text
     */
    write(name, text) {
      const { path, backup } = pathsOf(name);
      if (typeof text !== 'string' || text.length > MOST_SAVE) throw new Error('Not a save');
      writeSafely(path, text, backup);
    },
    /** @param {unknown} name */
    remove(name) {
      const { path, backup } = pathsOf(name);
      // The backup first, or it would stand in for the save after a crash between the two.
      rmSync(backup, { force: true });
      rmSync(path, { force: true });
    },
  };
}

/**
 * The player's choices, such as sound and volume: short texts, all in one file.
 * @param {string} path
 */
export function preferencesIn(path) {
  /** @type {Map<string, string>} */
  const kept = new Map();
  try {
    for (const [key, value] of Object.entries(JSON.parse(textOf(path) ?? '{}'))) {
      if (isPreferenceKey(key) && typeof value === 'string') kept.set(key, value);
    }
  } catch {
    // A damaged file only costs the choices, and the next one replaces it.
  }
  const write = () => writeSafely(path, `${JSON.stringify(Object.fromEntries(kept), null, 2)}\n`);
  return {
    /**
     * @param {unknown} key
     * @returns {string | null}
     */
    read(key) {
      if (!isPreferenceKey(key)) throw new Error('Not a name for a preference');
      return kept.get(key) ?? null;
    },
    /**
     * @param {unknown} key
     * @param {unknown} value null forgets it
     */
    write(key, value) {
      if (!isPreferenceKey(key)) throw new Error('Not a name for a preference');
      if (value === null) {
        if (kept.delete(key)) write();
        return;
      }
      if (typeof value !== 'string' || value.length > MOST_PREFERENCE) throw new Error('Not a preference');
      if (kept.size >= MOST_PREFERENCES && !kept.has(key)) throw new Error('Too many preferences');
      if (kept.get(key) === value) return;
      kept.set(key, value);
      write();
    },
  };
}
