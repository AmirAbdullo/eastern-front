import { describe, expect, it } from 'vitest';
import { loadMap } from '../../data/map';
import type { CampaignState } from '../core/campaign/types';
import { areEnemies, areFriends, createCampaign } from '../core/campaign/world';
import { shapesOf } from '../screens/shapes';
import { worldOf } from '../screens/worlds';
import { FLAT, toScreen, type Rect } from './camera';
import { wayOf } from './gl/convoys';
import { meet } from './layer';
import { marksIn } from './markPlaces';
import { convoysOf, fortPips, isAtSea, isManned, markShare, pipsFor, placeMarks, presenceOf, seaZones, starSize, starsOf, supplyWays, veteransOf, watersOf, type MarkKind } from './marks';
import { standsOf } from './stands';
import type { WorldScene } from './worldView';

const world = worldOf('world1941');
await loadMap();
const shapes = shapesOf('world1941');
const state = createCampaign(world, 1);
const { provinces } = world.scenario;
const stands = standsOf(state, world, shapes);

describe('values as sizes and pips', () => {
  it('gives towns a star by their victory points', () => {
    expect([undefined, 0, 1, 2, 5, 10].map((points) => starSize(points))).toEqual([0, 0, 1, 1, 2, 3]);
    const starAt = starsOf(world, shapes);
    for (const [id, { town }] of shapes.provinces) if (provinces[id]!.points) expect(starAt(town), id).toBeGreaterThan(0);
  });

  it('gives a fortress one to three pips', () => {
    expect([undefined, 0, 0.3, 0.5, 0.8, 1, 1.8].map((fort) => fortPips(fort))).toEqual([0, 0, 1, 1, 2, 2, 3]);
  });

  it('gives veterans up to five pips, and none to anybody in a campaign without skill', () => {
    expect([0.5, 0.7, 1, 1.1, 1.3, 1.6].map(pipsFor)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(veteransOf(state, world, 'germany')).toBeGreaterThan(2);
    expect(veteransOf(state, { ...world, scenario: { ...world.scenario, skill: undefined } } as typeof world, 'germany')).toBeUndefined();
  });

  it('shows a fortress as manned only while its country or a friend holds it', () => {
    const [fort] = Object.keys(provinces).filter((id) => provinces[id]!.fort && isManned(state, world, id)) as [string];
    const enemy = world.scenario.sides.find((side) => !areFriends(state, side, state.holders[fort]!))!;
    expect(isManned({ ...state, holders: { ...state.holders, [fort]: enemy } }, world, fort)).toBe(false);
  });
});

describe('what a mode shows', () => {
  const kinds: readonly MarkKind[] = ['port', 'fort', 'base', 'convoy', 'ship'];
  const shown = (mode: Parameters<typeof markShare>[1], scale: number) => kinds.filter((kind) => markShare(kind, mode, scale) === 1);

  it('brings its own marks out from farther away, and leaves out what is not about it', () => {
    expect(shown('political', 0.13)).toEqual([]);
    expect(shown('political', 1)).toEqual(['port', 'fort', 'convoy', 'ship']);
    expect(shown('naval', 0.13)).toEqual(['convoy', 'ship']);
    expect(shown('naval', 0.5)).toEqual(['port', 'convoy', 'ship']);
    expect(shown('air', 0.13)).toEqual(['base']);
    expect(shown('terrain', 0.5)).toEqual(['fort']);
    expect(shown('supply', 0.5)).toEqual(['port', 'convoy']);
  });
});

describe('sea lanes', () => {
  const { lanes, ports } = watersOf(world, shapes);

  it('are all there once, from water to water, with a port on the water at each coast', () => {
    const pairs = new Set(Object.entries(provinces).flatMap(([a, { sea = [] }]) => sea.map((b) => [a, b].toSorted().join(' '))));
    expect(new Set(lanes.map(({ a, b }) => [a, b].toSorted().join(' ')))).toEqual(pairs);
    expect(lanes).toHaveLength(pairs.size);
    expect(ports.length).toBeGreaterThan(300);
    for (const { province, at } of ports) expect(isAtSea(shapes, at), province).toBe(true);
  });

  it('carry supply only to where no way over land leads', () => {
    const way = supplyWays(state, world, 'uk');
    const own = Object.keys(provinces).filter((id) => state.holders[id] === 'uk');
    const overseas = own.filter((id) => way(id).length > 0);
    expect(overseas.length).toBeGreaterThan(0);
    for (const id of own) {
      for (const [from, to] of way(id)) {
        expect(provinces[from]!.sea).toContain(to);
        for (const end of [from, to]) expect(areFriends(state, state.holders[end]!, 'uk')).toBe(true);
      }
    }
    // Every home city with factories is its own source.
    for (const id of Object.keys(state.factories)) if (state.holders[id] === 'uk' && state.homes[id] === 'uk' && state.factories[id]! > 0) expect(way(id)).toEqual([]);
  });

  it('are in use where troops cross them, and nobody looks again while nothing about it changes', () => {
    const convoys = convoysOf(state, world, shapes);
    expect(convoys.length).toBeGreaterThan(0);
    expect(convoysOf({ ...state, units: state.units.map((unit) => ({ ...unit })) }, world, shapes)).toBe(convoys);
    const { a, b } = lanes.find((lane) => !convoys.some((convoy) => convoy.lane === lane))!;
    const soldier = state.units.find(({ type }) => !world.rules.battle.unitTypes[type]!.air)!;
    const at = (from: string, to: string): CampaignState => ({ ...state, units: [{ ...soldier, province: from, path: [to] }] });
    const over = (from: string, to: string) => convoysOf(at(from, to), world, shapes).find(({ lane }) => lane.a === a && lane.b === b);
    expect(over(a, b)).toMatchObject({ side: soldier.side, forward: true });
    expect(over(b, a)).toMatchObject({ side: soldier.side, forward: false });
  });

  it('come in on the other side of a round world, and keep to the right', () => {
    const lane = { a: 'east', b: 'west', from: { x: 0, y: 0 }, to: { x: 0, y: 0 } };
    const small = { around: 1000, width: 1000, provinces: new Map([['east', { center: { x: 980, y: 50 } }], ['west', { center: { x: 20, y: 50 } }]]) };
    expect(wayOf(small, { lane, forward: true }, 4)).toEqual([[{ x: 980, y: 54 }, { x: 1020, y: 54 }], [{ x: -20, y: 54 }, { x: 20, y: 54 }]]);
    expect(wayOf({ ...small, around: null }, { lane, forward: true }, 0)).toHaveLength(1);
  });
});

describe('whose sea it is', () => {
  it('gives every lane to one sea, and both its ends are ports there', () => {
    const zones = seaZones(world, shapes);
    for (const { a, b } of watersOf(world, shapes).lanes) expect(zones.some(({ ports }) => ports.includes(a) && ports.includes(b))).toBe(true);
  });

  it('counts the ports of a faction together, and names its strongest enemy', () => {
    for (const { zone, side, ports, rival } of presenceOf(state, world, shapes)) {
      const of = (one: string) => zone.ports.filter((id) => state.holders[id] === one || (state.factions[one] && state.factions[state.holders[id]!] === state.factions[one])).length;
      expect(ports, zone.id).toBe(of(side));
      for (const id of zone.ports) expect(of(state.holders[id]!)).toBeLessThanOrEqual(ports);
      if (rival !== null) expect(of(rival)).toBeGreaterThan(0);
    }
    const channel = presenceOf(state, world, shapes).find(({ zone }) => zone.id === 'english-channel' || zone.id === 'englishChannel');
    if (channel) expect(areEnemies(state, channel.side, channel.rival!)).toBe(true);
  });
});

describe('room for marks', () => {
  const wish = (key: string, x: number) => ({ key, spots: [{ x, y: 0 }, { x: x + 20, y: 0 }], width: 10, height: 10 });
  const wall: Rect = { x: -6, y: -6, width: 12, height: 12 };

  it('goes to the first that ask, and nobody covers anything', () => {
    expect([...placeMarks([wish('a', 0), wish('b', 0), wish('c', 0)], [], new Map())]).toEqual([['a', 0], ['b', 1]]);
    expect([...placeMarks([wish('a', 0)], [wall], new Map())]).toEqual([['a', 1]]);
  });

  it('may ask for more than that, such as water', () => {
    expect([...placeMarks([{ ...wish('a', 0), fits: ({ x }) => x > 10 }, { ...wish('b', 0), fits: () => false }], [], new Map())]).toEqual([['a', 1]]);
  });

  it('stays the same while it is free', () => {
    expect(placeMarks([wish('a', 0)], [], new Map([['a', 1]])).get('a')).toBe(1);
    expect(placeMarks([wish('a', 20)], [wall], new Map([['a', 5]])).get('a')).toBe(0);
  });

  it.each(['political', 'naval', 'air', 'terrain', 'supply'] as const)('is found clear of everything on the real map, in the mode %s', (mode) => {
    const { center } = shapes.provinces.get(Object.keys(provinces).find((id) => provinces[id]!.fort && provinces[id]!.fort! > 1)!)!;
    for (const scale of [0.3, 0.9]) {
      const camera = { ...FLAT, scale, x: 720 - center.x * scale, y: 450 - center.y * scale };
      const scene = { state, world, shapes, stands, camera, mode, view: { width: 1440, height: 900 }, player: 'uk', chosen: new Set(), group: null } as unknown as WorldScene;
      const taken: Rect[] = [{ x: 600, y: 300, width: 300, height: 200 }];
      const { marks, places } = marksIn(scene, taken, new Map());
      expect(marks).toHaveLength(places.size);
      for (const { at, dx, dy } of marks) {
        const { x, y } = toScreen(camera, at);
        expect(meet(taken[0]!, { x: x + dx - 1, y: y + dy - 1, width: 2, height: 2 })).toBe(false);
      }
      expect(marksIn(scene, taken, places).places).toEqual(places);
      if (scale === 0.9) expect(new Set(marks.map(({ kind }) => kind)).has('fort')).toBe(mode === 'political' || mode === 'terrain');
    }
  });
});
