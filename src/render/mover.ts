import type { Point } from '../core/hex';
import type { WorldShapes } from './regionShapes';
import type { Stand } from './stands';

/** Everything on the map as it is seen: on its way to where it belongs, instead of jumping there. */
export interface Mover {
  /** `settled` is false while something still has a way to go. */
  update(stands: readonly Stand[], shapes: WorldShapes, now: number): { stands: Stand[]; settled: boolean };
  /** Everything is where it belongs, at once: another campaign, or a player who wants less motion. */
  reset(): void;
}

/** After this many milliseconds a third of the way is left. */
const EASE_MS = 150;
/** Further than this is no march, but another place. In map units. */
const JUMP = 260;
/** Degrees that a piece turns in a millisecond. */
const TURN = 0.55;
/** A step of the march, in map units. */
const STRIDE = 5;

interface Seen {
  readonly at: Point;
  readonly heading: number | null;
  readonly walked: number;
}

const between = (a: number, b: number): number => ((b - a + 540) % 360) - 180;

export function createMover(): Mover {
  /** Where every unit was seen last. */
  let seen = new Map<string, Seen>();
  let last = 0;
  /** What came in and went out when everything was in its place. */
  let still: { from: readonly Stand[]; stands: Stand[] } | null = null;

  return {
    update(stands, shapes, now) {
      const passed = Math.min(Math.max(now - last, 0), 100);
      last = now;
      if (still?.from === stands) return { stands: still.stands, settled: true };
      const share = 1 - Math.exp(-passed / EASE_MS);
      let settled = true;
      const next = new Map<string, Seen>();
      const moved = stands.map((stand): Stand => {
        // Units that split off or join start where they were.
        const known = stand.units.map(({ id }) => seen.get(id)).find((place) => place !== undefined);
        const aim = stand.heading ?? known?.heading ?? null;
        let { at } = stand;
        let heading = aim;
        let walked = 0;
        if (known) {
          const way = Math.hypot(at.x - known.at.x, at.y - known.at.y);
          walked = known.walked;
          if (way > 0.4 && way < Math.max(JUMP, shapes.width / 40)) {
            settled = false;
            at = { x: known.at.x + (at.x - known.at.x) * share, y: known.at.y + (at.y - known.at.y) * share };
            walked += way * share;
          }
          if (aim !== null && known.heading !== null) {
            const turn = between(known.heading, aim);
            if (Math.abs(turn) > TURN * passed) {
              settled = false;
              heading = known.heading + Math.sign(turn) * TURN * passed;
            }
          }
        }
        for (const { id } of stand.units) next.set(id, { at, heading, walked });
        const marching = known !== undefined && walked !== known.walked;
        return { ...stand, at, heading, step: marching ? 1 + (Math.floor(walked / STRIDE) % 2) : 0 };
      });
      seen = next;
      still = settled && moved.every(({ step }) => step === 0) ? { from: stands, stands: moved } : null;
      return { stands: moved, settled };
    },
    reset() {
      seen = new Map();
      still = null;
    },
  };
}
