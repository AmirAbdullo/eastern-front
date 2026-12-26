import type { Point } from '../../core/hex';
import type { Rect } from '../camera';

/*
 * Where the name of a country can lie, and which of these places is the best one now. A name knows many of them: along the whole
 * land, over a part of it, and in smaller letters. So it can give way to armies and cities.
 */

export interface Room {
  /** Spots all over the land, on a grid. */
  readonly points: readonly Point[];
  /** From one spot to the next. */
  readonly step: number;
  readonly has: (at: Point) => boolean;
}

/** A line that bends once: y = a x² + b x + c, along an axis that is turned. */
export interface Spine {
  readonly at: Point;
  readonly turn: number;
  readonly bend: number;
  readonly long: number;
  readonly thick: number;
}

/** One place for a name. */
export interface Spot extends Omit<Spine, 'thick'> {
  /** Height of the letters, in map units, and the room between them. */
  readonly size: number;
  readonly spacing: number;
  /** How good it is when nothing is in the way: 1 is the best that this land has. */
  readonly worth: number;
  /** The box around each letter. */
  readonly letters: readonly Rect[];
}

/** What a name is made of: how wide each letter is up to the next one, for letters of size 1. */
export type Widths = readonly number[];
const sum = (widths: Widths): number => widths.reduce((total, part) => total + part, 0);

/** Does all steps of some work at once. Whoever has no time for that takes a few of them in each frame. */
export function finish<T>(steps: Generator<unknown, T>): T {
  let next = steps.next();
  while (!next.done) next = steps.next();
  return next.value;
}

/* ---------- Letters on a line ---------- */

/** Where each letter stands, as seen from the middle of the name, and how far it is turned. */
export function lettersOn({ turn, bend, long, size, spacing }: Pick<Spot, 'turn' | 'bend' | 'long' | 'size' | 'spacing'>, widths: Widths): (Point & { tilt: number; width: number })[] {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  let left = -(sum(widths) * size + spacing * (widths.length - 1)) / 2;
  return widths.map((share) => {
    const width = share * size;
    const along = left + width / 2;
    left += width + spacing;
    const u = (along * 2) / long;
    const y = bend * u * u;
    return { x: along * cos - y * sin, y: along * sin + y * cos, tilt: Math.atan((bend * 4 * u) / long) + turn, width };
  });
}

/** Capitals are so high, as a share of the size of the font. */
const CAPITAL = 0.74;

/** The box around each letter of a name. */
export const boxesOf = (spot: Omit<Spot, 'letters' | 'worth'>, widths: Widths): Rect[] => lettersOn(spot, widths).map(({ x, y, tilt, width }) => {
  const [cos, sin] = [Math.abs(Math.cos(tilt)), Math.abs(Math.sin(tilt))];
  const high = spot.size * CAPITAL;
  const [wide, tall] = [width * cos + high * sin, width * sin + high * cos];
  return { x: spot.at.x + x - wide / 2, y: spot.at.y + y - tall / 2, width: wide, height: tall };
});

/* ---------- The backbone of some land ---------- */

function middleOf(spots: readonly Point[]): Point {
  const total = spots.reduce((a, b) => ({ x: a.x + b.x, y: a.y + b.y }), { x: 0, y: 0 });
  return { x: total.x / spots.length, y: total.y / spots.length };
}

/** Which way some spots stretch. */
function turnOf(spots: readonly Point[]): number {
  const mean = middleOf(spots);
  let [xx, xy, yy] = [0, 0, 0];
  for (const { x, y } of spots) [xx, xy, yy] = [xx + (x - mean.x) ** 2, xy + (x - mean.x) * (y - mean.y), yy + (y - mean.y) ** 2];
  // Names lie flat unless the land clearly does not.
  return Math.min(Math.max(Math.atan2(2 * xy, xx * 1.5 - yy) / 2, -1.1), 1.1);
}

/** The backbone of some land: how it bends, and how much room there is. */
function spineOf(spots: readonly Point[], step: number, turn: number): Spine {
  const mean = middleOf(spots);
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const flat = spots.map(({ x, y }): Point => ({ x: (x - mean.x) * cos + (y - mean.y) * sin, y: -(x - mean.x) * sin + (y - mean.y) * cos })).toSorted((a, b) => a.x - b.x);
  const [from, to] = [flat[Math.floor(flat.length * 0.05)]!.x, flat[Math.floor(flat.length * 0.95)]!.x];
  const long = Math.max(to - from, step);
  // The middle of the land in seven slices, and how high most of them are
  const slices = Array.from({ length: 7 }, (_, i) => {
    const inside = flat.filter(({ x }) => x >= from + (long * i) / 7 && x <= from + (long * (i + 1)) / 7).map(({ y }) => y).toSorted((a, b) => a - b);
    if (inside.length === 0) return null;
    return { x: from + (long * (i + 0.5)) / 7, y: inside[Math.floor(inside.length / 2)]!, high: inside[Math.floor(inside.length * 0.92)]! - inside[Math.floor(inside.length * 0.08)]! + step };
  }).filter((slice) => slice !== null);
  const thick = slices.map(({ high }) => high).toSorted((a, b) => a - b)[Math.floor(slices.length / 2)]!;
  const middle = (from + to) / 2;
  // The best bend through the slices: least squares for y = a (x - middle)² + c
  const us = slices.map(({ x }) => ((x - middle) / long) ** 2 * 4);
  const [mu, mv] = [us.reduce((a, b) => a + b, 0) / us.length, slices.reduce((total, { y }) => total + y, 0) / us.length];
  const over = us.reduce((total, u, i) => total + (u - mu) * (slices[i]!.y - mv), 0);
  const under = us.reduce((total, u) => total + (u - mu) ** 2, 0) || 1;
  const bend = Math.min(Math.max(over / under, -long * 0.11), long * 0.11);
  const lift = mv - bend * mu;
  return { at: { x: mean.x + middle * cos - lift * sin, y: mean.y + middle * sin + lift * cos }, turn, bend, long, thick };
}

/* ---------- Places for one name ---------- */

/** Letters are never higher than this, in map units. */
const LARGEST = 330;
/** Smaller letters than the best place has, as a share of those. */
const SMALLER = [0.84, 0.7, 0.58, 0.47] as const;
/** How far a smaller name goes along the land and across it, as a share of the room it has. */
const ALONG = [-0.95, -0.5, 0, 0.5, 0.95] as const;
const ACROSS = [-0.9, -0.45, 0, 0.45, 0.9] as const;
/** So much of a name that went aside has to lie on the land. Where nothing else fits, the first one of a land may reach over the coast. */
const ON_LAND = 0.96;
/** A name that shows stays while so much of it is on the land. */
const STILL_ON_LAND = 0.8;
/** So many places are kept for each size. The large ones alone would all be in the middle of the land, where the armies are as well. */
const MANY = 18;

/** How a name fits on a backbone: the size of its letters, and the room between them. */
function fit(letters: number, natural: number, { thick, long }: Spine): { size: number; spacing: number } {
  const size = Math.min(thick * 0.36, (long * 0.8) / (natural + 0.1 * letters), LARGEST);
  return { size, spacing: Math.min(Math.max((long * 0.74 - natural * size) / Math.max(letters - 1, 1), size * 0.08), size * 0.7) };
}

/** How much of a name lies on the land, from 0 to 1. Looks along the feet and the heads of its letters. */
export function onLand({ has }: Room, { at, turn, bend, long, size, spacing }: Omit<Spot, 'worth' | 'letters'>, widths: Widths): number {
  const half = (sum(widths) * size + spacing * (widths.length - 1)) / 2;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  let inside = 0;
  for (let i = 0; i <= 12; i++) for (const up of [-0.35, 0.35]) {
    const x = half * (i / 6 - 1);
    const y = bend * ((x * 2) / long) ** 2 + up * size;
    if (has({ x: at.x + x * cos - y * sin, y: at.y + x * sin + y * cos })) inside++;
  }
  return inside / 26;
}

/** How good a place is, before it is known what the best one of its land is. Small letters are worse, but not as much as they are smaller. */
const worthOf = (size: number, inside: number, turn: number): number => size ** 0.8 * inside ** 4 * (1 - 0.28 * Math.abs(turn));

/** Two places that nobody would tell apart. */
const isSame = (a: Spot, b: Spot): boolean => {
  const near = Math.max(a.size, b.size) * 0.55;
  return Math.abs(a.at.x - b.at.x) < near && Math.abs(a.at.y - b.at.y) < near && Math.abs(a.turn - b.turn) < 0.2 && Math.abs(a.size / b.size - 1) < 0.1;
};

/** Tries the whole land and parts of it, along its length and flat, in large letters and in small ones. The best place comes first. */
export function* placesFor(room: Room, widths: Widths): Generator<void, Spot[]> {
  const { points, step } = room;
  if (points.length < 6) return [];
  const natural = sum(widths);
  const turn = turnOf(points);
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const sorted = points.toSorted((a, b) => a.x * cos + a.y * sin - b.x * cos - b.y * sin);
  const parts = [[0, 1], [0, 0.62], [0.38, 1], [0.2, 0.8], [0, 0.4], [0.3, 0.7], [0.6, 1]].map(([a, b]) => sorted.slice(Math.floor(sorted.length * a!), Math.ceil(sorted.length * b!)));
  const found: Omit<Spot, 'letters'>[] = [];
  for (const part of parts) {
    if (part.length < 6) continue;
    const own = turnOf(part);
    for (const way of new Set([own, own / 2, 0])) {
      const spine = spineOf(part, step, way);
      const { at, bend, long, thick } = spine;
      const first = { at, turn: way, bend, long, ...fit(widths.length, natural, spine) };
      const whole = onLand(room, first, widths);
      if (whole > 0) found.push({ ...first, worth: worthOf(first.size, whole, way) });
      const [c, s] = [Math.cos(way), Math.sin(way)];
      for (const share of SMALLER) {
        const size = first.size * share;
        const spacing = Math.min(first.spacing, size * 0.35);
        const [free, high] = [(long - natural * size - spacing * (widths.length - 1)) / 2, (thick - size) / 2];
        for (const along of ALONG) for (const across of ACROSS) {
          const [x, y] = [along * Math.max(free, 0), across * Math.max(high, 0)];
          const spot = { at: { x: at.x + x * c - y * s, y: at.y + x * s + y * c }, turn: way, bend, long, size, spacing };
          const inside = onLand(room, spot, widths);
          if (inside >= ON_LAND) found.push({ ...spot, worth: worthOf(size, inside, way) });
        }
      }
      yield;
    }
  }
  found.sort((a, b) => b.worth - a.worth);
  const best = found[0]?.worth ?? 1;
  const largest = found[0]?.size ?? 1;
  const kept: Spot[] = [];
  const counts = new Map<number, number>();
  for (const place of found) {
    const kind = Math.round((place.size / largest) * 7);
    const count = counts.get(kind) ?? 0;
    if (count === MANY) continue;
    const spot = { ...place, worth: place.worth / best, letters: [] as Rect[] };
    if (kept.some((other) => isSame(spot, other))) continue;
    kept.push(spot);
    counts.set(kind, count + 1);
  }
  return kept.map((spot) => ({ ...spot, letters: boxesOf(spot, widths) }));
}

export const isStillOnLand = (room: Room, spot: Spot, widths: Widths): boolean => onLand(room, spot, widths) >= STILL_ON_LAND;

/** The same place, now that the land has another shape, or null when the name would no longer lie on it. A name should not move because of a village. */
export function stillFits(room: Room, spot: Spot, best: Spot, widths: Widths): Spot | null {
  if (!isStillOnLand(room, spot, widths)) return null;
  const inside = onLand(room, spot, widths);
  return { ...spot, worth: Math.min(worthOf(spot.size, inside, spot.turn) / worthOf(best.size, onLand(room, best, widths), best.turn), 1) };
}

/** Places right beside one, up to a little more than the height of its letters away. The others are far apart, and a small step may already free a letter. */
export function besides(spot: Spot): Spot[] {
  const steps = [-1.2, -0.7, -0.35, 0, 0.35, 0.7, 1.2];
  return steps.flatMap((down) => steps.filter((right) => right !== 0 || down !== 0).map((right) => {
    const [x, y] = [right * spot.size, down * spot.size];
    return { ...spot, at: { x: spot.at.x + x, y: spot.at.y + y }, letters: spot.letters.map((letter) => ({ ...letter, x: letter.x + x, y: letter.y + y })) };
  }));
}

/* ---------- Places for a name that is repeated over a very large country ---------- */

/** The land is cut into fields of this size in map units, with one name in each. At the zoom of the front, a field is about a third of a large screen. */
const FIELD = { x: 1300, y: 950 };
/** A field needs so much land of the country, as a share of it. */
const LEAST = 0.3;
/** So many places are kept in each, and none closer to another one than this share of the height of the letters. */
const IN_FIELD = 60;
const CLOSE = 0.6;

/** Two names close to each other would look like a mistake. */
export const isApart = (a: Point, b: Point, width: number): boolean => Math.abs(a.x - b.x) > Math.max(width * 1.3, FIELD.x * 0.5) || Math.abs(a.y - b.y) > FIELD.y * 0.5;

/** One of the fields: its name, which does not change when a border moves, and where a name can be in it, the best first. */
export interface Field {
  readonly key: string;
  readonly spots: readonly (Point & { readonly worth: number })[];
}

/** All places for the middle of a name of this size where it lies on the land from end to end. The best is close to the middle of the land in its field. */
export function* fieldsOver({ points, step, has }: Room, width: number, height: number): Generator<void, Field[]> {
  const fields = new Map<string, Point[]>();
  for (const at of points) {
    const key = `${Math.floor(at.x / FIELD.x)} ${Math.floor(at.y / FIELD.y)}`;
    const field = fields.get(key);
    if (field) field.push(at);
    else fields.set(key, [at]);
  }
  /** Looks at the whole name and not only at its ends, because a sea may lie in between. */
  const fits = ({ x, y }: Point): boolean => {
    const parts = Math.max(Math.ceil(width / step), 8);
    for (let i = 0; i <= parts; i++) for (const up of [-0.5, 0, 0.5]) if (!has({ x: x + width * (i / parts - 0.5), y: y + up * height })) return false;
    return true;
  };
  const found: Field[] = [];
  for (const [key, field] of fields) {
    if (field.length * step * step < LEAST * FIELD.x * FIELD.y) continue;
    const middle = middleOf(field);
    const far = ({ x, y }: Point): number => Math.hypot((x - middle.x) / FIELD.x, (y - middle.y) / FIELD.y);
    const spots: (Point & { worth: number })[] = [];
    for (const { x, y } of field.toSorted((a, b) => far(a) - far(b))) {
      if (spots.length === IN_FIELD) break;
      if (spots.some((other) => Math.abs(other.x - x) < height * CLOSE && Math.abs(other.y - y) < height * CLOSE) || !fits({ x, y })) continue;
      spots.push({ x, y, worth: 1 - 0.5 * Math.min(far({ x, y }), 1) });
    }
    if (spots.length > 0) found.push({ key, spots });
    yield;
  }
  return found;
}

/* ---------- What is in the way ---------- */

/** Something on the map that a name should not lie under, and how bad that would be: 1 or more for what hides it. */
export interface Thing extends Rect {
  readonly weight: number;
}

/** Says how much of a box is hidden, from 0 to 1. */
export type Cover = (box: Rect) => number;

export function coverOf(things: readonly Thing[], square: number): Cover {
  const squares = new Map<number, number[]>();
  const each = ({ x, y, width, height }: Rect, see: (key: number) => void): void => {
    for (let row = Math.floor(y / square); row <= Math.floor((y + height) / square); row++) {
      for (let column = Math.floor(x / square); column <= Math.floor((x + width) / square); column++) see(row * 65536 + column);
    }
  };
  things.forEach((thing, i) => {
    each(thing, (key) => {
      const list = squares.get(key);
      if (list) list.push(i);
      else squares.set(key, [i]);
    });
  });
  // One that lies in several squares counts once.
  const seen = new Int32Array(things.length);
  let turn = 0;
  return (box) => {
    turn++;
    let hidden = 0;
    each(box, (key) => {
      for (const i of squares.get(key) ?? []) {
        if (seen[i] === turn) continue;
        seen[i] = turn;
        const { x, y, width, height, weight } = things[i]!;
        const [across, down] = [Math.min(x + width, box.x + box.width) - Math.max(x, box.x), Math.min(y + height, box.y + box.height) - Math.max(y, box.y)];
        if (across > 0 && down > 0) hidden += across * down * weight;
      }
    });
    return Math.min(hidden / (box.width * box.height), 1);
  };
}

/** How much of the letter is hidden that is hidden the most. */
export const mostHidden = (cover: Cover, { letters }: Pick<Spot, 'letters'>): number => Math.max(...letters.map(cover));

/** What a place is worth with everything that lies on it. One letter that is gone is worse than a bit of each. */
export function worthUnder(cover: Cover, { worth, letters }: Pick<Spot, 'worth' | 'letters'>): number {
  let [total, most] = [0, 0];
  for (const letter of letters) {
    const hidden = cover(letter);
    total += hidden;
    most = Math.max(most, hidden);
  }
  return worth * (1 - total / letters.length) ** 4 * (1 - 0.8 * Math.min(most * 1.3, 1));
}

/** Where a name should be: where it is, as long as no other place is `better` times as good. `worth` is what each place is worth now. */
export function bestSpot<T>(spots: readonly T[], now: T | null, better: number, worth: (spot: T) => number): T | null {
  let [best, most]: [T | null, number] = [now, now === null ? 0 : worth(now) * better + 0.02];
  for (const spot of spots) {
    const value = worth(spot);
    if (value > most) [best, most] = [spot, value];
  }
  return best;
}

/* ---------- Names of places that wait ---------- */

/** Where the name of a place is, or null when it does not show, and since when that should be otherwise. */
export interface Stay<T> {
  readonly place: T | null;
  /** Since when something lies on it. For one that is gone: since when it has had room again. */
  readonly since: number | null;
  /** Where that room is. */
  readonly next: T | null;
}

/** An army that marches by covers a name for less than this, in milliseconds. */
const COVERED = 500;
/** A name comes back after its room was free for so long. */
const FREE = 1500;

export interface Around<T> {
  /** Whether nothing lies on it, and it still belongs to its city: an army may have come or gone there. */
  readonly state: (place: T) => 'free' | 'covered' | 'astray';
  /** The best place that has room now, or null. It tries `first` before all others. */
  readonly find: (first: T | null) => T | null;
}

/**
 * Where a name is now. While the clock runs, armies march by all the time, and names that made way for each of them would blink
 * and hop. So they wait a little, unless the map itself moves (`atOnce`): then everything moves, and nobody sees it.
 */
export function stayOrGo<T>(before: Stay<T> | undefined, { state, find }: Around<T>, time: number, atOnce: boolean): Stay<T> {
  const old = before?.place ?? null;
  if (atOnce) return { place: find(old), since: null, next: null };
  if (old !== null) {
    const now = state(old);
    if (now === 'free') return { place: old, since: null, next: null };
    const since = before!.since ?? time;
    if (time - since < (now === 'covered' ? COVERED : FREE)) return { place: old, since, next: null };
    return { place: find(now === 'covered' ? old : null), since: null, next: null };
  }
  const waiting = before?.next ?? null;
  const next = find(waiting);
  if (next === null) return { place: null, since: null, next: null };
  // Another place that is free by chance is not one that stays free.
  const since = next === waiting ? before!.since! : time;
  return time - since < FREE ? { place: null, since, next } : { place: next, since: null, next: null };
}
