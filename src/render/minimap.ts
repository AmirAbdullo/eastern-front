import { minimapLook, outsideLook } from '../../data/lensLook';
import { bytesOf } from '../../data/mapLook';
import type { CampaignState, World } from '../core/campaign/types';
import type { Point } from '../core/hex';
import { areEnemies, areFriends, contactsOf } from '../core/campaign/world';
import type { Rect, Size } from './camera';
import { whenDensityChanges } from './density';
import { blend, lensOf, type Lens, type Paint } from './lens';
import type { MapMode } from './mapMode';
import { part } from './parts';
import { prepareFinder, provinceAtSpot } from './provinceFinder';
import type { WorldShapes } from './regionShapes';
import { trace, traceRings } from './trace';

/*
 * The small map in the deck: all of the campaign in the colors of the mode, and the part that the large map shows. Which province
 * each of its pixels belongs to is worked out once, so new colors are only a walk over the pixels.
 */

export interface MinimapView {
  readonly state: CampaignState;
  readonly world: World;
  readonly shapes: WorldShapes;
  readonly player: string | null;
  readonly mode: MapMode;
  /** The large map, to know what it shows. */
  readonly seen: { readonly size: Size; toMap(at: Point): Point };
}

export interface MinimapActions {
  /** Brings a point of the map to the middle of the large one: on the way there, or at once while somebody drags. */
  lookAt(point: Point, atOnce: boolean): void;
  /** The small map has another size or is done with its preparations. */
  redraw(): void;
}

export interface Minimap {
  /** Once for each frame. It costs next to nothing while nothing changes. */
  update(view: MinimapView): void;
}

/** The land follows the war at most this often, in milliseconds. */
const PAINT_MS = 300;
/** The pixels are looked up in turns of so many milliseconds, with a pause for the page after each. */
const TURN = 5;
/** The large map comes first: until it shows, or for so long at most, this one waits. */
const PATIENCE = 6000;
/** A press that moves farther than this, in pixels, is a drag. */
const DRAG = 3;

/* ---------- Where things are ---------- */

/** Where the whole map lies in a room of another shape, in the middle and as large as it can be. */
export function fitted(map: Size, room: Size): Rect & { readonly scale: number } {
  const scale = Math.min(room.width / map.width, room.height / map.height);
  const [width, height] = [map.width * scale, map.height * scale];
  return { x: (room.width - width) / 2, y: (room.height - height) / 2, width, height, scale };
}

/** The part of the map that shows. Seen as a globe, it is as wide as it is along the middle of the view. */
export function seenPart({ size: { width, height }, toMap }: MinimapView['seen']): Rect {
  const [left, right] = [toMap({ x: 0, y: height / 2 }).x, toMap({ x: width, y: height / 2 }).x];
  const [top, bottom] = [toMap({ x: width / 2, y: 0 }).y, toMap({ x: width / 2, y: height }).y];
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** That part inside of the map: two pieces when it goes past the edge of a map that goes around. */
export function piecesOf(seen: Rect, map: Size, around: number | null): Rect[] {
  const copies = around === null ? [0] : [0, around, -around];
  return copies.flatMap((step) => {
    const [left, top] = [Math.max(seen.x + step, 0), Math.max(seen.y, 0)];
    const [right, bottom] = [Math.min(seen.x + step + seen.width, map.width), Math.min(seen.y + seen.height, map.height)];
    return right > left && bottom > top ? [{ x: left, y: top, width: right - left, height: bottom - top }] : [];
  });
}

/* ---------- Which province each pixel belongs to ---------- */

/** The map as pixels. */
interface Raster {
  readonly shapes: WorldShapes;
  readonly width: number;
  readonly height: number;
  /** 0 at sea, 1 on land outside the war, and from 2 on the provinces in their order. */
  readonly numbers: Uint16Array;
  /** Only what is land, with smooth edges. */
  readonly land: HTMLCanvasElement;
}

function sheet(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  return canvas.getContext('2d')!;
}

/** In small steps, because it asks for tens of thousands of spots. */
function* rasterOf(shapes: WorldShapes, width: number, height: number): Generator<void, Raster> {
  const scale = width / shapes.width;
  const land = sheet(width, height);
  land.scale(scale, scale);
  for (const { is, shapes: rings } of shapes.layers) {
    land.globalCompositeOperation = is === 'land' ? 'source-over' : 'destination-out';
    land.beginPath();
    traceRings(land, rings);
    land.fill();
    yield;
  }
  const { data } = land.getImageData(0, 0, width, height);
  yield* prepareFinder(shapes);
  const numberOf = new Map([...shapes.provinces.keys()].map((id, i) => [id, i + 2]));
  const found = new Uint16Array(width * height);
  for (let i = 0; i < found.length; i++) {
    if (data[i * 4 + 3]! === 0) continue;
    const id = provinceAtSpot(shapes, { x: ((i % width) + 0.5) / scale, y: (Math.floor(i / width) + 0.5) / scale });
    found[i] = id === null ? 1 : numberOf.get(id)!;
    if (i % 16 === 0) yield;
  }
  // Where the middle of a pixel is water, the land in it belongs to the province next to it.
  const numbers = found.map((number, i) => (number !== 1 ? number : [i - 1, i + 1, i - width, i + width].map((at) => found[at] ?? 0).find((other) => other > 1) ?? 1));
  return { shapes, width, height, numbers, land: land.canvas };
}

/** A color as canvases keep it in one number. */
const packed = (color: string): number => {
  const [r, g, b] = bytesOf(color);
  return (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
};
const colorOf = ({ color, share }: Pick<Paint, 'color' | 'share'>): string => blend(minimapLook.land, color, share);

/* ---------- The map itself ---------- */

export function createMinimap(screen: HTMLElement, { lookAt, redraw }: MinimapActions): Minimap {
  const canvas = part<HTMLCanvasElement>(screen, 'minimap-map');
  // The large map has all of it, and the keyboard.
  canvas.setAttribute('aria-hidden', 'true');
  const large = part(screen, 'map');
  let room: Size = { width: 0, height: 0 };
  let view: MinimapView | null = null;
  let raster: Raster | null = null;
  let [work, workFor, since]: [Generator<void, Raster> | null, string, number] = [null, '', 0];
  let workShapes: WorldShapes | null = null;
  let timer = 0;
  /** The land with fronts and battles, and what it was painted from. */
  let picture: CanvasRenderingContext2D | null = null;
  let [painted, paintedAt, waiting]: [readonly unknown[], number, number] = [[], -Infinity, 0];
  /** What the canvas shows. */
  let shown = '';
  let paints = 0;

  function measure(): void {
    const next = { width: canvas.clientWidth, height: canvas.clientHeight };
    room = next;
    shown = '';
    if (next.width === 0) return;
    canvas.width = Math.round(next.width * devicePixelRatio);
    canvas.height = Math.round(next.height * devicePixelRatio);
    redraw();
  }
  new ResizeObserver(measure).observe(canvas);
  whenDensityChanges(measure);

  /** Goes on with the raster for a moment, and comes back until it is there. */
  function goOn(): void {
    timer = 0;
    if (!work) return;
    if (!large.classList.contains('is-clear') && performance.now() - since < PATIENCE) {
      timer = window.setTimeout(goOn, 200);
      return;
    }
    for (const until = performance.now() + TURN; performance.now() < until;) {
      const { done, value } = work.next();
      if (!done) continue;
      [raster, work, painted] = [value, null, []];
      redraw();
      return;
    }
    timer = window.setTimeout(goOn, 4);
  }

  /** Has a raster made of this map in this size, if there is none yet. */
  function prepare(shapes: WorldShapes, width: number, height: number): boolean {
    if (raster?.shapes === shapes && raster.width === width && raster.height === height) return true;
    const what = `${width} ${height}`;
    if (!work || workFor !== what || workShapes !== shapes) {
      [work, workFor, workShapes, since] = [rasterOf(shapes, width, height), what, shapes, performance.now()];
      timer ||= window.setTimeout(goOn, 0);
    }
    // The one of the same map in another size will do for a moment.
    return raster?.shapes === shapes;
  }

  function paint({ state, world, shapes, player }: MinimapView, lens: Lens, { width, height, numbers, land }: Raster): void {
    if (picture?.canvas.width !== width || picture.canvas.height !== height) picture = sheet(width, height);
    const ctx = picture;
    const ids = [...shapes.provinces.keys()];
    const colors = new Uint32Array(ids.length + 2);
    const borders = new Uint32Array(ids.length + 2);
    const holders = new Uint16Array(ids.length + 2);
    const sides = new Map<string, number>();
    // In the political mode as pale as in the others, or it would look like somebody's.
    [colors[1], borders[1]] = [packed(colorOf(outsideLook)), packed(colorOf(outsideLook))];
    ids.forEach((id, i) => {
      const color = colorOf(lens.paints.get(id)!);
      [colors[i + 2], borders[i + 2]] = [packed(color), packed(blend('#000000', color, minimapLook.border))];
      const holder = state.holders[id]!;
      if (!sides.has(holder)) sides.set(holder, sides.size + 1);
      holders[i + 2] = sides.get(holder)!;
    });
    const image = ctx.createImageData(width, height);
    const pixels = new Uint32Array(image.data.buffer);
    for (let i = 0; i < pixels.length; i++) {
      const number = numbers[i]!;
      if (number === 0) continue;
      const [right, below] = [numbers[i + 1] ?? 0, numbers[i + width] ?? 0];
      // One dark pixel where the next country begins
      const ends = (right > 0 && holders[right] !== holders[number]) || (below > 0 && holders[below] !== holders[number]);
      pixels[i] = (ends ? borders : colors)[number]!;
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.putImageData(image, 0, 0);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(land, 0, 0);
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = minimapLook.sea;
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'source-over';
    if (player === null) return;
    const [scale, dot] = [width / shapes.width, width / (room.width || width)];
    const isOurs = (id: string) => areFriends(state, player, state.holders[id]!);
    const isTheirs = (id: string) => areEnemies(state, player, state.holders[id]!);
    ctx.scale(scale, scale);
    ctx.beginPath();
    for (const [a, b] of contactsOf(state, world)) {
      if (!(isOurs(a) && isTheirs(b)) && !(isOurs(b) && isTheirs(a))) continue;
      for (const { to, dry, line } of shapes.provinces.get(a)!.borders) if (dry && to === b) trace(ctx, line);
    }
    [ctx.lineCap, ctx.lineJoin] = ['round', 'round'];
    for (const [color, wide] of [[minimapLook.frontRim, 3], [minimapLook.front, 1.3]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = (wide * dot) / scale;
      ctx.stroke();
    }
    for (const [id, { attacker, defender }] of Object.entries(state.battles)) {
      if (!areFriends(state, player, attacker) && !areFriends(state, player, defender)) continue;
      const { x, y } = shapes.provinces.get(id)!.center;
      ctx.beginPath();
      ctx.arc(x, y, (2.2 * dot) / scale, 0, Math.PI * 2);
      ctx.fillStyle = minimapLook.battle;
      ctx.fill();
      ctx.strokeStyle = minimapLook.front;
      ctx.lineWidth = (0.9 * dot) / scale;
      ctx.stroke();
    }
  }

  /** Paints the land again when something about it is new, but not in every frame while time runs. */
  function follow(now: MinimapView): void {
    const { state, world, shapes, player, mode } = now;
    const lens = lensOf(mode, state, world, player);
    const from = [lens, state.holders, state.wars, state.factions, state.battles, player, raster, shapes];
    if (from.every((one, i) => one === painted[i])) return;
    const left = PAINT_MS - (performance.now() - paintedAt);
    // Whoever picks another mode does not wait for it.
    const isAsked = (painted[0] as Lens | undefined)?.mode !== mode || painted[7] !== shapes || painted[6] !== raster;
    if (left > 0 && !isAsked) {
      waiting ||= window.setTimeout(() => {
        waiting = 0;
        if (view && room.width > 0) show(view);
      }, left);
      return;
    }
    paint(now, lens, raster!);
    [painted, paintedAt] = [from, performance.now()];
    paints++;
  }

  function show(now: MinimapView): void {
    const { shapes, seen } = now;
    const pixel = canvas.width / room.width;
    const at = fitted(shapes, room);
    const [width, height] = [Math.round(at.width * pixel), Math.round(at.height * pixel)];
    const isReady = prepare(shapes, width, height);
    if (isReady) follow(now);
    const pieces = piecesOf(seenPart(seen), shapes, shapes.around);
    const what = `${isReady} ${paints} ${at.scale} ${pieces.map(({ x, y, width: wide, height: high }) => [x, y, wide, high].map((value) => (value * at.scale * pixel).toFixed(1)).join()).join(' ')}`;
    if (what === shown) return;
    shown = what;
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const [left, top] = [Math.round(at.x * pixel), Math.round(at.y * pixel)];
    ctx.fillStyle = minimapLook.sea;
    ctx.fillRect(left, top, width, height);
    if (!isReady || !picture) return;
    ctx.drawImage(picture.canvas, left, top, width, height);
    for (const [color, wide] of [[minimapLook.viewRim, 3.4], [minimapLook.view, 1.4]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = wide * pixel;
      for (const piece of pieces) {
        // From close up it would be smaller than its own line.
        const [wideNow, highNow] = [piece.width, piece.height].map((length) => Math.max(length * at.scale * pixel, 5 * pixel)) as [number, number];
        const middle = { x: left + (piece.x + piece.width / 2) * at.scale * pixel, y: top + (piece.y + piece.height / 2) * at.scale * pixel };
        // All of the line inside of the map, also when all of the world shows
        const rim = pixel * 0.7;
        const [x0, y0] = [Math.max(middle.x - wideNow / 2, left + rim), Math.max(middle.y - highNow / 2, top + rim)];
        const [x1, y1] = [Math.min(middle.x + wideNow / 2, left + width - rim), Math.min(middle.y + highNow / 2, top + height - rim)];
        ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      }
    }
  }

  /* ---------- The mouse ---------- */

  let down: { readonly x: number; readonly y: number; drags: boolean } | null = null;

  function pointAt({ clientX, clientY }: PointerEvent): Point | null {
    if (!view) return null;
    const { shapes } = view;
    const box = canvas.getBoundingClientRect();
    const at = fitted(shapes, room);
    const within = (value: number, most: number) => Math.min(Math.max(value, 0), most);
    return { x: within((clientX - box.left - canvas.clientLeft - at.x) / at.scale, shapes.width), y: within((clientY - box.top - canvas.clientTop - at.y) / at.scale, shapes.height) };
  }

  canvas.addEventListener('pointerdown', (event) => {
    const point = event.button === 0 ? pointAt(event) : null;
    if (!point) return;
    // The large map keeps the focus of the keyboard.
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    down = { x: event.clientX, y: event.clientY, drags: false };
    lookAt(point, false);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!down) return;
    down.drags ||= Math.hypot(event.clientX - down.x, event.clientY - down.y) > DRAG;
    const point = down.drags ? pointAt(event) : null;
    if (point) lookAt(point, true);
  });
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) canvas.addEventListener(end, () => { down = null; });

  return {
    update(next) {
      view = next;
      if (room.width > 0) show(next);
    },
  };
}
