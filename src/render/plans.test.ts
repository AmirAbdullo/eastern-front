import { describe, expect, it } from 'vitest';
import { loadMap } from '../../data/map';
import type { ArmyGroup } from '../core/campaign/types';
import { createCampaign } from '../core/campaign/world';
import { shapesOf } from '../screens/shapes';
import { worldOf } from '../screens/worlds';
import { FLAT } from './camera';
import { meet } from './layer';
import { numberIn, plateIn } from './pieces';
import { BADGE, badgeBox, badgeSize, badgeSpot, drawBadges, frontLines, middleOf, placeBadges } from './plans';
import { provinceAtSpot } from './provinceFinder';
import type { WorldScene } from './worldView';

const world = worldOf('world1939');
await loadMap();
const shapes = shapesOf('world1939');
const start = createCampaign(world, 1);
const facing = (side: string, other: string) => [...shapes.provinces]
  .filter(([id, { borders }]) => start.holders[id] === side && borders.some(({ to, dry }) => dry && to !== null && start.holders[to] === other)).map(([id]) => id);
const groupOf = (number: number, front: readonly string[]): ArmyGroup => ({ id: `${number}`, side: 'germany', number, front, plan: null, running: false, stance: 'balanced', recruits: true } as unknown as ArmyGroup);
const front = facing('germany', 'poland');
const [group, twin] = [groupOf(1, front), groupOf(2, front)];
const state = { ...start, groups: [group, twin] };
const sceneAt = (scale: number) => ({ state, shapes, stands: [], chosen: new Set(), group: null, player: 'germany', camera: { ...FLAT, x: 0, y: 0, scale } }) as unknown as WorldScene;
const around = ({ x, y }: { x: number; y: number }, size: number) => ({ x: x - size / 2, y: y - size / 2, width: size, height: size });

describe('the number of an army', () => {
  const middle = middleOf(frontLines(state, shapes, group))!;

  it('is in the middle of its front when there is room, and that of another army beside it', () => {
    const spots = placeBadges(sceneAt(1), []);
    expect(spots.get('1')).toEqual(middle);
    expect(meet(around(spots.get('1')!, BADGE), around(spots.get('2')!, BADGE))).toBe(false);
  });

  it.each([0.3, 0.7, 1, 2])('goes along the front to where it covers no counter, and taps find it there, at zoom %d', (scale) => {
    const counter = around(middle, 60 / scale);
    const spot = placeBadges(sceneAt(scale), [counter]).get('1')!;
    expect(meet(around(spot, (BADGE * badgeSize(scale)) / scale), counter)).toBe(false);
    expect(frontLines(state, shapes, group).flat()).toContainEqual(spot);
    expect(badgeSpot(state, shapes, group)).toBe(spot);
  });

  it('stays where it is until something is in its way or the zoom changes', () => {
    const aside = placeBadges(sceneAt(1.1), [around(middle, 60)]).get('1');
    expect(aside).not.toEqual(middle);
    expect(placeBadges(sceneAt(1.1), []).get('1')).toBe(aside);
    expect(placeBadges(sceneAt(1.2), []).get('1')).toEqual(middle);
  });

  it('leaves at least the plate of a counter free when the front has no more room', () => {
    // Larger than the whole front, with the middle of that on its plate
    const plate = middle.y - 30;
    const spot = placeBadges(sceneAt(1), [{ x: middle.x - 5000, y: plate - 5000, width: 10_000, height: 10_000 }]).get('1')!;
    expect(spot.y).toBeLessThan(plate - BADGE / 2);
  });

  it('goes a little behind a front that is full of counters, on its own side', () => {
    const line = frontLines(state, shapes, group).flat();
    const counters = line.map(({ x, y }) => ({ x: x - 8, y: y - 24, width: 16, height: 32 }));
    const spot = placeBadges(sceneAt(1), counters).get('1')!;
    expect(line).not.toContainEqual(spot);
    expect(counters.some((counter) => meet(plateIn(counter), badgeBox(spot, 1)))).toBe(false);
    expect(start.holders[provinceAtSpot(shapes, spot)!]).toBe('germany');
  });

  it('is never behind the front of somebody else, however full it gets', () => {
    // Every place it finds is taken the next time, so it has to try all of them.
    const counters = frontLines(state, shapes, group).flat().map(({ x, y }) => ({ x: x - 8, y: y - 24, width: 16, height: 32 }));
    const line = frontLines(state, shapes, group).flat();
    const seen = new Set<string>();
    for (let i = 0; i < 80; i++) {
      const spot = placeBadges({ ...sceneAt(1), state: { ...state, groups: [group] } }, counters).get('1')!;
      if (!line.includes(spot)) seen.add(start.holders[provinceAtSpot(shapes, spot)!]!);
      counters.push({ x: spot.x - 10, y: spot.y - 20, width: 20, height: 40 });
    }
    expect([...seen]).toEqual(['germany']);
  });

  it('does not move for a place that is only a little better', () => {
    const alone = (scale: number) => ({ ...sceneAt(scale), state: { ...state, groups: [group] } });
    // The plate of a huge counter is under all of the front, so every place is as bad as the others.
    const all = { x: middle.x - 9000, y: middle.y - 15_000, width: 18_000, height: 20_000 };
    const before = placeBadges(alone(1), [all]).get('1')!;
    const little = { x: before.x - 1, y: before.y - 2, width: 2, height: 4 };
    expect(placeBadges(alone(1), [all, little]).get('1')).toBe(before);
    // Without a place from before it would go elsewhere.
    placeBadges(alone(1.1), []);
    expect(placeBadges(alone(1), [all, little]).get('1')).not.toEqual(before);
  });

  it('rather hides the flag of a counter than its number when there is no room at all', () => {
    // One plate over all of the country, with its number to the right of the middle
    const counter = { x: middle.x - 9000, y: middle.y - 15_000, width: 18_000, height: 20_000 };
    const spot = placeBadges(sceneAt(1), [counter]).get('1')!;
    expect(meet(plateIn(counter), badgeBox(spot, 1))).toBe(true);
    expect(meet(numberIn(counter), badgeBox(spot, 1))).toBe(false);
  });

  it.each([0.3, 0.7, 1.4, 2.5])('takes exactly the room that was kept for it on the plain map, at zoom %d', (scale) => {
    const drawn: { x: number; width: number }[] = [];
    let box = { x: 0, width: 0 };
    const known: Record<string, unknown> = {
      lineWidth: 0,
      roundRect: (x: number, _: number, width: number) => (box = { x, width }),
      stroke: () => drawn.push({ x: box.x - (known.lineWidth as number) / 2, width: box.width + (known.lineWidth as number) }),
    };
    const ctx = new Proxy(known, { get: (all, key: string) => all[key] ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
    const kept = badgeBox(placeBadges(sceneAt(scale), []).get('1')!, scale);
    drawBadges(ctx, { ...sceneAt(scale), group: '1' });
    expect(drawn).toHaveLength(2);
    expect(drawn[0]!.x).toBeCloseTo(kept.x);
    expect(drawn[0]!.width).toBeCloseTo(kept.width);
    // The one that is not picked has a thinner rim.
    expect(drawn[1]!.width).toBeLessThan(kept.width);
  });

  it('is in the middle after all when the front has no room', () => {
    expect(placeBadges(sceneAt(1.3), [{ ...around(middle, 9000), y: middle.y - 8000 }]).get('1')).toEqual(middle);
  });
});
