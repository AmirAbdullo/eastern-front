import { CanvasSource, Texture } from 'pixi.js';
import { abroad, pale } from '../../../data/map/abroad';
import { yearlyAt } from '../../../data/map/climate';
import { seas } from '../../../data/map/seas';
import { sea as water } from '../../../data/mapLook';
import type { CampaignState, World } from '../../core/campaign/types';
import type { Point } from '../../core/hex';
import { t } from '../../text';
import type { Rect } from '../camera';
import { placeOn } from '../battle/season';
import { landsOf, type Land } from '../overview';
import { boxOf, isInside, type WorldShapes } from '../regionShapes';
import { boxesOf, fieldsOver, lettersOn, isStillOnLand, placesFor, stillFits, type Room, type Spot, type Widths } from './spread';

/* Names as in a printed atlas: spaced capitals that follow the shape of the country, and seas in italics. */

export const SERIF = '"Libre Caslon Text", Georgia, serif';

/** A name as a picture, and how many map units each of its pixels is wide. So it zooms with the land. */
export interface Picture {
  readonly texture: Texture;
  readonly scale: number;
}

/** The name of a sea, or of a land outside the war. It always lies at the same spot. All sizes are in map units. */
export interface MapLabel {
  readonly id: string;
  readonly at: Point;
  /** Height of the letters. */
  readonly size: number;
  /** The box around each letter. */
  readonly letters: readonly Rect[];
  /** How much of the water under it is ice on a day of the year, from 0 to 1: under the middle and both ends of the name. */
  readonly iceOn: (day: number) => readonly number[];
  /** The same picture again when there is one. */
  readonly pictureOf: (water: Water) => Picture;
}

/** What the water under a name looks like: it is open, has ice on some of it, or on most. */
export type Water = 'open' | 'floes' | 'ice';

/** The name of a country over some of its land. Where it lies is decided in gl/names.ts, because armies and cities count for that. */
export interface CountryName {
  /** Stays the same while borders move. */
  readonly key: string;
  readonly side: string;
  readonly text: string;
  readonly widths: Widths;
  /** Where it can be, the best place first. */
  readonly spots: readonly Spot[];
  /** Whether it is one of the smaller names that are repeated over a very large country. They keep so far apart. */
  readonly repeats: { readonly width: number } | null;
  /** Letters of the large name, when there are smaller ones that take over from it close up, and 0 when there are none. */
  readonly giant: number;
  /** A place that it had before the border moved, as good as it is now, or null when it no longer lies on this land. */
  readonly again: (spot: Spot) => Spot | null;
}

function* roomOf(shapes: WorldShapes, ids: readonly string[]): Generator<void, Room> {
  const parts = ids.map((id) => shapes.regions.get(id)!);
  const boxes = parts.map(boxOf);
  const [left, top] = [Math.min(...boxes.map(({ x }) => x)), Math.min(...boxes.map(({ y }) => y))];
  const [right, bottom] = [Math.max(...boxes.map(({ x, width }) => x + width)), Math.max(...boxes.map(({ y, height }) => y + height))];
  const step = Math.max(Math.sqrt(((right - left) * (bottom - top)) / 900), 5);
  const points: Point[] = [];
  const columns = Math.ceil((right - left) / step) + 1;
  const cells = new Uint8Array(columns * (Math.ceil((bottom - top) / step) + 1));
  const cellOf = ({ x, y }: Point): number => {
    const [column, row] = [Math.floor((x - left) / step), Math.floor((y - top) / step)];
    return column < 0 || row < 0 || column >= columns ? -1 : row * columns + column;
  };
  let row = 0;
  for (let y = top + step / 2; y < bottom; y += step) {
    if (++row % 4 === 0) yield;
    for (let x = left + step / 2; x < right; x += step) {
      const spot = { x, y };
      if (shapes.groundAt(spot) === 'water') continue;
      if (!parts.some(({ outline }, i) => {
        const box = boxes[i]!;
        return x > box.x && y > box.y && x < box.x + box.width && y < box.y + box.height && isInside(outline, spot);
      })) continue;
      points.push(spot);
      cells[cellOf(spot)] = 1;
    }
  }
  return { points, step, has: (at) => cells[cellOf(at)] === 1 };
}

const paper = document.createElement('canvas').getContext('2d')!;

/** How wide each letter is up to the next one, with the kerning of the pair. For a font of size 1. */
function advances(text: string, font: string): number[] {
  paper.font = `${font.replace('SIZE', '200px')}`;
  return [...text].map((letter, i, all) => {
    const next = all[i + 1];
    return (next === undefined ? paper.measureText(letter).width : paper.measureText(letter + next).width - paper.measureText(next).width) / 200;
  });
}

const DENSITY = Math.min(devicePixelRatio, 2);
/** Letters are sharp up to this height on the screen. Larger ones are pale, and nobody sees it. */
const SHARP = 60;

/** What lies around letters, so that they can be read on sand as well as on woods. `rim` and `blur` are shares of the size. */
interface Halo {
  readonly color: string;
  readonly rim: number;
  readonly blur: number;
  readonly share: number;
}
/** How each kind of name looks. The font is made for print, and its thin lines would be gone in small letters, so `weight` makes them wider. */
const looks = {
  country: { ink: '#fbf4e2', weight: 0.03, halo: { color: '#1a1308', rim: 0.06, blur: 0.26, share: 0.85 } },
  // On snow the letters are as bright as the ground, and only their rim tells them apart.
  snow: { ink: '#fffaf0', weight: 0.03, halo: { color: '#1d1408', rim: 0.095, blur: 0.3, share: 1 } },
  // Small letters, on ground that may be pale at one end and dark at the other
  abroad: { ink: '#fbf3df', weight: 0.045, halo: { color: '#1a1308', rim: 0.1, blur: 0.3, share: 1 } },
  pale: { ink: '#2a1d10', weight: 0.05, halo: { color: '#f8efd8', rim: 0.06, blur: 0.3, share: 0.85 } },
  sea: { ink: 'rgba(226, 241, 244, 0.95)', weight: 0.035, halo: { color: '#0a2230', rim: 0.04, blur: 0.24, share: 0.75 } },
  // Between open water and floes, both ends of a name have to be seen.
  floes: { ink: '#f4fbfc', weight: 0.04, halo: { color: '#0b2331', rim: 0.12, blur: 0.3, share: 1 } },
  ice: { ink: '#0a1a26', weight: 0.075, halo: { color: '#f3f9fb', rim: 0.13, blur: 0.34, share: 1 } },
} as const satisfies Record<string, { ink: string; weight: number; halo: Halo }>;
type Look = keyof typeof looks;

/** Letters along a bent line, on a canvas of their own. */
function engrave(text: string, font: string, line: Pick<Spot, 'turn' | 'bend' | 'long' | 'size' | 'spacing'>, look: Look): Picture {
  const { size } = line;
  const { ink, weight, halo } = looks[look];
  const letters = [...text];
  const spots = lettersOn(line, advances(text, font)).map((spot, i) => ({ ...spot, letter: letters[i]! }));
  const pad = size * 0.9;
  const reach = { x: Math.max(...spots.map((spot) => Math.abs(spot.x))) + pad, y: Math.max(...spots.map((spot) => Math.abs(spot.y))) + pad };
  // Sharp when it is as large as it gets, but never a giant picture
  const pixels = Math.min(Math.max((DENSITY * SHARP) / size, 0.02), 1000 / reach.x, 1000 / reach.y, 2.5 * DENSITY);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(reach.x * 2 * pixels);
  canvas.height = Math.ceil(reach.y * 2 * pixels);
  const ctx = canvas.getContext('2d')!;
  ctx.font = font.replace('SIZE', `${size * pixels}px`);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  // The font calls something else its middle. Capitals have to be where `boxesOf` says, or towns are written on their heads.
  const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = ctx.measureText('H');
  const low = (up - down) / 2;
  // First a dark rim with a soft shadow around it, for all letters at once, and only then made as pale as it should be. Letter by
  // letter, the shadow of each would fall on the one before.
  for (const pass of ['halo', 'ink']) {
    for (const spot of spots) {
      ctx.setTransform(Math.cos(spot.tilt), Math.sin(spot.tilt), -Math.sin(spot.tilt), Math.cos(spot.tilt), (spot.x + reach.x) * pixels, (spot.y + reach.y) * pixels);
      if (pass === 'halo') {
        ctx.shadowColor = ctx.strokeStyle = halo.color;
        ctx.shadowBlur = size * pixels * halo.blur;
        ctx.lineWidth = size * pixels * halo.rim * 2;
        ctx.strokeText(spot.letter, 0, low);
      } else {
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = ctx.fillStyle = ink;
        ctx.lineWidth = size * pixels * weight;
        ctx.strokeText(spot.letter, 0, low);
        ctx.fillText(spot.letter, 0, low);
      }
    }
    if (pass === 'ink') break;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.shadowColor = 'transparent';
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = `rgba(0, 0, 0, ${halo.share})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'source-over';
  }
  return { texture: textureOf(canvas), scale: 1 / pixels };
}

export function textureOf(canvas: HTMLCanvasElement): Texture {
  return new Texture({ source: new CanvasSource({ resource: canvas, autoGenerateMipmaps: true, mipmapFilter: 'linear', scaleMode: 'linear', resolution: 1 }) });
}

const COUNTRY = `400 SIZE ${SERIF}`;
const SEA = `italic 400 SIZE ${SERIF}`;

/* ---------- Pictures ---------- */

/** All names that were painted, those that somebody asked for last at the end. */
const painted = new Map<string, Picture>();
/** So many of them are kept. */
const MOST = 120;

function pictureFor(text: string, font: string, line: Parameters<typeof engrave>[2], look: Look): Picture {
  const key = keyOf(text, line, look);
  const picture = painted.get(key) ?? engrave(text, font, line, look);
  painted.delete(key);
  painted.set(key, picture);
  return picture;
}
const keyOf = (text: string, { turn, bend, long, size, spacing }: Parameters<typeof engrave>[2], look: Look): string => [text, look, ...[turn * 100, bend, long, size, spacing].map((value) => value.toFixed(1))].join(' ');

const countryLook = (isSnowy: boolean): Look => (isSnowy ? 'snow' : 'country');
/** The name of a country at one of its places. */
export const pictureOf = ({ text }: CountryName, spot: Spot, isSnowy: boolean) => pictureFor(text, COUNTRY, spot, countryLook(isSnowy));
/** Whether there is one already, so that nobody has to wait for it. */
export const isPainted = ({ text }: CountryName, spot: Spot, isSnowy: boolean): boolean => painted.has(keyOf(text, spot, countryLook(isSnowy)));

/** Throws away the oldest pictures that nobody uses. */
export function sweepPictures(used: ReadonlySet<Texture>): void {
  for (const [key, { texture }] of painted) {
    if (painted.size <= MOST) return;
    if (used.has(texture)) continue;
    texture.destroy(true);
    painted.delete(key);
  }
}

/** Forgets all pictures of names, because the fonts have arrived. */
export function forgetLabels(): void {
  for (const { texture } of painted.values()) texture.destroy(true);
  painted.clear();
  known.clear();
}

/* ---------- Countries ---------- */

/** Letters of a repeated name, in map units, and the room between them as a share of that. */
const AGAIN = 60;
const AGAIN_SPACING = 0.28;
/** Between many cities there is only room for smaller ones. */
const AGAIN_SMALL = { size: 0.74, worth: 0.8 } as const;
/** A country with letters as large as this gets them. Those of others can still be read where armies fight. */
const HUGE = 130;

type Places = Pick<CountryName, 'widths' | 'spots' | 'repeats' | 'giant' | 'again'> & { readonly field: string };
/** All names of a piece of land, the large one first. Land that did not change keeps them. */
const known = new Map<string, readonly Places[]>();

function* placesOf(shapes: WorldShapes, ids: readonly string[], text: string): Generator<void, readonly Places[]> {
  const widths = advances(text, COUNTRY);
  const room = yield* roomOf(shapes, ids);
  const spots = yield* placesFor(room, widths);
  const [best] = spots;
  if (!best) return [];
  const giant = best.size < HUGE ? 0 : best.size;
  const main: Places = { field: '', widths, spots, repeats: null, giant, again: (spot) => stillFits(room, spot, best, widths) };
  if (giant === 0) return [main];
  const natural = widths.reduce((sum, part) => sum + part, 0) + AGAIN_SPACING * (widths.length - 1);
  const width = natural * AGAIN;
  /** Such a name around a spot, in letters of some size. */
  const written = (size: number, less: number) => {
    const line = { turn: 0, bend: 0, long: natural * size, size, spacing: AGAIN_SPACING * size };
    const letters = lettersOn(line, widths).map((letter) => ({ x: letter.x - letter.width / 2, y: -size * 0.37, width: letter.width, height: size * 0.74 }));
    return ({ x, y, worth }: Point & { worth: number }): Spot =>
      ({ ...line, at: { x, y }, worth: worth * less, letters: letters.map((letter) => ({ ...letter, x: x + letter.x, y: y + letter.y })) });
  };
  const sizes = [written(AGAIN, 1), written(AGAIN * AGAIN_SMALL.size, AGAIN_SMALL.worth)];
  const fields = yield* fieldsOver(room, width, AGAIN);
  return [main, ...fields.map(({ key, spots: free }): Places => ({
    field: key, widths, repeats: { width }, giant,
    spots: sizes.flatMap((write) => free.map(write)),
    again: (spot) => (isStillOnLand(room, spot, widths) ? spot : null),
  }))];
}

/** All names of countries. The lands of a country are counted from the largest down. That takes a while where borders have moved, so it goes in steps. */
export function* countryNames(state: CampaignState, shapes: WorldShapes, world: World): Generator<void, CountryName[]> {
  const lands: readonly Land[] = landsOf(state, shapes, world).filter(({ main, ids }) => main || ids.length >= 3);
  const [names, used, counts]: [CountryName[], Set<string>, Map<string, number>] = [[], new Set(), new Map()];
  for (const { side, ids } of lands) {
    const key = `${shapes.width} ${side} ${ids.toSorted().join()}`;
    used.add(key);
    const text = t(`side.${side}`).toUpperCase();
    let places = known.get(key);
    if (!places) {
      known.set(key, (places = yield* placesOf(shapes, ids, text)));
      yield;
    }
    const count = counts.get(side) ?? 0;
    counts.set(side, count + 1);
    for (const { field, ...place } of places) names.push({ key: `${side} ${field || `land ${count}`}`, side, text, ...place });
  }
  for (const key of known.keys()) if (!used.has(key)) known.delete(key);
  return names;
}

/** Makes the names that a map will need, one after the other, so that somebody else can have a turn in between. */
export function* prepareLabels(state: CampaignState, shapes: WorldShapes, world: World): Generator<void> {
  for (const labels of [seaLabels, abroadLabels]) {
    for (const label of labels(shapes)) {
      label.pictureOf('open');
      yield;
    }
  }
  for (const name of yield* countryNames(state, shapes, world)) {
    pictureOf(name, name.spots[0]!, false);
    yield;
  }
}

/* ---------- Seas, and lands outside the war ---------- */

const clamp = (x: number): number => Math.min(Math.max(x, 0), 1);
const smooth = (from: number, to: number, x: number): number => clamp((x - from) / (to - from)) ** 2 * (3 - 2 * clamp((x - from) / (to - from)));

/** How much of the sea is ice at a place, as in shaders/water.ts. That is a rule of thumb for a whole name, and knows no floes. */
export function iceAt(lon: number, lat: number, depth: number, day: number): number {
  const { mean, swing } = yearlyAt([lon, lat]);
  // The sea is coldest weeks after the land, and shallow water freezes long before the deep.
  const degrees = mean - swing * Math.cos((2 * Math.PI * (day - 24 - 28)) / 365);
  const { freezes: { shallow, deep }, open: { longitudes: [a, b, c, d], latitudes: [north, south], west: [from, to] } } = water;
  const limit = shallow + (deep - shallow) * smooth(0.06, 0.17, Math.sqrt(depth / 11_000));
  const current = smooth(a, b, lon) * (1 - smooth(c, d, lon)) * Math.max(smooth(south, north, lat), 1 - smooth(from, to, lon));
  return clamp(((limit - degrees) / 5 + 0.5 - 5 * current) * 1.3 - 0.15);
}

const never = (): readonly number[] => [];

function* fixed(shapes: WorldShapes, places: typeof seas, font: string, lookOf: (id: string) => Look, textOf: (id: string) => string, spread: number, bent: number): Generator<MapLabel> {
  for (const [id, [lon, lat, size, turn = 0, depth]] of Object.entries(places)) {
    const at = shapes.place(lon, lat);
    if (at.x < 0 || at.y < 0 || at.x > shapes.width || at.y > shapes.height) continue;
    const text = textOf(id);
    const line = { at, turn: (turn * Math.PI) / 180, bend: size * bent, long: size * 8, size, spacing: size * spread };
    const letters = boxesOf(line, advances(text, font));
    const spots = [at, letters[0]!, letters.at(-1)!].map((spot) => placeOn(shapes.origin, spot));
    yield {
      id, at, size, letters,
      iceOn: depth === undefined ? never : (day) => spots.map(([x, y]) => iceAt(x, y, depth, day)),
      pictureOf: (water) => pictureFor(text, font, line, water === 'open' ? lookOf(id) : water),
    };
  }
}

export const seaLabels = (shapes: WorldShapes): Iterable<MapLabel> => fixed(shapes, seas, SEA, () => 'sea', (id) => t(`sea.${id}`), 0.16, 0.25);
/** Countries that take no part in the war on any map. */
export const abroadLabels = (shapes: WorldShapes): Iterable<MapLabel> => fixed(shapes, abroad, COUNTRY, (id) => (pale.has(id) ? 'pale' : 'abroad'), (id) => t(`abroad.${id}`).toUpperCase(), 0.05, 0);
