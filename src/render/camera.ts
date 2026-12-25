import type { GridSize, Point } from '../core/hex';

/** Center to corner of a hex in map units. The camera scales map units to screen pixels. */
export const HEX_SIZE = 32;
export const HEX_WIDTH = Math.sqrt(3) * HEX_SIZE;

const MAX_SCALE = 2.5;
/** A hex never gets narrower than this on the opening view, so a finger can hit it. */
const TOUCH_WIDTH = 44;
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

function fitScale(bounds: Rect, view: Size): number {
  if (bounds.cover) return Math.min(Math.max(view.width / bounds.width, view.height / bounds.height), MAX_SCALE);
  return Math.min(
    (view.width - 2 * MARGIN) / bounds.width,
    (view.height - 2 * MARGIN) / bounds.height,
    MAX_SCALE,
  );
}

/** Shows the whole map, or on a small screen as much as fits around `focus`. */
export function openingCamera(bounds: Rect, view: Size, focus: Point): Camera {
  const scale = Math.max(fitScale(bounds, view), TOUCH_WIDTH / HEX_WIDTH);
  return centerOn(focus, scale, bounds, view);
}

export function centerOn(point: Point, scale: number, bounds: Rect, view: Size): Camera {
  const camera = {
    scale,
    x: view.width / 2 - point.x * scale,
    y: view.height / 2 - point.y * scale,
  };
  return keepOnMap(camera, bounds, view);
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
  const min = Math.min(fitScale(bounds, view), TOUCH_WIDTH / HEX_WIDTH);
  const scale = Math.min(Math.max(camera.scale * factor, min), MAX_SCALE);
  const point = toMap(camera, at);
  return keepOnMap({ scale, x: at.x - point.x * scale, y: at.y - point.y * scale }, bounds, view);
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
