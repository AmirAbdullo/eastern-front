import type { World } from '../core/campaign/types';

/** The time that a map shows. Only looks depend on it: the seasons, the light, and what drifts along with the days. */
export interface When {
  /** Day of the year with its fraction: 1 is the start of 1 January, 32.5 is noon on 1 February. */
  readonly day: number;
  /** Days since the campaign began, with a fraction. It never jumps back, so what moves with it does not either. */
  readonly days: number;
  /** Whether the clock of the campaign goes on. */
  readonly running: boolean;
  /** The hour that the light stands still at, such as 16.5 on the title. Without it the light has a clock of its own. */
  readonly hour?: number;
}

const DAY = 86_400_000;

/** `part` is how much of the next tick has passed. */
export function whenOf({ scenario, rules }: World, tick: number, part = 0, running = false): When {
  const days = ((tick + part) * rules.hoursPerTick) / 24;
  const now = Date.parse(`${scenario.startDate}T00:00:00Z`) + days * DAY;
  return { day: (now - Date.UTC(new Date(now).getUTCFullYear(), 0)) / DAY + 1, days, running };
}
