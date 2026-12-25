import { beforeAll, expect, test } from 'vitest';
import { loadMap } from '../../data/map';
import { provinceAtSpot } from './provinceFinder';
import { buildShapes, isInside, isWater, type WorldShapes } from './regionShapes';

let shapes: WorldShapes;
beforeAll(async () => {
  await loadMap();
  shapes = buildShapes();
});

test('finds the province of every spot, as going through all of them does', () => {
  const slow = (spot: { x: number; y: number }) =>
    isWater(shapes, spot) ? null : ([...shapes.provinces].find(([, { outline }]) => isInside(outline, spot))?.[0] ?? null);
  let land = 0;
  for (let i = 0; i < 400; i++) {
    const spot = { x: ((i * 0.618034) % 1) * shapes.width, y: ((i * 0.754878) % 1) * shapes.height };
    const id = provinceAtSpot(shapes, spot);
    expect(id).toBe(slow(spot));
    if (id !== null) land++;
  }
  expect(land).toBeGreaterThan(60);
});

test('takes a spot next to a small island for the island', () => {
  const { center } = shapes.provinces.get('malta')!;
  const beside = { x: center.x + 14, y: center.y };
  expect(provinceAtSpot(shapes, beside)).toBeNull();
  expect(provinceAtSpot(shapes, beside, 30)).toBe('malta');
});

test('finds every province where its armies stand', () => {
  const lost = [...shapes.provinces].filter(([id, { center }]) => provinceAtSpot(shapes, center) !== id).map(([id]) => id);
  expect(lost).toEqual([]);
});

test('is quick enough for every step of a stroke', () => {
  const spots = [...shapes.provinces.values()].map(({ center }) => center);
  for (const spot of spots) provinceAtSpot(shapes, spot);
  const start = performance.now();
  for (const spot of spots) provinceAtSpot(shapes, spot);
  // Far more than it takes, for slow computers under load
  expect((performance.now() - start) / spots.length).toBeLessThan(0.1);
});
