import type { Point } from '../core/hex';
import type { WorldShapes } from './regionShapes';
import type { Counter, Stand } from './stands';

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

/* ---------- Counters ---------- */

/** A counter that has joined another one, on its way there. */
export interface Leaving {
  readonly counter: Counter;
  readonly at: Point;
  /** How much of it still shows. */
  readonly alpha: number;
}

/** Counters slide when they join, part or make room for each other, instead of being somewhere else at once. */
export interface Slider {
  /**
   * Once a frame, with every counter of the map. `at` says where each of them is seen. `jump` is what counts as another spot, in
   * map units: a march moves them a little in every frame, and that is no slide. `still` puts everything in its place at once.
   */
  update(counters: readonly Counter[], jump: number, now: number, still: boolean): { at(counter: Counter): Point; leaving: readonly Leaving[]; settled: boolean };
}

/** So long takes a slide, in milliseconds. */
export const SLIDE_MS = 140;

interface Slide {
  /** Where the counter belongs. */
  readonly aim: Point;
  /** How far from there it was when the slide began. */
  readonly from: Point;
  readonly since: number;
  readonly counter: Counter;
}

const NONE: Point = { x: 0, y: 0 };

export function createSlider(): Slider {
  /** The slide of the counter that each stand is a part of, by the key of the stand. */
  let slides = new Map<string, Slide>();
  let leaving = new Map<string, { counter: Counter; from: Point; since: number }>();
  let before: readonly Counter[] = [];

  /** What is left of the way, from 1 to 0: fast at first, then slower. */
  const left = (since: number, now: number): number => Math.max(1 - (now - since) / SLIDE_MS, 0) ** 2;
  const seenAt = ({ aim, from, since }: Slide, now: number): Point => {
    const share = from === NONE ? 0 : left(since, now);
    return share === 0 ? aim : { x: aim.x + from.x * share, y: aim.y + from.y * share };
  };

  return {
    update(counters, jump, now, still) {
      const known = slides;
      if (counters !== before || still) {
        const next = new Map<string, Slide>();
        const going = new Map<string, { counter: Counter; from: Point; since: number }>();
        for (const counter of counters) {
          const old = still ? undefined : known.get(counter.key);
          let slide: Slide = { aim: counter.at, from: NONE, since: now, counter };
          if (old) {
            const { x, y } = seenAt(old, now);
            const isElsewhere = Math.abs(old.aim.x - counter.at.x) > jump || Math.abs(old.aim.y - counter.at.y) > jump;
            if (isElsewhere) slide = { ...slide, from: { x: x - counter.at.x, y: y - counter.at.y } };
            else if (old.from !== NONE && now - old.since < SLIDE_MS) slide = { ...slide, from: old.from, since: old.since };
          }
          for (const { key } of counter.parts) {
            next.set(key, slide);
            if (still || key === counter.key) continue;
            // It had a counter of its own a moment ago.
            const own = known.get(key);
            if (own?.counter.key === key) going.set(key, { counter: own.counter, from: seenAt(own, now), since: now });
            else if (leaving.has(key)) going.set(key, leaving.get(key)!);
          }
        }
        [slides, leaving, before] = [next, going, counters];
      }
      let settled = true;
      const gone: Leaving[] = [];
      for (const [key, { counter, from, since }] of leaving) {
        const share = left(since, now);
        if (share === 0) {
          leaving.delete(key);
          continue;
        }
        settled = false;
        const to = seenAt(slides.get(key)!, now);
        gone.push({ counter, at: { x: to.x + (from.x - to.x) * share, y: to.y + (from.y - to.y) * share }, alpha: share });
      }
      for (const { from, since } of slides.values()) if (from !== NONE && now - since < SLIDE_MS) settled = false;
      return {
        // One that is not among them, on its way out, is where it belongs.
        at(counter) {
          const slide = slides.get(counter.key);
          return slide ? seenAt(slide, now) : counter.at;
        },
        leaving: gone, settled,
      };
    },
  };
}
