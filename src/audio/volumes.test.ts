import { afterEach, describe, expect, it, vi } from 'vitest';

/** Loads the module anew, as after a reload of the page. */
async function reload(storage: Partial<Storage> | null) {
  vi.resetModules();
  if (storage) vi.stubGlobal('localStorage', storage);
  else Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('blocked'); } });
  return import('./volumes');
}

function inMemory(start: Record<string, string> = {}): Partial<Storage> {
  const kept = new Map(Object.entries(start));
  return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(globalThis, 'localStorage');
});

describe('volumes', () => {
  it('start with the music behind the rest', async () => {
    const { isMuted, volumes } = await reload(inMemory());
    expect(isMuted()).toBe(false);
    expect(volumes().music).toBeLessThan(volumes().effects);
  });

  it('are the same after a reload', async () => {
    const storage = inMemory();
    const first = await reload(storage);
    first.keepVolume('music', 0.25);
    first.keepMuted(true);
    const second = await reload(storage);
    expect(second.volumes()).toEqual({ ...second.DEFAULTS, music: 0.25 });
    expect(second.isMuted()).toBe(true);
  });

  it('stay between silent and full', async () => {
    const { keepVolume, volumes } = await reload(inMemory());
    keepVolume('master', 7);
    keepVolume('music', -1);
    keepVolume('effects', Number.NaN);
    expect(volumes()).toEqual({ master: 1, music: 0, effects: 0 });
  });

  it.each(['not json', 'null', '[]', '{"master":"loud","music":9,"effects":null}'])('survive nonsense in the storage: %s', async (text) => {
    const { DEFAULTS, volumes } = await reload(inMemory({ 'eastern-front.volumes': text }));
    expect(volumes()).toEqual(DEFAULTS);
  });

  it('work without any storage', async () => {
    const { DEFAULTS, isMuted, keepMuted, keepVolume, volumes } = await reload(null);
    expect(volumes()).toEqual(DEFAULTS);
    keepVolume('master', 0.5);
    keepMuted(true);
    expect(volumes().master).toBe(0.5);
    expect(isMuted()).toBe(true);
  });

  it('still know the switch of older versions', async () => {
    expect((await reload(inMemory({ 'eastern-front.sound': 'off' }))).isMuted()).toBe(true);
  });
});
