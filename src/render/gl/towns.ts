import { locate } from '../../../data/map/projection';
import type { Place } from '../../../data/map/scenery';
import type { Point } from '../../core/hex';
import type { Kind } from './sceneryAtlas';
import { boxes } from './sceneryAtlas';
import { HOUSES, LONGER, LOT } from './shaders/scenery';

/*
 * How towns are built: how far they reach, where each house stands and what it looks like, and where factories and harbors find
 * room. Always the same for the same place, so nothing of it is stored anywhere. (Package D.)
 */

/** From its middle to its edge, in map units, for the sizes of data/map/scenery.ts. The large ones are a little larger than in life, the small ones much. */
const REACH: Readonly<Record<Place['size'], number>> = { 0: 2.6, 1: 4.2, 2: 7, 3: 10, 4: 13.5, 5: 18 };

export interface Town {
  readonly at: Point;
  readonly reach: number;
  /** Of its main street, in radians. */
  readonly turn: number;
  /** From 0 to 6.28. Everything about it that is chance comes from this. */
  readonly seed: number;
  readonly size: Place['size'];
  readonly style: Style;
}

type Rgb = readonly [red: number, green: number, blue: number];

/** One thing that stands on the map. */
export interface Building {
  readonly at: Point;
  readonly kind: Kind;
  /** Which picture of its kind. */
  readonly picture: number;
  /** Next to the size that it has in the atlas. */
  readonly size: number;
  /** When it comes up, from 0 for the first ones to 1. */
  readonly late: number;
  readonly roof: Rgb;
  readonly wall: Rgb;
}

/** The same number from 0 to 1 every time for the same ones. */
export function chance(a: number, b = 0, c = 0): number {
  const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return x - Math.floor(x);
}

/* ---------- What houses look like in each part of the world ---------- */

interface Style {
  readonly roofs: readonly string[];
  readonly walls: readonly string[];
  /** Small houses at the edge of a town, and larger ones in its middle. */
  readonly small: Kind;
  readonly large: Kind;
  /** What stands in the middle, if anything. */
  readonly landmark: Kind | null;
}

const styles = {
  tiles: { roofs: ['#b0644a', '#a3573f', '#94503e', '#ab7052', '#8a4a3a'], walls: ['#d8cbb0', '#cfc0a2', '#e0d6c0'], small: 'gable', large: 'block', landmark: 'church' },
  slate: { roofs: ['#7a7c80', '#6b6f75', '#8d6a58', '#77706a', '#9a5b48'], walls: ['#cdc3b0', '#b99e84', '#d6cdbb'], small: 'gable', large: 'block', landmark: 'church' },
  timber: { roofs: ['#76695a', '#6a7460', '#87604a', '#7d7466', '#94614a'], walls: ['#b69c76', '#a58a66', '#cbbf9f'], small: 'hut', large: 'block', landmark: 'onion' },
  clay: { roofs: ['#cdb48c', '#c3a87f', '#d6c19b', '#bfa27a'], walls: ['#dcc9a2', '#d2bb90', '#e4d6b6'], small: 'flat', large: 'flat', landmark: 'dome' },
  asia: { roofs: ['#5d6165', '#6b6259', '#54585a', '#7a6552'], walls: ['#cbbd9d', '#b7a482', '#d5cab0'], small: 'hut', large: 'gable', landmark: null },
} as const satisfies Record<string, Style>;

function styleAt(lon: number, lat: number): Style {
  if (lon > -20 && lon < 78 && lat > 5 && lat < (lon > 25 && lon < 46 ? 38 : lon > 46 ? 41 : 36.3)) return styles.clay;
  if (lon > 78 && lon < 180 && lat < 50) return lon < 92 ? styles.clay : styles.asia;
  if (lon > 27 && lat > 42) return styles.timber;
  if ((lat > 49.5 && lon < 4) || lat > 56 || (lon < 5 && lon > -5 && lat > 46.5)) return styles.slate;
  return lon < -30 && lat > 24 ? styles.slate : styles.tiles;
}

const rgbOf = (color: string): Rgb => {
  const all = parseInt(color.slice(1), 16);
  return [(all >> 16) & 255, (all >> 8) & 255, all & 255];
};
/** One of the colors, a little lighter or darker. */
const oneOf = (colors: readonly string[], luck: number, tone: number): Rgb => {
  const color = rgbOf(colors[Math.floor(luck * colors.length)]!);
  return color.map((part) => Math.min(Math.round(part * (0.9 + 0.2 * tone)), 255)) as unknown as Rgb;
};
/** What a town looks like from far above. */
export const roofOf = ({ style, seed }: Town): Rgb => oneOf(style.roofs, chance(seed, 1), 0.5);

/* ---------- Towns ---------- */

/** `origin` is where the map lies on that of the whole world. */
export function townOf({ at, size, turn }: Place, origin: Point): Town {
  const seed = chance(at.x, at.y) * 2 * Math.PI;
  return {
    at: { x: at.x - origin.x, y: at.y - origin.y }, reach: REACH[size] * (0.92 + 0.16 * chance(seed, 3)), turn: (turn * Math.PI) / 180, seed, size, style: styleAt(...locate(at.x, at.y)),
  };
}

/** How far a town reaches in a direction from its middle, along its main street and across, as a share of `reach`. The shader has the same. */
function outlineAt(along: number, across: number, seed: number): number {
  const turn = Math.atan2(across, along / LONGER);
  return 1 + 0.17 * Math.sin(2 * turn + seed) + 0.11 * Math.sin(3 * turn + seed * 2.3) + 0.08 * Math.sin(5 * turn + seed * 4.1);
}

/** How deep inside of a town a spot is: 1 in its middle, 0 at its edge. */
export const insideOf = ({ reach, seed }: Town, along: number, across: number): number => 1 - Math.hypot(along / LONGER, across) / (reach * outlineAt(along, across, seed));

/** The same for a spot on the map. */
export function depthIn(town: Town, { x, y }: Point): number {
  const [dx, dy, cos, sin] = [x - town.at.x, y - town.at.y, Math.cos(town.turn), Math.sin(town.turn)];
  return insideOf(town, dx * cos + dy * sin, dy * cos - dx * sin);
}

/** Whether a house has room at a spot: `room` is how much it needs around it. */
export type IsFree = (spot: Point, room: number) => boolean;

const EIGHTH = Math.PI / 8;
/** Which picture looks as if turned like this. */
const pictureFor = (kind: Kind, turn: number): number => {
  const step = kind === 'church' ? Math.PI / 4 : kind === 'onion' || kind === 'dome' ? Math.PI / 2 : EIGHTH;
  const count = boxes[kind].length;
  return ((Math.round(turn / step) % count) + count) % count;
};

/** All houses of a town, on the places that its ground plan has for them. */
export function housesOf(town: Town, isFree: IsFree): Building[] {
  const { at, reach, turn, seed, size, style } = town;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const [columns, rows] = [Math.ceil((reach * LONGER * 1.3) / LOT.along), Math.ceil((reach * 1.3) / LOT.across)];
  const houses: Building[] = [];
  for (let row = -rows; row < rows; row++) {
    for (let column = -columns; column < columns; column++) {
      const [along, across] = [(column + 0.5) * LOT.along, (row + 0.5) * LOT.across];
      const inside = insideOf(town, along, across);
      const luck = chance(seed, column, row);
      // Toward the edge there are gaps between them.
      if (inside < 0.03 || luck < 0.24 * (1 - inside)) continue;
      const [aside, back] = [(chance(luck, 1) - 0.5) * 0.35, (chance(luck, 2) - 0.5) * 0.3];
      const [u, v] = [along + aside, across + back];
      const spot = { x: at.x + u * cos - v * sin, y: at.y + u * sin + v * cos };
      const isMiddle = style.landmark !== null && ((column === 0 && row === 0) || (size > 3 && luck > 0.965 && inside > 0.25));
      if (!isFree(spot, isMiddle ? 0.9 : 0.5)) continue;
      const kind = isMiddle ? style.landmark! : size > 1 && inside > 0.3 + 0.35 * chance(luck, 3) - size * 0.05 ? style.large : style.small;
      // Some stand across the street. The other side of a corner does as well.
      const across90 = chance(luck, 4) < 0.22 || (column % HOUSES === 0 && chance(luck, 5) < 0.4);
      houses.push({
        at: spot, kind, picture: pictureFor(kind, turn + (across90 && !isMiddle ? Math.PI / 2 : 0)),
        size: isMiddle ? 0.72 + 0.07 * size : (0.84 + 0.2 * chance(luck, 6)) * (kind === 'block' ? 0.72 + 0.05 * size : 1),
        // The middle comes first, and then street after street.
        late: isMiddle ? 0 : Math.min(Math.max(0.75 * (1 - inside) + 0.25 * chance(luck, 7), 0), 1),
        roof: isMiddle ? rgbOf(style.landmark === 'onion' ? '#7f8f78' : style.landmark === 'dome' ? '#8fa59a' : '#64706c') : oneOf(style.roofs, chance(luck, 8), chance(luck, 9)),
        wall: oneOf(isMiddle ? ['#e2d9c4'] : style.walls, chance(luck, 10), chance(luck, 11)),
      });
    }
  }
  return houses;
}

/* ---------- Industry ---------- */

/** How many works stand beside a city that has so many factories. */
export const worksFor = (factories: number): number => (factories <= 0 ? 0 : factories < 4 ? 1 : factories < 9 ? 2 : factories < 15 ? 3 : 4);

const FACTORY = { roof: '#6d6660', walls: ['#a8674f', '#9a5e4a', '#a98a6c'] } as const;

/** Beside the city, first along its rail, wherever there is land and nothing else. */
export function worksOf(town: Town, count: number, isFree: IsFree): Building[] {
  const works: Building[] = [];
  const { at, reach, turn, seed } = town;
  // Around the town, and then once more farther out
  for (let i = 0; i < 20 && works.length < count; i++) {
    const way = (i % 2) * Math.PI + (Math.floor(i / 2) % 5) * 0.62 * (chance(seed, i) < 0.5 ? 1 : -1) + 0.3;
    const [along, across] = [Math.cos(way) * LONGER, Math.sin(way)];
    const out = reach * outlineAt(along, across, seed) * (i < 10 ? 1 : 1.25) + 2.4;
    const [u, v] = [along * out, across * out];
    const spot = { x: at.x + u * Math.cos(turn) - v * Math.sin(turn), y: at.y + u * Math.sin(turn) + v * Math.cos(turn) };
    if (!isFree(spot, 2.6) || works.some((other) => Math.hypot(other.at.x - spot.x, (other.at.y - spot.y) * 1.3) < 5.2)) continue;
    const luck = chance(seed, i, 5);
    works.push({ at: spot, kind: 'factory', picture: Math.floor(luck * 4), size: 0.92 + 0.14 * chance(luck), late: Math.min(works.length * 0.3, 1), roof: oneOf([FACTORY.roof], 0, luck), wall: oneOf(FACTORY.walls, chance(luck, 2), 0.5) });
  }
  return works;
}

/** At the closest coast, with its cranes over the water. `coast` is a spot on the shore, seen from the city. */
export function harborOf({ at }: Town, coast: Point): Building {
  const way = Math.atan2(coast.y - at.y, coast.x - at.x);
  const picture = ((Math.round(way / (Math.PI / 2)) % 4) + 4) % 4;
  const toward = picture * (Math.PI / 2);
  return {
    at: { x: coast.x - Math.cos(toward) * 1.1, y: coast.y - Math.sin(toward) * 0.8 }, kind: 'harbor', picture, size: 0.95, late: 0.15,
    roof: [112, 98, 88], wall: [186, 176, 158],
  };
}
