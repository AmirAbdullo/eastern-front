import type { Camera, Size } from '../camera';

/**
 * The camera as it is seen. The map knows at once where it wants to look; this follows softly, moves in at the start of a
 * battle, and shakes a little when something big goes off.
 */
export interface Rig {
  /** The next picture is taken from the right place at once, for example while a finger moves the map. */
  snap(): void;
  /** Moves in from further away. */
  approach(now: number, ms: number): void;
  kick(size: number, now: number): void;
  follow(target: Camera, view: Size, now: number): { readonly camera: Camera; readonly moving: boolean };
}

/** After this many milliseconds a third of the way is left. */
const EASE_MS = 85;
const KICK_MS = 380;
/** Most pixels it shakes by. */
const MOST = 7;
/** How much smaller the map is before the camera moves in. */
const AWAY = 0.8;

export function createRig(): Rig {
  let seen: Camera | null = null;
  let last = 0;
  let arrival: { start: number; ms: number } | null = null;
  let kicks: { start: number; size: number }[] = [];
  return {
    snap() {
      seen = null;
    },
    approach(now, ms) {
      seen = null;
      arrival = { start: now, ms };
    },
    kick(size, now) {
      kicks.push({ start: now, size });
    },
    follow(target, view, now) {
      const passed = Math.min(Math.max(now - last, 0), 100);
      last = now;
      let moving = false;
      if (seen) {
        const far = Math.max(Math.abs(seen.x - target.x), Math.abs(seen.y - target.y), Math.abs(seen.scale - target.scale) * view.width);
        if (far > 0.5) {
          const share = 1 - Math.exp(-passed / EASE_MS);
          // x and y change in step with the scale, so the point under the mouse stays there while zooming.
          seen = { scale: seen.scale + (target.scale - seen.scale) * share, x: seen.x + (target.x - seen.x) * share, y: seen.y + (target.y - seen.y) * share };
          moving = true;
        } else seen = target;
      } else seen = target;
      let camera = seen;

      if (arrival) {
        const part = (now - arrival.start) / arrival.ms;
        if (part >= 1) arrival = null;
        else {
          moving = true;
          const size = AWAY + (1 - AWAY) * (1 - (1 - Math.max(part, 0)) ** 3);
          const [x, y] = [view.width / 2, view.height / 2];
          camera = { scale: camera.scale * size, x: x + (camera.x - x) * size, y: y + (camera.y - y) * size };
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
