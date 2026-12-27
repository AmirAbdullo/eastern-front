import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import data from '../../data/graphics.json';
import type { Point } from '../core/hex';
import { allowedScale, type Camera, type Rect } from './camera';
import { createViewport, type Viewport } from './viewport';

/** The map of the whole world on a screen of 2560x1440. */
const bounds: Rect = { x: 0, y: 0, width: 16_000, height: 7000, cover: true, most: 5 };
const RATES = [30, 60, 144];
const { globe } = data;
let area = bounds;

let still = false;
let clock = 0;
/** The one that was opened last. */
let canvas: HTMLCanvasElement;
/** What the viewport does when its canvas changes size. */
let resized: () => void;

beforeEach(() => {
  [still, clock, area] = [false, 1000, bounds];
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('ResizeObserver', class {
    constructor(work: () => void) {
      resized = work;
    }
    observe(): void {}
  });
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: still && query.includes('reduce'), addEventListener() {} }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function open({ steering, rested }: { steering?: () => Point; rested?: () => void } = {}): Viewport {
  canvas = Object.assign(new EventTarget(), { clientWidth: 2560, clientHeight: 1440, width: 0, height: 0 }) as HTMLCanvasElement;
  const viewport = createViewport(canvas, () => area, () => ({ x: 8000, y: 3500 }), () => {}, { steering, rested });
  viewport.step(clock);
  return viewport;
}

/** Shows frames for so many milliseconds, or until nothing moves. The camera of each frame, with its time. */
function play(viewport: Viewport, rate: number, ms = 3000): (Camera & { ms: number })[] {
  const start = clock;
  const frames = [];
  for (let i = 1; (i * 1000) / rate <= ms + 0.001; i++) {
    clock = start + (i * 1000) / rate;
    const more = viewport.step(clock);
    frames.push({ ...viewport.camera, ms: clock - start });
    if (!more) break;
  }
  return frames;
}

/** What each rate shows at the times that all of them have a frame for. */
function together(work: (viewport: Viewport) => void, steering?: () => Point): (Camera & { ms: number })[][] {
  const all = RATES.map((rate) => {
    clock = 1000;
    const viewport = open({ steering });
    work(viewport);
    return play(viewport, rate, 1500);
  });
  // 30, 60 and 144 frames a second meet every sixth of a second.
  return [1, 2, 3, 4, 5].map((i) => all.map((frames) => frames.find(({ ms }) => Math.abs(ms - (i * 1000) / 6) < 0.01) ?? frames.at(-1)!));
}

const same = (frames: readonly Camera[]): void => {
  for (const { scale, x, y } of frames) {
    expect(Math.abs(scale / frames[0]!.scale - 1)).toBeLessThan(0.001);
    expect(Math.hypot(x - frames[0]!.x, y - frames[0]!.y)).toBeLessThan(0.5);
  }
};

describe('the camera over a map', () => {
  it('zooms the same way at 30, 60 and 144 frames a second', () => {
    for (const frames of together((viewport) => viewport.zoom(3, { x: 700, y: 400 }))) same(frames);
  });

  it('flies, glides and steers the same way at 30, 60 and 144 frames a second', () => {
    for (const frames of together((viewport) => viewport.overview({ x: 3000, y: 2000 }))) same(frames);
    for (const frames of together((viewport) => viewport.center({ x: 3000, y: 2000 }))) same(frames);
    // The key goes down right after the first frame, which is at 1000.
    for (const frames of together((viewport) => viewport.wake(), () => (clock > 1000 ? { x: 1, y: -1 } : { x: 0, y: 0 }))) same(frames);
    for (const frames of together((viewport) => {
      for (let i = 0; i < 5; i++) {
        clock += 10;
        viewport.pan(20, 5);
      }
      viewport.release();
    })) same(frames);
  });

  it('keeps the point under the mouse in every frame of a zoom', () => {
    const viewport = open();
    const at = { x: 1900, y: 1000 };
    const before = viewport.toMap(at);
    viewport.zoom(2, at);
    let turned = false;
    for (let i = 0; i < 80; i++) {
      viewport.step((clock += 1000 / 60));
      const spot = viewport.toScreen(before);
      expect(Math.hypot(spot.x - at.x, spot.y - at.y)).toBeLessThan(1e-6);
      if (i === 8 && !turned) {
        turned = true;
        viewport.zoom(1.5, at);
      }
    }
    expect(viewport.camera.scale).toBeCloseTo(0.8 * 2 * 1.5, 6);
  });

  it('keeps it as well while the world bends and flattens', () => {
    area = { ...bounds, globe };
    const viewport = open();
    const at = { x: 1900, y: 600 };
    const before = viewport.toMap(at);
    let most = 0;
    for (const factor of [0.32, 4]) {
      viewport.zoom(factor, at);
      for (let i = 0; i < 80; i++) {
        viewport.step((clock += 1000 / 60));
        const spot = viewport.toScreen(before);
        expect(Math.hypot(spot.x - at.x, spot.y - at.y)).toBeLessThan(1e-6);
        most = Math.max(most, viewport.camera.bend);
      }
    }
    expect(most).toBeGreaterThan(0);
    expect(viewport.camera.bend).toBe(0);
  });

  it('keeps what the hand holds under it, also near the rim of the globe', () => {
    area = { ...bounds, globe };
    still = true;
    const viewport = open();
    viewport.zoom(0.25);
    expect(viewport.camera.bend).toBeGreaterThan(0);
    // Not far, because at the edge of the world the map cannot follow the hand.
    let at = { x: 2200, y: 900 };
    const held = viewport.toMap(at);
    for (let i = 0; i < 10; i++) {
      at = { x: at.x - 6, y: at.y };
      viewport.pan(-6, 0, at);
      const spot = viewport.toScreen(held);
      expect(Math.abs(spot.x - at.x)).toBeLessThan(1);
    }
  });

  it('goes to another place on the globe, or shows it at another spot than the middle', () => {
    area = { ...bounds, globe };
    const viewport = open();
    viewport.overview({ x: 9000, y: 3500 });
    play(viewport, 60);
    viewport.zoom(1.3);
    play(viewport, 60);
    expect(viewport.camera.bend).toBeGreaterThan(0);
    const place = { x: 9500, y: 3600 };
    viewport.center(place, { x: 1500, y: 700 });
    play(viewport, 60);
    const spot = viewport.toScreen(place);
    expect(spot.x).toBeCloseTo(1500);
    expect(spot.y).toBeCloseTo(700);
    viewport.center(place);
    play(viewport, 60);
    expect(viewport.toScreen(place).x).toBeCloseTo(1280);
  });

  it('jumps to a point at once, as close as it was, and stays there', () => {
    const viewport = open();
    viewport.center({ x: 3000, y: 2000 });
    play(viewport, 60);
    const { scale } = viewport.camera;
    viewport.center({ x: 9000, y: 3500 });
    viewport.jump({ x: 5000, y: 3000 });
    for (const _ of [0, 1]) {
      const middle = viewport.toMap({ x: 1280, y: 720 });
      expect([middle.x, middle.y].map(Math.round)).toEqual([5000, 3000]);
      expect(viewport.camera.scale).toBeCloseTo(scale);
      play(viewport, 60);
    }
  });

  it('becomes flat at once when the settings say so, and shows the same place', () => {
    area = { ...bounds, globe };
    const viewport = open();
    viewport.overview({ x: 9000, y: 3500 });
    play(viewport, 60);
    const middle = viewport.toMap({ x: 1280, y: 720 });
    area = bounds;
    viewport.step((clock += 1000 / 60));
    expect(viewport.camera).toMatchObject({ bend: 0, rim: 0 });
    // Without the haze, the world has to fill the view again.
    expect(viewport.camera.scale).toBeCloseTo(1440 / 7000);
    expect(viewport.toMap({ x: 1280, y: 720 }).x).toBeCloseTo(middle.x);
  });

  it('shows some of a zoom in the first frame after the wheel', () => {
    const viewport = open();
    viewport.zoom(1.25);
    // The time of a frame can be a little before that of the wheel.
    viewport.step(clock - 2);
    expect(viewport.camera.scale).toBeGreaterThan(0.8);
  });

  it('stops zooming at the largest scale and never passes it', () => {
    const viewport = open();
    for (let i = 0; i < 20; i++) viewport.zoom(1.25);
    const scales = play(viewport, 144).map(({ scale }) => scale);
    expect(Math.max(...scales)).toBe(5);
    expect(scales.at(-1)).toBe(5);
  });

  it('goes to another place in small steps, and only once while the way there shows it', () => {
    const viewport = open();
    viewport.show({ x: 11_000, y: 3500 }, 70);
    const middle = () => viewport.toMap({ x: 1280, y: 720 }).x;
    const first = play(viewport, 60, 100);
    expect(first.length).toBe(6);
    expect(middle()).toBeGreaterThan(8000);
    expect(middle()).toBeLessThan(11_000);
    // Somewhere that will show anyway
    viewport.show({ x: 10_500, y: 3500 }, 70);
    play(viewport, 60);
    expect(middle()).toBeCloseTo(11_000);
  });

  it('keeps its speed when it is sent on to the next place', () => {
    const viewport = open();
    viewport.center({ x: 9000, y: 3500 });
    const steps = play(viewport, 60, 200).map(({ x }) => x);
    viewport.center({ x: 10_000, y: 3500 });
    const next = play(viewport, 60, 17)[0]!.x;
    const [before, after] = [steps.at(-1)! - steps.at(-2)!, next - steps.at(-1)!];
    expect(Math.abs(after)).toBeGreaterThan(Math.abs(before) * 0.9);
  });

  it('jumps for people who want no motion', () => {
    still = true;
    const viewport = open();
    viewport.zoom(2);
    expect(viewport.camera.scale).toBe(1.6);
    viewport.center({ x: 5000, y: 3000 });
    expect(viewport.toMap({ x: 1280, y: 720 }).x).toBeCloseTo(5000);
    viewport.pan(30, 0);
    clock += 10;
    viewport.pan(30, 0);
    viewport.release();
    const { x } = viewport.camera;
    play(viewport, 60, 100);
    expect(viewport.camera.x).toBe(x);
  });

  it('steers at one speed on any way, stops soon, and zooms meanwhile', () => {
    let toward: Point = { x: 1, y: 0 };
    const viewport = open({ steering: () => toward });
    const right = play(viewport, 60, 1000);
    const speed = (frames: typeof right) => Math.hypot(frames.at(-1)!.x - frames.at(-2)!.x, frames.at(-1)!.y - frames.at(-2)!.y) * 60;
    expect(speed(right)).toBeCloseTo(0.75 * 2560, -1);
    expect(right.at(-1)!.x).toBeLessThan(right[0]!.x);
    toward = { x: -1, y: -1 };
    expect(speed(play(viewport, 60, 1000))).toBeCloseTo(0.75 * 2560, -1);
    viewport.zoom(2);
    play(viewport, 60, 1000);
    expect(viewport.camera.scale).toBeCloseTo(1.6);
    toward = { x: 0, y: 0 };
    expect(play(viewport, 60).at(-1)!.ms).toBeLessThan(500);
  });

  it('stops where it is when a button goes down on a map that was thrown', () => {
    const viewport = open();
    const press = () => canvas.dispatchEvent(new Event('pointerdown'));
    const fling = () => {
      for (let i = 0; i < 5; i++) {
        clock += 10;
        viewport.pan(60, 0);
      }
      viewport.release();
    };
    fling();
    const [thrown] = play(viewport, 60, 50).slice(-1);
    press();
    play(viewport, 60);
    expect(viewport.camera.x).toBe(thrown!.x);
    // Letting go right after is a click, and does not throw it once more.
    fling();
    press();
    const { x } = viewport.camera;
    viewport.release();
    play(viewport, 60);
    expect(viewport.camera.x).toBe(x);
    // A way to another place, and a zoom, go on.
    viewport.zoom(2);
    press();
    play(viewport, 60);
    expect(viewport.camera.scale).toBeCloseTo(1.6);
  });

  it('comes closer when the window grows, so that the world still fills it', () => {
    area = { ...bounds, globe };
    const grow = (width: number, height: number) => {
      Object.assign(canvas, { clientWidth: width, clientHeight: height });
      resized();
    };
    const least = (viewport: Viewport) => allowedScale(0, area, { width: canvas.clientWidth, height: canvas.clientHeight }) - viewport.camera.scale;
    // At rest
    const viewport = open();
    grow(900, 650);
    viewport.zoom(0.01);
    play(viewport, 60);
    expect(least(viewport)).toBeCloseTo(0, 6);
    grow(2970, 1350);
    expect(least(viewport)).toBeCloseTo(0, 6);
    expect(viewport.toMap({ x: 0, y: 0 }).x).toBeGreaterThan(-1e-6);
    // In the middle of a zoom
    grow(900, 650);
    viewport.zoom(0.01);
    play(viewport, 60, 100);
    grow(2970, 1350);
    for (const { scale } of play(viewport, 60)) expect(scale).toBeGreaterThan(allowedScale(0, area, { width: 2970, height: 1350 }) - 1e-6);
    expect(least(viewport)).toBeCloseTo(0, 6);
    // A map that is close enough stays as it is.
    viewport.zoom(4);
    play(viewport, 60);
    const { scale } = viewport.camera;
    grow(3440, 1440);
    expect(viewport.camera.scale).toBe(scale);
  });

  it('says when the camera rests again, once for each move', () => {
    const rested = vi.fn();
    const viewport = open({ rested });
    play(viewport, 60);
    expect(rested).not.toHaveBeenCalled();
    viewport.zoom(1.5);
    const frames = play(viewport, 60);
    expect(rested).toHaveBeenCalled();
    expect(frames.length).toBeLessThan(60);
    const calls = rested.mock.calls.length;
    play(viewport, 60);
    expect(rested).toHaveBeenCalledTimes(calls);
    viewport.center({ x: 3000, y: 3500 });
    play(viewport, 60, 200);
    expect(rested).toHaveBeenCalledTimes(calls);
    play(viewport, 60);
    expect(rested.mock.calls.length).toBeGreaterThan(calls);
  });
});
