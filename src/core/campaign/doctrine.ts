import { isMet } from './focus';
import { DAYS } from './industry';
import { addTo, trusted } from './politics';
import type { CampaignEvent, CampaignState, Doctrine, FocusCondition, Pledge, Reason, Scorched, View, World } from './types';
import { areEnemies, areFriends, homeOf, isAtWar, isThere, provinceDef, ticksPerDay } from './world';

/*
 * What is special about how a country fights and talks: reserves deep behind the line, earth that it burns when it has to give it
 * up, opinions of its own, and what it asks of those who fight the same enemy. All of it is data, by the name of the focus tree.
 */

export const doctrineOf = ({ scenario, rules }: World, side: string): Doctrine | undefined => rules.doctrines[scenario.focuses?.[side]?.tree ?? ''];

const allMet = (state: CampaignState, world: World, side: string, when: readonly FocusCondition[] = []): boolean =>
  when.every((condition) => isMet(state, world, side, condition));

/** Reasons that only this country has. */
export const viewsOf = (state: CampaignState, world: World, side: string, about: View['about'], from: 'views' | 'pleas' = 'views'): Reason[] =>
  (doctrineOf(world, side)?.[from] ?? []).flatMap(({ id, weight, about: what, when }) =>
    (what === about && allMet(state, world, side, when) ? [{ id, weight }] : []));

/* ---------- Scorched earth ---------- */

type Burnt = Pick<CampaignState, 'scorched' | 'homes' | 'tick'>;

/** What the ground is like where it was burned on a retreat, or null where it was not. */
export function scorchedAt(state: Burnt, world: World, province: string): Scorched | null {
  const until = state.scorched[province];
  if (until === undefined || until <= state.tick) return null;
  return doctrineOf(world, homeOf(state, world, province))?.scorched ?? null;
}

/** Whoever loses land of its own to an enemy may leave nothing behind. Returns what is burned now. */
export function scorch(state: CampaignState, world: World, home: string, before: string, by: string, province: string): CampaignState['scorched'] {
  const rule = doctrineOf(world, home)?.scorched;
  if (!rule || !areFriends(state, home, before) || !areEnemies(state, home, by) || !allMet(state, world, home, rule.when)) return state.scorched;
  return { ...state.scorched, [province]: state.tick + rule.days * ticksPerDay(world) };
}

/** Once a day: grass grows over it. */
export function regrow(state: CampaignState): CampaignState {
  const left = Object.entries(state.scorched).filter(([, until]) => until > state.tick);
  return left.length === Object.keys(state.scorched).length ? state : { ...state, scorched: Object.fromEntries(left) };
}

/* ---------- Promises between those who fight the same enemy ---------- */

/** Great powers that two countries are both at war with. */
export const commonFoes = (state: CampaignState, world: World, a: string, b: string): string[] =>
  (world.scenario.majors ?? []).filter((id) => isAtWar(state, world, a, id) && isAtWar(state, world, b, id));

export const pledgeOf = ({ pledges }: Pick<CampaignState, 'pledges'>, by: string, to: string, what: Pledge['what']): Pledge | undefined =>
  pledges.find((pledge) => pledge.by === by && pledge.to === to && pledge.what === what);

/** Whether a side has promised somebody to land where this one holds the coast. */
export const hasPromisedFront = (state: Pick<CampaignState, 'pledges' | 'factions' | 'wars'>, side: string, holder: string): boolean =>
  state.pledges.some(({ by, to, what }) => what === 'front' && by === side && areEnemies(state, to, holder));

/** Every tick: whoever has landed on a coast of the enemy has kept a promise. */
export function watchLandings(before: CampaignState, state: CampaignState, world: World, events: CampaignEvent[]): CampaignState {
  if (state.pledges.length === 0) return state;
  const landed = events.flatMap((event) => (event.type === 'captured' && provinceDef(world, event.from).sea?.includes(event.province) ? [event] : []));
  if (landed.length === 0) return state;
  const isKept = ({ by, to, what }: Pledge) => what === 'front' && landed.some(({ side, province }) =>
    areFriends(state, by, side) && areEnemies(before, to, before.holders[province]!));
  for (const pledge of state.pledges.filter(isKept)) state = settle(state, world, pledge, true, events);
  return state;
}

function settle(state: CampaignState, world: World, pledge: Pledge, kept: boolean, events: CampaignEvent[]): CampaignState {
  const { kept: more, broken } = world.rules.requests;
  events.push({ type: 'promise', side: pledge.by, to: pledge.to, what: pledge.what, kept });
  return trusted({ ...state, pledges: state.pledges.filter((other) => other !== pledge) }, pledge.by, pledge.to, kept ? more : -broken);
}

/** Once a day: what was promised is sent, and promises run out. Supplies come out of the stores of the one who sends them. */
export function keepPledges(state: CampaignState, world: World, events: CampaignEvent[]): CampaignState {
  const { aid } = world.rules.requests;
  for (const pledge of state.pledges) {
    const { by, to, what, until } = pledge;
    if (!isThere(state, world, by) || !isThere(state, world, to) || commonFoes(state, world, by, to).length === 0) {
      state = { ...state, pledges: state.pledges.filter((other) => other !== pledge) };
    } else if (until <= state.tick) state = settle(state, world, pledge, what === 'aid', events);
    else if (what === 'aid') {
      const [giver, taker] = [state.industry[by]!, state.industry[to]!];
      const load = Object.fromEntries(Object.entries(aid).map(([kind, count]) => [kind, Math.min(count / DAYS, giver.pool[kind] ?? 0)]));
      const less = Object.fromEntries(Object.entries(load).map(([kind, count]) => [kind, -count]));
      state = { ...state, industry: { ...state.industry, [by]: { ...giver, pool: addTo(giver.pool, less) }, [to]: { ...taker, pool: addTo(taker.pool, load) } } };
    }
  }
  return state;
}
