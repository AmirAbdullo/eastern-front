import { attackersOf, forecast } from '../core/campaign/combat';
import { focusStatus, treeOf } from '../core/campaign/focus';
import { canFight } from '../core/campaign/orders';
import { isInDisorder, joinProblem } from '../core/campaign/politics';
import { hopeOf, sumOf } from '../core/campaign/prisoners';
import type { CampaignState, Ideology, World } from '../core/campaign/types';
import { areFriends, armyIn, isThere, onGround } from '../core/campaign/world';
import { leanPercent } from './campaignText';
import { idleFactories } from './ledgerSums';
import { looseUnits } from './alarms';

/*
 * What waits for a word of the player: the slips in the in-tray. Each one is something the player can do right now, and that
 * nobody does for them.
 */

export type Choice = { readonly key: string } & (
  /** The government has to decide something, until a day. */
  | { readonly kind: 'decision'; readonly decision: string; readonly until: number }
  /** Troops are cut off, and can fight on or give up. It asks again when there is no hope left. */
  | { readonly kind: 'pocket'; readonly province: string; readonly units: number; readonly hope: boolean }
  /** The majority wants another government, which comes on a day. */
  | { readonly kind: 'crisis'; readonly to: Ideology; readonly until: number }
  /** Nobody helps a government that is losing its hold. `percent` is the support it has. */
  | { readonly kind: 'adviser'; readonly percent: number }
  /** Another country has made an offer. */
  | { readonly kind: 'offer'; readonly offer: string }
  /** No focus is under way. `done` is the last one that was finished. */
  | { readonly kind: 'focus'; readonly open: number; readonly done: string | null }
  /** A faction would take the country in. */
  | { readonly kind: 'join'; readonly faction: string }
  /** A big battle that the player could lead. `lean` is how it goes for them, in percent. */
  | { readonly kind: 'battle'; readonly province: string; readonly units: number; readonly lean: number }
  /** An army has a plan and waits for the word. */
  | { readonly kind: 'plan'; readonly group: string }
  | { readonly kind: 'factories'; readonly count: number }
  /** `led` is false while the country has no armies at all, so the staff could set them up. */
  | { readonly kind: 'units'; readonly count: number; readonly led: boolean }
);

/** A battle with fewer units than this is left to the generals, unless it is about a city. */
const BIG = 8;
/** A battle that goes better than this, in percent, needs nobody. */
const SAFE = 75;
/** All that qualify, the biggest first. How many of them ask at once is up to the tray, which knows what was put away. */
function battles(state: CampaignState, world: World, side: string): Choice[] {
  return Object.keys(state.battles).flatMap((province) => {
    if (!canFight(state, world, side, province)) return [];
    const attackers = attackersOf(state, world, province);
    const defenders = onGround(world, armyIn(state, province));
    const units = attackers.length + defenders.length;
    if (attackers.length === 0 || defenders.length === 0 || (units < BIG && state.factories[province] === undefined)) return [];
    const { balance } = forecast(state, world, attackers, defenders, province);
    const attacks = areFriends(state, side, state.battles[province]!.attacker);
    const { since } = state.battles[province]!;
    const lean = leanPercent(attacks ? balance : 1 - balance);
    return lean > SAFE ? [] : [{ kind: 'battle' as const, key: `battle ${province} ${since}`, province, units, lean }];
  }).toSorted((a, b) => b.units - a.units);
}

/** A government with less support than this needs somebody who speaks for it. */
const WEAK = 55;

/** What the player's own government needs. While the country fights itself there is no use in advisers. */
function politics(state: CampaignState, world: World, side: string): Choice[] {
  const own = state.politics[side];
  // While the country is occupied, nothing moves either.
  if (!own || own.war || state.fallen.includes(side)) return [];
  const { rule, support, crisis, advisers } = own;
  const seats = world.rules.politics.seats[world.scenario.majors?.includes(side) ? 0 : 1];
  return [
    ...(crisis ? [{ kind: 'crisis' as const, key: `crisis ${crisis.until}`, to: crisis.to, until: crisis.until }] : []),
    ...(advisers.length < seats && support[rule] < WEAK && !isInDisorder(state, side)
      ? [{ kind: 'adviser' as const, key: `adviser ${advisers.length}`, percent: Math.floor(support[rule]) }] : []),
  ];
}

function pockets(state: CampaignState, world: World, side: string): Choice[] {
  return state.pockets.filter((pocket) => pocket.side === side).map((pocket) => {
    const hope = sumOf(hopeOf(state, world, pocket)) >= 0;
    const { since, provinces, unitIds } = pocket;
    return { kind: 'pocket' as const, key: `pocket ${since} ${unitIds[0]} ${hope}`, province: provinces[0]!, units: unitIds.length, hope };
  }).toSorted((a, b) => Number(a.hope) - Number(b.hope) || b.units - a.units);
}

/** The most pressing one first. A key says what a choice is about: put away, it stays away until its key is another one. */
export function choicesOf(state: CampaignState, world: World, side: string): Choice[] {
  if (state.winner !== null || state.hexBattle !== null || !isThere(state, world, side)) return [];
  const { done, current } = state.focus[side]!;
  const { staff } = state.industry[side]!;
  const open = current === null && !staff.focuses ? Object.keys(treeOf(world, side)).filter((id) => focusStatus(state, world, side, id) === 'open').length : 0;
  const factions = world.scenario.ideologies ? [...new Set(Object.values(state.factions))] : [];
  const idle = idleFactories(state, world, side);
  const led = state.groups.some((group) => group.side === side);
  const loose = [...looseUnits(state, world, side).values()].reduce((sum, { length }) => sum + length, 0);
  const [crisis, adviser] = (['crisis', 'adviser'] as const).map((kind) => politics(state, world, side).filter((one) => one.kind === kind));
  return [
    ...crisis!,
    ...(state.story[side]?.open ?? []).map(({ id, until }) => ({ kind: 'decision' as const, key: `decision ${id}`, decision: id, until })),
    ...state.offers.filter(({ to }) => to === side).map(({ id, until }) => ({ kind: 'offer' as const, key: `offer ${id} ${until}`, offer: id })),
    ...pockets(state, world, side),
    ...(open > 0 ? [{ kind: 'focus' as const, key: `focus ${done.length}`, open, done: done.at(-1) ?? null }] : []),
    ...adviser!,
    ...factions.filter((faction) => joinProblem(state, world, side, faction) === null).map((faction) => ({ kind: 'join' as const, key: `join ${faction}`, faction })),
    ...state.groups.filter((group) => group.side === side && group.plan !== null && !group.running)
      .map(({ id, plan }) => ({ kind: 'plan' as const, key: `plan ${id} ${plan!.type} ${plan!.provinces.at(-1)}`, group: id })),
    ...battles(state, world, side),
    ...(idle > 0 && !staff.lines ? [{ kind: 'factories' as const, key: 'factories', count: idle }] : []),
    ...(loose > 0 ? [{ kind: 'units' as const, key: `units ${led}`, count: loose, led }] : []),
  ];
}
