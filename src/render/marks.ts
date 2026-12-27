import { seas } from '../../data/map/seas';
import { skillOf } from '../core/campaign/combat';
import type { CampaignState, CampaignUnit, World } from '../core/campaign/types';
import { areEnemies, areFriends, atlasOf, homeOf, isWing } from '../core/campaign/world';
import type { Point } from '../core/hex';
import type { Rect } from './camera';
import { meet } from './layer';
import { share, type LodName } from './lod';
import type { MapMode } from './mapMode';
import { isInside } from './outline';
import { provinceAtSpot } from './provinceFinder';
import { seenFrom, type WorldShapes } from './regionShapes';

/*
 * What the marks on the map stand for: victory points, ports, fortresses, sea lanes in use and whose ports lie around a sea. All of
 * it comes from the rules, and nothing here draws. How they look is in markSigns.ts. STYLE.md, "Marks on the map".
 */

/* ---------- Values as sizes and pips ---------- */

/** How large the star of a town is, from 1 to 3. Without points it has none. */
export type StarSize = 0 | 1 | 2 | 3;

/** Points are 1, 2, 5 or 10. The first two are hundreds of towns, and the last one a few cities that everybody knows. */
export const starSize = (points = 0): StarSize => (points >= 10 ? 3 : points >= 5 ? 2 : points > 0 ? 1 : 0);

/** Field works around a city, a fortified line, and the great fortresses, such as Metz with the Maginot Line. */
export const fortPips = (fort = 0): 0 | 1 | 2 | 3 => (fort > 1 ? 3 : fort > 0.5 ? 2 : fort > 0 ? 1 : 0);

/** From these skills on a country has 1, 2, 3, 4 and 5 pips. An army that is like most others, with 1, has two. */
const VETERANS = [0.7, 0.9, 1.06, 1.25, 1.45] as const;
export const pipsFor = (skill: number): number => VETERANS.filter((least) => skill >= least).length;

/** How well the troops of a side fight on this day, in pips from 0 to 5, or undefined where the campaign says nothing about it. */
export const veteransOf = (state: Pick<CampaignState, 'tick'>, world: World, side: string): number | undefined =>
  (world.scenario.skill ? pipsFor(skillOf(state, world, side)) : undefined);

/** A fortress only helps the country it was built for, and its friends. The same as in `hitOn` of the rules. */
export const isManned = (state: CampaignState, world: World, province: string): boolean =>
  areFriends(state, homeOf(state, world, province), state.holders[province]!);

const fortresses = new WeakMap<WorldShapes, readonly { readonly id: string; readonly town: Point; readonly pips: number }[]>();

/** All fortresses of a map, the greatest first. They never change. */
export function fortsOf({ scenario: { provinces } }: World, shapes: WorldShapes): readonly { readonly id: string; readonly town: Point; readonly pips: number }[] {
  let found = fortresses.get(shapes);
  if (!found) {
    found = [...shapes.provinces].map(([id, { town }]) => ({ id, town, pips: fortPips(provinces[id]?.fort) })).filter(({ pips }) => pips > 0).toSorted((a, b) => b.pips - a.pips);
    fortresses.set(shapes, found);
  }
  return found;
}

const spotKey = ({ x, y }: Point): string => `${Math.round(x)} ${Math.round(y)}`;
const starred = new WeakMap<WorldShapes, (at: Point) => StarSize>();

/** The size of the star of the town at a spot, for towns that have only a name and a place. */
export function starsOf({ scenario: { provinces } }: World, shapes: WorldShapes): (at: Point) => StarSize {
  let found = starred.get(shapes);
  if (!found) {
    const sizes = new Map([...shapes.provinces].map(([id, { town }]) => [spotKey(town), starSize(provinces[id]?.points)]));
    starred.set(shapes, (found = (at) => sizes.get(spotKey(at)) ?? 0));
  }
  return found;
}

/* ---------- Which marks show ---------- */

export type MarkKind = 'port' | 'fort' | 'base' | 'convoy' | 'ship';

/** The range of each mark in lod.ts. A mode brings its own marks out from farther away, and leaves out what has nothing to do with it. */
const RANGES: Readonly<Record<MarkKind, Readonly<Partial<Record<MapMode, LodName | null>>> & { readonly political: LodName | null }>> = {
  port: { political: 'ports', naval: 'portsAtSea', supply: 'portsAtSea', air: null, terrain: null },
  fort: { political: 'forts', terrain: 'fortsOnGround', naval: null, supply: null, air: null },
  // Close up they stand beside their army in every mode, see badges.ts.
  base: { political: null, air: 'always' },
  convoy: { political: 'convoys', supply: 'always', naval: 'always', terrain: null, air: null },
  ship: { political: 'ships', naval: 'always', terrain: null, supply: null, air: null },
};

/** How much of a kind of mark shows, from 0 to 1. */
export function markShare(kind: MarkKind, mode: MapMode, scale: number): number {
  const range = RANGES[kind][mode];
  const name = range === undefined ? RANGES[kind].political : range;
  return name === null ? 0 : share(name, scale);
}

/** The mode that is about ships shows them strongly, and the others only hint at them. */
export const isMain = (kind: MarkKind, mode: MapMode): boolean =>
  (kind === 'ship' && mode === 'naval') || (kind === 'convoy' && (mode === 'naval' || mode === 'supply')) || (kind === 'fort' && mode === 'terrain') || (kind === 'base' && mode === 'air');

/* ---------- Sea lanes and ports ---------- */

/** A way over the sea between two provinces. */
export interface Lane {
  readonly a: string;
  readonly b: string;
  /** Where it leaves the coast of each. `to` is as seen from `from`, so on the map of the whole world it may lie beyond its edge. */
  readonly from: Point;
  readonly to: Point;
}

export interface Port {
  readonly province: string;
  /** On the water, right off the coast. */
  readonly at: Point;
}

/** The steps in which somebody looks for the coast, in map units. */
const STEP = 3;

/** Whether a spot is at sea. The ground is known in squares, and those at a coast count as land, so there it takes a closer look. */
export const isAtSea = (shapes: WorldShapes, at: Point): boolean =>
  shapes.groundAt(at) === 'water' || (provinceAtSpot(shapes, at) === null && !shapes.outside.some((land) => isInside(land, at)));

/** Where the way from one place to another comes to the water, or null when it never does. */
function coastOn(shapes: WorldShapes, from: Point, to: Point): Point | null {
  const far = Math.hypot(to.x - from.x, to.y - from.y);
  for (let way = 0; way < far * 0.9; way += STEP) {
    const at = { x: from.x + ((to.x - from.x) * way) / far, y: from.y + ((to.y - from.y) * way) / far };
    if (isAtSea(shapes, at)) return at;
  }
  return null;
}

interface Waters {
  readonly lanes: readonly Lane[];
  readonly byKey: ReadonlyMap<string, Lane>;
  readonly ports: readonly Port[];
}
const waters = new WeakMap<WorldShapes, Waters>();
const laneKey = (one: string, other: string): string => (one < other ? `${one} ${other}` : `${other} ${one}`);

/** All sea lanes and ports of a map. They never change. */
export function watersOf({ scenario: { provinces } }: World, shapes: WorldShapes): Waters {
  let found = waters.get(shapes);
  if (found) return found;
  const byKey = new Map<string, Lane>();
  const ports = new Map<string, { at: Point; away: number }>();
  const center = (id: string): Point => shapes.provinces.get(id)!.center;
  for (const [a, { sea = [] }] of Object.entries(provinces)) {
    for (const b of sea) {
      const start = center(a);
      const coast = coastOn(shapes, start, seenFrom(shapes, start, center(b)));
      if (coast) {
        // Of all the ways out, the one that is closest to where people live
        const { town } = shapes.provinces.get(a)!;
        const away = Math.hypot(coast.x - town.x, coast.y - town.y);
        if (away < (ports.get(a)?.away ?? Infinity)) ports.set(a, { at: coast, away });
      }
      if (byKey.has(laneKey(a, b)) || a > b) continue;
      const end = seenFrom(shapes, start, center(b));
      byKey.set(laneKey(a, b), { a, b, from: coast ?? start, to: coastOn(shapes, end, start) ?? end });
    }
  }
  found = { lanes: [...byKey.values()], byKey, ports: [...ports].map(([province, { at }]) => ({ province, at })) };
  waters.set(shapes, found);
  return found;
}

/* ---------- Convoys ---------- */

/** A lane that somebody uses. */
export interface Convoy {
  readonly lane: Lane;
  /** Whose ships these are: of several, the one with the most units that wait for them. */
  readonly side: string;
  /** Whether they go from `lane.a` to `lane.b`. */
  readonly forward: boolean;
}

/** Everything that decides which lanes are in use. While it stays the same, nobody looks again. */
interface Traffic {
  readonly from: readonly unknown[];
  readonly where: string;
  readonly convoys: readonly Convoy[];
}
let traffic: Traffic | null = null;
/** The last units that were looked at, so that frames between two ticks cost nothing. */
let counted: { readonly units: unknown; readonly where: string } | null = null;

const crosses = (world: World, unit: CampaignUnit): boolean =>
  unit.path.length > 0 && !isWing(world, unit) && (world.scenario.provinces[unit.province]!.sea?.includes(unit.path[0]!) ?? false);

/** The lanes that troops cross now, and those that supply for units overseas has to take. The same list as long as nothing about it changes. */
export function convoysOf(state: CampaignState, world: World, shapes: WorldShapes): readonly Convoy[] {
  if (counted?.units !== state.units) {
    const where = new Set(state.units.map((unit) => `${unit.side} ${unit.province} ${crosses(world, unit) ? unit.path[0] : ''}`));
    counted = { units: state.units, where: [...where].toSorted().join() };
  }
  const { where } = counted;
  const { holders, homes, factions, factories } = state;
  const from = [shapes, holders, homes, factions, factories];
  if (traffic?.where === where && from.every((part, i) => part === traffic!.from[i])) return traffic.convoys;
  traffic = { from, where, convoys: workOut(state, world, shapes) };
  return traffic.convoys;
}

function workOut(state: CampaignState, world: World, shapes: WorldShapes): readonly Convoy[] {
  const { byKey } = watersOf(world, shapes);
  /** For each lane and way along it, how many units of each side depend on it. */
  const used = new Map<string, Map<string, number>>();
  const use = (one: string, other: string, side: string): void => {
    const key = `${one} ${other}`;
    let sides = used.get(key);
    if (!sides) used.set(key, (sides = new Map()));
    sides.set(side, (sides.get(side) ?? 0) + 1);
  };
  const ways = new Map<string, ReturnType<typeof supplyWays>>();
  for (const unit of state.units) {
    const { side, province } = unit;
    if (crosses(world, unit)) use(province, unit.path[0]!, side);
    const key = state.factions[side] ?? side;
    let way = ways.get(key);
    if (!way) ways.set(key, (way = supplyWays(state, world, side)));
    for (const [one, other] of way(province)) use(one, other, side);
  }
  return [...used].flatMap(([key, sides]): Convoy[] => {
    const [one, other] = key.split(' ') as [string, string];
    const lane = byKey.get(laneKey(one, other));
    const [side] = [...sides].reduce((a, b) => (b[1] > a[1] ? b : a));
    return lane ? [{ lane, side, forward: lane.a === one }] : [];
  });
}

/**
 * How supply gets from the home cities of a side and its friends to each province, over as few seas as there are: like `supplyReach`
 * of the rules, but first over all the land that can be reached, and only then over one lane more. Returns the lanes on the way to a
 * province, none for one that has a way over land or gets no supply at all.
 */
export function supplyWays(state: Pick<CampaignState, 'holders' | 'homes' | 'factions' | 'factories'>, world: World, side: string): (province: string) => readonly (readonly [from: string, to: string])[] {
  const { holders, homes, factions, factories } = state;
  const { provinces, sides } = world.scenario;
  const { ids, number, links } = atlasOf(world);
  const friends = new Set([side, ...sides.filter((other) => areFriends({ ...state, factions } as CampaignState, other, side))]);
  const isOurs = ids.map((id) => friends.has(holders[id]!));
  /** Where supply comes from: -1 for nowhere yet, and itself for a source. */
  const before = new Int32Array(ids.length).fill(-1);
  let shore: number[] = [];
  for (const id of Object.keys(factories)) {
    const at = number.get(id);
    if (at === undefined || factories[id]! <= 0 || !isOurs[at] || !friends.has(homes[id]!)) continue;
    before[at] = at;
    shore.push(at);
  }
  while (shore.length > 0) {
    const over: (readonly [from: number, to: number])[] = [];
    for (const at of shore) {
      const { sea } = provinces[ids[at]!]!;
      for (const next of links[at]!) {
        if (!isOurs[next] || before[next]! >= 0) continue;
        if (sea?.includes(ids[next]!)) {
          over.push([at, next]);
          continue;
        }
        before[next] = at;
        shore.push(next);
      }
    }
    shore = [];
    for (const [at, next] of over) {
      if (before[next]! >= 0) continue;
      before[next] = at;
      shore.push(next);
    }
  }
  const known = new Map<number, readonly (readonly [string, string])[]>();
  return (province) => {
    const start = number.get(province)!;
    let lanes = known.get(start);
    if (!lanes) {
      const found: [string, string][] = [];
      for (let at = start; before[at]! >= 0 && before[at] !== at; at = before[at]!) {
        const from = ids[before[at]!]!;
        if (provinces[from]!.sea?.includes(ids[at]!)) found.push([from, ids[at]!]);
      }
      known.set(start, (lanes = found));
    }
    return lanes;
  };
}

/* ---------- Whose sea it is ---------- */

export interface SeaZone {
  readonly id: string;
  /** Where its name is, and how large the letters are, in map units. */
  readonly at: Point;
  readonly size: number;
  /** The provinces with a port on it. */
  readonly ports: readonly string[];
}

const zones = new WeakMap<WorldShapes, readonly SeaZone[]>();

/** The named seas with ports. Each lane belongs to the sea whose name is closest to its middle, and its two ends are ports of that sea. */
export function seaZones(world: World, shapes: WorldShapes): readonly SeaZone[] {
  let found = zones.get(shapes);
  if (found) return found;
  const names = Object.entries(seas).map(([id, [lon, lat, size]]) => ({ id, size, at: shapes.place(lon, lat), ports: new Set<string>() }))
    .filter(({ at }) => at.x >= 0 && at.y >= 0 && at.x <= shapes.width && at.y <= shapes.height);
  if (names.length > 0) for (const { a, b, from, to } of watersOf(world, shapes).lanes) {
    const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
    const away = ({ at }: { readonly at: Point }): number => {
      const near = seenFrom(shapes, middle, at);
      return Math.hypot(near.x - middle.x, near.y - middle.y);
    };
    const { ports } = names.reduce((best, zone) => (away(zone) < away(best) ? zone : best));
    ports.add(a).add(b);
  }
  found = names.filter(({ ports }) => ports.size > 0).map(({ ports, ...zone }) => ({ ...zone, ports: [...ports] }));
  zones.set(shapes, found);
  return found;
}

export interface Presence {
  readonly zone: SeaZone;
  /** The country with the most ports, of the faction that has the most, and how many that faction has. */
  readonly side: string;
  readonly ports: number;
  /** The same for the strongest of its enemies there, or null when nobody disputes the sea. */
  readonly rival: string | null;
}

let ruled: { readonly from: readonly unknown[]; readonly presence: readonly Presence[] } | null = null;

/** Whose ports lie around each sea. There are no fleets in the rules, so this is all there is to say about it. */
export function presenceOf(state: Pick<CampaignState, 'holders' | 'factions' | 'wars'>, world: World, shapes: WorldShapes): readonly Presence[] {
  const { holders, factions, wars } = state;
  const from = [shapes, holders, factions, wars];
  if (ruled && from.every((part, i) => part === ruled!.from[i])) return ruled.presence;
  const presence = seaZones(world, shapes).map((zone): Presence => {
    const blocs = new Map<string, Map<string, number>>();
    for (const port of zone.ports) {
      const side = holders[port]!;
      const key = factions[side] ?? side;
      let bloc = blocs.get(key);
      if (!bloc) blocs.set(key, (bloc = new Map()));
      bloc.set(side, (bloc.get(side) ?? 0) + 1);
    }
    const ranked = [...blocs.values()].map((bloc) => ({
      sides: [...bloc.keys()], ports: [...bloc.values()].reduce((sum, count) => sum + count, 0), first: [...bloc].reduce((a, b) => (b[1] > a[1] ? b : a))[0],
    })).toSorted((a, b) => b.ports - a.ports || (a.first < b.first ? -1 : 1));
    const [strongest] = ranked as [(typeof ranked)[number]];
    const rival = ranked.find(({ sides }) => sides.some((other) => strongest.sides.some((side) => areEnemies(state, side, other))));
    return { zone, side: strongest.first, ports: strongest.ports, rival: rival?.first ?? null };
  });
  ruled = { from, presence };
  return presence;
}

/* ---------- Where there is room for them ---------- */

const written = new WeakMap<WorldShapes, readonly Rect[]>();
/** Whoever writes the names says where they are, and everything else that marks have to keep clear of, in pixels of the screen. */
export const keepWritten = (shapes: WorldShapes, boxes: readonly Rect[]): void => { written.set(shapes, boxes); };
export const writtenOn = (shapes: WorldShapes): readonly Rect[] => written.get(shapes) ?? [];

/** A mark that looks for a place: all of them in the order in which it likes them, as its middle. */
export interface Wish {
  readonly key: string;
  readonly spots: readonly Point[];
  readonly width: number;
  readonly height: number;
  /** What else a place has to be, such as on the water. Asked last, because it takes longest. */
  readonly fits?: (spot: Point) => boolean;
}

/**
 * Finds room for marks, those that matter most first. One that has a place stays there while it is free, or it would hop about as
 * names and armies move. One that finds none is left out: it comes back as the map gets closer.
 */
export function placeMarks(wishes: readonly Wish[], taken: readonly Rect[], before: ReadonlyMap<string, number>): Map<string, number> {
  const placed = new Map<string, number>();
  const boxes: Rect[] = [];
  for (const { key, spots, width, height, fits } of wishes) {
    const boxAt = (at: Point): Rect => ({ x: at.x - width / 2, y: at.y - height / 2, width, height });
    const isFree = (at: Point | undefined): boolean => {
      if (!at) return false;
      const box = boxAt(at);
      return !taken.some((other) => meet(other, box)) && !boxes.some((other) => meet(other, box)) && (!fits || fits(at));
    };
    const last = before.get(key);
    const chosen = last !== undefined && isFree(spots[last]) ? last : spots.findIndex(isFree);
    if (chosen < 0) continue;
    placed.set(key, chosen);
    boxes.push(boxAt(spots[chosen]!));
  }
  return placed;
}
