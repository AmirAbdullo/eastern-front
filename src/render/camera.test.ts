import { describe, expect, it } from 'vitest';
import {
  allowedScale, centerOn, mapBounds, openingCamera, pan, relax, runOn, toMap, toScreen, zoomAt, type Rect, type Spring,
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
