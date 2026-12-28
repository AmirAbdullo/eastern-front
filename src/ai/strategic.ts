import { givingUp, planDecisions, planTalks } from './diplomacy';
import { planPolitics } from './politics';
import { forecast } from '../core/campaign/combat';
import { hasPromisedFront } from '../core/campaign/doctrine';
import { advance } from '../core/campaign/advance';
import { applyOrder } from '../core/campaign/orders';
import { nextFocus, plannedWars, treeOf } from '../core/campaign/focus';
import { joinProblem, warProblem } from '../core/campaign/politics';
import { frontProvinces, planZone } from '../core/campaign/groups';
import {
  BUILDING, factoriesOf, hasFor, missingOf, needsOf, resourcesOf, splitFactories, take, wearOf,
} from '../core/campaign/industry';
import { canEnter, findRoute, journeyTo, journeyToAny, stepsTo } from '../core/campaign/route';
import type {
  ArmyGroup, CampaignEvent, CampaignResult, CampaignState, CampaignUnit, Order, Stance, World,
} from '../core/campaign/types';
import {
  areEnemies, areFriends, atlasOf, contactsOf, couldInvade, dayOf, homeOf, isAtWar, isThere, isWing, menFor, neighborsOf, provinceDef, provincesOf,
  provincesWithin, regionDef, ruleOf, sizeOf, suppliedProvinces, supplyReach, trainingProblem,
} from '../core/campaign/world';

/** More steps than there are to anywhere. */
const NEVER = 9999;

/** What the AI cares about on the campaign map. The numbers live in data/strategicAi.ts. */
export interface StrategicWeights {
  /** Ticks between two looks at the map. The sides take turns, so they do not all think at once. */
  readonly every: number;
  /** Wanted share of each unit type. */
  readonly mix: Readonly<Record<string, number>>;
  /** Worth of any province, of each factory in it (a resource counts for a third), and of one that decides the campaign. */
  readonly land: number;
  readonly industry: number;
  /** Share of the factories that build new ones. */
  readonly building: number;
  readonly goal: number;
  /** Each step closer to a goal. */
  readonly advance: number;
  /** Enemy units cut off from supply, per point of power. */
  readonly cutOff: number;
  /** Pull of a big or fortified city of our own close behind the front, and how many steps away the front may be for that. */
  readonly hold: number;
  readonly close: number;
  /** Nobody is sent on a journey of more days than this, unless a great enemy has given up and there is no front any closer. */
  readonly journey: number;
  /** How far a battle must lean our way, from 0 to 1, before we start it, and before we give up on it. */
  readonly attackAt: number;
  readonly stopAt: number;
  /** How much less that is for a landing that has been promised to somebody. */
  readonly promised: number;
  /** Organization a unit needs before it attacks. */
  readonly rested: number;
  /** Held against an advance for each neighbor of the target that stays with the enemy, less those we have. */
  readonly exposed: number;
  /** How much a front province counts for being there, having enemies next door, being vital, and leading to a goal. */
  readonly line: number;
  readonly threat: number;
  readonly vital: number;
  readonly mass: number;
  /** How much a neutral army next door counts, against 1 for an enemy. */
  readonly wary: number;
  /** The same for an enemy across the sea, who has to land first. */
  readonly overseas: number;
  /** Pull of a harbor town the enemy could land at. */
  readonly coast: number;
  /** What share of its troops a theater must be short of, or have too many of, before any go from one to another. */
  readonly loyal: number;
  /** How much of `line` a coast is worth that nobody can walk to, and how much less that of an ally. */
  readonly shore: number;
  readonly abroad: number;
  /** How much less a front counts for each step it is away from home, beyond the first two. */
  readonly far: number;
  /** How many times less it counts when ships have to take us there. */
  readonly beyond: number;
  /** A small country that follows nobody attacks nothing that is more steps away from its own land. */
  readonly range: number;
  /** How many times as strong a small country must be to attack a neighbor by itself, and from what day on. */
  readonly bully: { readonly odds: number; readonly from: string };
  /** How an army of the player goes about its plan, in place of the numbers above. */
  readonly stances: Readonly<Record<Stance, Pick<StrategicWeights, 'attackAt' | 'stopAt' | 'rested'>>>;
}

/* ---------- Playing on ---------- */

/**
 * One tick of the campaign, with the computer's orders for every side it plays. The others get what their
 * armies have been told to do.
 */
export function playTick(
  state: CampaignState,
  world: World,
  weights: StrategicWeights,
  isComputer: (side: string) => boolean = () => true,
): CampaignResult {
  const news: CampaignEvent[] = [];
  if (!state.winner && !state.hexBattle) {
    world.scenario.sides.forEach((side, i) => {
      // Whoever is cut off can give up at any time, and does not wait for the staff.
      if (state.pockets.length > 0 && isComputer(side)) {
        for (const order of givingUp(state, world, side)) {
          const result = applyOrder(state, world, side, order);
          state = result.state;
          news.push(...result.events);
        }
      }
      if ((state.tick + i * 3) % weights.every !== 0) return;
      const orders = isComputer(side)
        ? planOrders(state, world, side, weights)
        : state.groups.filter((group) => group.side === side).flatMap((group) => planGroup(state, world, group, weights)).concat(staffOrders(state, world, side, weights));
      for (const order of orders) {
        const result = applyOrder(state, world, side, order);
        state = result.state;
        news.push(...result.events);
      }
    });
  }
  const { state: next, events } = advance(state, world);
  return { state: next, events: [...news, ...events] };
}

/* ---------- Looking around ---------- */

interface Survey {
  readonly state: CampaignState;
  readonly world: World;
  readonly weights: StrategicWeights;
  readonly side: string;
  readonly armies: ReadonlyMap<string, readonly CampaignUnit[]>;
  /** Units on the ground of all sides by the province they march into or attack next. */
  readonly bound: ReadonlyMap<string, readonly CampaignUnit[]>;
  /** Provinces where our side or a friend stands against an enemy, that we can defend or attack from. */
  readonly front: readonly string[];
  /** What we want to take, and what we must not lose. */
  readonly goals: readonly string[];
  readonly vital: readonly string[];
  /** Our own big or fortified cities that the front has come close to. */
  readonly strongholds: readonly string[];
  /** Provinces next to a neutral country that we watch in peace, and countries we are about to attack. */
  readonly borders: readonly string[];
  readonly victims: readonly string[];
  /** The units that these orders are for. */
  readonly mine: (unit: CampaignUnit) => boolean;
  /** The only provinces to attack, when there is a plan. */
  readonly zone: ReadonlySet<string> | null;
}

/** What an army of the player does by itself: hold its front, and attack when its plan is running. */
export function planGroup(state: CampaignState, world: World, group: ArmyGroup, weights: StrategicWeights): Order[] {
  const { id, side, front, plan, stance } = group;
  const running = group.running && plan !== null;
  const survey: Survey = {
    ...lookAround(state, world, side, { ...weights, ...weights.stances[stance] }),
    front,
    goals: running ? plan.provinces.filter((province) => !areFriends(state, side, state.holders[province]!)) : [],
    vital: [],
    strongholds: [],
    borders: [],
    mine: (unit) => unit.group === id && !(unit.byHand && unit.path.length > 0),
    zone: running ? planZone(state, world, group) : new Set(),
  };
  if (front.length === 0) return [];
  const busy = new Set<string>();
  return [...breakOff(survey, busy), ...strike(survey, busy), ...deploy(survey, busy)];
}

/** Everything a side wants to do now. It sees what a player sees and keeps no memory. */
export function planOrders(state: CampaignState, world: World, side: string, weights: StrategicWeights): Order[] {
  if (!isThere(state, world, side)) return [];
  const survey = lookAround(state, world, side, weights);
  // The world looks different after that, so everything else waits.
  const talks = [...planDecisions(state, world, side), ...negotiate(survey), ...planPolitics(state, world, side), ...planTalks(state, world, side)].slice(0, 1);
  if (talks.length > 0) return talks;
  const orders = [...takeFocus(survey), ...manageLines(survey), ...recruit(survey)];
  if (survey.front.length === 0 && survey.borders.length === 0) return orders;
  const busy = new Set<string>();
  orders.push(...breakOff(survey, busy), ...strike(survey, busy), ...deploy(survey, busy));
  return orders;
}

/** What the staff of a person's side does, as far as it has been told to. */
function staffOrders(state: CampaignState, world: World, side: string, weights: StrategicWeights): Order[] {
  const { lines, training, focuses } = state.industry[side]!.staff;
  if (!lines && !training && !focuses) return [];
  const survey = lookAround(state, world, side, weights);
  return [...(focuses ? takeFocus(survey) : []), ...(lines ? manageLines(survey) : []), ...(training ? recruit(survey) : [])];
}

function addTo<T>(lists: Map<string, T[]>, key: string, item: T): void {
  const list = lists.get(key);
  if (list) list.push(item);
  else lists.set(key, [item]);
}

type Places = Pick<Survey, 'armies' | 'bound'>;
const knownPlaces = new WeakMap<CampaignState['units'], Places>();

/** Who stands where, and who goes where. The same for everybody who looks at it before anything moves. */
function placesOf({ units }: CampaignState, world: World): Places {
  let found = knownPlaces.get(units);
  if (found) return found;
  const armies = new Map<string, CampaignUnit[]>();
  const bound = new Map<string, CampaignUnit[]>();
  for (const unit of units) {
    addTo(armies, unit.province, unit);
    if (unit.path.length > 0 && !isWing(world, unit)) addTo(bound, unit.path[0]!, unit);
  }
  knownPlaces.set(units, (found = { armies, bound }));
  return found;
}

function lookAround(state: CampaignState, world: World, side: string, weights: StrategicWeights): Survey {
  const { goals: allGoals } = world.scenario;
  const { armies, bound } = placesOf(state, world);
  const isEnemy = new Map(world.scenario.sides.map((id) => [id, areEnemies(state, side, id)]));
  const { majors, capitals = {} } = world.scenario;
  let front = frontProvinces(state, world, side);
  let borders: string[] = [];
  const victims = plannedWars(state, world, side);
  if (majors) {
    // Small countries stay close to home.
    if (!majors.includes(side)) {
      front = front.filter((id) => state.holders[id] === side || neighborsOf(world, id).some((near) => state.holders[near] === side));
    }
    const watched = new Set<string>();
    for (const [a, b] of contactsOf(state, world)) {
      for (const [id, near] of [[a, b], [b, a]] as const) {
        const holder = state.holders[near]!;
        if (state.holders[id] !== side || watched.has(id) || areFriends(state, side, holder) || isEnemy.get(holder)) continue;
        // Nobody guards a border against a country of the same kind, and great powers fear no small ones.
        const harmless = ruleOf(state, side) === ruleOf(state, holder) || (majors.includes(side) && !majors.includes(holder) && !state.factions[holder]);
        if (victims.includes(holder) || (!harmless && !provinceDef(world, id).sea?.includes(near))) watched.add(id);
      }
    }
    borders = [...watched];
  }
  const wanted = (ofSide: string) => allGoals[ofSide] ?? [];
  const goals = wanted(side).filter((id) => isEnemy.get(state.holders[id]!));
  const feared = world.scenario.sides.filter((id) => isEnemy.get(id)).flatMap(wanted);
  const vital = [...new Set(feared)].filter((id) => areFriends(state, side, state.holders[id]!) && homeOf(state, world, id) === side);
  const capital = capitals[side];
  if (majors && capital !== undefined && state.holders[capital] === side && !vital.includes(capital)) vital.push(capital);
  const toFront = stepsTo(world, front);
  const strongholds = front.length === 0 ? [] : Object.keys(world.scenario.regions).filter((id) =>
    state.holders[id] === side && !vital.includes(id) && homeOf(state, world, id) === side &&
    ((provinceDef(world, id).fort ?? 0) >= 1 || (state.factories[id] ?? 0) >= BIG) && (toFront.get(id) ?? NEVER) <= weights.close);
  return { state, world, weights, side, armies, bound, front, goals, vital, strongholds, borders, victims, mine: (unit) => unit.side === side, zone: null };
}

/** What units are worth in a fight, tired and hurt ones less. */
function power({ world }: Survey, units: readonly CampaignUnit[]): number {
  const { unitTypes } = world.rules.battle;
  return units.reduce(
    (sum, { type, hp, org }) => sum + (unitTypes[type]!.cost * hp * (0.4 + (0.6 * org) / 100)) / unitTypes[type]!.hp, 0,
  );
}

const ground = (survey: Survey, id: string): CampaignUnit[] =>
  (survey.armies.get(id) ?? []).filter((unit) => !isWing(survey.world, unit));

/* ---------- Politics ---------- */

/** What no focus is about: a country at war looks for friends, and some small ones bully their neighbors. */
function negotiate({ state, world, weights, side, armies }: Survey): Order[] {
  const { ideologies, blocs = {}, majors = [] } = world.scenario;
  if (!ideologies) return [];
  const fighting = isAtWar(state, world, side);
  if (fighting) {
    // Whoever has a focus for that waits for it: Japan's war in China is not yet one against half of the world.
    const done = state.focus[side]?.done ?? [];
    const later = Object.entries(treeOf(world, side)).flatMap(([id, { ai, effects }]) =>
      ai === 'never' || done.includes(id) ? [] : effects.flatMap((effect) => (effect.type === 'join' ? [effect.faction] : [])));
    const faction = Object.keys(blocs).find((id) => !later.includes(id) && joinProblem(state, world, side, id) === null);
    return faction === undefined ? [] : [{ type: 'join', faction }];
  }
  // Who has come to such a government later has enough to do at home.
  const own = ideologies[side] ?? 'neutral';
  if (majors.includes(side) || state.factions[side] || !['fascist', 'communist'].includes(own) || ruleOf(state, side) !== own) return [];
  if (dayOf(world, state.tick) < weights.bully.from) return [];
  const strength = (of: string) => [...armies.values()].flat().reduce((sum, unit) => sum + (unit.side === of ? unit.hp : 0), 0);
  const near = new Set(contactsOf(state, world).flatMap(([a, b]) => {
    if (provinceDef(world, a).sea?.includes(b)) return [];
    return state.holders[a] === side ? [state.holders[b]!] : state.holders[b] === side ? [state.holders[a]!] : [];
  }));
  const victim = [...near].find((id) =>
    id !== side && ruleOf(state, id) !== own && !state.factions[id] && !state.guarantees.some((promise) => promise.endsWith(`|${id}`)) &&
    warProblem(state, world, side, id) === null && !isAtWar(state, world, id) && strength(side) > weights.bully.odds * strength(id));
  return victim === undefined ? [] : [{ type: 'declare', on: victim }];
}

/* ---------- Production ---------- */

function takeFocus({ state, world, side }: Survey): Order[] {
  if (state.focus[side]!.current !== null) return [];
  const focus = nextFocus(state, world, side);
  return focus === null ? [] : [{ type: 'focus', focus }];
}

/**
 * Shares the factories out: first to replace what wears out and is lost, the rest to what new units need.
 * Only now and then, because factories have to learn after every change.
 */
function manageLines({ state, world, weights, side }: Survey): Order[] {
  const { equipment, unitNeeds } = world.rules.industry;
  const { lines, pool } = state.industry[side]!;
  const total = factoriesOf(state, world, side);
  const idle = total - Object.values(lines).reduce((sum, { factories }) => sum + factories, 0);
  if (total === 0 || (idle === 0 && Math.floor(state.tick / weights.every) % 8 !== 0)) return [];
  const wear = wearOf(state, world, side);
  const missing = missingOf(state, world, side);
  const kinds = Object.keys(equipment);
  // Factories it takes to replace losses within two months, and what new units ask for
  const urgent = new Map(kinds.map((kind) => [
    kind, Math.max((wear[kind] ?? 0) + (missing[kind] ?? 0) / 2 - pool[kind]! / 3, 0) * equipment[kind]!.cost,
  ]));
  const fresh = new Map(kinds.map((kind) => {
    let wanted = 0;
    let unit = 1;
    for (const type in weights.mix) {
      const need = unitNeeds[type]?.[kind] ?? 0;
      wanted += weights.mix[type]! * need;
      unit = Math.max(unit, need);
    }
    // A full store needs no more of it.
    return [kind, (wanted * equipment[kind]!.cost) / (1 + pool[kind]! / (4 * unit))];
  }));
  const sum = (map: ReadonlyMap<string, number>) => [...map.values()].reduce((a, b) => a + b, 0);
  // With as many units as there are men for, there is more to spare for new factories.
  const building = total * weights.building * (sizeOf(state, side) >= menFor(state, world, side) ? 1.5 : 1);
  const left = Math.max(total - building - sum(urgent), 0);
  const shares: Record<string, number> = { [BUILDING]: building };
  for (const kind of kinds) shares[kind] = urgent.get(kind)! + (left * fresh.get(kind)!) / Math.max(sum(fresh), 1e-9);

  // No more factories than there are resources for
  const flow = resourcesOf(state, world, side);
  for (const resource in flow) {
    const { own, need, got } = flow[resource]!;
    const there = Math.max(own, need > own ? got : own);
    const users = kinds.filter((kind) => equipment[kind]!.needs[resource]);
    const asked = users.reduce((all, kind) => all + shares[kind]! * equipment[kind]!.needs[resource]!, 0);
    if (asked <= there) continue;
    const others = kinds.filter((kind) => !users.includes(kind));
    const cut = Math.max(there / asked, 0.3);
    for (const kind of users) {
      const less = shares[kind]! * (1 - cut);
      shares[kind]! -= less;
      for (const other of others.length > 0 ? others : [BUILDING]) shares[other]! += less / Math.max(others.length, 1);
    }
  }
  const wanted = splitFactories(total, shares);
  const moved = Object.keys(wanted).reduce((all, id) => all + Math.max(wanted[id]! - lines[id]!.factories, 0), 0);
  return moved > idle && moved < Math.max(total * 0.12, 2) && idle === 0 ? [] : [{ type: 'lines', factories: wanted }];
}

/** Trains what the army is shortest of, in the free cities closest to the front. */
function recruit({ state, world, weights, side, front }: Survey): Order[] {
  const { unitTypes } = world.rules.battle;
  const cities = Object.keys(world.scenario.regions).filter(
    (id) => state.owners[id] === side && trainingProblem(state, world, side, id, Object.keys(unitTypes)[0]!) !== 'notHome',
  );
  if (cities.length === 0) return [];
  const counts = new Map<string, number>();
  for (const { side: owner, type } of state.units) if (owner === side) counts.set(type, (counts.get(type) ?? 0) + 1);
  for (const { side: owner, unitType } of state.training) {
    if (owner === side) counts.set(unitType, (counts.get(unitType) ?? 0) + 1);
  }
  const toFront = stepsTo(world, front);
  const near = cities.toSorted((a, b) => (toFront.get(a) ?? 0) - (toFront.get(b) ?? 0));
  const orders: Order[] = [];
  // Some of what the army is missing stays in store: as much as repairs can use in two weeks or so.
  const missing = missingOf(state, world, side);
  const reserve = Object.fromEntries(Object.entries(missing).map(([kind, amount]) => [kind, amount * 0.15]));
  // Works on a copy with the orders so far in it, so the checks count them too.
  let now = state;
  for (let i = 0; i < 16; i++) {
    const spare = take(now.industry[side]!.pool, reserve);
    const types = Object.keys(weights.mix)
      .filter((type) => unitTypes[type] && hasFor(spare, needsOf(world, type)))
      .toSorted((a, b) => (counts.get(a) ?? 0) / weights.mix[a]! - (counts.get(b) ?? 0) / weights.mix[b]!);
    let city: string | undefined;
    const wanted = types.find((type) => (city = near.find((id) => trainingProblem(now, world, side, id, type) === null)));
    if (!city || !wanted) break;
    const order: Order = { type: 'train', region: city, unitType: wanted };
    now = applyOrder(now, world, side, order).state;
    counts.set(wanted, (counts.get(wanted) ?? 0) + 1);
    orders.push(order);
  }
  return orders;
}

/* ---------- Attacks ---------- */

/** Units of our side that attack a province now, or are about to walk into it. */
function sentTo({ side, bound }: Survey, province: string): CampaignUnit[] {
  return (bound.get(province) ?? []).filter((unit) => unit.side === side);
}

/** Stops attacks that go badly. The units that are busy with the others stay out of further plans. */
function breakOff(survey: Survey, busy: Set<string>): Order[] {
  const { state, world, weights, side, zone } = survey;
  const orders: Order[] = [];
  const targets = new Set(
    state.units.filter((unit) => survey.mine(unit) && unit.path.length > 0 && !isWing(world, unit)).map(({ path }) => path[0]!),
  );
  for (const province of targets) {
    if (!areEnemies(state, side, state.holders[province]!)) continue;
    const sent = sentTo(survey, province).filter(survey.mine);
    const defenders = ground(survey, province);
    if (zone && !zone.has(province)) {
      orders.push({ type: 'halt', unitIds: sent.map(({ id }) => id) });
      continue;
    }
    if (defenders.length > 0) {
      const all = survey.bound.get(province)!;
      if (forecast(state, world, all, defenders, province).balance < weights.stopAt) {
        orders.push({ type: 'halt', unitIds: sent.map(({ id }) => id) });
        continue;
      }
    }
    for (const { id } of sent) busy.add(id);
  }
  return orders;
}

interface Attack {
  readonly province: string;
  readonly units: readonly CampaignUnit[];
  readonly score: number;
}

/** Starts the attacks that promise the most, as long as there are rested units for them. */
function strike(survey: Survey, busy: Set<string>): Order[] {
  const { state, world, side, front, zone } = survey;
  const targets = new Set<string>();
  // What a small country has taken is no reason to go on from there to the other end of the continent.
  // Whoever has followed a great power into its war goes along with it.
  const { majors, followers } = world.scenario;
  const home = !zone && majors && !majors.includes(side) && !followers?.[side] ? stepsTo(world, atlasOf(world).ids.filter((id) => homeOf(state, world, id) === side)) : null;
  for (const id of front) {
    if (!survey.armies.get(id)?.some(survey.mine)) continue;
    for (const next of neighborsOf(world, id)) {
      if (zone && !zone.has(next)) continue;
      if (home && (home.get(next) ?? Infinity) > survey.weights.range) continue;
      if (areEnemies(state, side, state.holders[next]!) && canEnter(state, world, side, id, next)) targets.add(next);
    }
  }
  const orders: Order[] = [];
  const attacks = new Map<string, Attack>();
  const consider = (province: string) => {
    const attack = planAttack(survey, province, busy);
    if (attack && attack.score > 0) attacks.set(province, attack);
    else attacks.delete(province);
  };
  for (const province of targets) consider(province);
  while (attacks.size > 0) {
    const { province, units } = [...attacks.values()].reduce((best, attack) => (attack.score > best.score ? attack : best));
    for (const { id } of units) busy.add(id);
    orders.push({ type: 'move', unitIds: units.map(({ id }) => id), to: province, byPlan: true });
    attacks.delete(province);
    // Those that counted on the same units have to do without them.
    const from = new Set(units.map((unit) => unit.province));
    for (const other of [...attacks.keys()]) if (neighborsOf(world, other).some((id) => from.has(id))) consider(other);
  }
  return orders;
}

function planAttack(survey: Survey, province: string, busy: ReadonlySet<string>): Attack | null {
  const { state, world, weights, side } = survey;
  const defenders = ground(survey, province);
  const already = sentTo(survey, province);
  if (defenders.length === 0 && already.length > 0) return null;
  const units: CampaignUnit[] = [];
  for (const from of neighborsOf(world, province)) {
    if (!areFriends(state, side, state.holders[from]!) || !canEnter(state, world, side, from, province)) continue;
    const here = ground(survey, from).filter(survey.mine);
    const ready = here
      .filter((unit) => !busy.has(unit.id) && unit.org >= weights.rested && unit.path.length === 0)
      .toSorted((a, b) => b.org * b.hp - a.org * a.hp);
    // Somebody stays when another enemy army could walk in.
    const others = neighborsOf(world, from).some(
      (id) => id !== province && areEnemies(state, side, state.holders[id]!) &&
        couldInvade(state, world, state.holders[id]!, id, from) && ground(survey, id).length > 0,
    );
    const stay = survey.vital.includes(from) ? 2 : others || survey.strongholds.includes(from) ? 1 : 0;
    const free = here.length - here.filter((unit) => busy.has(unit.id)).length - stay;
    units.push(...ready.slice(0, Math.max(free, 0)));
  }
  if (units.length === 0) return null;
  const prize = worth(survey, province, units[0]!.province);
  if (defenders.length === 0) {
    // Nobody is home. A few fast units are enough.
    const fast = units.toSorted((a, b) => world.rules.speed[b.type]! - world.rules.speed[a.type]!).slice(0, 2);
    return { province, units: fast, score: 2 * prize };
  }
  const { balance } = forecast(state, world, [...already, ...units], defenders, province);
  // An attack that is going on gets more units only when it needs them.
  if (already.length > 0 && forecast(state, world, already, defenders, province).balance > 0.6) return null;
  // A promise is worth a risk.
  const isLanding = units.some((unit) => provinceDef(world, province).sea?.includes(unit.province));
  const least = weights.attackAt - (isLanding && hasPromisedFront(state, side, state.holders[province]!) ? weights.promised : 0);
  if (balance < least) return null;
  return { province, units, score: prize * (balance - least + 0.1) };
}

/** What taking a province is worth to us. */
function worth(survey: Survey, id: string, from: string): number {
  const { state, world, weights, side, goals } = survey;
  const liberated = areFriends(state, homeOf(state, world, id), side) ? 2 : 1;
  let value = weights.land + weights.industry * industryIn(state, world, id) * liberated;
  if (goals.includes(id)) value += weights.goal;
  const closest = Math.max(0, ...goals.map((goal) => {
    const steps = stepsTo(world, [goal]);
    return (steps.get(from) ?? 0) - (steps.get(id) ?? 0) + 1 / (1 + (steps.get(id) ?? 99));
  }));
  // A long thin finger into enemy country is asking for trouble.
  const around = neighborsOf(world, id).map((near) => areFriends(state, side, state.holders[near]!));
  const ours = around.filter(Boolean).length;
  const alone = Math.max(around.length - 2 * ours, 0);
  return (value + weights.advance * closest + weights.cutOff * cutOff(survey, id)) / (1 + weights.exposed * alone);
}

/** What a province stands for of the industry of its region: half of that is the city, the rest is all of it together. */
function industryIn(state: CampaignState, world: World, id: string): number {
  const { region, points = 0 } = provinceDef(world, id);
  const { resources = {} } = regionDef(world, region);
  const all = (state.factories[region] ?? 0) + Object.values(resources).reduce((sum, amount) => sum + amount, 0) / 3;
  return all * ((id === region ? 0.5 : 0) + 0.5 / provincesOf(world, region).length) + points * 0.1;
}

/** Whether provinces of an enemy stay connected close by when one between them is gone. Then nothing is cut off, and there is no need to look farther. */
function hangTogether({ state, world }: Survey, places: readonly string[], without: string): boolean {
  const holder = state.holders[without]!;
  const around = new Set(provincesWithin(world, without, 2));
  const found = new Set([places[0]!]);
  for (const id of found) {
    for (const near of neighborsOf(world, id)) if (near !== without && around.has(near) && state.holders[near] === holder) found.add(near);
  }
  return places.every((id) => found.has(id));
}

/** Power of the enemies that lose their supply when we take a province. */
function cutOff(survey: Survey, province: string): number {
  const { state, world } = survey;
  const enemy = state.holders[province]!;
  const next = neighborsOf(world, province).filter((id) => state.holders[id] === enemy);
  if (next.length < 2 || hangTogether(survey, next, province)) return 0;
  const before = suppliedProvinces(state, world, enemy);
  const after = supplyReach(state, world, enemy, province);
  if (before.size - after.size <= 1) return 0;
  let total = 0;
  for (const [id, army] of survey.armies) {
    if (id !== province && before.has(id) && !after.has(id)) total += power(survey, army);
  }
  return total;
}

/* ---------- Moving up ---------- */

/** Spreads the army over the front: more where the enemy is strong, and where the way to a goal is short. */
function deploy(survey: Survey, busy: ReadonlySet<string>): Order[] {
  const { state, world, weights, side, front, goals, vital, strongholds, borders, victims } = survey;
  const own = state.units.filter((unit) => survey.mine(unit) && !busy.has(unit.id));
  const units = own.filter((unit) => !isWing(world, unit));
  if (units.length === 0) return [];

  const places = [...new Set([...front, ...vital, ...strongholds, ...borders])];
  const facing = new Map<string, number>();
  for (const [id, army] of survey.armies) {
    const enemies = army.filter((unit) => areEnemies(state, side, unit.side) && !isWing(world, unit));
    if (enemies.length === 0) {
      // A neutral army next door is worth watching, more so when we are up to something.
      if (borders.length === 0 || areFriends(state, side, state.holders[id]!)) continue;
      const near = neighborsOf(world, id).filter((next) => borders.includes(next));
      const share = victims.includes(state.holders[id]!) ? 1 : weights.wary;
      for (const next of near) facing.set(next, (facing.get(next) ?? 0) + (share * power(survey, army)) / near.length);
      continue;
    }
    const reach = neighborsOf(world, id).filter(
      (next) => areFriends(state, side, state.holders[next]!) && couldInvade(state, world, enemies[0]!.side, id, next),
    );
    const { sea = [], strait = [] } = provinceDef(world, id);
    for (const next of reach) {
      const share = sea.includes(next) && !strait.includes(next) ? weights.overseas : 1;
      facing.set(next, (facing.get(next) ?? 0) + (share * power(survey, enemies)) / reach.length ** 0.7);
    }
  }
  // Somebody is on the way into a place where nobody is: that comes before everything that is only a threat.
  for (const [id, coming] of survey.bound) {
    if (!areFriends(state, side, state.holders[id]!) || ground(survey, id).length > 0) continue;
    const enemies = coming.filter((unit) => areEnemies(state, side, unit.side));
    if (enemies.length === 0) continue;
    const landing = enemies.some((unit) => provinceDef(world, id).sea?.includes(unit.province));
    facing.set(id, (facing.get(id) ?? 0) + (landing ? 2 : 1) * INTERCEPT * power(survey, enemies));
    if (!places.includes(id)) places.push(id);
  }
  // Towns on a coast where the enemy could land: whoever holds them can throw back a landing.
  const harbors = new Set(places.filter((id) => {
    const { points = 0, sea = [], strait } = provinceDef(world, id);
    return points > 1 && sea.some((far) => !strait?.includes(far) && areEnemies(state, side, state.holders[far]!) &&
      couldInvade(state, world, state.holders[far]!, far, id));
  }));
  // Coasts with nothing but water in front of them are no front line, only a place to keep an eye on.
  const isShore = (id: string) => {
    const { sea = [], strait = [] } = provinceDef(world, id);
    return !neighborsOf(world, id).some((near) => areEnemies(state, side, state.holders[near]!) && (!sea.includes(near) || strait.includes(near)));
  };
  const goalSteps = goals.map((goal) => stepsTo(world, [goal]));
  const nearest = goalSteps.map((steps) => Math.min(...front.map((id) => steps.get(id) ?? NEVER)));
  const toFront = stepsTo(world, front);
  const homes = world.scenario.majors ? stepsTo(world, atlasOf(world).ids.filter((id) => homeOf(state, world, id) === side)) : null;
  // Whatever goes to a front beyond the sea is missing at those that can be reached on foot.
  const land = homes && piecesOf(survey, true);
  const homeland = land && new Set([...land].filter(([id]) => homes.get(id) === 0).map(([, piece]) => piece));
  const demand = new Map(places.map((id) => {
    const behind = Math.min(...goalSteps.map((steps, i) => (steps.get(id) ?? NEVER) - nearest[i]!));
    const pull = front.includes(id) && goals.length > 0 ? weights.mass / (1 + behind) : 0;
    const friends = ground(survey, id).filter((unit) => !survey.mine(unit) && !areEnemies(state, side, unit.side));
    const shore = homes !== null && front.includes(id) && isShore(id);
    // The coast of an ally is first of all theirs to look after.
    const guard = shore && state.holders[id] !== side ? weights.abroad : 1;
    const line = !homes || (front.includes(id) && !shore) ? weights.line : weights.line * (shore ? weights.shore : 0.4) * guard;
    const coast = harbors.has(id) ? weights.coast * guard : 0;
    const pressed = neighborsOf(world, id).some((near) => victims.includes(state.holders[near]!)) ? weights.mass : 0;
    const hold = strongholds.includes(id) ? weights.hold : 0;
    const need = pressed + coast + hold + line + weights.threat * (facing.get(id) ?? 0) + pull +
      (vital.includes(id) ? weights.vital / Math.max(front.length > 0 ? toFront.get(id) ?? NEVER : 2, 1) : 0);
    // Colonies far from any fighting get by with a few guards.
    const away = homes
      ? (1 + weights.far * (front.includes(id) ? 1 : QUIET) * Math.max((homes.get(id) ?? 9) - 2, 0)) * (homeland!.has(land!.get(id)!) ? 1 : weights.beyond)
      : 1;
    return [id, Math.max((need - power(survey, friends) * 0.7) / away, homes ? 0.05 : 0.2)];
  }));

  // Units count for where they are going.
  const at = (unit: CampaignUnit) => unit.path.at(-1) ?? unit.province;
  const held = new Map<string, CampaignUnit[]>();
  for (const unit of units) {
    const army = held.get(at(unit));
    if (army) army.push(unit);
    else held.set(at(unit), [unit]);
  }
  const strength = (list: readonly CampaignUnit[]) => list.reduce((sum, unit) => sum + full(survey, unit), 0);
  const total = strength(units);
  const asked = settleFor(demand, total);
  const goalOf = (id: string) => ((demand.get(id) ?? 0) / asked) * total;
  const missing = (id: string) => goalOf(id) - strength(held.get(id) ?? []);

  // Marching from one end of a continent to the other takes weeks, so whoever serves in one theater stays there until another
  // is clearly short of troops.
  const theaterOf = theatersOf(world, places, isShore);
  const lacks = new Map<number, number>();
  const sizes = new Map<number, number>();
  for (const id of places) {
    const theater = theaterOf.get(id)!;
    lacks.set(theater, (lacks.get(theater) ?? 0) + missing(id));
    sizes.set(theater, (sizes.get(theater) ?? 0) + goalOf(id));
  }
  const isBound = (from: string, to: string) => {
    const [a, b] = [theaterOf.get(from), theaterOf.get(to)!];
    if (a === undefined || a === b) return false;
    const enough = (theater: number) => Math.max(weights.loyal * sizes.get(theater)!, UNIT * 1.5);
    return lacks.get(b)! < enough(b) || -lacks.get(a)! < enough(a);
  };

  // Nobody marches for half a year to a front. But once a great enemy has given up, armies with no other front near them go
  // wherever the war still is: otherwise America would stay in Europe for good and Japan would be left alone.
  const isOver = world.scenario.majors?.some((major) => state.fallen.includes(major) && !areFriends(state, side, major)) ?? false;
  let toFighting: ((from: string) => number) | null = null;
  const isIdle = (from: string) => {
    if (!isOver || front.length === 0) return false;
    toFighting ??= journeyToAny(world, front);
    return toFighting(from) > weights.journey;
  };

  const orders: Order[] = [];
  const piece = piecesOf(survey);
  for (const to of places.toSorted((a, b) => missing(b) - missing(a))) {
    if (missing(to) < 1.5) continue;
    // Whoever can be spared, the closest first
    const away = stepsTo(world, [to]);
    const daysFrom = journeyTo(world, to);
    const others = [...held.keys()]
      .filter((id) => id !== to && piece.get(id) === piece.get(to) && -missing(id) >= 1)
      .toSorted((a, b) => (away.get(a) ?? NEVER) - (away.get(b) ?? NEVER));
    search: for (const id of others) {
      for (const unit of held.get(id)!.toSorted((a, b) => b.org - a.org)) {
        const worthy = full(survey, unit);
        if (missing(to) < worthy * 0.6) break search;
        if (-missing(id) < worthy * 0.6 || unit.province in state.battles || isBound(id, to)) continue;
        if (unit.org < 30 || (daysFrom(unit.province) > weights.journey && !isIdle(unit.province))) continue;
        // Who is still on the way may have been cut off from where it was going.
        if (unit.province !== id && !findRoute(state, world, side, unit.province, to)) continue;
        orders.push({ type: 'move', unitIds: [unit.id], to, byPlan: true });
        for (const [place, change] of [[id, worthy], [to, -worthy]] as const) {
          const theater = theaterOf.get(place);
          if (theater !== undefined) lacks.set(theater, lacks.get(theater)! + change);
        }
        held.set(id, held.get(id)!.filter((other) => other !== unit));
        held.set(to, [...(held.get(to) ?? []), unit]);
      }
    }
  }
  return [...orders, ...stationWings(survey, own.filter((unit) => isWing(world, unit)), places)];
}

/** How much more an enemy on the move into empty land counts than one who only stands there. */
const INTERCEPT = 2;
/** How many times more the way from home counts where there is no front. */
const QUIET = 5;
/** Worth of a unit of infantry, about. */
const UNIT = 3;
/** Factories that make a city worth a garrison. */
const BIG = 4;

/** Fronts and coasts that hang together, with a gap of a province at most, by number. A coast is another theater than the front beside it. */
function theatersOf(world: World, places: readonly string[], isShore: (id: string) => boolean): ReadonlyMap<string, number> {
  const kinds = new Map(places.map((id) => [id, isShore(id)]));
  const theaters = new Map<string, number>();
  let count = 0;
  for (const start of places) {
    if (theaters.has(start)) continue;
    count++;
    const found = new Set([start]);
    for (const id of found) {
      theaters.set(id, count);
      for (const near of neighborsOf(world, id)) {
        for (const next of [near, ...neighborsOf(world, near)]) if (kinds.get(next) === kinds.get(id)) found.add(next);
      }
    }
  }
  return theaters;
}

/**
 * With more places to look after than units, the least important ones get nobody, instead of all of them a part of a unit.
 * Takes them out, and returns what the others ask for.
 */
function settleFor(demand: Map<string, number>, total: number): number {
  let asked = 0;
  let full = false;
  for (const [id, need] of [...demand].toSorted((a, b) => b[1] - a[1])) {
    full ||= asked > 0 && (need / (asked + need)) * total < UNIT * 0.6;
    if (full) demand.delete(id);
    else asked += need;
  }
  return asked;
}

const knownPieces = new WeakMap<object, WeakMap<object, Map<string, ReadonlyMap<string, number>>>>();

/** The connected pieces of friendly land, by a number for each province in one. Remembered until a province changes hands. */
function piecesOf({ state, world, side }: Survey, onFoot = false): ReadonlyMap<string, number> {
  let byFactions = knownPieces.get(state.holders);
  if (!byFactions) knownPieces.set(state.holders, (byFactions = new WeakMap()));
  let known = byFactions.get(state.factions);
  if (!known) byFactions.set(state.factions, (known = new Map()));
  const key = `${state.factions[side] ?? side}${onFoot ? ' on foot' : ''}`;
  const before = known.get(key);
  if (before) return before;
  const friends = new Set(world.scenario.sides.filter((other) => areFriends(state, side, other)));
  const pieces = new Map<string, number>();
  let count = 0;
  for (const start of atlasOf(world).ids) {
    if (pieces.has(start) || !friends.has(state.holders[start]!)) continue;
    const queue = [start];
    pieces.set(start, ++count);
    for (const id of queue) {
      const { sea = [], strait = [] } = provinceDef(world, id);
      for (const near of neighborsOf(world, id)) {
        if (pieces.has(near) || !friends.has(state.holders[near]!) || (onFoot && sea.includes(near) && !strait.includes(near))) continue;
        pieces.set(near, count);
        queue.push(near);
      }
    }
  }
  known.set(key, pieces);
  return pieces;
}

function full({ world }: Survey, { type, hp }: CampaignUnit): number {
  const def = world.rules.battle.unitTypes[type]!;
  return (def.cost * hp) / def.hp;
}

/** Wings go where most of the fighting is, and stay as long as there is an enemy near. */
function stationWings(survey: Survey, wings: readonly CampaignUnit[], places: readonly string[]): Order[] {
  const { state, world } = survey;
  if (wings.length === 0) return [];
  const crowd = new Map<string, number>();
  for (const id of places) {
    if (ground(survey, id).length === 0) continue;
    const fighting = provincesWithin(world, id, world.rules.combat.airRange).filter((near) => state.battles[near]).length;
    crowd.set(id, power(survey, ground(survey, id)) + 15 * fighting);
  }
  const best = [...crowd.keys()].toSorted((a, b) => crowd.get(b)! - crowd.get(a)!);
  if (best.length === 0) return [];
  const top = best.slice(0, Math.max(1, Math.ceil(wings.length / 2)));
  const orders: Order[] = [];
  wings.forEach((wing, i) => {
    if (wing.path.length > 0 || (crowd.get(wing.province) ?? 0) >= crowd.get(top.at(-1)!)! * 0.6) return;
    const to = top[i % top.length]!;
    if (to !== wing.province) orders.push({ type: 'move', unitIds: [wing.id], to, byPlan: true });
  });
  return orders;
}
