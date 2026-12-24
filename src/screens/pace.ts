/** Slows the computer's turn down so a person can follow it. */
export interface Pace {
  readonly skipping: boolean;
  /** Starts a turn. The function it returns waits, and says whether the turn may go on. */
  begin(): (ms: number) => Promise<boolean>;
  /** Plays the rest of the turn without waiting. */
  skip(): void;
  /** The turn is over. */
  finish(): void;
  /** Stops the turn that is running, because a new game starts. */
  cancel(): void;
}

export function createPace(): Pace {
  let turn = 0;
  let skipping = false;
  let wake: (() => void) | null = null;
  return {
    get skipping() { return skipping; },
    begin() {
      const mine = ++turn;
      return async (ms) => {
        if (!skipping && ms > 0) {
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, ms);
            wake = () => {
              clearTimeout(timer);
              resolve();
            };
          });
        }
        // Lets the page draw and react even when nothing is waited for.
        else await new Promise((resolve) => setTimeout(resolve));
        return mine === turn;
      };
    },
    skip() {
      skipping = true;
      wake?.();
    },
    finish() {
      skipping = false;
      wake = null;
    },
    cancel() {
      turn++;
      skipping = false;
      wake?.();
      wake = null;
    },
  };
}
