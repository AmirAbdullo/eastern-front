import { describe, expect, it } from 'vitest';
import { loadMap } from '../../data/map';
import { createCampaign } from '../core/campaign/world';
import { shapesOf } from '../screens/shapes';
import { worldOf } from '../screens/worlds';
import { BANNER_STEPS, bannerRoom, bannersOf, looseStands, middleOfMass, shownFar } from './banners';
import { FLAT } from './camera';
import { meet } from './layer';
import { signSays } from './pieces';
import { armyRoom, badgeSpot, placeBadges } from './plans';
import { standsOf, type Stand } from './stands';
import type { WorldScene } from './worldView';

const world = worldOf('world1941');
await loadMap();
const shapes = shapesOf('world1941');
const start = createCampaign(world, 1);
const side = 'germany';
const own = start.units.filter((unit) => unit.side === side).map(({ id }) => id);
/** Half of the units in one army, some in another, and the rest in none. */
const armyOf = new Map(own.map((id, i) => [id, i % 2 === 0 ? 'one' : i % 5 === 0 ? 'two' : null]));
const state = {
  ...start,
  units: start.units.map((unit) => ({ ...unit, group: armyOf.get(unit.id) ?? null })),
  groups: ['one', 'two', 'empty'].map((id, i) => ({ id, side, number: i + 1, front: [], plan: null, running: false, stance: 'balanced', recruits: true })),
} as unknown as typeof start;
const stands = standsOf(state, world, shapes);
const sceneOf = (chosen: Iterable<string> = [], group: string | null = null, scale = 0.3) =>
  ({ state, world, shapes, stands, player: side, chosen: new Set(chosen), group, camera: { ...FLAT, x: 0, y: 0, scale } }) as unknown as WorldScene;
const count = (all: readonly Stand[]) => all.reduce((sum, { units }) => sum + units.length, 0);

describe('the banner of an army', () => {
  it('stands where most units are, not between two halves', () => {
    const near = [0, 10, 20].map((x) => ({ at: { x, y: 0 }, weight: 1 }));
    expect(middleOfMass([...near, { at: { x: 3000, y: 0 }, weight: 2 }], { around: null }).x).toBeCloseTo(10, 0);
  });

  it('stays with its part of the army until another one is clearly larger', () => {
    const halves = (left: number, right: number) => [{ at: { x: 0, y: 0 }, weight: left }, { at: { x: 3000, y: 0 }, weight: right }];
    expect(middleOfMass(halves(10, 11), { around: null }, { x: 0, y: 0 }).x).toBeCloseTo(0);
    expect(middleOfMass(halves(10, 14), { around: null }, { x: 0, y: 0 }).x).toBeCloseTo(3000);
  });

  it('counts its units, and an army without any has none', () => {
    const banners = bannersOf(sceneOf());
    for (const id of ['one', 'two']) expect(banners.get(id)!.units).toBe([...armyOf.values()].filter((army) => army === id).length);
    expect(banners.has('empty')).toBe(false);
    expect(banners.get('one')!.order).toBeGreaterThan(0);
    expect(banners.get('one')!.order).toBeLessThanOrEqual(1);
  });

  it('takes its units off the map, but not those that are picked one by one', () => {
    const all = count(stands);
    const gathered = [...armyOf.values()].filter((army) => army !== null).length;
    expect(count(looseStands(sceneOf()))).toBe(all - gathered);
    const [first] = own as [string];
    const picked = looseStands(sceneOf([first]));
    expect(count(picked)).toBe(all - gathered + 1);
    expect(shownFar(stands)).toBe(picked);
    // A picked army is its banner.
    expect(count(looseStands(sceneOf([first], 'one')))).toBe(all - gathered);
  });

  it('is found by clicks where it was put, and keeps clear of others', () => {
    const scene = sceneOf();
    placeBadges(scene, []);
    const rooms = state.groups.slice(0, 2).map((group) => armyRoom(shapes, group, badgeSpot(state, shapes, group)!, 0.3));
    expect(rooms[0]!.height).toBeGreaterThan(rooms[0]!.width);
    expect(meet(rooms[0]!, rooms[1]!)).toBe(false);
  });

  it('may only stand close to its army', () => {
    for (const step of BANNER_STEPS) expect(Math.hypot(step.x, step.y)).toBeLessThan(110);
    expect(bannerRoom({ x: 0, y: 0 }, 2)).toMatchObject({ x: -29, width: 58 });
  });
});

describe('what a counter says', () => {
  const all = { kind: 'infantry', order: 0.5, pips: 3 } as unknown as Parameters<typeof signSays>[0];

  it('is less from farther away: first the pips go, then the kind, then the organization', () => {
    const said = [2, 1.1, 0.9, 0.5].map((pixels) => signSays(all, pixels));
    expect(said.map((says) => Object.values(says).filter(Boolean).length)).toEqual([3, 2, 1, 0]);
  });

  it('is nothing about what a campaign does not know', () => {
    expect(signSays({ ...all, pips: undefined }, 3).pips).toBe(false);
  });
});
