import type { Point } from '../core/hex';
import { whenDensityChanges } from './density';
import { reducedMotion } from './motion';
import {
  allowedScale, centerOn, FLAT, flatten, holdAt, holdFlat, openingCamera, pan, relax, runOn, toMap, toScreen, zoomAt, type Camera, type Globe, type Rect, type Size, type Spring,
} from './camera';

/** The canvas of one map and the camera over it. */
export interface Viewport {
  readonly ctx: CanvasRenderingContext2D;
  readonly camera: Camera;
  readonly size: Size;
  readonly pixelRatio: number;
  /** False while its screen is closed. */
  readonly open: boolean;
  /**
   * Moves the camera to where it is at the time of this frame. Whoever draws the map calls it first, in the same frame, so that
   * the picture is never one behind. Returns whether another frame is needed.
   */
  step(now: number): boolean;
  /** Somebody begins to steer. From now on it counts, and not only from the next frame. */
  wake(): void;
  /** Glides there, unless `direct`: fingers that pinch want the map to follow at once. */
  zoom(factor: number, at?: Point, direct?: boolean): void;
  /** `at` is where the hand is now that moves the map, so that what it holds stays under it. */
  pan(dx: number, dy: number, at?: Point): void;
  /** The hand that moved the map has let go: it runs on for a moment. */
  release(): void;
  /** Glides until a point is in the middle of the view, or at another spot of it. */
  center(on: Point, at?: Point): void;
  /** Has a point in the middle at once, for whoever drags the view over another map. */
  jump(to: Point): void;
  /** Shows the whole map, or a close view around a point when that is what shows already. */
  overview(on: Point): void;
  /** Starts over with the opening view, because there is another map on the canvas. */
  reset(): void;
  /** Moves the camera only if the point is closer than `edge` map units to the rim, or outside. */
  show(point: Point, edge: number): void;
  toMap(at: Point): Point;
  toScreen(point: Point): Point;
}

export interface ViewportWork {
  /** Asked in every frame: where somebody is steering the camera to, with -1, 0 or 1 to the right and down. */
  steering?(): Point;
  /** The camera has moved and is at rest, or as good as. Something else may be under the mouse now. */
  rested?(): void;
}

/** How hard the springs pull, for each second. A zoom has 1% left after .37 s, a flight to another place after .66 s. */
const ZOOM_FORCE = 18;
const FLIGHT_FORCE = 10;
/** How long, in seconds, until a third of the speed is left: of a map that was thrown, and of one that is steered. */
const GLIDE = 0.22;
const STEER_EASE = 0.07;
/** Steering crosses this much of the width of the map in a second. */
const STEER_SPEED = 0.75;
/** Slower than this, in pixels for each second, nobody sees a glide. A throw has to be faster than the other. */
const SLOWEST = 12;
const THROW = 120;
/** The last moves of the hand that count for a throw, in milliseconds. */
const TRAIL = 90;
/** When something starts to move, its first frame shows at least this many milliseconds of it, and not nothing. */
const FIRST = 4;
/** After a hiccup the camera goes on from where it was, instead of jumping ahead. */
const LONGEST = 100;
/** Slower than this, in pixels for each second, the mouse rests over a place again. */
const CALM = 60;
/** Changes of size between two views below this (e to the power of it) do not count as a zoom. */
const SAME_SCALE = 0.2;

const NONE: Point = { x: 0, y: 0 };
const REST: Spring = { left: 0, speed: 0 };

/** Where the camera is going. While the scale changes, a point of the map stays at a spot of the screen, or of the flat map on the way to another place. */
interface Way {
  readonly goal: number;
  readonly point: Point;
  readonly at: Point;
  /** What is left of the zoom, as a logarithm: so each part of it looks equally fast. */
  readonly zoom: Spring;
  /** How far the camera still is beside that spot, in pixels. */
  readonly x: Spring;
  readonly y: Spring;
  /** The view it ends with, when it goes to another place. */
  readonly end: Camera | null;
}

export function createViewport(
  canvas: HTMLCanvasElement,
  boundsNow: () => Rect,
  opening: () => Point,
  redraw: () => void,
  { steering = () => NONE, rested }: ViewportWork = {},
): Viewport {
  let size: Size = { width: 0, height: 0 };
  let camera: Camera = { ...FLAT, scale: 1, x: 0, y: 0 };
  /** How the world looked from far away when the camera was laid out. That changes with the settings. */
  let globe: Globe | undefined;

  let way: Way | null = null;
  /** The speed of a glide or of steering, in pixels for each second, and how quickly it changes. */
  let drift = NONE;
  let ease = GLIDE;
  /** Nothing moves by itself. Then the time of the last frame says nothing about the next one. */
  let [resting, starting, last] = [true, false, 0];
  /** The last moves of the hand, and where they add up to. */
  let trail: { x: number; y: number; at: number }[] = [];
  /** What the last frame showed, and what `rested` was last told about. */
  let shown = { camera, at: 0 };
  let known: Camera | null = null;

  /** Something begins to move, now or with the next frame. */
  function start(): void {
    if (resting) [resting, starting, last] = [false, true, performance.now()];
    redraw();
  }

  function stop(): void {
    way = null;
    drift = NONE;
  }

  /** Moves the map by so many pixels, and returns by how many it could. What is being zoomed goes on from there. */
  function shift(dx: number, dy: number): Point {
    const before = camera;
    camera = pan(camera, dx, dy, boundsNow(), size);
    const moved = { x: camera.x - before.x, y: camera.y - before.y };
    if (way) {
      const at = { x: way.at.x + moved.x, y: way.at.y + moved.y };
      way = { ...way, at, point: toMap(camera, at) };
    }
    return moved;
  }

  /** Goes on the way for some seconds. */
  function travel(seconds: number): void {
    if (!way) return;
    const force = way.end ? FLIGHT_FORCE : ZOOM_FORCE;
    const [zoom, x, y] = [relax(way.zoom, force, seconds), relax(way.x, force, seconds), relax(way.y, force, seconds)];
    way = { ...way, zoom, x, y };
    // So little is left that a jump there moves nothing by more than a tenth of a pixel.
    const over = ({ left, speed }: Spring, least: number) => Math.abs(left) < least && Math.abs(speed) < least * force;
    if (over(zoom, 0.00005) && over(x, 0.05) && over(y, 0.05)) {
      camera = way.end ?? holdAt(way.point, way.at, way.goal, boundsNow(), size);
      way = null;
      return;
    }
    const at = { x: way.at.x + x.left, y: way.at.y + y.left };
    camera = (way.end ? holdFlat : holdAt)(way.point, at, way.goal * Math.exp(zoom.left), boundsNow(), size);
  }

  /** A glide, or somebody who steers. */
  function float(toward: Point, seconds: number): void {
    const far = Math.max(Math.hypot(toward.x, toward.y), 1);
    // The map moves the other way.
    const wanted = (part: number) => (part === 0 ? 0 : (-part / far) * STEER_SPEED * size.width);
    const [toX, toY] = [wanted(toward.x), wanted(toward.y)];
    if (toX !== 0 || toY !== 0) {
      // Whoever steers does not want to be taken somewhere else.
      if (way?.end) way = null;
      ease = STEER_EASE;
    }
    else if (drift === NONE) return;
    if (reducedMotion()) drift = { x: toX, y: toY };
    const [x, y] = [runOn(drift.x, toX, ease, seconds), runOn(drift.y, toY, ease, seconds)];
    const moved = shift(x.way, y.way);
    // At the edge of the map it stops.
    drift = { x: Math.abs(moved.x - x.way) > 0.01 ? 0 : x.speed, y: Math.abs(moved.y - y.way) > 0.01 ? 0 : y.speed };
    if (toX === 0 && toY === 0 && Math.hypot(drift.x, drift.y) < SLOWEST) drift = NONE;
  }

  /** Moves over to another view: the middle and the zoom together. */
  function fly(end: Camera): void {
    if (reducedMotion()) {
      stop();
      camera = end;
      redraw();
      return;
    }
    const speed = way?.zoom.speed ?? 0;
    const zoom = { left: Math.log(camera.scale / end.scale), speed };
    const middle = { x: size.width / 2, y: size.height / 2 };
    const axis = (key: 'x' | 'y'): { point: number; at: number; beside: Spring } => {
      const now = drift[key] + (way ? way[key].speed - way.point[key] * camera.scale * way.zoom.speed : 0);
      // Between two scales there is one point that is at the same spot in both views. Around it, the way looks the straightest.
      const zooms = Math.abs(zoom.left) > SAME_SCALE;
      const point = zooms ? (camera[key] - end[key]) / (end.scale - camera.scale) : (middle[key] - end[key]) / end.scale;
      const at = end[key] + point * end.scale;
      // It goes on with the speed it has, so that one place after the other makes one smooth way.
      return { point, at, beside: { left: camera[key] - at + point * camera.scale, speed: now + point * camera.scale * speed } };
    };
    const [x, y] = [axis('x'), axis('y')];
    way = { goal: end.scale, point: { x: x.point, y: y.point }, at: { x: x.at, y: y.at }, zoom, x: x.beside, y: y.beside, end };
    drift = NONE;
    start();
  }

  function fit(): void {
    // Nothing to fit while the other screen is open.
    if (canvas.clientWidth === 0 || canvas.clientHeight === 0) return;
    const bounds = boundsNow();
    const before = size;
    globe = bounds.globe;
    size = { width: canvas.clientWidth, height: canvas.clientHeight };
    canvas.width = Math.round(size.width * devicePixelRatio);
    canvas.height = Math.round(size.height * devicePixelRatio);
    if (before.width === 0) camera = openingCamera(bounds, size, opening());
    else {
      const middle = { x: before.width / 2, y: before.height / 2 };
      // A larger window may have to come closer, or the world would end inside it.
      const moved = (old: Camera): Camera => centerOn(toMap(old, middle), allowedScale(old.scale, bounds, size), bounds, size);
      camera = moved(camera);
      if (way?.end) fly(moved(way.end));
      else if (way) {
        const goal = allowedScale(way.goal, bounds, size);
        // With another goal, the old speed would carry the map past it.
        const speed = goal === way.goal ? way.zoom.speed : 0;
        way = { ...way, goal, at: toScreen(camera, way.point), zoom: { left: Math.log(camera.scale / goal), speed } };
      }
    }
    redraw();
  }

  /** The settings may have made the world flat, or a globe again. Then the camera starts over from what it shows in its middle. */
  function follow(): void {
    const bounds = boundsNow();
    if (bounds.globe === globe) return;
    globe = bounds.globe;
    stop();
    camera = centerOn(toMap(camera, { x: size.width / 2, y: size.height / 2 }), allowedScale(camera.scale, bounds, size), bounds, size);
  }

  /** Tells whoever wants to know that the camera rests. Returns whether that is still to come. */
  function watch(now: number): boolean {
    const { camera: before, at } = shown;
    shown = { camera, at: now };
    if (!rested || camera === known) return false;
    // How far the corners went that moved the most
    const away = (corner: Point): number => {
      const to = toScreen(camera, toMap(before, corner));
      return Math.hypot(to.x - corner.x, to.y - corner.y);
    };
    const most = Math.max(away(NONE), away({ x: size.width, y: size.height }));
    if (most > (CALM * Math.max(now - at, 1)) / 1000) return true;
    // The first picture of a map is no move.
    const first = known === null;
    known = camera;
    if (!first) rested();
    return false;
  }

  const viewport: Viewport = {
    // Asked for when something is drawn: in a browser that has just started, the first one takes half a second.
    get ctx() { return canvas.getContext('2d')!; },
    get camera() { return camera; },
    get size() { return size; },
    get pixelRatio() { return canvas.width / size.width; },
    get open() { return size.width > 0; },
    step(now) {
      if (size.width === 0) return false;
      follow();
      const toward = steering();
      const steers = toward.x !== 0 || toward.y !== 0;
      if (resting && steers) [resting, starting, last] = [false, true, now];
      if (!resting) {
        const seconds = Math.min(Math.max(now - last, starting ? FIRST : 0), LONGEST) / 1000;
        [starting, last] = [false, now];
        travel(seconds);
        float(toward, seconds);
        resting = way === null && drift === NONE && !steers;
      }
      const waits = watch(now);
      return !resting || waits;
    },
    wake: start,
    zoom(factor, at = { x: size.width / 2, y: size.height / 2 }, direct = false) {
      if (size.width === 0) return;
      const bounds = boundsNow();
      // Several turns of the wheel add up. On the way to another place, it starts from what shows.
      const goal = allowedScale((way && !way.end ? way.goal : camera.scale) * factor, bounds, size);
      // The point under the mouse has to stay, unless somebody is steering as well.
      if (ease === GLIDE) drift = NONE;
      if (direct || reducedMotion()) {
        camera = zoomAt(camera, goal / camera.scale, at, bounds, size);
        way = null;
        redraw();
        return;
      }
      const zoom = { left: Math.log(camera.scale / goal), speed: way?.zoom.speed ?? 0 };
      way = { goal, point: toMap(camera, at), at, zoom, x: REST, y: REST, end: null };
      start();
    },
    release() {
      const now = performance.now();
      const recent = trail.filter(({ at }) => now - at < TRAIL);
      trail = [];
      if (recent.length < 2 || reducedMotion()) return;
      const [from, to] = [recent[0]!, recent.at(-1)!];
      const seconds = Math.max(now - from.at, FIRST) / 1000;
      const speed = { x: (to.x - from.x) / seconds, y: (to.y - from.y) / seconds };
      if (Math.hypot(speed.x, speed.y) < THROW) return;
      [drift, ease] = [speed, GLIDE];
      start();
    },
    pan(right, down, at) {
      if (way?.end) way = null;
      // Toward the rim of the globe the same way of the hand is more land.
      const [from, to] = at ? [flatten(camera, { x: at.x - right, y: at.y - down }), flatten(camera, at)] : [NONE, { x: right, y: down }];
      const [dx, dy] = [to.x - from.x, to.y - from.y];
      drift = NONE;
      const now = performance.now();
      const { x, y } = trail.at(-1) ?? NONE;
      trail = [...trail.filter(({ at }) => now - at < TRAIL), { x: x + dx, y: y + dy, at: now }];
      shift(dx, dy);
      redraw();
    },
    center(on, at = { x: size.width / 2, y: size.height / 2 }) {
      if (size.width === 0) return;
      fly(holdAt(on, at, way?.goal ?? camera.scale, boundsNow(), size));
    },
    jump(to) {
      if (size.width === 0) return;
      const { scale } = way?.end ?? camera;
      stop();
      camera = centerOn(to, scale, boundsNow(), size);
      redraw();
    },
    overview(on) {
      if (size.width === 0) return;
      const bounds = boundsNow();
      const whole = allowedScale(0, bounds, size);
      fly((way?.goal ?? camera.scale) > whole * 1.05 ? centerOn(on, whole, bounds, size) : openingCamera(bounds, size, on));
    },
    reset() {
      stop();
      size = { width: 0, height: 0 };
      known = null;
      fit();
    },
    show(point, edge) {
      // On the way to another place, what counts is what will show there.
      const there = way?.end ?? camera;
      const at = toScreen(there, point);
      const rim = edge * there.scale;
      const visible =
        at.x > rim && at.x < size.width - rim && at.y > rim && at.y < size.height - rim;
      if (!visible) viewport.center(point);
    },
    toMap: (at) => toMap(camera, at),
    toScreen: (point) => toScreen(camera, point),
  };
  // Whoever presses a button on a map that was thrown wants it to stop there. It listens itself, because that is so for every map.
  canvas.addEventListener('pointerdown', () => {
    trail = [];
    if (ease === GLIDE) drift = NONE;
  });
  // Once right away, so a tap before the first frame already finds the right spot.
  fit();
  new ResizeObserver(fit).observe(canvas);
  // The same size may need more pixels, as when the window moves to a sharper screen.
  whenDensityChanges(fit);
  return viewport;
}
