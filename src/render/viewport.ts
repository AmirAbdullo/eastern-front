import type { Point } from '../core/hex';
import { reducedMotion } from './motion';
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
  /** Glides there, unless `direct`: fingers that pinch want the map to follow at once. */
  zoom(factor: number, at?: Point, direct?: boolean): void;
  pan(dx: number, dy: number): void;
  /** The hand that moved the map has let go: it runs on for a moment. */
  release(): void;
  center(on: Point): void;
  /** Shows the whole map, or a close view around a point when that is what shows already. */
  overview(on: Point): void;
  /** Starts over with the opening view, because there is another map on the canvas. */
  reset(): void;
  /** Moves the camera only if the point is closer than `edge` map units to the rim, or outside. */
  show(point: Point, edge: number): void;
  toMap(at: Point): Point;
}

/** After this many milliseconds a third of a zoom, or of the speed of a push, is left. */
const ZOOM_EASE = 85;
const GLIDE = 260;
/** How long the camera takes to another place. */
const FLIGHT = 420;

export function createViewport(
  canvas: HTMLCanvasElement,
  boundsNow: () => Rect,
  opening: () => Point,
  redraw: () => void,
): Viewport {
  let size: Size = { width: 0, height: 0 };
  let camera: Camera = { scale: 1, x: 0, y: 0 };

  /** What the camera does by itself, one step for each frame. Returns false when it has arrived. */
  let motion: ((passed: number, now: number) => boolean) | null = null;
  let [ticking, last] = [0, 0];
  /** How far a zoom still has to go, as a factor. */
  let zoomLeft = 1;
  /** The last moves of the hand, to know how fast it was. */
  let trail: { dx: number; dy: number; at: number }[] = [];

  function run(next: typeof motion): void {
    motion = next;
    if (ticking || !motion) return;
    last = performance.now();
    const tick = (now: number): void => {
      const passed = Math.min(Math.max(now - last, 1), 50);
      last = now;
      if (motion && !motion(passed, now)) motion = null;
      redraw();
      ticking = motion ? requestAnimationFrame(tick) : 0;
    };
    ticking = requestAnimationFrame(tick);
  }

  /** Moves over to another view: the middle and the zoom together. */
  function fly(to: Camera): void {
    zoomLeft = 1;
    if (reducedMotion()) {
      run(null);
      camera = to;
      redraw();
      return;
    }
    const from = camera;
    const middle = { x: size.width / 2, y: size.height / 2 };
    const [a, b] = [toMap(from, middle), toMap(to, middle)];
    let part = 0;
    run((passed) => {
      part = Math.min(part + passed / FLIGHT, 1);
      const share = part < 0.5 ? 4 * part ** 3 : 1 - (2 - 2 * part) ** 3 / 2;
      const scale = from.scale * (to.scale / from.scale) ** share;
      camera = part === 1 ? to : centerOn({ x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share }, scale, boundsNow(), size);
      return part < 1;
    });
  }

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
    // Asked for when something is drawn: in a browser that has just started, the first one takes half a second.
    get ctx() { return canvas.getContext('2d')!; },
    get camera() { return camera; },
    get size() { return size; },
    get pixelRatio() { return canvas.width / size.width; },
    get open() { return size.width > 0; },
    zoom(factor, at = { x: size.width / 2, y: size.height / 2 }, direct = false) {
      if (size.width === 0) return;
      if (direct || reducedMotion()) {
        run(null);
        zoomLeft = 1;
        camera = zoomAt(camera, factor, at, boundsNow(), size);
        redraw();
        return;
      }
      zoomLeft = Math.min(Math.max(zoomLeft * factor, 1 / 12), 12);
      run((passed) => {
        const share = 1 - Math.exp(-passed / ZOOM_EASE);
        const step = Math.abs(Math.log(zoomLeft)) < 0.004 ? zoomLeft : zoomLeft ** share;
        zoomLeft /= step;
        const { scale } = camera;
        camera = zoomAt(camera, step, at, boundsNow(), size);
        // At the end of the way there is nothing left to do.
        if (camera.scale === scale) zoomLeft = 1;
        return zoomLeft !== 1;
      });
    },
    release() {
      const now = performance.now();
      const recent = trail.filter(({ at }) => now - at < 90);
      trail = [];
      if (recent.length < 2 || reducedMotion()) return;
      const time = Math.max(now - recent[0]!.at, 16);
      let [vx, vy] = [recent.reduce((sum, { dx }) => sum + dx, 0) / time, recent.reduce((sum, { dy }) => sum + dy, 0) / time];
      if (Math.hypot(vx, vy) < 0.12) return;
      run((passed) => {
        camera = pan(camera, vx * passed, vy * passed, boundsNow(), size);
        const slower = Math.exp(-passed / GLIDE);
        [vx, vy] = [vx * slower, vy * slower];
        return Math.hypot(vx, vy) > 0.02;
      });
    },
    pan(dx, dy) {
      run(null);
      zoomLeft = 1;
      const now = performance.now();
      trail = [...trail.filter(({ at }) => now - at < 90), { dx, dy, at: now }];
      camera = pan(camera, dx, dy, boundsNow(), size);
      redraw();
    },
    center(on) {
      if (size.width === 0) return;
      fly(centerOn(on, camera.scale, boundsNow(), size));
    },
    overview(on) {
      if (size.width === 0) return;
      const bounds = boundsNow();
      const { scale } = zoomAt(camera, 0, { x: 0, y: 0 }, bounds, size);
      // On a tall screen a broad map would be a thin strip, so there it may be wider than the screen.
      const whole = Math.min(Math.max(size.height / bounds.height, scale), 2 * scale);
      fly(camera.scale > whole * 1.05 ? centerOn(on, whole, bounds, size) : openingCamera(bounds, size, on));
    },
    reset() {
      run(null);
      zoomLeft = 1;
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
  // The same size may need more pixels, as when the window moves to a sharper screen.
  const watch = (): void => matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => {
    fit();
    watch();
  }, { once: true });
  watch();
  return viewport;
}
