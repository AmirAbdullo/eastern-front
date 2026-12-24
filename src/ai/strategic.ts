import { forecast } from '../core/campaign/combat';
import { advance } from '../core/campaign/advance';
import { applyOrder } from '../core/campaign/orders';
import { nextFocus } from '../core/campaign/focus';
import { frontRegions, planZone } from '../core/campaign/groups';
import {
  BUILDING, factoriesFor, factoriesOf, hasFor, missingOf, needsOf, resourcesOf, splitFactories, take, wearOf,
} from '../core/campaign/industry';
import { canEnter, stepsTo } from '../core/campaign/route';
import type {
  ArmyGroup, CampaignResult, CampaignState, CampaignUnit, Order, Stance, World,
} from '../core/campaign/types';
import {
  areEnemies, areFriends, canInvade, isWing, neighborsOf, suppliedRegions, trainingProblem,
} from '../core/campaign/world';

/** What the AI cares about on the campaign map. The numbers live in data/strategicAi.ts. */
export interface StrategicWeights {
  /** Ticks between two looks at the map. The sides take turns, so they do not all think at once. */
  readonly every: number;
  /** Wanted share of each unit type. */
  readonly mix: Readonly<Record<string, number>>;
  /** Worth of any region, of each factory in it (a resource counts for a third), and of one that decides the campaign. */
  readonly land: number;
  readonly industry: number;
  /** Share of the factories that build new ones. */
  readonly building: number;
  readonly goal: number;
  /** Each step closer to a goal. */
  readonly advance: number;
  /** Enemy units cut off from supply, per point of power. */
  readonly cutOff: number;
  /** How far a battle must lean our way, from 0 to 1, before we start it, and before we give up on it. */
  readonly attackAt: number;
  readonly stopAt: number;
  /** Organization a unit needs before it attacks. */
  readonly rested: number;
  /** Held against an advance for each neighbor of the target that stays with the enemy, less those we have. */
  readonly exposed: number;
  /** How much a front region counts for being there, having enemies next door, being vital, and leading to a goal. */
  readonly line: number;
  readonly threat: number;
  readonly vital: number;
  readonly mass: number;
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
  if (!state.winner && !state.hexBattle) {
    world.scenario.sides.forEach((side, i) => {
      if ((state.tick + i * 3) % weights.every !== 0) return;
      const orders = isComputer(side)
        ? planOrders(state, world, side, weights)
        : state.groups.filter((group) => group.side === side).flatMap((group) => planGroup(state, world, group, weights)).concat(staffOrders(state, world, side, weights));
      for (const order of orders) state = applyOrder(state, world, side, order).state;
    });
  }
  return advance(state, world);
}

/* ---------- Looking around ---------- */

interface Survey {
  readonly state: CampaignState;
  readonly world: World;
  readonly weights: StrategicWeights;
  readonly side: string;
  readonly armies: ReadonlyMap<string, readonly CampaignUnit[]>;
  /** Regions where our side or a friend stands against an enemy, that we can defend or attack from. */
  readonly front: readonly string[];
  /** What we want to take, and what we must not lose. */
  readonly goals: readonly string[];
  readonly vital: readonly string[];
  /** The units that these orders are for. */
  readonly mine: (unit: CampaignUnit) => boolean;
  /** The only regions to attack, when there is a plan. */
  readonly zone: ReadonlySet<string> | null;
}

/** What an army of the player does by itself: hold its front, and attack when its plan is running. */
export function planGroup(state: CampaignState, world: World, group: ArmyGroup, weights: StrategicWeights): Order[] {
  const { id, side, front, plan, stance } = group;
  const running = group.running && plan !== null;
  const survey: Survey = {
    ...lookAround(state, world, side, { ...weights, ...weights.stances[stance] }),
    front,
    goals: running ? plan.regions.filter((region) => !areFriends(state, side, state.owners[region]!)) : [],
    vital: [],
    mine: (unit) => unit.group === id && !(unit.byHand && unit.path.length > 0),
    zone: running ? planZone(state, world, group) : new Set(),
  };
  if (front.length === 0) return [];
  const busy = new Set<string>();
  return [...breakOff(survey, busy), ...strike(survey, busy), ...deploy(survey, busy)];
}

/** Everything a side wants to do now. It sees what a player sees and keeps no memory. */
export function planOrders(state: CampaignState, world: World, side: string, weights: StrategicWeights): Order[] {
  const survey = lookAround(state, world, side, weights);
  const orders = [...takeFocus(survey), ...manageLines(survey), ...recruit(survey)];
  if (survey.front.length === 0) return orders;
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

function lookAround(state: CampaignState, world: World, side: string, weights: StrategicWeights): Survey {
  const { goals: allGoals } = world.scenario;
  const armies = new Map<string, CampaignUnit[]>();
  for (const unit of state.units) {
    const army = armies.get(unit.region);
    if (army) army.push(unit);
    else armies.set(unit.region, [unit]);
  }
  const isEnemy = new Map(world.scenario.sides.map((id) => [id, areEnemies(state, side, id)]));
  const front = frontRegions(state, world, side);
  const wanted = (ofSide: string) => allGoals[ofSide] ?? [];
  const goals = wanted(side).filter((id) => isEnemy.get(state.owners[id]!));
  const feared = world.scenario.sides.filter((id) => isEnemy.get(id)).flatMap(wanted);
  const vital = [...new Set(feared)].filter((id) => areFriends(state, side, state.owners[id]!) && state.homes[id] === side);
  return { state, world, weights, side, armies, front, goals, vital, mine: (unit) => unit.side === side, zone: null };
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
  const building = total * weights.building;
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
  for (let i = 0; i < 8; i++) {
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

/** Units of our side that attack a region now, or are about to walk into it. */
function sentTo({ state, world, side }: Survey, region: string): CampaignUnit[] {
  return state.units.filter((unit) => unit.side === side && unit.path[0] === region && !isWing(world, unit));
}

/** Stops attacks that go badly. The units that are busy with the others stay out of further plans. */
function breakOff(survey: Survey, busy: Set<string>): Order[] {
  const { state, world, weights, side, zone } = survey;
  const orders: Order[] = [];
  const targets = new Set(
    state.units.filter((unit) => survey.mine(unit) && unit.path.length > 0 && !isWing(world, unit)).map(({ path }) => path[0]!),
  );
  for (const region of targets) {
    if (!areEnemies(state, side, state.owners[region]!)) continue;
    const sent = sentTo(survey, region).filter(survey.mine);
    const defenders = ground(survey, region);
    if (zone && !zone.has(region)) {
      orders.push({ type: 'halt', unitIds: sent.map(({ id }) => id) });
      continue;
    }
    if (defenders.length > 0) {
      const all = state.units.filter((unit) => unit.path[0] === region && !isWing(world, unit));
      if (forecast(state, world, all, defenders, region).balance < weights.stopAt) {
        orders.push({ type: 'halt', unitIds: sent.map(({ id }) => id) });
        continue;
      }
    }
    for (const { id } of sent) busy.add(id);
  }
  return orders;
}

interface Attack {
  readonly region: string;
  readonly units: readonly CampaignUnit[];
  readonly score: number;
}

/** Starts the attacks that promise the most, as long as there are rested units for them. */
function strike(survey: Survey, busy: Set<string>): Order[] {
  const { state, world, side, front, zone } = survey;
  const targets = new Set<string>();
  for (const id of front) {
    for (const next of neighborsOf(world, id)) {
      if (zone && !zone.has(next)) continue;
      if (areEnemies(state, side, state.owners[next]!) && canEnter(state, world, side, id, next)) targets.add(next);
    }
  }
  const orders: Order[] = [];
  const open = [...targets];
  while (open.length > 0) {
    let best: Attack | null = null;
    for (const region of open) {
      const attack = planAttack(survey, region, busy);
      if (attack && attack.score > (best?.score ?? 0)) best = attack;
    }
    if (!best) break;
    const { region, units } = best;
    for (const { id } of units) busy.add(id);
    orders.push({ type: 'move', unitIds: units.map(({ id }) => id), to: region, byPlan: true });
    open.splice(open.indexOf(region), 1);
  }
  return orders;
}

function planAttack(survey: Survey, region: string, busy: ReadonlySet<string>): Attack | null {
  const { state, world, weights, side } = survey;
  const defenders = ground(survey, region);
  const already = sentTo(survey, region);
  if (defenders.length === 0 && already.length > 0) return null;
  const units: CampaignUnit[] = [];
  for (const from of neighborsOf(world, region)) {
    if (!areFriends(state, side, state.owners[from]!) || !canEnter(state, world, side, from, region)) continue;
    const here = ground(survey, from).filter(survey.mine);
    const ready = here
      .filter((unit) => !busy.has(unit.id) && unit.org >= weights.rested && unit.path.length === 0)
      .toSorted((a, b) => b.org * b.hp - a.org * a.hp);
    // Somebody stays when another enemy army could walk in.
    const others = neighborsOf(world, from).some(
      (id) => id !== region && areEnemies(state, side, state.owners[id]!) &&
        canInvade(world, state.owners[id]!, id, from) && ground(survey, id).length > 0,
    );
    const stay = survey.vital.includes(from) ? 2 : others ? 1 : 0;
    const free = here.length - here.filter((unit) => busy.has(unit.id)).length - stay;
    units.push(...ready.slice(0, Math.max(free, 0)));
  }
  if (units.length === 0) return null;
  const prize = worth(survey, region, units[0]!.region);
  if (defenders.length === 0) {
    // Nobody is home. A few fast units are enough.
    const fast = units.toSorted((a, b) => world.rules.speed[b.type]! - world.rules.speed[a.type]!).slice(0, 2);
    return { region, units: fast, score: 2 * prize };
  }
  const { balance } = forecast(state, world, [...already, ...units], defenders, region);
  // An attack that is going on gets more units only when it needs them.
  if (already.length > 0 && forecast(state, world, already, defenders, region).balance > 0.6) return null;
  if (balance < weights.attackAt) return null;
  return { region, units, score: prize * (balance - weights.attackAt + 0.1) };
}

/** What taking a region is worth to us. */
function worth(survey: Survey, id: string, from: string): number {
  const { state, world, weights, side, goals } = survey;
  const liberated = areFriends(state, state.homes[id]!, side) ? 2 : 1;
  let value = weights.land + weights.industry * industryIn(state, world, id) * liberated;
  if (goals.includes(id)) value += weights.goal;
  const closest = Math.max(0, ...goals.map((goal) => {
    const steps = stepsTo(world, [goal]);
    return (steps.get(from) ?? 0) - (steps.get(id) ?? 0) + 1 / (1 + (steps.get(id) ?? 99));
  }));
  // A long thin finger into enemy country is asking for trouble.
  const around = neighborsOf(world, id).map((near) => areFriends(state, side, state.owners[near]!));
  const ours = around.filter(Boolean).length;
  const alone = Math.max(around.length - 2 * ours, 0);
  return (value + weights.advance * closest + weights.cutOff * cutOff(survey, id)) / (1 + weights.exposed * alone);
}

function industryIn(state: CampaignState, world: World, id: string): number {
  const { resources = {} } = world.scenario.regions[id]!;
  return factoriesFor(state, world, id) + Object.values(resources).reduce((sum, amount) => sum + amount, 0) / 3;
}

/** Power of the enemies that lose their supply when we take a region. */
function cutOff(survey: Survey, region: string): number {
  const { state, world, side } = survey;
  const enemy = state.owners[region]!;
  const next = neighborsOf(world, region).filter((id) => state.owners[id] === enemy);
  if (next.length === 0) return 0;
  const before = suppliedRegions(state, world, enemy);
  const after = suppliedRegions({ ...state, owners: { ...state.owners, [region]: side } }, world, enemy);
  if (before.size - after.size <= 1) return 0;
  let total = 0;
  for (const [id, army] of survey.armies) {
    if (id !== region && before.has(id) && !after.has(id)) total += power(survey, army);
  }
  return total;
}

/* ---------- Moving up ---------- */

/** Spreads the army over the front: more where the enemy is strong, and where the way to a goal is short. */
function deploy(survey: Survey, busy: ReadonlySet<string>): Order[] {
  const { state, world, weights, side, front, goals, vital } = survey;
  const own = state.units.filter((unit) => survey.mine(unit) && !busy.has(unit.id));
  const units = own.filter((unit) => !isWing(world, unit));
  if (units.length === 0) return [];

  const places = [...new Set([...front, ...vital])];
  const facing = new Map<string, number>();
  for (const [id, army] of survey.armies) {
    const enemies = army.filter((unit) => areEnemies(state, side, unit.side) && !isWing(world, unit));
    if (enemies.length === 0) continue;
    const reach = neighborsOf(world, id).filter(
      (next) => areFriends(state, side, state.owners[next]!) && canInvade(world, enemies[0]!.side, id, next),
    );
    for (const next of reach) facing.set(next, (facing.get(next) ?? 0) + power(survey, enemies) / reach.length ** 0.7);
  }
  const goalSteps = goals.map((goal) => stepsTo(world, [goal]));
  const nearest = goalSteps.map((steps) => Math.min(...front.map((id) => steps.get(id) ?? 99)));
  const toFront = stepsTo(world, front);
  const demand = new Map(places.map((id) => {
    const behind = Math.min(...goalSteps.map((steps, i) => (steps.get(id) ?? 99) - nearest[i]!));
    const pull = front.includes(id) && goals.length > 0 ? weights.mass / (1 + behind) : 0;
    const friends = ground(survey, id).filter((unit) => !survey.mine(unit) && !areEnemies(state, side, unit.side));
    const need = weights.line + weights.threat * (facing.get(id) ?? 0) + pull + 
      (vital.includes(id) ? weights.vital / Math.max(toFront.get(id) ?? 99, 1) : 0);
    return [id, Math.max(need - power(survey, friends) * 0.7, 0.2)];
  }));

  // Units count for where they are going.
  const at = (unit: CampaignUnit) => unit.path.at(-1) ?? unit.region;
  const held = new Map<string, CampaignUnit[]>();
  for (const unit of units) {
    const army = held.get(at(unit));
    if (army) army.push(unit);
    else held.set(at(unit), [unit]);
  }
  const strength = (list: readonly CampaignUnit[]) => list.reduce((sum, unit) => sum + full(survey, unit), 0);
  const total = strength(units);
  const asked = [...demand.values()].reduce((a, b) => a + b, 0);
  const goalOf = (id: string) => ((demand.get(id) ?? 0) / asked) * total;
  const missing = (id: string) => goalOf(id) - strength(held.get(id) ?? []);

  const orders: Order[] = [];
  const friendly = (id: string) => areFriends(state, side, state.owners[id]!);
  for (const to of places.toSorted((a, b) => missing(b) - missing(a))) {
    if (missing(to) < 1.5) continue;
    // Outwards from there, whoever can be spared
    const seen = new Set([to]);
    search: for (const id of seen) {
      for (const unit of (id === to ? [] : held.get(id) ?? []).toSorted((a, b) => b.org - a.org)) {
        const worthy = full(survey, unit);
        if (missing(to) < worthy * 0.6) break search;
        if (-missing(id) < worthy * 0.6 || unit.region in state.battles) continue;
        if (unit.org < 30) continue;
        orders.push({ type: 'move', unitIds: [unit.id], to, byPlan: true });
        held.set(id, held.get(id)!.filter((other) => other !== unit));
        held.set(to, [...(held.get(to) ?? []), unit]);
      }
      for (const next of neighborsOf(world, id)) if (friendly(next)) seen.add(next);
    }
  }
  return [...orders, ...stationWings(survey, own.filter((unit) => isWing(world, unit)), places)];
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
    const fighting = [id, ...neighborsOf(world, id)].filter((near) => state.battles[near]).length;
    crowd.set(id, power(survey, ground(survey, id)) + 15 * fighting);
  }
  const best = [...crowd.keys()].toSorted((a, b) => crowd.get(b)! - crowd.get(a)!);
  if (best.length === 0) return [];
  const top = best.slice(0, Math.max(1, Math.ceil(wings.length / 2)));
  const orders: Order[] = [];
  wings.forEach((wing, i) => {
    if (wing.path.length > 0 || (crowd.get(wing.region) ?? 0) >= crowd.get(top.at(-1)!)! * 0.6) return;
    const to = top[i % top.length]!;
    if (to !== wing.region) orders.push({ type: 'move', unitIds: [wing.id], to, byPlan: true });
  });
  return orders;
}
