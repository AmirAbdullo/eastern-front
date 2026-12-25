import { createHash } from 'node:crypto';
import { campaigns, tutorial } from '../../data/campaigns';
import { dayOf } from '../../src/core/campaign/world';
import { playCampaign, worldOf } from '../campaigns';

/** The same number for everybody, forever: another one would be another game. */
const SEED = 1941;
/** Long enough for wars to begin, for front lines to move and for factories to deliver. */
const DAYS = 400;

export interface Ending {
  /** Of everything in the state at the end. */
  readonly hash: string;
  /** For people: where to begin to look when the hash is another one. */
  readonly day: string;
  readonly units: number;
  readonly battles: number;
  readonly winner: string | null;
}

export const ids: readonly string[] = [...campaigns, tutorial].map(({ scenario }) => scenario.id);

/** Plays a campaign with the computer on all sides, and says how it stands after that. */
export function play(id: string): Ending {
  const world = worldOf(id);
  const { state } = playCampaign(world, SEED, { days: DAYS });
  return {
    hash: createHash('sha256').update(JSON.stringify(state)).digest('hex').slice(0, 16),
    day: dayOf(world, state.tick), units: state.units.length, battles: Object.keys(state.battles).length, winner: state.winner ?? null,
  };
}
