import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import english from '../data/textEnglish.json';

/** The browser's storage, or the app's files, as far as the game sees them. */
function fakeDesktop() {
  const saves = new Map<string, string>();
  const preferences = new Map<string, string>();
  return {
    kept: { saves, preferences },
    saves: {
      read: (name: string) => saves.get(name) ?? null,
      write: (name: string, text: string) => void saves.set(name, text),
      remove: (name: string) => void saves.delete(name),
    },
    preferences: {
      read: (key: string) => preferences.get(key) ?? null,
      write: (key: string, value: string | null) => void (value === null ? preferences.delete(key) : preferences.set(key, value)),
    },
  };
}

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

describe('storage in the browser', () => {
  it('is localStorage, with the same keys', async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    });
    const { storage } = await import('./storage');
    storage.setItem('eastern-front.campaign', '{}');
    expect(kept).toEqual(new Map([['eastern-front.campaign', '{}']]));
    expect(storage.getItem('eastern-front.campaign')).toBe('{}');
    storage.removeItem('eastern-front.campaign');
    expect(storage.getItem('eastern-front.campaign')).toBeNull();
  });

  it('throws only when it is used, in a browser that blocks it', async () => {
    vi.stubGlobal('localStorage', undefined);
    const { storage } = await import('./storage');
    expect(() => storage.getItem('eastern-front.sound')).toThrow();
  });
});

describe('storage in the desktop app', () => {
  it('puts campaigns into files of their own and the rest into the preferences', async () => {
    const app = fakeDesktop();
    vi.stubGlobal('desktop', app);
    const { storage } = await import('./storage');
    storage.setItem('eastern-front.campaign', '{"turn":1}');
    storage.setItem('eastern-front.campaign-tutorial', '{"turn":2}');
    storage.setItem('eastern-front.sound', 'off');
    expect([...app.kept.saves.keys()]).toEqual(['campaign', 'campaign-tutorial']);
    expect(app.kept.preferences).toEqual(new Map([['sound', 'off']]));
    expect(storage.getItem('eastern-front.campaign')).toBe('{"turn":1}');
    expect(storage.getItem('eastern-front.sound')).toBe('off');
    expect(storage.getItem('eastern-front.hints')).toBeNull();
    storage.removeItem('eastern-front.campaign');
    storage.removeItem('eastern-front.sound');
    expect([...app.kept.saves.keys()]).toEqual(['campaign-tutorial']);
    expect(app.kept.preferences.size).toBe(0);
  });

  it('lets errors through, so the game can say that it does not save', async () => {
    const app = fakeDesktop();
    vi.stubGlobal('desktop', { ...app, saves: { ...app.saves, write: () => { throw new Error('disk full'); } } });
    const { storage } = await import('./storage');
    expect(() => storage.setItem('eastern-front.campaign', '{}')).toThrow('disk full');
  });
});

describe('texts for the desktop app', () => {
  const key = 'help.saving';

  it('takes the place of those that speak of the browser', async () => {
    expect((await import('./text')).t(key)).toBe(english[key]);
    vi.resetModules();
    vi.stubGlobal('desktop', fakeDesktop());
    expect((await import('./text')).t(key)).toBe(english[`${key}.desktop`]);
  });

  it('always has a text for the browser too', () => {
    for (const own of Object.keys(english)) {
      if (own.endsWith('.desktop')) expect(english).toHaveProperty([own.slice(0, -'.desktop'.length)]);
    }
  });
});
