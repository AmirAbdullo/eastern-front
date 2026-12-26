import type { GridSize, Point } from '../core/hex';

/** Center to corner of a hex in map units. The camera scales map units to screen pixels. */
export const HEX_SIZE = 32;
export const HEX_WIDTH = Math.sqrt(3) * HEX_SIZE;

/** The largest scale of a map that names none: that of a battle, whose pictures are not made for more. */
const MOST = 2.5;
/** A map opens at this scale or larger, because below it there is little to read. Whoever zooms out may still go there. */
const OPENING_SCALE = 0.8;
const MARGIN = 24;

/**
 * Where the map lies on the screen. First it is laid flat: `scale`, `x` and `y` say where each point would be then, in pixels.
 * Seen from far away, the world is a globe: that flat picture is bent over a ball around the middle of the view.
 */
export interface Camera {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
  /** 1 / the radius of that ball in pixels, or 0 for a flat map. */
  readonly bend: number;
  /** The middle of the view. It stays where it is, however strong the bend is. */
  readonly mid: Point;
  /** How much of the haze around the world shows, from 0 close up to 1 with all of it on the screen. */
  readonly rim: number;
}

/** What a camera has that never looks at the world from far away. */
export const FLAT = { bend: 0, mid: { x: 0, y: 0 }, rim: 0 } as const;

/** How the world becomes a globe from far away. The numbers are in data/graphics.json. */
export interface Globe {
  /** 1 bends the world, and 0 leaves it flat, with only the haze above and below. */
  readonly bend: number;
  /** How large the ball is, counted in half diagonals of the view. It has to be more than 1, or the corners would lie behind the horizon. */
  readonly radius: number;
  /** From the farthest away, the world is only this high, as a share of the view. The rest is haze. */
  readonly height: number;
  /** At so many times the least scale the world is flat. */
  readonly flat: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Rect extends Point, Size {
  /** Whether the map always fills the view, so that nobody sees where it ends. */
  readonly cover?: boolean;
  /** The largest scale. */
  readonly most?: number;
  /** For the map of the whole world: how it looks from far away. */
  readonly globe?: Globe;
}

/** The rectangle around the whole grid. Hex (0, 0) is centered on the origin. */
export function mapBounds(grid: GridSize): Rect {
  return {
    x: -HEX_WIDTH / 2,
    y: -HEX_SIZE,
    width: HEX_WIDTH * (grid.cols + (grid.rows > 1 ? 0.5 : 0)),
    height: HEX_SIZE * (1.5 * grid.rows + 0.5),
  };
}

function fitScale({ cover, width, height, most = MOST, globe }: Rect, view: Size): number {
  if (globe) {
    // The bend shows more of the world from left to right than there would be on a flat map, and it still has to fill the view.
    const wider = openShare(globe.bend * cornerOf(view) * fullBend(globe, view));
    return Math.min(Math.max((view.width * wider) / width, (view.height * globe.height) / height), most);
  }
  if (cover) return Math.min(Math.max(view.width / width, view.height / height), most);
  return Math.min((view.width - 2 * MARGIN) / width, (view.height - 2 * MARGIN) / height, most);
}

/** From the middle of the view to its corners. */
const cornerOf = ({ width, height }: Size): number => Math.hypot(width, height) / 2;

const leastScale = (bounds: Rect, view: Size): number => Math.min(fitScale(bounds, view), OPENING_SCALE);

/** The scale that is asked for, or the closest one that this map has. */
export function allowedScale(scale: number, bounds: Rect, view: Size): number {
  return Math.min(Math.max(scale, leastScale(bounds, view)), bounds.most ?? MOST);
}

/* ---------- The bend ---------- */

const fullBend = ({ radius }: Globe, view: Size): number => 1 / (radius * cornerOf(view));

/** How a map is bent at a scale. It comes and goes softly, so nothing jumps on the way down. */
function bendAt(scale: number, bounds: Rect, view: Size): Pick<Camera, 'bend' | 'mid' | 'rim'> {
  const { globe } = bounds;
  if (!globe) return FLAT;
  const share = Math.min(Math.max((scale / leastScale(bounds, view) - 1) / (globe.flat - 1), 0), 1);
  const rim = 1 - share * share * (3 - 2 * share);
  return { bend: rim * globe.bend * fullBend(globe, view), mid: { x: view.width / 2, y: view.height / 2 }, rim };
}

/**
 * A ball seen from very far above: what lies at an angle from its top shows at the sine of it. Points close to the horizon and
 * behind it never show, because the ball is larger than the view. There the way goes straight on, so that each point still has a
 * spot of its own and each spot a point. All in shares of the radius.
 */
const RIM_SINE = 0.9;
const RIM_ANGLE = Math.asin(RIM_SINE);
const RIM_SLOPE = Math.cos(RIM_ANGLE);
/** By how much a point moves toward the middle that would be `far` from it on a flat map. */
const bentShare = (far: number): number => (far === 0 ? 1 : (far <= RIM_ANGLE ? Math.sin(far) : RIM_SINE + (far - RIM_ANGLE) * RIM_SLOPE) / far);
/** The way back: by how much a spot moves outward that shows `far` from the middle. */
const openShare = (far: number): number => (far === 0 ? 1 : (far <= RIM_SINE ? Math.asin(far) : RIM_ANGLE + (far - RIM_SINE) / RIM_SLOPE) / far);

/** Where a spot of the screen would be if the map was flat. */
export function flatten({ bend, mid }: Pick<Camera, 'bend' | 'mid'>, at: Point): Point {
  if (bend === 0) return at;
  const share = openShare(Math.hypot(at.x - mid.x, at.y - mid.y) * bend);
  return { x: mid.x + (at.x - mid.x) * share, y: mid.y + (at.y - mid.y) * share };
}

/** Shows the whole map, or of a large one as much as fits around `focus`. */
export function openingCamera(bounds: Rect, view: Size, focus: Point): Camera {
  return centerOn(focus, Math.max(fitScale(bounds, view), OPENING_SCALE), bounds, view);
}

/** Shows a point of the map at a spot of the screen, as far as the edge of the map allows. */
export function holdAt(point: Point, at: Point, scale: number, bounds: Rect, view: Size): Camera {
  return holdFlat(point, flatten(bendAt(scale, bounds, view), at), scale, bounds, view);
}

/** The same, but the spot is one of the flat map, before it is bent. */
export function holdFlat(point: Point, at: Point, scale: number, bounds: Rect, view: Size): Camera {
  return keepOnMap(scale, at.x - point.x * scale, at.y - point.y * scale, bounds, view);
}

export function centerOn(point: Point, scale: number, bounds: Rect, view: Size): Camera {
  return holdAt(point, { x: view.width / 2, y: view.height / 2 }, scale, bounds, view);
}

/** Moves the flat map by so many pixels. In the middle of the view, that is what shows. */
export function pan({ scale, x, y }: Camera, dx: number, dy: number, bounds: Rect, view: Size): Camera {
  return keepOnMap(scale, x + dx, y + dy, bounds, view);
}

/** Zooms so that the map point under `at` (in screen pixels) stays where it is. */
export function zoomAt(
  camera: Camera,
  factor: number,
  at: Point,
  bounds: Rect,
  view: Size,
): Camera {
  return holdAt(toMap(camera, at), at, allowedScale(camera.scale * factor, bounds, view), bounds, view);
}

export function toMap(camera: Camera, screen: Point): Point {
  const at = flatten(camera, screen);
  return { x: (at.x - camera.x) / camera.scale, y: (at.y - camera.y) / camera.scale };
}

export function toScreen({ scale, x, y, bend, mid }: Camera, point: Point): Point {
  const at = { x: point.x * scale + x, y: point.y * scale + y };
  if (bend === 0) return at;
  const share = bentShare(Math.hypot(at.x - mid.x, at.y - mid.y) * bend);
  return { x: mid.x + (at.x - mid.x) * share, y: mid.y + (at.y - mid.y) * share };
}

/**
 * A point of the map, as it lies beside something that keeps its size on the screen. Counters and marks are not bent with the
 * land, so the pixels between the mouse and the middle of one count, and not the land in between. On a flat map that is the same.
 */
export function beside(camera: Camera, point: Point, thing: Point): Point {
  if (camera.bend === 0) return point;
  const [at, middle] = [toScreen(camera, point), toScreen(camera, thing)];
  return { x: thing.x + (at.x - middle.x) / camera.scale, y: thing.y + (at.y - middle.y) / camera.scale };
}

/** Centers the map on an axis where it fits, and stops at its edge where it does not. */
function keepOnMap(scale: number, x: number, y: number, bounds: Rect, view: Size): Camera {
  const bent = bendAt(scale, bounds, view);
  const axis = (offset: number, start: number, length: number, room: number, far: number): number => {
    // A bent map shows a little more of the land than a flat one does, and the most `far` from the middle.
    const margin = bounds.cover ? (room / 2) * (1 - openShare(far * bent.bend)) : MARGIN;
    const from = start * scale;
    const size = length * scale;
    if (size + 2 * margin <= room) return (room - size) / 2 - from;
    return Math.min(Math.max(offset, room - margin - size - from), margin - from);
  };
  // Above and below, the globe ends in haze. But to the left and right the map ends in the middle of an ocean, and nobody may see
  // that, not even in the corners: it would no longer look like a ball, only like a sheet of paper.
  return { scale, x: axis(x, bounds.x, bounds.width, view.width, cornerOf(view)), y: axis(y, bounds.y, bounds.height, view.height, view.height / 2), ...bent };
}

/** How far something still has to go, and how much that changes in a second. */
export interface Spring {
  readonly left: number;
  readonly speed: number;
}

/**
 * Where a spring is some seconds later. It comes to rest as soon as it can without swinging past. This is the exact answer and
 * not a small step toward it, so the way is the same however many frames a screen shows. After 6.6 / `force` seconds, 1% is left.
 */
export function relax({ left, speed }: Spring, force: number, seconds: number): Spring {
  const fade = Math.exp(-force * seconds);
  const push = speed + force * left;
  return { left: (left + push * seconds) * fade, speed: (speed - force * push * seconds) * fade };
}

/**
 * How far something runs in some seconds while its speed goes over to another one. After `ease` seconds, a third of the
 * difference is left. Exact as well.
 */
export function runOn(speed: number, wanted: number, ease: number, seconds: number): { readonly way: number; readonly speed: number } {
  const fade = Math.exp(-seconds / ease);
  return { way: wanted * seconds + (speed - wanted) * ease * (1 - fade), speed: wanted + (speed - wanted) * fade };
}
