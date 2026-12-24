import type { Point } from '../core/hex';
import {
  centerOn, openingCamera, pan, toMap, toScreen, zoomAt, type Camera, type Rect, type Size,
} from './camera';

/** The canvas of one map and the camera over it. */
export interface Viewport {
  readonly ctx: CanvasRenderingContext2D;
  readonly camera: Camera;
  readonly size: Size;
  readonly pixelRatio: number;
  /** False while its screen is closed. */
  readonly open: boolean;
  zoom(factor: number, at?: Point): void;
  pan(dx: number, dy: number): void;
  center(on: Point): void;
  /** Shows the whole map, or a close view around a point when that is what shows already. */
  overview(on: Point): void;
  /** Starts over with the opening view, because there is another map on the canvas. */
  reset(): void;
  /** Moves the camera only if the point is closer than `edge` map units to the rim, or outside. */
  show(point: Point, edge: number): void;
  toMap(at: Point): Point;
}

export function createViewport(
  canvas: HTMLCanvasElement,
  boundsNow: () => Rect,
  opening: () => Point,
  redraw: () => void,
): Viewport {
  let size: Size = { width: 0, height: 0 };
  let camera: Camera = { scale: 1, x: 0, y: 0 };

  function fit(): void {
    // Nothing to fit while the other screen is open.
    if (canvas.clientWidth === 0 || canvas.clientHeight === 0) return;
    const bounds = boundsNow();
    const before = size;
    size = { width: canvas.clientWidth, height: canvas.clientHeight };
    canvas.width = Math.round(size.width * devicePixelRatio);
    canvas.height = Math.round(size.height * devicePixelRatio);
    const middle = { x: before.width / 2, y: before.height / 2 };
    camera =
      before.width === 0
        ? openingCamera(bounds, size, opening())
        : centerOn(toMap(camera, middle), camera.scale, bounds, size);
    redraw();
  }

  const viewport: Viewport = {
    ctx: canvas.getContext('2d')!,
    get camera() { return camera; },
    get size() { return size; },
    get pixelRatio() { return canvas.width / size.width; },
    get open() { return size.width > 0; },
    zoom(factor, at = { x: size.width / 2, y: size.height / 2 }) {
      if (size.width === 0) return;
      camera = zoomAt(camera, factor, at, boundsNow(), size);
      redraw();
    },
    pan(dx, dy) {
      camera = pan(camera, dx, dy, boundsNow(), size);
      redraw();
    },
    center(on) {
      if (size.width === 0) return;
      camera = centerOn(on, camera.scale, boundsNow(), size);
      redraw();
    },
    overview(on) {
      if (size.width === 0) return;
      const bounds = boundsNow();
      const { scale } = zoomAt(camera, 0, { x: 0, y: 0 }, bounds, size);
      // On a tall screen a broad map would be a thin strip, so there it may be wider than the screen.
      const whole = Math.min(Math.max(size.height / bounds.height, scale), 2 * scale);
      camera = camera.scale > whole * 1.05 ? centerOn(on, whole, bounds, size) : openingCamera(bounds, size, on);
      redraw();
    },
    reset() {
      size = { width: 0, height: 0 };
      fit();
    },
    show(point, edge) {
      const at = toScreen(camera, point);
      const rim = edge * camera.scale;
      const visible =
        at.x > rim && at.x < size.width - rim && at.y > rim && at.y < size.height - rim;
      if (!visible) viewport.center(point);
    },
    toMap: (at) => toMap(camera, at),
  };
  // Once right away, so a tap before the first frame already finds the right spot.
  fit();
  new ResizeObserver(fit).observe(canvas);
  return viewport;
}
