import type { Point } from '../core/hex';
import type { Rect } from './camera';
import { buildAt, partsOf, placesOf, type Build } from './formations';
import { sharedArea } from './layer';
import { isFar } from './overview';
import { SIGN, SIGN_HIGH, SIGN_TOP } from './pieces';
import { gather, type Counter } from './stands';
import { wingsOf, type WorldScene } from './worldView';

/*
 * The small signs over an army: the plate of its air base with how many wings it has, and that it gets no supply. Armies stand close together at a front, so
 * a sign goes where it covers no plate, no battle and no other sign, and it lies above all of them. Whoever draws them, and
 * whoever writes names, asks here where they are.
 */

export interface Badge {
  readonly counter: Counter;
  readonly kind: 'wings' | 'hunger';
  /** How many wings. */
  readonly count: number;
  /** Its middle, from where the counter stands, in map units. */
  readonly aside: Point;
  /** Pixels for each unit of the drawings. */
  readonly size: number;
  /** Its room on the map, when the counter stands where it belongs. */
  readonly room: Rect;
}

/** Width and height of the signs, in the units of pieces.ts. */
export const [WINGS_WIDE, WINGS_HIGH, HUNGER_WIDE] = [19.4, 12.4, 16.5] as const;

/** They grow with their army, but can be read from far away and do not become larger than its own number. */
const [LEAST, MOST] = [1.12, 1.7];
/** The middle of a plane beside its army, in the units of pieces.ts, before a formation pushes it outward. Like `drawPlane`. */
const PLANE: Point = { x: -17, y: -12 };

/** Where the plate of an air base may be next to the plane that flies there close up, as shares of its own width and height. The first is the best. */
const BY_PLANE: readonly (readonly [x: number, y: number])[] = [[-0.55, -0.72], [0, -1.05], [-1.05, 0], [0.8, -0.95], [-0.95, 0.75], [-0.4, -1.75], [-1.7, -0.6]];
/**
 * And if there is no room, around the army: a spot in the units of pieces.ts, and how far from there, as shares of its own width and
 * height. Above the right end of the plate, over the heads, right and left of the plate, and below it.
 */
const BY_ARMY: readonly (readonly [x: number, y: number, aside: number, down: number])[] =
  [[14, SIGN_TOP, 0.3, -0.62], [14, SIGN_TOP, 0.3, -1.5], [0, -20, 0, -0.5], [SIGN / 2, SIGN_TOP, 0.56, 0.6], [-SIGN / 2, SIGN_TOP, -0.56, 0.6], [0, SIGN_TOP + SIGN_HIGH, 0, 0.6]];
/** How much better another place has to be before a sign goes there. While armies march, it would hop about. */
const STAYS = 0.12;

/** For scenes that say nothing about supplies */
const NOBODY: ReadonlySet<string> = new Set();

interface Kept {
  readonly from: readonly unknown[];
  readonly badges: readonly Badge[];
}
const kept = new WeakMap<readonly Counter[], Kept>();
/** The place that each sign had the last time. */
let before = new Map<string, number>();

/** All signs of the map. `battles` are the rooms of the marks of battles, which are there first. */
export function badgesOf({ world, stands, camera: { scale }, hungry = NOBODY }: WorldScene, battles: readonly Rect[], formations: boolean): readonly Badge[] {
  // The small models from far away have no room for more than their number.
  if (isFar({ scale })) return [];
  const counters = gather(stands, scale);
  const from = [scale, formations, [...hungry].join(), JSON.stringify(battles)];
  const known = kept.get(counters);
  if (known && from.every((part, i) => part === known.from[i])) return known.badges;

  const build = buildAt(scale, formations);
  const css = build.size * scale;
  const size = Math.min(Math.max(css, LEAST), MOST);
  const sign = partsOf(1, build)[0]!;
  const plates = counters.map(({ at }): Rect => ({
    x: at.x + sign.x * build.size, y: at.y + sign.y * build.size, width: sign.width * build.size, height: sign.height * build.size,
  }));
  const found: Badge[] = [];
  const now = new Map<string, number>();
  /** `places` are in pixels. */
  const put = (counter: Counter, kind: Badge['kind'], count: number, wide: number, high: number, places: readonly Point[]): void => {
    const { at, key } = counter;
    const [width, height] = [(wide * size) / scale, (high * size) / scale];
    const rooms = places.map(({ x, y }): Rect => ({ x: at.x + x / scale - width / 2, y: at.y + y / scale - height / 2, width, height }));
    const isNear = (box: Rect) => Math.abs(box.x + box.width / 2 - at.x) < 110 / scale + box.width && Math.abs(box.y + box.height / 2 - at.y) < 110 / scale + box.height;
    const others = [...plates.filter(isNear), ...battles.filter(isNear), ...found.map(({ room }) => room).filter(isNear)];
    const harms = rooms.map((room, i) => i * 0.03 + others.reduce((sum, other) => sum + sharedArea(other, room), 0) * (3 / (width * height)));
    const best = harms.indexOf(Math.min(...harms));
    const last = before.get(`${kind} ${key}`);
    const chosen = last !== undefined && harms[last]! <= harms[best]! + STAYS ? last : best;
    now.set(`${kind} ${key}`, chosen);
    found.push({ counter, kind, count, size, aside: { x: places[chosen]!.x / scale, y: places[chosen]!.y / scale }, room: rooms[chosen]! });
  };
  const byArmy = (wide: number, high: number) => BY_ARMY.map(([x, y, aside, down]) => ({ x: x * css + aside * wide * size, y: y * css + down * high * size }));
  // The largest army chooses first.
  for (const counter of counters.toSorted((a, b) => b.units.length - a.units.length || (a.key < b.key ? -1 : 1))) {
    const wings = wingsOf({ world }, counter).length;
    if (wings > 0) {
      const { aside, up } = shoulderOf(counter.units.length, build);
      const plane = { x: (PLANE.x - aside) * css, y: (PLANE.y + up) * css };
      put(counter, 'wings', wings, WINGS_WIDE, WINGS_HIGH, [
        // Before the planes fly there, it has their place.
        ...(build.open < 0.5 ? [{ x: plane.x + 2 * css, y: plane.y }] : []),
        ...BY_PLANE.map(([x, y]) => ({ x: plane.x + x * WINGS_WIDE * size, y: plane.y + y * WINGS_HIGH * size })),
        ...byArmy(WINGS_WIDE, WINGS_HIGH),
      ]);
    }
    if (hungry.size > 0 && counter.parts.some(({ key }) => hungry.has(key))) {
      put(counter, 'hunger', 0, HUNGER_WIDE, HUNGER_WIDE, byArmy(HUNGER_WIDE, HUNGER_WIDE));
    }
  }
  before = now;
  kept.set(counters, { from, badges: found });
  return found;
}

/** How far a formation pushes its planes outward and up, so that they fly beside all of it and not only beside its first model. */
export function shoulderOf(units: number, build: Build): { readonly aside: number; readonly up: number } {
  const { spots } = placesOf(units, build);
  return { aside: Math.max(...spots.map(({ x }) => x)) * 0.7, up: Math.min(...spots.map(({ y }) => y)) * 0.8 };
}
