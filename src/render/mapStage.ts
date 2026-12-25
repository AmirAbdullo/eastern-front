import { reducedMotion } from './motion';
import type { GlMap } from './gl/worldMap';
import { whenFlagLoads } from './flags';
import { whenBaked } from './models/sprites';
import { drawWorld, type WorldScene } from './worldView';

/*
 * Draws the map of the world on a canvas: with the graphics card when that works, and otherwise the way it was done
 * before. The WebGL picture lies behind the canvas of the screen, which then stays clear and only listens to the mouse.
 */

export interface MapStage {
  /** Returns whether there is more to draw soon, even if nothing in the game changes. */
  draw(scene: WorldScene, now: number): boolean;
}

let asked: Promise<void> | null = null;
let shared: GlMap | null = null;
/** Nobody has to wait longer than this for the map. */
const PATIENCE = 5000;
let loading = false;
const redraws = new Set<() => void>();
const redrawAll = (): void => redraws.forEach((redraw) => redraw());

/** The part with PixiJS is large, so it only loads once a map is about to show. */
function load(): void {
  if (asked) return;
  loading = true;
  const done = (): void => {
    if (loading) redrawAll();
    loading = false;
  };
  setTimeout(done, PATIENCE);
  asked = import('./gl/worldMap')
    .then(({ createGlMap }) => createGlMap())
    .then((map) => {
      if (!map) return;
      shared = map;
      map.whenLost(() => {
        shared = null;
        map.canvas.remove();
        redrawAll();
      });
      whenBaked(() => map.renew(false));
      whenFlagLoads(() => map.renew(true));
    })
    // Offline before it was ever loaded, or a driver that does not know what it wants: the plain map does it too.
    .catch((error: unknown) => console.warn('The map is drawn without WebGL.', error))
    .then(() => {
      loading = false;
      redrawAll();
    });
}

/** While nothing happens, the sea still moves, but not at the full rate of the screen. */
const IDLE_MS = 30;

export function createMapStage(canvas: HTMLCanvasElement, redraw: () => void): MapStage {
  const ctx = canvas.getContext('2d')!;
  let [clear, waiting] = [false, 0];
  redraws.add(redraw);
  return {
    draw(scene, now) {
      // On a screen that is closed. The picture is with the open one.
      if (canvas.offsetParent === null) return false;
      load();
      if (!shared) {
        clear = false;
        canvas.classList.remove('is-clear');
        // The plain map would only flash up for a moment while the other one is on its way.
        if (!loading) drawWorld(ctx, scene, canvas.width / scene.view.width);
        else ctx.clearRect(0, 0, canvas.width, canvas.height);
        return false;
      }
      const { canvas: picture } = shared;
      if (picture.nextElementSibling !== canvas) canvas.before(picture);
      const { style } = picture;
      const box = [canvas.offsetLeft, canvas.offsetTop, canvas.offsetWidth, canvas.offsetHeight].map((value) => `${value}px`);
      if (style.left !== box[0] || style.top !== box[1] || style.width !== box[2] || style.height !== box[3]) {
        [style.left, style.top, style.width, style.height] = box as [string, string, string, string];
      }
      if (!clear) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvas.classList.add('is-clear');
        clear = true;
      }
      const still = reducedMotion();
      const more = shared.draw(scene, now, still);
      if (more) return true;
      if (!still && !waiting) {
        waiting = window.setTimeout(() => {
          waiting = 0;
          redraw();
        }, IDLE_MS - 12);
      }
      return false;
    },
  };
}
