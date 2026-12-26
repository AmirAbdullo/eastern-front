import { describe, expect, it } from 'vitest';
import data from '../../data/graphics.json';
import {
  allowedScale, beside, centerOn, flatten, holdAt, mapBounds, openingCamera, pan, relax, runOn, toMap, toScreen, zoomAt, type Rect, type Spring,
} from './camera';

const bounds = mapBounds({ cols: 20, rows: 15 });
const laptop = { width: 1100, height: 760 };
/** Too small for the whole battle at a scale that can be read. */
const narrow = { width: 700, height: 420 };
const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
const world: Rect = { x: 0, y: 0, width: 16_000, height: 7000, cover: true, most: 5 };
const screen = { width: 2560, height: 1440 };

describe('camera', () => {
  it('shows the whole map on a laptop', () => {
    const camera = openingCamera(bounds, laptop, { x: 0, y: 0 });
    const topLeft = toScreen(camera, bounds);
    const bottomRight = toScreen(camera, { x: bounds.x + bounds.width, y: bounds.y + bounds.height });
    expect(topLeft.x).toBeGreaterThanOrEqual(0);
    expect(topLeft.y).toBeGreaterThanOrEqual(0);
    expect(bottomRight.x).toBeLessThanOrEqual(laptop.width);
    expect(bottomRight.y).toBeLessThanOrEqual(laptop.height);
  });

  it('opens where counters and names can be read, and still lets the player see everything', () => {
    expect(openingCamera(bounds, narrow, center).scale).toBe(0.8);
    expect(openingCamera(world, screen, center).scale).toBe(0.8);
    expect(allowedScale(0, world, screen)).toBeCloseTo(1440 / 7000);
  });

  it('gets closer to a campaign than to a battle', () => {
    expect(allowedScale(99, world, screen)).toBe(5);
    expect(allowedScale(99, bounds, laptop)).toBe(2.5);
  });

  it('keeps the point under the pointer in place while zooming', () => {
    const camera = zoomAt(openingCamera(bounds, narrow, center), 1.3, { x: 350, y: 210 }, bounds, narrow);
    const at = { x: 150, y: 300 };
    const before = toMap(camera, at);
    const after = toMap(zoomAt(camera, 1.2, at, bounds, narrow), at);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('finds the way back from the screen to the map', () => {
    for (const scale of [0.1, 0.46, 0.8, 2.2, 5]) {
      const camera = centerOn({ x: 9000, y: 3300 }, scale, world, screen);
      for (const point of [{ x: 0, y: 0 }, { x: 15_999, y: 6999 }, { x: 9123.4, y: 3210.9 }]) {
        const back = toMap(camera, toScreen(camera, point));
        expect(Math.hypot(back.x - point.x, back.y - point.y)).toBeLessThan(1e-6);
      }
    }
  });

  it('cannot be dragged off the map', () => {
    const camera = pan(openingCamera(bounds, narrow, center), 99999, -99999, bounds, narrow);
    expect(toScreen(camera, bounds).x).toBeLessThanOrEqual(narrow.width / 2);
    expect(toScreen(camera, { x: 0, y: bounds.y + bounds.height }).y).toBeGreaterThanOrEqual(narrow.height / 2);
  });
});

describe('the world from far away', () => {
  const { globe } = data;
  const whole: Rect = { x: 0, y: 0, width: 16_200, height: 7383, cover: true, most: 5, globe };
  const middle = { x: 8100, y: 3690 };
  const views = [screen, { width: 1920, height: 1080 }, { width: 1280, height: 720 }, { width: 3440, height: 1440 }, { width: 3840, height: 2160 }, { width: 900, height: 1000 }];
  /** Every scale that a map has, in steps of a thousandth. */
  const scales = function* (view: { width: number; height: number }): Generator<number> {
    for (let scale = allowedScale(0, whole, view); scale < 5; scale *= 1.001) yield scale;
  };

  it('is bent as much as it can be when it is farthest away, and flat close up', () => {
    const least = allowedScale(0, whole, screen);
    expect(least).toBeCloseTo((globe.height * 1440) / 7383);
    const { bend, rim } = centerOn(middle, least, whole, screen);
    expect(1 / bend).toBeCloseTo((globe.radius * Math.hypot(2560, 1440)) / 2);
    expect(rim).toBe(1);
    for (const scale of [least * globe.flat, 0.46, 0.8, 5]) expect(centerOn(middle, scale, whole, screen)).toMatchObject({ bend: 0, rim: 0 });
  });

  it('finds the way back from the screen to the map at any bend, and also from behind the horizon', () => {
    for (const view of views) for (const scale of [1, 1.05, 1.2, 1.45, 1.7, 1.89, 1.8999999, 1.9, 3].map((times) => times * allowedScale(0, whole, view))) {
      const camera = centerOn({ x: 7000, y: 3300 }, scale, whole, view);
      for (const point of [middle, { x: 0, y: 0 }, { x: 16_200, y: 7383 }, { x: 16_200, y: 0 }, { x: 7000.001, y: 3300 }, { x: 9123.4, y: 3210.9 }, toMap(camera, { x: view.width / 2, y: view.height / 2 })]) {
        const back = toMap(camera, toScreen(camera, point));
        expect(Math.hypot(back.x - point.x, back.y - point.y)).toBeLessThan(1e-6);
      }
      for (const at of [{ x: 0, y: 0 }, { x: view.width, y: 0 }, { x: view.width, y: view.height }, { x: 400, y: 300 }]) {
        const back = toScreen(camera, toMap(camera, at));
        expect(Math.hypot(back.x - at.x, back.y - at.y)).toBeLessThan(1e-6);
      }
    }
  });

  it('flattens without a jump on the whole way down', () => {
    for (const view of views) {
      let before: { scale: number; bend: number; slope: number; spots: { x: number; y: number }[] } | null = null;
      for (const scale of scales(view)) {
        const camera = centerOn(middle, scale, whole, view);
        // How far each corner of a frame around the middle is from where it would be on a flat map
        const spots = [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.5 }, { x: 1, y: 1 }].map(({ x, y }) => {
          const at = { x: x * view.width, y: y * view.height };
          const open = flatten(camera, at);
          return { x: open.x - at.x, y: open.y - at.y };
        });
        const slope: number = before ? (camera.bend - before.bend) / (scale - before.scale) : 0;
        if (before) {
          expect(camera.bend).toBeLessThanOrEqual(before.bend);
          // A thousandth of the zoom moves the rim by about a pixel. This is what the bend adds, and it is less than that.
          spots.forEach((spot, i) => expect(Math.hypot(spot.x - before!.spots[i]!.x, spot.y - before!.spots[i]!.y)).toBeLessThan(Math.hypot(view.width, view.height) / 4000));
          // It neither begins nor ends with a kick.
          if (before.slope !== 0) expect(Math.abs(slope - before.slope) * allowedScale(0, whole, view) * Math.hypot(view.width, view.height)).toBeLessThan(0.05);
        }
        before = { scale, bend: camera.bend, slope, spots };
      }
      expect(before!.bend).toBe(0);
    }
  });

  it('keeps the point under the mouse while it zooms out of the bend and into it', () => {
    for (const view of views) {
      const at = { x: view.width * 0.7, y: view.height * 0.4 };
      const least = allowedScale(0, whole, view);
      // Close to the edge of the world the map cannot follow, so this one is in the middle of it.
      const point = { x: 8600, y: 3500 };
      let camera = holdAt(point, at, least * 2.4, whole, view);
      for (const factor of [...Array<number>(40).fill(0.985), ...Array<number>(40).fill(1 / 0.985)]) {
        camera = zoomAt(camera, factor, at, whole, view);
        const spot = toScreen(camera, point);
        expect(Math.hypot(spot.x - at.x, spot.y - at.y)).toBeLessThan(1e-6);
      }
      expect(camera.scale / least).toBeCloseTo(2.4);
    }
  });

  it('never shows where the world ends to the left and right, and in the middle not where it ends above and below once it is high enough', () => {
    for (const view of views) for (const scale of scales(view)) {
      if (scale > 1) break;
      for (const far of [-1e6, 1e6]) {
        const camera = pan(centerOn(middle, scale, whole, view), far, far, whole, view);
        // Not even in the corners, where a bent map shows the most.
        for (const y of [0, view.height / 2, view.height]) {
          expect(toMap(camera, { x: 0, y }).x).toBeGreaterThan(-1e-6);
          expect(toMap(camera, { x: view.width, y }).x).toBeLessThan(16_200 + 1e-6);
        }
        const [top, bottom] = [toMap(camera, { x: view.width / 2, y: 0 }).y, toMap(camera, { x: view.width / 2, y: view.height }).y];
        // Either both ends show, or none.
        expect(top > -1e-6 && bottom < 7383 + 1e-6 || Math.abs(top + bottom - 7383) < 1e-6).toBe(true);
      }
    }
  });

  it('can keep its haze without the bend', () => {
    const plain: Rect = { ...whole, globe: { ...globe, bend: 0 } };
    const camera = centerOn(middle, 0, plain, screen);
    expect(centerOn(middle, allowedScale(0, plain, screen), plain, screen)).toMatchObject({ bend: 0, rim: 1 });
    expect(camera.bend).toBe(0);
  });

  it('leaves what keeps its size on the screen as it is', () => {
    const camera = centerOn(middle, allowedScale(0, whole, screen), whole, screen);
    const thing = { x: 2000, y: 1200 };
    const at = toScreen(camera, thing);
    const point = beside(camera, toMap(camera, { x: at.x + 12, y: at.y - 5 }), thing);
    expect((point.x - thing.x) * camera.scale).toBeCloseTo(12, 6);
    expect((point.y - thing.y) * camera.scale).toBeCloseTo(-5, 6);
  });
});

describe('springs', () => {
  it('take the same way in one step as in many', () => {
    const from: Spring = { left: 1.2, speed: -3 };
    let spring = from;
    for (let i = 0; i < 1000; i++) spring = relax(spring, 18, 0.0002);
    const once = relax(from, 18, 0.2);
    expect(spring.left).toBeCloseTo(once.left, 10);
    expect(spring.speed).toBeCloseTo(once.speed, 10);
  });

  it('come to rest without swinging past', () => {
    let spring: Spring = { left: 1, speed: 0 };
    for (let i = 0; i < 100; i++) {
      const next = relax(spring, 18, 0.01);
      expect(next.left).toBeGreaterThanOrEqual(0);
      expect(next.left).toBeLessThan(spring.left);
      spring = next;
    }
    expect(relax({ left: 1, speed: 0 }, 18, 6.6 / 18).left).toBeCloseTo(0.01, 2);
  });

  it('let a speed fade the same way in one step as in many', () => {
    let [speed, way] = [900, 0];
    for (let i = 0; i < 300; i++) {
      const next = runOn(speed, 0, 0.22, 0.001);
      [speed, way] = [next.speed, way + next.way];
    }
    const once = runOn(900, 0, 0.22, 0.3);
    expect(speed).toBeCloseTo(once.speed, 8);
    expect(way).toBeCloseTo(once.way, 8);
  });
});
