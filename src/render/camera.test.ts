import { describe, expect, it } from 'vitest';
import { HEX_WIDTH, mapBounds, openingCamera, pan, toMap, toScreen, zoomAt } from './camera';

const bounds = mapBounds({ cols: 20, rows: 15 });
const laptop = { width: 1100, height: 760 };
const phone = { width: 390, height: 520 };
const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };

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

  it('keeps hexes big enough to tap on a phone', () => {
    expect(openingCamera(bounds, phone, center).scale * HEX_WIDTH).toBeGreaterThanOrEqual(44);
  });

  it('keeps the point under the pointer in place while zooming', () => {
    const camera = zoomAt(openingCamera(bounds, phone, center), 1.3, { x: 195, y: 260 }, bounds, phone);
    const at = { x: 150, y: 300 };
    const before = toMap(camera, at);
    const after = toMap(zoomAt(camera, 1.2, at, bounds, phone), at);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('cannot be dragged off the map', () => {
    const camera = pan(openingCamera(bounds, phone, center), 99999, -99999, bounds, phone);
    expect(toScreen(camera, bounds).x).toBeLessThanOrEqual(phone.width / 2);
    expect(toScreen(camera, { x: 0, y: bounds.y + bounds.height }).y).toBeGreaterThanOrEqual(phone.height / 2);
  });
});
