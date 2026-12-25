import { desktop, type Desktop } from './desktop';

/** The part of localStorage that the game uses. Like there, every call can throw. */
export type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;

const PREFIX = 'eastern-front.';
/** What is a campaign, and so gets a file of its own in the app: "campaign", or "campaign-" and a name. */
const SAVE = /^campaign(?:-[a-z0-9-]+)?$/;

/** The app's files behind the same keys that the browser uses. */
export function filesAs({ saves, preferences }: Pick<Desktop, 'saves' | 'preferences'>): Storage {
  const nameOf = (key: string): string => (key.startsWith(PREFIX) ? key.slice(PREFIX.length) : key);
  return {
    getItem(key) {
      const name = nameOf(key);
      return SAVE.test(name) ? saves.read(name) : preferences.read(name);
    },
    setItem(key, value) {
      const name = nameOf(key);
      if (SAVE.test(name)) saves.write(name, value);
      else preferences.write(name, value);
    },
    removeItem(key) {
      const name = nameOf(key);
      if (SAVE.test(name)) saves.remove(name);
      else preferences.write(name, null);
    },
  };
}

/**
 * Where the game keeps things between visits: files in the app, localStorage in the browser.
 * Use this instead of localStorage, and catch what it throws: storage can be blocked or full.
 */
export const storage: Storage = desktop ? filesAs(desktop) : {
  // Asked for each time, because in a browser that blocks storage even naming it throws.
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
  removeItem: (key) => localStorage.removeItem(key),
};
