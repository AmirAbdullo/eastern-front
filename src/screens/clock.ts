/** Runs the campaign: so many ticks a second, unless it is paused. */
export interface Clock {
  readonly paused: boolean;
  /** 1 is the slowest. */
  readonly speed: number;
  readonly speeds: number;
  setSpeed(speed: number): void;
  setPaused(paused: boolean): void;
  /** Something changed that may let it run on, such as another screen that opened. */
  wake(): void;
}

export interface ClockWork {
  /** Whether time may pass at all: not while a battle is played, or while nobody can see the map. */
  canRun(): boolean;
  tick(): void;
  /** After the ticks of one frame. `part` is how much of the next tick has passed already. */
  frame(part: number, ticked: boolean): void;
  /** The speed changed, or it was paused or let go. */
  changed(): void;
}

/** Longest time in milliseconds that one frame may spend on ticks, so that the page stays quick to answer. */
const BUDGET_MS = 14;
/** After a hiccup, or in a tab that slept, time does not jump ahead by more than this. */
const MOST_MS = 250;

export function createClock(ticksPerSecond: readonly number[], work: ClockWork): Clock {
  let paused = true;
  let speed = Math.ceil(ticksPerSecond.length / 2);
  let frame = 0;
  let last = 0;
  /** Ticks that are due. */
  let due = 0;

  function run(now: number): void {
    frame = 0;
    if (paused || !work.canRun()) return;
    due += (Math.min(now - last, MOST_MS) / 1000) * ticksPerSecond[speed - 1]!;
    last = now;
    const until = performance.now() + BUDGET_MS;
    let ticked = false;
    while (due >= 1 && !paused && work.canRun()) {
      work.tick();
      ticked = true;
      due -= 1;
      if (performance.now() > until) {
        due = Math.min(due, 0.99);
        break;
      }
    }
    // The clock asks for its next frame before the map does. So it also runs first in there, and the map shows the time of that
    // very frame. The other way around, everything that marches was one frame behind.
    wake();
    work.frame(due, ticked);
  }

  function wake(): void {
    if (frame || paused || !work.canRun()) return;
    if (last === 0 || performance.now() - last > MOST_MS) last = performance.now();
    frame = requestAnimationFrame(run);
  }

  return {
    get paused() { return paused; },
    get speed() { return speed; },
    speeds: ticksPerSecond.length,
    setSpeed(next) {
      speed = Math.min(Math.max(next, 1), ticksPerSecond.length);
      work.changed();
    },
    setPaused(next) {
      paused = next;
      last = performance.now();
      work.changed();
      wake();
    },
    wake,
  };
}
