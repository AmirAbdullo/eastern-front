import type { Container } from 'pixi.js';
import { toScreen } from '../camera';
import { marksIn, type PlacedMark, type Places } from '../markPlaces';
import { writtenOn } from '../marks';
import type { WorldScene } from '../worldView';
import type { Bakery } from './bakery';
import type { FrameInfo, MapLayer } from './frame';
import { createPool } from './pool';

/* Ports, fortresses, air bases and whose sea it is: small signs that keep their size on the screen, below all counters and names. */

export interface Marks extends MapLayer {
  readonly screen: Container;
  /** Comes after the names, because it keeps clear of them. */
  update(scene: WorldScene, frame: FrameInfo): ReturnType<MapLayer['update']>;
}

/** They come in so many milliseconds, and go a little faster. */
const FADE = 220;
/** On a map that rests, a mark that is more pixels away now fades in there, instead of jumping. */
const JUMP = 4;
/** While the map moves, they stay with it, and look for room again after so many milliseconds. */
const AGAIN = 130;

interface Shown {
  mark: PlacedMark;
  glow: number;
  aim: 0 | 1;
}

export function createMarks(bakery: Bakery): Marks {
  const pool = createPool();
  const shown = new Map<string, Shown>();
  let known: readonly unknown[] = [];
  let view: readonly unknown[] = [];
  let places: Places = new Map();
  let placedAt = -Infinity;
  /** The map has moved since they were placed. */
  let isLate = false;

  return {
    screen: pool.container,
    destroy() {
      pool.container.destroy({ children: true });
    },
    update(scene, { resolution, still, passed, now: time }) {
      const { state, shapes, camera, mode, view: { width, height } } = scene;
      const at = [shapes, camera.x, camera.y, camera.scale, camera.bend, width, height];
      const rests = at.every((part, i) => part === view[i]);
      view = at;
      // The names look for room again whenever armies have moved.
      const now = [writtenOn(shapes), mode, state.holders, state.factions, state.wars];
      isLate ||= !rests || now.some((part, i) => part !== known[i]);
      if (isLate && (rests || time - placedAt >= AGAIN || shown.size === 0)) {
        [isLate, placedAt] = [false, time];
        const placed = marksIn(scene, writtenOn(shapes), places);
        [known, places] = [now, placed.places];
        for (const one of shown.values()) one.aim = 0;
        for (const mark of placed.marks) {
          const old = shown.get(mark.key);
          const jumps = old !== undefined && rests && Math.hypot(old.mark.dx - mark.dx, old.mark.dy - mark.dy) > JUMP;
          if (old && !jumps) [old.mark, old.aim] = [mark, 1];
          else shown.set(mark.key, { mark, glow: 0, aim: 1 });
        }
      }
      let more = isLate;
      const step = still ? 1 : passed / FADE;
      const snap = (value: number): number => Math.round(value * resolution) / resolution;
      pool.begin();
      for (const [key, one] of shown) {
        one.glow = one.aim === 1 ? Math.min(one.glow + step, 1) : Math.max(one.glow - step * 1.6, 0);
        if (one.glow === 0) {
          shown.delete(key);
          continue;
        }
        if (one.glow !== one.aim) more = true;
        const { look, paint, at: spot, dx, dy, alpha } = one.mark;
        const { x, y } = toScreen(camera, spot);
        const texture = bakery.get(`mark ${look} ${resolution}`, 50 * resolution, 28 * resolution, (ctx) => {
          ctx.scale(resolution, resolution);
          ctx.shadowColor = 'rgba(8, 10, 4, 0.6)';
          ctx.shadowBlur = 2.5 * resolution;
          paint(ctx);
        });
        pool.take(texture, snap(x + dx), snap(y + dy), 1 / resolution, one.glow * alpha);
      }
      pool.end();
      return { more, drawing: false };
    },
  };
}
