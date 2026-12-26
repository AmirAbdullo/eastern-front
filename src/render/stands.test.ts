import { describe, expect, it } from 'vitest';
import { createCampaign, provinceDef } from '../core/campaign/world';
import { loadMap } from '../../data/map';
import { shapesOf } from '../screens/shapes';
import { worldOf } from '../screens/worlds';
import { FLAT } from './camera';
import { evened, marchesOf } from './plans';
import { gather, pieceSize, standsOf, type Counter } from './stands';
import type { WorldScene } from './worldView';

const world = worldOf('world1939');
await loadMap();
const shapes = shapesOf('world1939');
const state = createCampaign(world, 1);
const stands = standsOf(state, world, shapes);

describe('standsOf', () => {
  it('gives the same list until something changes', () => {
    expect(standsOf(state, world, shapes)).toBe(stands);
    expect(standsOf({ ...state }, world, shapes)).not.toBe(stands);
  });
});

describe('gather', () => {
  it.each([0.1, 0.25, 0.5, 1, 2])('leaves nobody out and mixes no sides at zoom %d', (scale) => {
    const counters = gather(stands, scale);
    expect(counters.flatMap(({ parts }) => parts).toSorted((a, b) => (a.key < b.key ? -1 : 1))).toEqual(stands.toSorted((a, b) => (a.key < b.key ? -1 : 1)));
    for (const { side, atSea, units, parts } of counters) {
      expect(parts.every((part) => part.side === side && part.atSea === atSea)).toBe(true);
      expect(units.length).toBe(parts.reduce((sum, part) => sum + part.units.length, 0));
    }
  });

  it('makes fewer counters the further away the map is', () => {
    const counts = [2, 1, 0.5, 0.25, 0.1].map((scale) => gather(stands, scale).length);
    expect(counts).toEqual(counts.toSorted((a, b) => b - a));
    expect(counts.at(-1)!).toBeLessThan(counts[0]! / 2);
  });

  it('never takes a counter apart while zooming out', () => {
    // Armies in every third province as well, for a map as full as in a war
    const more = [...shapes.provinces].filter((_, i) => i % 3 === 0).map(([id, { center }], i) =>
      ({ ...stands[i % stands.length]!, key: `more ${id}`, side: ['germany', 'ussr'][i % 2]!, atSea: false, at: center }));
    const full = [...stands, ...more];
    let before = gather(full, 2.5);
    for (let scale = 2.5; scale > 0.06; scale *= 0.98) {
      const now = gather(full, scale);
      const counterOf = new Map(now.flatMap((counter) => counter.parts.map(({ key }) => [key, counter] as const)));
      expect(before.filter(({ parts }) => new Set(parts.map(({ key }) => counterOf.get(key))).size > 1)).toEqual([]);
      before = now;
    }
  });

  it('changes in small steps, and not at all in between', () => {
    for (const step of [-6, 0, 5, 13]) expect(gather(stands, 2 ** (-(step + 0.1) / 12))).toBe(gather(stands, 2 ** (-(step + 0.9) / 12)));
    const counts = Array.from({ length: 40 }, (_, step) => gather(stands, 2 ** (-(step + 0.5) / 12)).length);
    const most = Math.max(...counts.slice(1).map((count, i) => counts[i]! - count));
    expect(most).toBeLessThan(stands.length / 6);
  });

  it('puts counters aside that would lie on each other, but none far away', () => {
    const [first] = stands.filter(({ atSea }) => !atSea);
    const pair = ['germany', 'romania'].map((side, i) => ({ ...first!, side, key: side, at: { x: 100 + 4 * i, y: 100 } }));
    const [a, b] = gather(pair, 1).toSorted((one, two) => one.at.x - two.at.x) as [Counter, Counter];
    expect(Math.abs(a.at.x - b.at.x)).toBeGreaterThan(30);
    for (const { at } of [a, b]) expect(Math.hypot(at.x - 102, at.y - 100)).toBeLessThan(25 * pieceSize(1));
    // Who stands alone stays exactly where it is.
    expect(gather([first!], 1)[0]!.at).toEqual(first!.at);
  });

  it('does not depend on the order of the armies', () => {
    const keys = (list: typeof stands) => gather(list, 0.3).map(({ key }) => key).toSorted();
    expect(keys(stands.toReversed())).toEqual(keys(stands));
  });
});

describe('marches', () => {
  const [stand] = stands.filter(({ side }) => side === 'germany');
  /** Armies that walk from one end of a way to the other, each a bit further on. */
  const walk = (ids: readonly string[], count: number) => Array.from({ length: count }, (_, i) => ({
    ...stand!, key: `walk ${i}`, next: ids[i + 1]!, at: shapes.provinces.get(ids[i]!)!.center,
    units: [{ ...stand!.units[0]!, id: `walk ${i}`, path: ids.slice(i + 1) }],
  }));
  /** A way through the land, each province next to the one before. */
  const way = (from: string, length: number) => {
    const ids = [from];
    while (ids.length < length) ids.push(Object.keys(provinceDef(world, ids.at(-1)!).neighbors).find((id) => !ids.includes(id))!);
    return ids;
  };
  const sceneOf = (list: typeof stands, chosen: readonly string[], scale: number) =>
    ({ shapes, stands: list, player: 'germany', chosen: new Set(chosen), camera: { ...FLAT, x: 0, y: 0, scale } }) as unknown as WorldScene;

  it('are one arrow for all who go the same way', () => {
    const marches = marchesOf(sceneOf(walk(way('berlin', 8), 5), [], 0.6), false);
    expect(marches.map(({ count }) => count)).toEqual([5]);
  });

  it('are few, but none that is picked is left out', () => {
    const starts = stands.filter(({ side }) => side === 'germany').map(({ province }) => province);
    const many = starts.flatMap((id, i) => walk(way(id, 4), 1).map((one) => ({ ...one, key: `${i}`, units: one.units.map((unit) => ({ ...unit, id: `${i}` })) })));
    const picked = marchesOf(sceneOf(many, many.map(({ key }) => key), 2), false);
    expect(picked.length).toBeGreaterThan(10);
    expect(marchesOf(sceneOf(many, [], 2), false).length).toBe(10);
  });

  it('go straight where provinces lie in a zigzag, and keep their ends', () => {
    const zigzag = Array.from({ length: 9 }, (_, i) => ({ x: i * 50, y: i % 2 === 0 ? 0 : 40 }));
    const line = evened(zigzag);
    expect([line[0], line.at(-1)]).toEqual([zigzag[0], zigzag.at(-1)]);
    const middle = line.slice(2, -2).map(({ y }) => y);
    expect(Math.max(...middle) - Math.min(...middle)).toBeLessThan(8);
  });
});
