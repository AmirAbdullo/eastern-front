import type { GridSize, Point } from '../core/hex';

/** Center to corner of a hex in map units. The camera scales map units to screen pixels. */
export const HEX_SIZE = 32;
export const HEX_WIDTH = Math.sqrt(3) * HEX_SIZE;

/** The largest scale of a map that names none: that of a battle, whose pictures are not made for more. */
const MOST = 2.5;
/** A map opens at this scale or larger, because below it there is little to read. Whoever zooms out may still go there. */
const OPENING_SCALE = 0.8;
const MARGIN = 24;

export interface Camera {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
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

function fitScale({ cover, width, height, most = MOST }: Rect, view: Size): number {
  if (cover) return Math.min(Math.max(view.width / width, view.height / height), most);
  return Math.min((view.width - 2 * MARGIN) / width, (view.height - 2 * MARGIN) / height, most);
}

/** The scale that is asked for, or the closest one that this map has. */
export function allowedScale(scale: number, bounds: Rect, view: Size): number {
  const least = Math.min(fitScale(bounds, view), OPENING_SCALE);
  return Math.min(Math.max(scale, least), bounds.most ?? MOST);
}

/** Shows the whole map, or of a large one as much as fits around `focus`. */
export function openingCamera(bounds: Rect, view: Size, focus: Point): Camera {
  return centerOn(focus, Math.max(fitScale(bounds, view), OPENING_SCALE), bounds, view);
}

/** Shows a point of the map at a spot of the screen, as far as the edge of the map allows. */
export function holdAt(point: Point, at: Point, scale: number, bounds: Rect, view: Size): Camera {
  return keepOnMap({ scale, x: at.x - point.x * scale, y: at.y - point.y * scale }, bounds, view);
}

export function centerOn(point: Point, scale: number, bounds: Rect, view: Size): Camera {
  return holdAt(point, { x: view.width / 2, y: view.height / 2 }, scale, bounds, view);
}

export function pan(camera: Camera, dx: number, dy: number, bounds: Rect, view: Size): Camera {
  return keepOnMap({ ...camera, x: camera.x + dx, y: camera.y + dy }, bounds, view);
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
  return { x: (screen.x - camera.x) / camera.scale, y: (screen.y - camera.y) / camera.scale };
}

export function toScreen(camera: Camera, point: Point): Point {
  return { x: point.x * camera.scale + camera.x, y: point.y * camera.scale + camera.y };
}

/** Centers the map on an axis where it fits, and stops at its edge where it does not. */
function keepOnMap(camera: Camera, bounds: Rect, view: Size): Camera {
  const margin = bounds.cover ? 0 : MARGIN;
  const axis = (offset: number, start: number, length: number, room: number): number => {
    const from = start * camera.scale;
    const size = length * camera.scale;
    if (size + 2 * margin <= room) return (room - size) / 2 - from;
    return Math.min(Math.max(offset, room - margin - size - from), margin - from);
  };
  return {
    scale: camera.scale,
    x: axis(camera.x, bounds.x, bounds.width, view.width),
    y: axis(camera.y, bounds.y, bounds.height, view.height),
  };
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
