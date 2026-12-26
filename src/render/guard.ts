import limits from '../../data/guard.json';
import type { Pass } from './gl/timing';

/*
 * Watches whether the graphics card keeps up with the map, and says when it has not for a while. What happens then is up to
 * mapStage.ts: with "automatic" the map gets a little plainer, see `ease` in graphics.ts. It never gets finer again by itself, or
 * it would go back and forth. (Package E. The numbers are in data/guard.json, and section 2.7 of docs/graphics-plan.md has the
 * reasons.) It loads with the map.
 *
 * The numbers, in milliseconds: `calm` is how long a map that just opened is left alone, `settle` the same after a change, and
 * `asleep` a gap that no slow card makes, but a hidden tab does. A `window` is judged as a whole. `card` is the most that the card
 * may take, `gap` the most between two pictures where it does not say, and `draw` how long our own drawing may take before the
 * processor is to blame. At `hopeless` times these, small steps would not help. `warm` is a number of frames: so long the card needs to wake up, and so old its answers can be,
 * but never longer than `warmAtMost`, because a very slow card would take half a minute for them.
 */

/** One picture of the map that was just drawn. */
export interface Seen {
  /** When its frame began, in milliseconds. */
  readonly now: number;
  /** The one before was meant to be followed by this one at once, so the time in between was needed and not just left to pass. */
  readonly follows: boolean;
  /** Milliseconds between two pictures if all goes well: those of 60 a second, or more if the player wants fewer pictures. */
  readonly wanted: number;
  /** How long our own drawing took the processor, and everything it did from the beginning of the frame until then. */
  readonly work: number;
  readonly busy: number;
  /** Pictures of the map are still on their way, or being worked out. */
  readonly loading: boolean;
}

/** How the graphics card did for a while: "far" is so slow that it takes a much plainer map. */
export type Verdict = 'fine' | 'slow' | 'far';

export interface Guard {
  /** Another map opened, so that much is new for the graphics card. */
  open(now: number): void;
  /** The settings changed, and what was seen before them says nothing any more. */
  settle(now: number): void;
  /** Once for each picture. `times` are those of the graphics card, empty if it does not say. Anything but "fine" only comes after a while. */
  saw(seen: Seen, times: () => ReadonlyMap<Pass, number>): Verdict;
}

/** The limits are meant for so many milliseconds between two pictures. Whoever wants fewer pictures gives the card more time. */
const FRAME = 1000 / 60;
/** Its answers are means over many frames, so asking once in so many is enough. */
const ASK_EVERY = 5;

/** The value that this share of them stays under. */
function at(share: number, values: readonly number[]): number {
  return values.toSorted((a, b) => a - b)[Math.min(Math.floor(values.length * share), values.length - 1)]!;
}

export function createGuard(): Guard {
  /** Nothing counts before this. */
  let quiet = Infinity;
  let last = -Infinity;
  /** How many pictures have followed each other at once. */
  let row = 0;
  /** When the first of them came. */
  let rowFrom = -Infinity;
  /** Windows in a row that were too slow. */
  let bad = 0;
  /** The window that is being filled. */
  let frames: { readonly gap: number; readonly work: number; readonly busy: number }[] = [];
  let cards: number[] = [];
  let length = 0;

  function empty(): void {
    [frames, cards, length] = [[], [], 0];
  }

  function rest(until: number): void {
    empty();
    [quiet, bad] = [until, 0];
  }

  /** Most slow frames are a quarter of all or more, and a single hitch is not. So everything is about the slowest quarter. */
  function judge(wanted: number): Verdict {
    const gap = at(0.75, frames.map((frame) => frame.gap));
    const patience = wanted / FRAME;
    // A card with little to do clocks down and takes longer. So when it is not busy for a good part of the time, it is not to blame.
    if (cards.length > 0) {
      const card = at(0.5, cards);
      if (card <= Math.max(limits.card * patience, gap * limits.cardShare)) return 'fine';
      return card > limits.card * patience * limits.hopeless ? 'far' : 'slow';
    }
    const busy = at(0.75, frames.map((frame) => frame.busy));
    const work = at(0.75, frames.map((frame) => frame.work));
    if (gap <= limits.gap * patience || work >= limits.draw || busy >= gap * limits.busyShare) return 'fine';
    return gap > limits.gap * patience * limits.hopeless ? 'far' : 'slow';
  }

  return {
    open: (now) => rest(now + limits.calm),
    settle: (now) => rest(Math.max(now + limits.settle, quiet)),
    saw({ now, follows, wanted, work, busy, loading }, times) {
      const gap = now - last;
      last = now;
      if (loading || (follows && gap > limits.asleep)) {
        [row, rowFrom] = [0, now];
        rest(Math.max(now + limits.settle, quiet));
        return 'fine';
      }
      if (follows) row++;
      else [row, rowFrom] = [0, now];
      if (now < quiet || (row <= limits.warm && now - rowFrom < limits.warmAtMost)) return 'fine';
      if (frames.length % ASK_EVERY === 0) {
        const card = [...times().values()].reduce((sum, time) => sum + time, 0);
        if (card > 0 && Number.isFinite(card)) cards.push(card);
      }
      frames.push({ gap, work, busy });
      length += gap;
      if (length < limits.window || frames.length < limits.leastFrames) return 'fine';
      const verdict = judge(wanted);
      bad = verdict === 'fine' ? 0 : bad + 1;
      empty();
      if (bad < limits.badWindows) return 'fine';
      bad = 0;
      return verdict;
    },
  };
}
