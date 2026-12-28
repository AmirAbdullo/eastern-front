import {
  appointProblem, armProblem, campaignsBy, coupReasons, freeToGo, influenceProblem, isNextTo, kinOf, leverageOf, overthrowProblem, priceOf, resistProblem,
} from '../core/campaign/ideology';
import { joinProblem } from '../core/campaign/politics';
import { sumOf } from '../core/campaign/prisoners';
import type { CampaignState, Order, World } from '../core/campaign/types';
import { areFriends, dayOf, isAtWar, isOnHold, isThere, pairOf, ruleOf } from '../core/campaign/world';

/*
 * What the computer does with ideas: it looks after its own people, wins over the countries its government is interested in, and
 * goes with those of its own kind. It reads the same numbers as a player, and does one thing at a time.
 */

/** Support below which a government looks for somebody who can speak for it. */
const SHAKY = 60;
/** Leverage below which a campaign abroad is not worth its price. */
const WORTH = 0.12;
/** Support for its ideas with which it dares to back a coup. */
const SURE = 45;
/** Deliveries of arms that have to be in store before one goes abroad. */
const SPARE = 2;

export function planPolitics(state: CampaignState, world: World, side: string): Order[] {
  const own = state.politics[side];
  if (!own || !isThere(state, world, side) || state.fallen.includes(side)) return [];
  const { politics } = world.rules;
  if (resistProblem(state, world, side) === null && own.support[own.rule] >= politics.stand) return [{ type: 'resist' }];
  if (own.war || own.unrest > state.tick) return [];
  return [...advise(state, world, side), ...takeSides(state, world, side), ...reachOut(state, world, side), ...lineUp(state, world, side)].slice(0, 1);
}

function advise(state: CampaignState, world: World, side: string): Order[] {
  const { rule, support, advisers } = state.politics[side]!;
  const organizer = `organizer.${rule}`;
  if (support[rule] < SHAKY) return appointProblem(state, world, side, organizer) === null ? [{ type: 'appoint', adviser: organizer }] : [];
  // Whoever is not needed any more makes room.
  const spare = advisers.find(({ id, since }) => id === organizer && support[rule] > SHAKY + 15 && freeToGo(world, since) <= state.tick);
  return spare ? [{ type: 'appoint', adviser: spare.id, out: true }] : [];
}

const canSpare = (state: CampaignState, side: string, price: Readonly<Record<string, number>>): boolean =>
  Object.entries(price).every(([kind, count]) => (state.industry[side]!.pool[kind] ?? 0) >= count * SPARE);

/** Arms for the camp in a civil war that is closer to one's own ideas. Only great powers have any to give away. */
function takeSides(state: CampaignState, world: World, side: string): Order[] {
  if (!world.scenario.majors?.includes(side) || isAtWar(state, world, side)) return [];
  const { arms } = world.rules.politics.civilWar;
  const rule = ruleOf(state, side);
  // Democracies stayed out of the wars of others.
  if (rule === 'democratic' || !canSpare(state, side, arms)) return [];
  return Object.entries(state.politics).flatMap(([on, { rule: old, war }]): Order[] => {
    if (!war) return [];
    const [forThem, against] = [kinOf(world, rule, war.to), kinOf(world, rule, old)];
    const rebels = forThem > against;
    return forThem === against || armProblem(state, world, side, on, rebels) ? [] : [{ type: 'arm', on, rebels }];
  });
}

/** The small countries of another kind next door to a great power, those first in which it can do the most. */
function withinReach(state: CampaignState, world: World, side: string): readonly string[] {
  const { majors = [], sides } = world.scenario;
  if (!majors.includes(side)) return [];
  return sides.filter((on) => !majors.includes(on) && isThere(state, world, on) && ruleOf(state, on) !== ruleOf(state, side) && isNextTo(state, world, side, on))
    .toSorted((a, b) => leverageOf(state, world, side, b) - leverageOf(state, world, side, a)).slice(0, world.rules.politics.campaign.most[0]);
}

/** Campaigns and coups in the countries that this government is interested in. */
function reachOut(state: CampaignState, world: World, side: string): Order[] {
  const { interests = {}, ideologies, coupsFrom = '' } = world.scenario;
  const isFree = Object.keys(state.paths).length > 0;
  // A government of another kind than the one of the start has other interests.
  const wanted = ruleOf(state, side) !== ideologies![side] ? withinReach(state, world, side) : Object.entries(interests[side] ?? {})
    .flatMap(([on, from]) => (isFree || from <= dayOf(world, state.tick) ? [on] : []));
  for (const on of isFree || coupsFrom <= dayOf(world, state.tick) ? wanted : []) {
    // Nobody brings disorder into the country of a friend, or of somebody who already fights for their life.
    if (areFriends(state, side, on) || isAtWar(state, world, on)) continue;
    if (state.politics[on]!.support[ruleOf(state, side)] < SURE) continue;
    if (canSpare(state, side, priceOf(world, on)) && overthrowProblem(state, world, side, on) === null) return [{ type: 'overthrow', on }];
  }
  const idle = campaignsBy(state, side).find(({ on }) => !wanted.includes(on) || areFriends(state, side, on) || leverageOf(state, world, side, on) < WORTH / 2);
  if (idle) return [{ type: 'influence', on: idle.on, stop: true }];
  const next = wanted.find((on) =>
    !areFriends(state, side, on) && influenceProblem(state, world, side, on) === null && leverageOf(state, world, side, on) >= WORTH &&
    // There is no point in it while the country is closely guarded.
    sumOf(coupReasons(state, world, side, on).filter(({ id }) => id === 'guards')) > -20);
  return next === undefined ? [] : [{ type: 'influence', on: next }];
}

/**
 * Whoever has changed its government goes with the faction of its new kind, once it trusts one of the great powers in it. Those who are
 * of that kind from the start stay out until somebody attacks or invites them, as the real neutrals did.
 */
function lineUp(state: CampaignState, world: World, side: string): Order[] {
  const { blocs = {}, ideologies = {}, majors = [], sides } = world.scenario;
  const rule = ruleOf(state, side);
  if (state.factions[side] || rule === ideologies[side]) return [];
  // Whoever has only just made peace waits, or it would be back in the same war.
  if (sides.some((id) => isOnHold(state, side, id))) return [];
  const faction = Object.keys(blocs).find((id) => blocs[id] === rule);
  if (faction === undefined || joinProblem(state, world, side, faction) !== null) return [];
  const isTrusted = (id: string) => majors.includes(id) && state.factions[id] === faction && isThere(state, world, id) &&
    (state.trust[pairOf(side, id)] ?? 0) >= world.rules.politics.joinAt;
  return sides.some(isTrusted) ? [{ type: 'join', faction }] : [];
}
