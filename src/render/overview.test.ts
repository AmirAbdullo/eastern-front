import { expect, it } from 'vitest';
import { loadMap } from '../../data/map';
import { createCampaign } from '../core/campaign/world';
import { shapesOf } from '../screens/shapes';
import { worldOf } from '../screens/worlds';
import { FLAT, toScreen, type Camera } from './camera';
import { cityAt, drawCountries, goalCities, keepCities } from './overview';
import type { WorldScene } from './worldView';

await loadMap();
const world = worldOf('world1939');
const shapes = shapesOf('world1939');
const state = createCampaign(world, 1);
const goals = [...goalCities(world)];

/** Draws the names of the plain map. Every letter is as wide as half its size. Returns the cities that have one, and where. */
function draw(camera: Camera, visible?: boolean): { id: string; x: number; y: number; wide: number }[] {
  const written: { text: string; x: number; y: number; wide: number }[] = [];
  let size = 0;
  const known: Record<string, unknown> = {
    measureText: (text: string) => ({ width: (text.length * size) / 2 }),
    fillText: (text: string, x: number, y: number) => written.push({ text, ...toScreen(camera, { x, y }), wide: (text.length * size * camera.scale) / 2 }),
  };
  const ctx = new Proxy(known, {
    get: (all, key: string) => all[key] ?? (() => {}),
    set: (_, key, value: string) => {
      if (key === 'font') size = Number(/([\d.]+)px/.exec(value)![1]);
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  drawCountries(ctx, { state, shapes, world, camera } as unknown as WorldScene, visible);
  const stars = written.filter(({ text }) => text.startsWith('★'));
  return stars.map(({ x, y, wide }) => {
    const away = (id: string) => {
      const at = toScreen(camera, shapes.regions.get(id)!.city);
      return Math.hypot(at.x - x, at.y - 11 - y);
    };
    return { id: goals.toSorted((a, b) => away(a) - away(b))[0]!, x, y, wide };
  });
}

it('finds a city of the plain map where its name is, and nowhere else', () => {
  const camera = { ...FLAT, scale: 0.13, x: 20, y: 30 };
  const names = draw(camera);
  expect(names.length).toBeGreaterThan(2);
  for (const { id, x, y, wide } of names) {
    for (const [dx, dy] of [[0, 0], [wide / 2 - 1, 0], [1 - wide / 2, 0], [0, 6], [0, -6]] as const) expect(cityAt(shapes, camera, { x: x + dx, y: y + dy })).toBe(id);
    expect(cityAt(shapes, camera, { x, y: y - 14 })).not.toBe(id);
    expect(cityAt(shapes, camera, { x: x + wide / 2 + 4, y })).not.toBe(id);
  }
});

it('finds no city where no name was drawn', () => {
  const camera = { ...FLAT, scale: 0.13, x: 20, y: 30 };
  keepCities(shapes, []);
  // Only asks how much room there is
  draw(camera, false);
  const spots = goals.map((id) => toScreen(camera, shapes.regions.get(id)!.city));
  const found = () => spots.map(({ x, y }) => cityAt(shapes, camera, { x, y: y - 11 })).filter((id) => id !== null);
  expect(found()).toEqual([]);
  draw(camera);
  expect(found().length).toBeGreaterThan(2);
  // The whole world in a small window
  expect(draw({ ...camera, scale: 0.09 })).toEqual([]);
  expect(found()).toEqual([]);
});
