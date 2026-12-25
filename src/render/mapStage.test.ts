import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import presets from '../../data/graphics.json';
import type { WorldScene } from './worldView';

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
const scene = { view: { width: 100, height: 100 } } as WorldScene;

/** A map that needs some steps before it can show. */
function glMap(steps = 0) {
  let lose = (): void => {};
  return {
    canvas: { style: {}, remove: () => {}, nextElementSibling: null },
    prepare: () => steps-- <= 0,
    draw: vi.fn(() => false),
    renew: () => {},
    setQuality: vi.fn(),
    whenLost: (callback: () => void) => { lose = callback; },
    lose: () => lose(),
  };
}

/** Draws whenever it is asked to, as a screen does. */
async function open(say?: (empty: boolean) => void) {
  vi.resetModules();
  // The settings are fetched for real, and no clock here waits for that.
  const [{ createMapStage }] = await Promise.all([import('./mapStage'), import('./graphics')]);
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
  async function drawnOn(hertz: number, frames: number, more: boolean, change: (graphics: typeof import('./graphics')) => void = () => {}): Promise<number[]> {
    vi.resetModules();
    let asked: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => asked.push(callback));
    const map = { ...glMap(), draw: vi.fn(() => more) };
    createGlMap.mockResolvedValue(map);
    const [{ createMapStage }, graphics] = await Promise.all([import('./mapStage'), import('./graphics')]);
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
    const stage = createMapStage(own, redraw);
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

  it('stops asking a graphics card that never comes back', async () => {
    const map = glMap();
    createGlMap.mockResolvedValueOnce(map).mockResolvedValue(null);
    await open();
    map.lose();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(createGlMap).toHaveBeenCalledTimes(4);
  });

  it('does not ask again when there never was one', async () => {
    createGlMap.mockResolvedValue(null);
    await open();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(createGlMap).toHaveBeenCalledTimes(1);
    expect(drawWorld).toHaveBeenCalled();
  });
});
