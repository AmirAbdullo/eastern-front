import { FLAT, type Camera, type Size } from '../camera';

/** What a battle adds to the camera of its map, which glides by itself: it moves in at the start, and shakes a little when something big goes off. */
export interface Rig {
  /** Moves in from further away. */
  approach(now: number, ms: number): void;
  kick(size: number, now: number): void;
  follow(target: Camera, view: Size, now: number): { readonly camera: Camera; readonly moving: boolean };
}

const KICK_MS = 380;
/** Most pixels it shakes by. */
const MOST = 7;
/** How much smaller the map is before the camera moves in. */
const AWAY = 0.8;

export function createRig(): Rig {
  let arrival: { start: number; ms: number } | null = null;
  let kicks: { start: number; size: number }[] = [];
  return {
    approach(now, ms) {
      arrival = { start: now, ms };
    },
    kick(size, now) {
      kicks.push({ start: now, size });
    },
    follow(target, view, now) {
      let moving = false;
      let camera = target;

      if (arrival) {
        const part = (now - arrival.start) / arrival.ms;
        if (part >= 1) arrival = null;
        else {
          moving = true;
          const size = AWAY + (1 - AWAY) * (1 - (1 - Math.max(part, 0)) ** 3);
          const [x, y] = [view.width / 2, view.height / 2];
          camera = { ...FLAT, scale: camera.scale * size, x: x + (camera.x - x) * size, y: y + (camera.y - y) * size };
        }
      }
      kicks = kicks.filter(({ start }) => now - start < KICK_MS);
      if (kicks.length > 0) {
        moving = true;
        let [x, y] = [0, 0];
        for (const { start, size } of kicks) {
          const age = Math.max(now - start, 0);
          const force = size * Math.exp(-age / 95) * (1 - age / KICK_MS);
          x += force * Math.sin(age / 15 + start);
          y += force * Math.cos(age / 18 + start * 0.7);
        }
        const limit = Math.min(1, MOST / Math.max(Math.hypot(x, y), 0.001));
        camera = { ...camera, x: camera.x + x * limit, y: camera.y + y * limit };
      }
      return { camera, moving };
    },
  };
}
