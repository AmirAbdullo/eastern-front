import { afterEach, describe, expect, it } from 'vitest';
import presets from '../../data/graphics.json';
import limits from '../../data/guard.json';
import type { Pass } from './gl/timing';
import { ease, foundCard, graphics, inUse, isEased, setPart, setPreset, stepDown, type Quality } from './graphics';
import { createGuard, type Guard, type Seen, type Verdict } from './guard';

const FRAME = 1000 / 60;

/** What a computer does in one frame. */
interface Turn {
  /** Milliseconds since the frame before. */
  gap?: number;
  /** Milliseconds of the graphics card, or null when it does not say. */
  card?: number | null;
  seen?: Partial<Omit<Seen, 'now'>>;
}

/** Runs a guard with a clock of its own. */
function computer() {
  const guard: Guard = createGuard();
  let now = 1000;
  let frame = 0;
  guard.open(now);
  return {
    guard,
    get now() { return now; },
    /** For so many seconds. Returns after how many of them the guard spoke up. */
    run(seconds: number, turn: (frame: number) => Turn, heard: (verdict: Verdict) => void = () => {}): number[] {
      const start = now;
      const said: number[] = [];
      while (now < start + seconds * 1000) {
        const { gap = FRAME, card = null, seen } = turn(frame++);
        now += gap;
        const times = new Map<Pass, number>(card === null ? [] : [['surface', card * 0.75], ['composite', card * 0.25]]);
        const verdict = guard.saw({ now, follows: true, wanted: FRAME, work: 3, busy: 4, loading: false, ...seen }, () => times);
        if (verdict === 'fine') continue;
        said.push((now - start) / 1000);
        heard(verdict);
      }
      return said;
    },
  };
}

const AT_MOST = limits.card;
/**
 * The guard speaks up after so many seconds at the earliest, if it leaves the map alone for so many milliseconds first. One frame
 * may have begun before that was over.
 */
const earliest = (alone: number) => (alone + limits.badWindows * limits.window - FRAME) / 1000;

describe('the guard, with a card that says how long it takes', () => {
  it('is quiet while all is well, also exactly at the limit', () => {
    expect(computer().run(600, () => ({ card: 6 }))).toEqual([]);
    expect(computer().run(600, () => ({ card: AT_MOST }))).toEqual([]);
  });

  it('speaks up when the card has been too slow for two windows, and not in the first seconds of a map', () => {
    const [first, ...others] = computer().run(30, () => ({ card: AT_MOST + 0.1 }));
    expect(first).toBeGreaterThanOrEqual(earliest(limits.calm));
    expect(first).toBeLessThan(earliest(limits.calm) + 1);
    expect(others.length).toBeGreaterThan(0);
  });

  it('needs two bad windows in a row', () => {
    // Three and a half seconds of every seven are bad, so there is a good window after each bad one.
    expect(computer().run(600, (frame) => ({ card: frame % 360 < 180 ? 30 : 5 }))).toEqual([]);
  });

  it('does not mind one long hitch, or some every second', () => {
    const { run } = computer();
    run(20, () => ({ card: 5 }));
    expect(run(20, (frame) => (frame % 1200 === 0 ? { gap: 900, card: 200 } : { card: 5 }))).toEqual([]);
    expect(run(60, (frame) => (frame % 60 === 0 ? { gap: 120, card: 5 } : { card: 5 }))).toEqual([]);
  });

  it('gives the card more time when the player wants fewer pictures', () => {
    const limited = { gap: 2 * FRAME, seen: { wanted: 2 * FRAME } };
    expect(computer().run(120, () => ({ ...limited, card: 1.9 * AT_MOST }))).toEqual([]);
    expect(computer().run(120, () => ({ ...limited, card: 2.1 * AT_MOST })).length).toBeGreaterThan(0);
  });

  it('does not blame the card for a slow processor, even though a card with little to do clocks down', () => {
    expect(computer().run(120, () => ({ gap: 60, card: 16, seen: { work: 20, busy: 55 } }))).toEqual([]);
    expect(computer().run(120, () => ({ gap: 60, card: 5, seen: { work: 3, busy: 4 } }))).toEqual([]);
  });

  it('leaves out frames of a map at rest, and the first ones after it, when the card is still waking up', () => {
    expect(computer().run(120, () => ({ gap: 2 * FRAME, card: 25, seen: { follows: false } }))).toEqual([]);
    expect(computer().run(120, (frame) => ({ card: 25, seen: { follows: frame % limits.warm !== 0 } }))).toEqual([]);
  });

  it('says when the card is so slow that small steps would not help', () => {
    const verdictOf = (turn: Turn): Verdict | undefined => {
      const all: Verdict[] = [];
      computer().run(30, () => turn, (verdict) => all.push(verdict));
      return all[0];
    };
    expect([verdictOf({ card: 2.4 * AT_MOST }), verdictOf({ card: 2.6 * AT_MOST })]).toEqual(['slow', 'far']);
    expect([verdictOf({ gap: 2.4 * limits.gap }), verdictOf({ gap: 2.6 * limits.gap })]).toEqual(['slow', 'far']);
    // Whoever wants 30 pictures has more patience here as well.
    expect(verdictOf({ gap: 60, card: 2.6 * AT_MOST, seen: { wanted: 2 * FRAME } })).toBe('slow');
  });

  it('takes no number that is none', () => {
    for (const card of [NaN, Infinity, 0, -5]) expect(computer().run(60, () => ({ card }))).toEqual([]);
  });

  it('is quiet while pictures of the map are on their way, and for a moment after', () => {
    const { run } = computer();
    expect(run(60, () => ({ card: 40, seen: { loading: true } }))).toEqual([]);
    const [first] = run(30, () => ({ card: 40 }));
    expect(first).toBeGreaterThanOrEqual(earliest(limits.settle));
  });

  it('begins again after a change, and when another map opens', () => {
    const tooSlow = () => ({ card: 40 });
    for (const [what, alone] of [['settle', limits.settle], ['open', limits.calm]] as const) {
      const one = computer();
      // One window was bad already.
      expect(one.run(limits.calm / 1000 + 5, tooSlow)).toEqual([]);
      one.guard[what](one.now);
      expect(one.run(30, tooSlow)[0]).toBeGreaterThanOrEqual(earliest(alone));
    }
  });
});

describe('the guard, with a card that does not say', () => {
  it('goes by the time between pictures', () => {
    expect(computer().run(300, () => ({}))).toEqual([]);
    expect(computer().run(300, () => ({ gap: limits.gap }))).toEqual([]);
    expect(computer().run(30, () => ({ gap: limits.gap + 0.1 })).length).toBeGreaterThan(0);
    // A screen that shows every second picture twice, as it does with a card that just misses the beat
    expect(computer().run(30, (frame) => ({ gap: frame % 2 ? FRAME : 2 * FRAME })).length).toBeGreaterThan(0);
    // Faster screens have the same limit.
    expect(computer().run(300, () => ({ gap: 1000 / 180 }))).toEqual([]);
  });

  it('still judges a card that is very slow', () => {
    expect(computer().run(60, () => ({ gap: 400 })).length).toBeGreaterThan(0);
  });

  it('is not fooled by a hidden tab, however often it is hidden', () => {
    const { run } = computer();
    expect(run(3600, (frame) => ({ gap: frame % 200 === 0 ? 30_000 : FRAME }))).toEqual([]);
    // What was slow before says nothing after, and the first seconds after it are not judged.
    const after = computer();
    after.run(limits.calm / 1000 + 5, () => ({ gap: 30 }));
    expect(after.run(limits.settle / 1000 + 60 + 4, (frame) => ({ gap: frame === 434 ? 60_000 : 30 })).every((at) => at > 60)).toBe(true);
  });

  it('is not fooled by a limit of 30 pictures', () => {
    const limited = { seen: { wanted: 2 * FRAME } };
    expect(computer().run(300, () => ({ gap: 2 * FRAME, ...limited }))).toEqual([]);
    expect(computer().run(60, () => ({ gap: 3 * FRAME, ...limited })).length).toBeGreaterThan(0);
  });

  it('is not fooled by a slow processor, whether it is slow at drawing or at the war', () => {
    expect(computer().run(300, () => ({ gap: 40, seen: { work: 12, busy: 14 } }))).toEqual([]);
    expect(computer().run(300, () => ({ gap: 40, seen: { work: 3, busy: 30 } }))).toEqual([]);
    // Ticks of the war come only in some of the frames.
    expect(computer().run(300, (frame) => (frame % 3 === 0 ? { gap: 45, seen: { work: 3, busy: 35 } } : {}))).toEqual([]);
  });
});

describe('the guard and the settings', () => {
  afterEach(() => {
    setPart('fps', 0);
    foundCard('', 0);
    setPreset('auto');
  });

  /** How much a graphics card has to do for a preset, compared to "high", as section 2.7 of the plan has it. */
  const share = { low: 0.25, medium: 0.55, high: 1, ultra: 1.4 };
  const pixels = 2560 * 1440;
  function work({ scale, mostPixels, msaa }: Quality): number {
    const ground = Math.min(scale ** 2, mostPixels / pixels);
    const full = Math.min(presets[inUse()].scale ** 2, presets[inUse()].mostPixels / pixels);
    return share[inUse()] * (0.3 + 0.7 * (ground / full)) * (msaa < presets[inUse()].msaa ? 0.9 : 1);
  }

  /** After how many seconds the lowest preset came, if it did. */
  let lowAfter: number | null = null;
  /** An hour with a card that takes so many milliseconds for "high". Returns the work after each step. */
  function hour(high: number, says: boolean, wave = 0): number[] {
    lowAfter = null;
    const steps = [work(graphics())];
    const one = computer();
    one.run(3600, (frame) => {
      const card = work(graphics()) * high * (1 + wave * Math.sin(frame / 700));
      return { gap: Math.ceil(card / FRAME) * FRAME, card: says ? card : null };
    }, (verdict) => {
      if (!(verdict === 'far' && stepDown()) && !ease()) return;
      if (inUse() === 'low') lowAfter ??= one.now / 1000;
      steps.push(work(graphics()));
      one.guard.settle(one.now);
    });
    return steps;
  }

  it.each([[true, 0], [true, 0.15], [false, 0], [false, 0.15]])('only ever go down in an hour, and stop as soon as it is enough (the card says: %s, it varies by %s)', (says, wave) => {
    foundCard('NVIDIA GeForce RTX 3060', pixels);
    expect(inUse()).toBe('ultra');
    const steps = hour(16, says, wave);
    expect(steps.length).toBeGreaterThan(2);
    expect(steps.length).toBeLessThan(6);
    for (const [i, now] of steps.entries()) if (i > 0) expect(now).toBeLessThan(steps[i - 1]!);
    // Without a timer it is enough when no picture comes late.
    expect(steps.at(-1)! * 16).toBeLessThan(FRAME);
    // The step before would not have done.
    expect(steps.at(-2)! * 16 * (1 + wave)).toBeGreaterThan(limits.card);
  });

  it('stay as they are with a card that is fast enough', () => {
    foundCard('NVIDIA GeForce RTX 4070', pixels);
    expect(hour(6, true)).toHaveLength(1);
    expect([inUse(), isEased()]).toEqual(['ultra', false]);
  });

  it('end at the lowest preset with a card that is hopeless', () => {
    foundCard('NVIDIA GeForce RTX 3060', pixels);
    // First the three presets, because each of them helps more than all small steps together. Then sharpness: "low" has no smooth edges to lose
    expect(hour(500, true)).toHaveLength(6);
    expect(inUse()).toBe('low');
    expect(lowAfter).toBeLessThan(45);
    expect(ease()).toBe(false);
  });
});
