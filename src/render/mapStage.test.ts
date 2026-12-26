import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import presets from '../../data/graphics.json';
import type { WorldScene } from './worldView';

/** What the map says when the card went away while it was made. The modules are loaded anew for each test, and it has to be the same class. */
const cardGone = async () => new (await import('./gl/lost')).CardGone();

const createGlMap = vi.fn();
const drawWorld = vi.fn();
vi.mock('./gl/worldMap', () => ({ createGlMap }));
vi.mock('./worldView', () => ({ drawWorld }));
vi.mock('./flags', () => ({ whenFlagLoads: () => {} }));
vi.mock('./models/sprites', () => ({ whenBaked: () => {} }));
let still = true;
let changeMotion = (): void => {};
vi.mock('./motion', () => ({ reducedMotion: () => still, whenMotionChanges: (listener: () => void) => { changeMotion = listener; } }));

/** The canvas of a screen, as far as the map needs one. */
const canvas = {
  offsetParent: {}, width: 100, height: 100, classList: { add: () => {}, remove: () => {} }, before: () => {},
  getContext: () => ({ setTransform: () => {}, clearRect: () => {} }),
} as unknown as HTMLCanvasElement;
/** The page, as far as somebody asks whether it is in front and whether a window is open in it. */
let [inFront, dialog] = [true, false];
const page = { hasFocus: () => inFront, querySelector: () => (dialog ? {} : null) };
beforeEach(() => {
  [inFront, dialog] = [true, false];
  vi.stubGlobal('document', page);
});

const scene = { view: { width: 100, height: 100 }, when: { running: false } } as WorldScene;

/** A map that needs some steps before it can show. */
function glMap(steps = 0) {
  let lose = (): void => {};
  return {
    canvas: { style: {}, remove: () => {}, nextElementSibling: null },
    prepare: () => steps-- <= 0,
    draw: vi.fn(() => false),
    renew: () => {},
    times: (): ReadonlyMap<string, number> => new Map(),
    isLoading: () => false,
    setQuality: vi.fn(),
    whenLost: (callback: () => void) => { lose = callback; },
    lose: () => lose(),
  };
}

/** Draws whenever it is asked to, as a screen does. */
async function open(say?: (empty: boolean) => void) {
  vi.resetModules();
  // The settings are fetched for real, and no clock here waits for that.
  const [{ createMapStage }] = await Promise.all([import('./mapStage'), import('./graphics'), import('./guard')]);
  const stage = createMapStage(canvas, () => queueMicrotask(() => stage.draw(scene, 0)), say);
  stage.draw(scene, 0);
  await vi.advanceTimersByTimeAsync(10);
}

describe('frames that are left out', () => {
  beforeEach(() => {
    still = false;
    vi.stubGlobal('window', globalThis);
    createGlMap.mockReset();
  });
  afterEach(() => {
    still = true;
    vi.unstubAllGlobals();
  });

  /** A screen that shows so many pictures a second. Returns in which of its frames the map was drawn, after the first ones. */
  async function drawnOn(hertz: number, frames: number, more: boolean, change: (graphics: typeof import('./graphics')) => void = () => {}, other: { map?: object; advise?: () => void } = {}): Promise<number[]> {
    vi.resetModules();
    let asked: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => asked.push(callback));
    const map = { ...glMap(), draw: vi.fn(() => more), ...other.map };
    createGlMap.mockResolvedValue(map);
    const [{ createMapStage }, graphics] = await Promise.all([import('./mapStage'), import('./graphics'), import('./guard')]);
    change(graphics);
    // As the screens do it: at most one drawing for each frame.
    let waiting = false;
    const redraw = (): void => {
      if (waiting) return;
      waiting = true;
      requestAnimationFrame((now) => {
        waiting = false;
        if (stage.draw(scene, now)) redraw();
      });
    };
    const own = { ...canvas, before: (picture: { nextElementSibling: unknown }) => { picture.nextElementSibling = own; } } as unknown as HTMLCanvasElement;
    const stage = createMapStage(own, redraw, undefined, other.advise);
    redraw();
    const drawn: number[] = [];
    let before = 0;
    for (let i = 0; i < frames + 60; i++) {
      // A timer would take much longer than a frame here.
      await new Promise<void>((done) => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => {
          port1.close();
          done();
        };
        port2.postMessage(null);
      });
      const now = asked;
      asked = [];
      // No screen is exact.
      for (const callback of now) callback((i * 1000) / hertz + Math.sin(i * 7) * 0.4);
      if (map.draw.mock.calls.length > before && i >= 60) drawn.push(i - 60);
      before = map.draw.mock.calls.length;
    }
    return drawn;
  }
  const gaps = (drawn: readonly number[]) => [...new Set(drawn.slice(1).map((at, i) => at - drawn[i]!))];

  it('draws the sea thirty times a second at rest, always the same number of frames apart', async () => {
    expect(gaps(await drawnOn(60, 40, false))).toEqual([2]);
    expect(gaps(await drawnOn(144, 60, false))).toEqual([5]);
    expect(gaps(await drawnOn(180, 60, false))).toEqual([6]);
  });

  it('draws every frame while something changes', async () => {
    expect(gaps(await drawnOn(180, 30, true))).toEqual([1]);
  });

  it('never draws more often than the settings allow', async () => {
    const most = (fps: 30 | 60 | 120) => ({ setPart }: typeof import('./graphics')) => setPart('fps', fps);
    expect(gaps(await drawnOn(60, 40, true, most(60)))).toEqual([1]);
    expect(gaps(await drawnOn(144, 60, true, most(60)))).toEqual([3]);
    expect(gaps(await drawnOn(180, 60, true, most(60)))).toEqual([3]);
    expect(gaps(await drawnOn(180, 60, false, most(30)))).toEqual([6]);
  });

  it('draws the sea of the highest preset more often', async () => {
    expect(gaps(await drawnOn(180, 60, false, ({ setPreset }) => setPreset('ultra')))).toEqual([3]);
  });

  describe('and a graphics card that is too slow', () => {
    type Settings = typeof import('./graphics');
    /** Twenty seconds with a card that takes so long. Returns the settings after them, and how often the player was told. */
    async function after(card: number, { more = true, hertz = 60, change = () => {} }: { more?: boolean; hertz?: number; change?: (settings: Settings) => void } = {}) {
      let settings!: Settings;
      const advise = vi.fn();
      const choose = (one: Settings): void => {
        settings = one;
        one.foundCard('NVIDIA GeForce RTX 3060', 2_100_000);
        change(one);
      };
      await drawnOn(hertz, 20 * hertz, more, choose, { map: { times: () => new Map([['surface', card]]) }, advise });
      return { eased: settings.isEased(), preset: settings.inUse(), advised: advise.mock.calls.length };
    }

    it('gets less to do when the settings are automatic', async () => {
      expect(await after(20)).toEqual({ eased: true, preset: 'ultra', advised: 0 });
      expect(await after(10)).toEqual({ eased: false, preset: 'ultra', advised: 0 });
    });

    it('keeps the preset that the player picked, who hears of it once', async () => {
      expect(await after(20, { change: ({ setPreset }) => setPreset('high') })).toEqual({ eased: false, preset: 'high', advised: 1 });
      // There is nothing better to pick.
      expect(await after(20, { change: ({ setPreset }) => setPreset('low') })).toEqual({ eased: false, preset: 'low', advised: 0 });
    });

    it('goes down by whole presets when the card is far too slow', async () => {
      expect(await after(60)).toEqual({ eased: false, preset: 'medium', advised: 0 });
    });

    it('says nothing about a card that another window keeps busy, and does not talk behind an open window', async () => {
      inFront = false;
      expect(await after(20)).toEqual({ eased: false, preset: 'ultra', advised: 0 });
      [inFront, dialog] = [true, true];
      expect(await after(20, { change: ({ setPreset }) => setPreset('high') })).toEqual({ eased: false, preset: 'high', advised: 0 });
    });

    it('is left alone while the map rests, and has more time when the player wants fewer pictures', async () => {
      expect((await after(20, { more: false, hertz: 144 })).eased).toBe(false);
      // At 60 Hz "ultra" shows the sea in every frame, so the card never rests.
      expect((await after(20, { more: false })).eased).toBe(true);
      const limit = (fps: 30 | 60) => ({ setPart }: Settings) => setPart('fps', fps);
      expect((await after(20, { change: limit(30) })).eased).toBe(false);
      expect((await after(35, { change: limit(30) })).eased).toBe(true);
      // 37 pictures a second are all that this screen can show without going over the limit.
      expect((await after(20, { hertz: 75, change: limit(60) })).eased).toBe(false);
    });
  });
});

describe('the map on the graphics card', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
    createGlMap.mockReset();
    drawWorld.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('shows once all steps are done, without the plain one before it', async () => {
    const map = glMap(5);
    createGlMap.mockResolvedValue(map);
    await open();
    await vi.advanceTimersByTimeAsync(50);
    expect(map.draw).toHaveBeenCalled();
    expect(drawWorld).not.toHaveBeenCalled();
  });

  it('says that its place is empty when that takes a while, until the first picture', async () => {
    const say = vi.fn();
    let ready = false;
    const map = { ...glMap(), prepare: () => ready };
    createGlMap.mockResolvedValue(map);
    await open(say);
    await vi.advanceTimersByTimeAsync(200);
    expect(say).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(say.mock.calls).toEqual([[true]]);
    ready = true;
    await vi.advanceTimersByTimeAsync(20);
    expect(map.draw).toHaveBeenCalled();
    expect(say.mock.calls).toEqual([[true], [false]]);
    // The plain map would only add work to a computer that is slow already.
    expect(drawWorld).not.toHaveBeenCalled();
  });

  it('says the same on a screen that opens when the map is loaded already, but still at work', async () => {
    let ready = true;
    const map = { ...glMap(), prepare: () => ready };
    createGlMap.mockResolvedValue(map);
    // The title: the picture is with its canvas from now on.
    await open();
    expect(map.draw).toHaveBeenCalledTimes(1);
    ready = false;
    const say = vi.fn();
    const { createMapStage } = await import('./mapStage');
    const stage = createMapStage({ ...canvas } as HTMLCanvasElement, () => queueMicrotask(() => stage.draw(scene, 0)), say);
    stage.draw(scene, 0);
    await vi.advanceTimersByTimeAsync(290);
    expect(say).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20);
    expect(say.mock.calls).toEqual([[true]]);
    ready = true;
    await vi.advanceTimersByTimeAsync(20);
    expect(say.mock.calls).toEqual([[true], [false]]);
  });

  it('is drawn once more when things may move again, because at rest nothing asks for that', async () => {
    const map = glMap();
    createGlMap.mockResolvedValue(map);
    await open();
    map.draw.mockClear();
    changeMotion();
    await vi.advanceTimersByTimeAsync(10);
    expect(map.draw).toHaveBeenCalled();
  });

  it('says nothing when it is there quickly', async () => {
    const say = vi.fn();
    createGlMap.mockResolvedValue(glMap(3));
    await open(say);
    await vi.advanceTimersByTimeAsync(1000);
    expect(say).not.toHaveBeenCalled();
  });

  it('comes back after it was lost, and the plain one shows until then', async () => {
    const [first, second] = [glMap(), glMap()];
    createGlMap.mockResolvedValueOnce(first).mockResolvedValueOnce(null).mockResolvedValue(second);
    await open();
    first.lose();
    await vi.advanceTimersByTimeAsync(10);
    expect(drawWorld).toHaveBeenCalled();
    // The first try comes too early for the driver.
    await vi.advanceTimersByTimeAsync(1100);
    expect(createGlMap).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(5100);
    expect(second.draw).toHaveBeenCalled();
  });

  it('hears of other settings as long as it is there, and asks for less when it was lost twice', async () => {
    const [first, second, third] = [glMap(), glMap(), glMap()];
    createGlMap.mockResolvedValueOnce(first).mockResolvedValueOnce(second).mockResolvedValue(third);
    await open();
    const { graphics, setPreset } = await import('./graphics');
    setPreset('ultra');
    expect(first.setQuality).toHaveBeenLastCalledWith(graphics());
    first.draw.mockClear();
    await vi.advanceTimersByTimeAsync(10);
    expect(first.draw).toHaveBeenCalled();
    const heard = first.setQuality.mock.calls.length;
    first.lose();
    await vi.advanceTimersByTimeAsync(1100);
    expect(graphics()).toEqual(presets.ultra);
    second.lose();
    expect(graphics()).toEqual(presets.high);
    await vi.advanceTimersByTimeAsync(5100);
    expect(third.setQuality).toHaveBeenLastCalledWith(presets.high);
    expect(first.setQuality).toHaveBeenCalledTimes(heard);
  });

  it('keeps what was taken away from a slow card when that is lost, and leaves the next map alone at first', async () => {
    const slow = () => ({ ...glMap(), draw: vi.fn(() => true), times: () => new Map([['surface', 30]]) });
    const [first, second] = [slow(), slow()];
    createGlMap.mockResolvedValueOnce(first).mockResolvedValue(second);
    vi.resetModules();
    const [{ createMapStage }, { graphics, isLowered }] = await Promise.all([import('./mapStage'), import('./graphics'), import('./guard')]);
    const own = { ...canvas, before: (picture: { nextElementSibling: unknown }) => { picture.nextElementSibling = own; } } as unknown as HTMLCanvasElement;
    const stage = createMapStage(own, () => {});
    const play = async (seconds: number) => {
      for (let i = 0; i < seconds * 50; i++) {
        stage.draw(scene, performance.now());
        await vi.advanceTimersByTimeAsync(20);
      }
    };
    await play(16);
    const eased = graphics();
    expect(eased.scale).toBeLessThan(presets.medium.scale);
    first.lose();
    await play(2);
    expect(createGlMap).toHaveBeenCalledTimes(2);
    expect(second.setQuality).toHaveBeenLastCalledWith(eased);
    await play(11);
    expect(graphics()).toBe(eased);
    await play(5);
    expect(graphics()).not.toBe(eased);
    // The card was lost only once, so that alone took no preset away.
    expect(isLowered()).toBe(false);
  });

  it('is a globe only while its picture shows, and only with everything that is done to the whole of it', async () => {
    const map = glMap();
    createGlMap.mockResolvedValueOnce(map).mockResolvedValue(null);
    vi.resetModules();
    const [{ createMapStage }, { setPreset }] = await Promise.all([import('./mapStage'), import('./graphics'), import('./guard')]);
    const own = { ...canvas, before: (picture: { nextElementSibling: unknown }) => { picture.nextElementSibling = own; } } as unknown as HTMLCanvasElement;
    const stage = createMapStage(own, () => {});
    // The plain map, which the player sees at first, knows no globe. Whoever counted with one would find things in the wrong place.
    stage.draw(scene, 0);
    expect(stage.globe()).toBeUndefined();
    await vi.advanceTimersByTimeAsync(10);
    expect(stage.globe()).toBeUndefined();
    // The first picture was still laid out flat, so another one has to follow.
    expect(stage.draw(scene, 20)).toBe(true);
    expect(stage.globe()).toEqual(presets.globe);
    setPreset('low');
    expect(stage.globe()).toBeUndefined();
    setPreset('high');
    expect(stage.globe()).toEqual(presets.globe);
    map.lose();
    expect(stage.globe()).toBeUndefined();
  });

  it('stops asking a graphics card that never comes back', async () => {
    const map = glMap();
    createGlMap.mockResolvedValueOnce(map).mockResolvedValue(null);
    await open();
    map.lose();
    await vi.advanceTimersByTimeAsync(600_000);
    // The last time is late, because a browser gives no graphics card for two minutes after two crashes.
    expect(createGlMap).toHaveBeenCalledTimes(5);
  });

  it('asks again when the card went away while the very first map was made', async () => {
    const map = glMap();
    createGlMap.mockImplementationOnce(async () => { throw await cardGone(); }).mockResolvedValue(map);
    await open();
    expect(drawWorld).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(createGlMap).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(600);
    expect(createGlMap).toHaveBeenCalledTimes(2);
    expect(map.draw).toHaveBeenCalled();
  });

  it('has the map back after the two minutes in which the browser refuses a card that crashed twice', async () => {
    const map = glMap();
    const began = performance.now();
    const gone = async () => { throw await cardGone(); };
    // The second crash comes a second after the first one.
    createGlMap.mockImplementationOnce(gone).mockImplementationOnce(gone)
      .mockImplementation(async () => (performance.now() - began > 122_000 ? map : null));
    await open();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(map.draw).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(map.draw).toHaveBeenCalled();
    expect(createGlMap).toHaveBeenCalledTimes(5);
  });

  it('gives up on a card that goes away every time, and asks for less when it does so again', async () => {
    createGlMap.mockImplementation(async () => { throw await cardGone(); });
    await open();
    const { graphics } = await import('./graphics');
    expect(graphics()).toEqual(presets.medium);
    await vi.advanceTimersByTimeAsync(1100);
    expect(graphics()).toEqual(presets.low);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(createGlMap).toHaveBeenCalledTimes(5);
  });

  it('does not ask again after another error', async () => {
    createGlMap.mockRejectedValue(new Error('offline'));
    await open();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(createGlMap).toHaveBeenCalledTimes(1);
    expect(drawWorld).toHaveBeenCalled();
  });

  it('does not ask again when there never was one', async () => {
    createGlMap.mockResolvedValue(null);
    await open();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(createGlMap).toHaveBeenCalledTimes(1);
    expect(drawWorld).toHaveBeenCalled();
  });
});
