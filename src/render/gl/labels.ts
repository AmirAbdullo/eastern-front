import { CanvasSource, Texture } from 'pixi.js';
import { seas } from '../../../data/map/seas';
import type { CampaignState, World } from '../../core/campaign/types';
import type { Point } from '../../core/hex';
import { t } from '../../text';
import { landsOf, type Land } from '../overview';
import { boxOf, isInside, type WorldShapes } from '../regionShapes';
import { spreadOver, type Room } from './spread';

/* Names as in a printed atlas: spaced capitals that follow the shape of the country, and seas in italics. */

export const SERIF = '"Libre Caslon Text", Georgia, serif';

/** A name on the map as a picture. All sizes are in map units, so it zooms with the land. */
export interface MapLabel {
  readonly key: string;
  readonly texture: Texture;
  readonly at: Point;
  /** Map units for each pixel of the picture. */
  readonly scale: number;
  /** Height of the letters. */
  readonly size: number;
  /** It shows only when another name with letters of this height has become too large to read. */
  readonly instead?: number;
}

/** A line that bends once: y = a x² + b x + c, along an axis that is turned. */
interface Spine {
  readonly at: Point;
  readonly turn: number;
  readonly bend: number;
  readonly long: number;
  readonly thick: number;
}

function spotsOf(shapes: WorldShapes, ids: readonly string[]): Room {
  const parts = ids.map((id) => shapes.regions.get(id)!);
  const boxes = parts.map(boxOf);
  const [left, top] = [Math.min(...boxes.map(({ x }) => x)), Math.min(...boxes.map(({ y }) => y))];
  const [right, bottom] = [Math.max(...boxes.map(({ x, width }) => x + width)), Math.max(...boxes.map(({ y, height }) => y + height))];
  const step = Math.max(Math.sqrt(((right - left) * (bottom - top)) / 900), 5);
  const points: Point[] = [];
  const cells = new Set<string>();
  const cellOf = ({ x, y }: Point) => `${Math.floor((x - left) / step)} ${Math.floor((y - top) / step)}`;
  for (let y = top + step / 2; y < bottom; y += step) {
    for (let x = left + step / 2; x < right; x += step) {
      const spot = { x, y };
      if (shapes.groundAt(spot) === 'water') continue;
      if (!parts.some(({ outline }, i) => {
        const box = boxes[i]!;
        return x > box.x && y > box.y && x < box.x + box.width && y < box.y + box.height && isInside(outline, spot);
      })) continue;
      points.push(spot);
      cells.add(cellOf(spot));
    }
  }
  return { points, step, has: (at) => cells.has(cellOf(at)) };
}

/** Which way some spots stretch. */
function turnOf(spots: readonly Point[]): number {
  const mean = middleOf(spots);
  let [xx, xy, yy] = [0, 0, 0];
  for (const { x, y } of spots) [xx, xy, yy] = [xx + (x - mean.x) ** 2, xy + (x - mean.x) * (y - mean.y), yy + (y - mean.y) ** 2];
  // Names lie flat unless the land clearly does not.
  return Math.min(Math.max(Math.atan2(2 * xy, xx * 1.5 - yy) / 2, -1.1), 1.1);
}

function middleOf(spots: readonly Point[]): Point {
  const sum = spots.reduce((a, b) => ({ x: a.x + b.x, y: a.y + b.y }), { x: 0, y: 0 });
  return { x: sum.x / spots.length, y: sum.y / spots.length };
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
  const [mu, mv] = [us.reduce((a, b) => a + b, 0) / us.length, slices.reduce((sum, { y }) => sum + y, 0) / us.length];
  const over = us.reduce((sum, u, i) => sum + (u - mu) * (slices[i]!.y - mv), 0);
  const under = us.reduce((sum, u) => sum + (u - mu) ** 2, 0) || 1;
  const bend = Math.min(Math.max(over / under, -long * 0.11), long * 0.11);
  const lift = mv - bend * mu;
  return { at: { x: mean.x + middle * cos - lift * sin, y: mean.y + middle * sin + lift * cos }, turn, bend, long, thick };
}

/** How a name fits on a backbone: the size of its letters, and the room between them. */
function fit(text: string, natural: number, { thick, long }: Spine): { size: number; spacing: number } {
  const size = Math.min(thick * 0.36, (long * 0.8) / (natural + 0.1 * text.length), 330);
  return { size, spacing: Math.min(Math.max((long * 0.74 - natural * size) / Math.max(text.length - 1, 1), size * 0.08), size * 0.7) };
}

/** Tries the whole land and parts of it, along its length and flat, and takes the largest name that stays inside. */
function bestSpine(spots: Room, text: string, natural: number): Spine | null {
  const { points, step, has } = spots;
  if (points.length < 6) return null;
  const turn = turnOf(points);
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const sorted = points.toSorted((a, b) => a.x * cos + a.y * sin - b.x * cos - b.y * sin);
  const parts = [[0, 1], [0, 0.62], [0.38, 1], [0.2, 0.8], [0, 0.4], [0.3, 0.7], [0.6, 1]].map(([a, b]) => sorted.slice(Math.floor(sorted.length * a!), Math.ceil(sorted.length * b!)));
  let best: Spine | null = null;
  let most = 0;
  for (const part of parts) {
    if (part.length < 6) continue;
    const own = turnOf(part);
    for (const way of [own, own / 2, 0]) {
      const spine = spineOf(part, step, way);
      const { size, spacing } = fit(text, natural, spine);
      const half = (natural * size + spacing * (text.length - 1)) / 2;
      const [c, s] = [Math.cos(way), Math.sin(way)];
      let inside = 0;
      for (let i = 0; i <= 12; i++) for (const up of [-0.35, 0.35]) {
        const x = half * (i / 6 - 1);
        const y = spine.bend * ((x * 2) / spine.long) ** 2 + up * size;
        if (has({ x: spine.at.x + x * c - y * s, y: spine.at.y + x * s + y * c })) inside++;
      }
      const score = size * (inside / 26) ** 4 * (1 - 0.28 * Math.abs(way));
      if (score > most) [best, most] = [spine, score];
    }
  }
  return best;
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

/** What lies around letters, so that they can be read on snow and sand as well as on woods. `rim` and `blur` are shares of the size. */
interface Halo {
  readonly color: string;
  readonly rim: number;
  readonly blur: number;
  readonly share: number;
}
const halos = {
  country: { color: '#1a1308', rim: 0.055, blur: 0.26, share: 0.8 },
  sea: { color: '#0a2230', rim: 0.03, blur: 0.24, share: 0.68 },
} as const satisfies Record<string, Halo>;

/** Letters along a bent line, on a canvas of their own. */
function engrave(text: string, font: string, size: number, spacing: number, { turn, bend, long }: Pick<Spine, 'turn' | 'bend' | 'long'>, color: string, halo: Halo): { texture: Texture; scale: number } {
  const wide = advances(text, font);
  const total = wide.reduce((sum, part) => sum + part, 0) * size + spacing * (text.length - 1);
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const letters = [...text].map((letter, i) => ({ letter, x: 0, width: wide[i]! * size }));
  let x = -total / 2;
  for (const part of letters) {
    part.x = x + part.width / 2;
    x += part.width + spacing;
  }
  const spots = letters.map(({ letter, x: along }) => {
    const u = (along * 2) / long;
    const y = bend * u * u;
    const tilt = Math.atan((bend * 4 * u) / long);
    return { letter, x: along * cos - y * sin, y: along * sin + y * cos, tilt: tilt + turn };
  });
  const pad = size * 0.9;
  const reach = { x: Math.max(...spots.map((spot) => Math.abs(spot.x))) + pad, y: Math.max(...spots.map((spot) => Math.abs(spot.y))) + pad };
  // Sharp when it is as large as it gets, but never a giant picture
  const pixels = Math.min(Math.max((DENSITY * 52) / size, 0.02), 1000 / reach.x, 1000 / reach.y, 2.5 * DENSITY);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(reach.x * 2 * pixels);
  canvas.height = Math.ceil(reach.y * 2 * pixels);
  const ctx = canvas.getContext('2d')!;
  ctx.font = font.replace('SIZE', `${size * pixels}px`);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  // First a dark rim with a soft shadow around it, for all letters at once, and only then made as pale as it should be. Letter by
  // letter, the shadow of each would fall on the one before.
  for (const pass of ['halo', 'ink']) {
    for (const spot of spots) {
      ctx.setTransform(Math.cos(spot.tilt), Math.sin(spot.tilt), -Math.sin(spot.tilt), Math.cos(spot.tilt), (spot.x + reach.x) * pixels, (spot.y + reach.y) * pixels);
      if (pass === 'halo') {
        ctx.shadowColor = ctx.strokeStyle = halo.color;
        ctx.shadowBlur = size * pixels * halo.blur;
        ctx.lineWidth = size * pixels * halo.rim * 2;
        ctx.strokeText(spot.letter, 0, 0);
      } else {
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = color;
        ctx.fillText(spot.letter, 0, 0);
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

/** The name of a sea, or all names of a piece of land: the first one is the large one. */
const known = new Map<string, readonly MapLabel[]>();
/** Smaller names of very large countries. All of one country are the same picture, which stays when its borders move. */
const repeated = new Map<string, { readonly texture: Texture; readonly scale: number; readonly width: number }>();

/** Forgets all pictures of names, because the fonts have arrived. */
export function forgetLabels(): void {
  for (const [label] of known.values()) label?.texture.destroy(true);
  for (const { texture } of repeated.values()) texture.destroy(true);
  known.clear();
  repeated.clear();
}

/** Letters of a repeated name, in map units, and the room between them. */
const AGAIN = 66;
const AGAIN_SPACING = AGAIN * 0.42;
/** A country with letters as large as this gets them. Those of others can still be read where armies fight. */
const HUGE = 130;

function repeatsOf(room: Room, text: string, natural: number, instead: number): MapLabel[] {
  let again = repeated.get(text);
  if (!again) {
    const width = natural * AGAIN + AGAIN_SPACING * (text.length - 1);
    again = { width, ...engrave(text, COUNTRY, AGAIN, AGAIN_SPACING, { turn: 0, bend: 0, long: width }, '#fbf4e2', halos.country) };
    repeated.set(text, again);
  }
  const { texture, scale, width } = again;
  return spreadOver(room, width, AGAIN).map((at, i) => ({ key: `${text} ${i}`, texture, at, scale, size: AGAIN, instead }));
}

const keyOf = (shapes: WorldShapes, { side, ids }: Land): string => `${shapes.width} ${side} ${ids.toSorted().join()}`;

/** The names of a country over its land, or none when there is no room. Land that did not change keeps the picture it had. */
function labelsOf(shapes: WorldShapes, land: Land): readonly MapLabel[] {
  const key = keyOf(shapes, land);
  let labels = known.get(key);
  if (labels === undefined) {
    const text = t(`side.${land.side}`).toUpperCase();
    const natural = advances(text, COUNTRY).reduce((sum, part) => sum + part, 0);
    const room = spotsOf(shapes, land.ids);
    const spine = bestSpine(room, text, natural);
    if (!spine) labels = [];
    else {
      const { size, spacing } = fit(text, natural, spine);
      const label = { key, at: spine.at, size, ...engrave(text, COUNTRY, size, spacing, spine, '#fbf4e2', halos.country) };
      labels = [label, ...(size < HUGE ? [] : repeatsOf(room, text, natural, size))];
    }
    known.set(key, labels);
  }
  return labels;
}

const namedLands = (state: CampaignState, shapes: WorldShapes, world: World): readonly Land[] =>
  landsOf(state, shapes, world).filter(({ main, ids }) => main || ids.length >= 3);

/** Makes the names that a map will need, one after the other, so that somebody else can have a turn in between. */
export function* prepareLabels(state: CampaignState, shapes: WorldShapes, world: World): Generator<void> {
  for (const id of Object.keys(seas)) {
    seaLabel(shapes, id);
    yield;
  }
  for (const land of namedLands(state, shapes, world)) {
    labelsOf(shapes, land);
    yield;
  }
}

export function countryLabels(state: CampaignState, shapes: WorldShapes, world: World): MapLabel[] {
  const lands = namedLands(state, shapes, world);
  const used = new Set(lands.map((land) => keyOf(shapes, land)));
  const labels = lands.flatMap((land) => labelsOf(shapes, land));
  for (const [key, [label]] of known) {
    if (key.startsWith('sea') || used.has(key)) continue;
    label?.texture.destroy(true);
    known.delete(key);
  }
  return labels;
}

/** The name of a sea, or null when this map does not show it. */
function seaLabel(shapes: WorldShapes, id: string): MapLabel | null {
  const [lon, lat, size, turn = 0] = seas[id]!;
  const at = shapes.place(lon, lat);
  if (at.x < 0 || at.y < 0 || at.x > shapes.width || at.y > shapes.height) return null;
  const key = `sea ${id}`;
  let label = known.get(key)?.[0];
  if (!label) {
    const spine = { turn: (turn * Math.PI) / 180, bend: size * 0.25, long: size * 8 };
    label = { key, at, size, ...engrave(t(`sea.${id}`), SEA, size, size * 0.16, spine, 'rgba(220, 237, 240, 0.86)', halos.sea) };
    known.set(key, [label]);
  }
  return { ...label, at };
}

export const seaLabels = (shapes: WorldShapes): MapLabel[] => Object.keys(seas).map((id) => seaLabel(shapes, id)).filter((label) => label !== null);
