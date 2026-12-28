import { applyAction, IllegalActionError } from '../actions';
import { createBattle } from '../battle';
import { nextRandom } from '../random';
import { fallBackFrom } from './advance';
import { buildBattlefield, callsOf } from './battlefield';
import { attackersOf, wingsNear } from './combat';
import {
  canGuard, freeSent, givePlan, groupOf, lookAfterFronts, newGroup, organize, ownFront, shareOut, startArrow, takeOver, threatTo,
  withFront, withoutLoan,
} from './groups';
import { boost, pickFocus } from './focus';
import { answer, makeOffer } from './deals';
import { doctrineOf } from './doctrine';
import { appoint, arm, influence, overthrow, reform, resist } from './ideology';
import { needsOf, setLines, take } from './industry';
import { declareWar, joinFaction, joinProblem, warProblem, isFarFrom } from './politics';
import { pocketAt, surrender, withMore } from './prisoners';
import { findRoute, stepsTo } from './route';
import { decide } from './story';
import type { ArmyGroup, CampaignEvent, CampaignResult, CampaignState, CampaignUnit, Industry, Order, World } from './types';
import {
  areEnemies, areFriends, armyIn, isWing, onGround, ticksPerDay, trainingProblem,
} from './world';

/** Carries out an order of a side. Throws when it breaks the rules, and never changes the state then. */
export function applyOrder(state: CampaignState, world: World, side: string, order: Order): CampaignResult {
  if (state.winner) throw new IllegalActionError('The campaign is over');
  if (state.hexBattle && order.type !== 'battle' && order.type !== 'settle') {
    throw new IllegalActionError('A battle is being fought');
  }
  switch (order.type) {
    case 'move':
      return move(state, world, side, order);
    case 'halt':
      return { state: withPaths(state, unitsOf(state, side, order.unitIds), () => [], false), events: [] };
    case 'lines':
      return { state: withIndustry(state, side, setLines(state, world, side, order.factories)), events: [] };
    case 'staff': {
      const industry = state.industry[side]!;
      const { lines = industry.staff.lines, training = industry.staff.training, focuses = industry.staff.focuses } = order;
      return { state: withIndustry(state, side, { ...industry, staff: { lines, training, focuses } }), events: [] };
    }
    case 'focus':
      return { state: pickFocus(state, world, side, order.focus), events: [] };
    case 'join': {
      if (joinProblem(state, world, side, order.faction)) throw new IllegalActionError('It cannot join them now');
      const events: CampaignEvent[] = [];
      return { state: lookAfterFronts(state, joinFaction(state, world, side, order.faction, events, isFarFrom(state, world, side, order.faction)), world, events), events };
    }
    case 'declare': {
      if (warProblem(state, world, side, order.on)) throw new IllegalActionError('It cannot attack them now');
      const events: CampaignEvent[] = [];
      return { state: lookAfterFronts(state, declareWar(state, world, side, order.on, events), world, events), events };
    }
    case 'decide': {
      const events: CampaignEvent[] = [];
      const next = decide(state, world, side, order.decision, order.option, events);
      return { state: next.holders === state.holders ? next : lookAfterFronts(state, next, world, events), events };
    }
    case 'appoint':
      return { state: appoint(state, world, side, order.adviser, order.out === true), events: [] };
    case 'influence':
    case 'overthrow':
    case 'reform':
    case 'resist':
    case 'arm': {
      const events: CampaignEvent[] = [];
      const next = order.type === 'influence' ? influence(state, world, side, order.on, order.stop === true, events)
        : order.type === 'overthrow' ? overthrow(state, world, side, order.on, events)
          : order.type === 'reform' ? reform(state, world, side, order.to, events)
            : order.type === 'resist' ? resist(state, world, side, events) : arm(state, world, side, order.on, order.rebels, events);
      return { state: lookAfterFronts(state, next, world, events), events };
    }
    case 'surrender': {
      const pocket = pocketAt(state, side, order.province);
      if (!pocket) throw new IllegalActionError('Nobody is cut off there');
      const events: CampaignEvent[] = [];
      return { state: surrender(state, world, pocket, events), events };
    }
    case 'offer': {
      const events: CampaignEvent[] = [];
      return { state: makeOffer(state, world, side, order.to, order.deal, events), events };
    }
    case 'answer': {
      const events: CampaignEvent[] = [];
      return { state: lookAfterFronts(state, answer(state, world, side, order.offer, order.yes, events), world, events), events };
    }
    case 'organize':
      return { state: freeSent(state, organize(state, world, side)), events: [] };
    case 'assign':
      return { state: freeSent(state, assign(state, world, side, order.unitIds, order.group)), events: [] };
    case 'disband':
      return { state: freeSent(state, disband(state, world, side, order.group)), events: [] };
    case 'front':
    case 'plan':
    case 'manage':
      return { state: changeGroup(state, world, side, order), events: [] };
    case 'train':
      return train(state, world, side, order.region, order.unitType);
    case 'fight':
      return fight(state, world, side, order.province);
    case 'battle':
      return playBattle(state, world, order.action);
    case 'settle':
      return settle(state, world);
  }
}

function withIndustry(state: CampaignState, side: string, industry: Industry): CampaignState {
  return { ...state, industry: { ...state.industry, [side]: industry } };
}

function unitsOf(state: CampaignState, side: string, ids: readonly string[]): CampaignUnit[] {
  const wanted = new Set(ids);
  const units = state.units.filter((unit) => wanted.has(unit.id));
  if (units.length === 0 || units.length !== wanted.size) throw new IllegalActionError('No such units');
  if (units.some((unit) => unit.side !== side)) throw new IllegalActionError('They belong to somebody else');
  return units;
}

function withPaths(
  state: CampaignState,
  units: readonly CampaignUnit[],
  pathOf: (unit: CampaignUnit) => readonly string[],
  byHand: boolean,
): CampaignState {
  const paths = new Map(units.map((unit) => [unit.id, pathOf(unit)]));
  return {
    ...state,
    units: state.units.map((unit) => {
      const path = paths.get(unit.id);
      if (!path) return unit;
      // Who goes on in the same direction keeps what they have covered.
      return { ...unit, path, byHand, covered: path[0] === unit.path[0] ? unit.covered : 0 };
    }),
  };
}

/** The way units would take, or null when they cannot get there. */
export function routeFor(
  state: CampaignState,
  world: World,
  units: readonly CampaignUnit[],
  to: string,
): string[] | null {
  const [first] = units;
  if (!first) return null;
  // Only asked for when the way leads through the enemy, which it seldom does.
  let enemies: Set<string> | undefined;
  const guarded = () => (enemies ??= new Set(
    state.units.flatMap((unit) => (!isWing(world, unit) && areEnemies(state, unit.side, first.side) ? [unit.province] : [])),
  ));
  return findRoute(state, world, first.side, first.province, to, {
    wings: units.some((unit) => isWing(world, unit)), guarded,
  });
}

function move(
  state: CampaignState, world: World, side: string, { unitIds, to, byPlan = false }: Extract<Order, { type: 'move' }>,
): CampaignResult {
  const units = unitsOf(state, side, unitIds);
  if (!state.holders[to]) throw new IllegalActionError(`Unknown province "${to}"`);
  // Units from different places each take their own way, and wings stop where the ground units go on.
  const routes = new Map<string, readonly string[]>();
  for (const unit of units) {
    const key = `${unit.province} ${isWing(world, unit)}`;
    if (routes.has(key)) continue;
    const route = routeFor(state, world, [unit], to);
    if (!route && !isWing(world, unit)) throw new IllegalActionError(`They cannot get to ${to}`);
    routes.set(key, route ?? []);
  }
  return {
    state: withPaths(state, units, (unit) => routes.get(`${unit.province} ${isWing(world, unit)}`)!, !byPlan),
    events: [],
  };
}

/* ---------- Armies ---------- */

function assign(
  state: CampaignState, world: World, side: string, ids: readonly string[], to: string | null,
): CampaignState {
  const units = unitsOf(state, side, ids);
  let { groups } = state;
  let id = to;
  if (to === 'new') {
    const group = newGroup(state, world, side, units);
    groups = [...groups, group];
    ({ id } = group);
  } else if (to !== null) ownGroup(state, side, to);
  const moved = new Set(ids);
  const after = state.units.map((unit) => (moved.has(unit.id) ? { ...unit, group: id } : unit));
  // An army that everybody has left is gone. Its front goes to where its units are now, or else to the closest army.
  const used = new Set(after.map(({ group }) => group));
  const gone = groups.filter((group) => !used.has(group.id) && group.side === side);
  groups = groups.filter((group) => !gone.includes(group));
  const merged = new Set(id === null ? [] : units.map(({ group }) => group));
  groups = groups.map((one) => (one.id === id ? takeOver(one, gone.filter((old) => merged.has(old.id)).flatMap(ownFront)) : one));
  return leaveFront({ ...state, units: after, groups }, world, side, gone.filter((old) => !merged.has(old.id)));
}

/** The front of armies that are no more goes to the closest ones. What the player had left open stays open. */
function leaveFront(state: CampaignState, world: World, side: string, gone: readonly ArmyGroup[]): CampaignState {
  const others = new Set(state.groups.filter((group) => group.side === side).flatMap(ownFront));
  const open = [...new Set(gone.flatMap(ownFront))].filter((id) => !others.has(id));
  return open.length === 0 ? state : { ...state, groups: shareOut(state, world, side, open) };
}

function ownGroup(state: CampaignState, side: string, id: string): ArmyGroup {
  const group = groupOf(state, id);
  if (group.side !== side) throw new IllegalActionError('That army belongs to somebody else');
  return group;
}

function disband(state: CampaignState, world: World, side: string, id: string): CampaignState {
  const gone = ownGroup(state, side, id);
  const groups = state.groups.filter((group) => group !== gone);
  const units = state.units.map((unit) => (unit.group === id ? { ...unit, group: null } : unit));
  return leaveFront({ ...state, groups, units }, world, side, [gone]);
}

function changeGroup(
  state: CampaignState, world: World, side: string, order: Extract<Order, { type: 'front' | 'plan' | 'manage' }>,
): CampaignState {
  const group = ownGroup(state, side, order.group);
  const change = (next: ArmyGroup) => ({ ...state, groups: state.groups.map((one) => (one.id === group.id ? next : one)) });
  switch (order.type) {
    case 'front': {
      const front = [...new Set(order.provinces)].filter((id) => state.holders[id] && canGuard(state, world, side, id));
      if (front.length === 0) throw new IllegalActionError('There is no front there');
      // Every province has one army to look after it. Only what an army has on loan is still another one's as well.
      const taken = front.filter((id) => id !== group.loan);
      const groups = state.groups.map((one) => (one.id === group.id ? withFront(one, front)
        : one.side === side ? withFront(one, one.front.filter((id) => !taken.includes(id) || id === one.loan)) : one));
      return freeSent(state, { ...state, groups });
    }
    case 'plan':
      return sendAhead(state, change(order.plan ? givePlan(state, world, group, order.plan)
        : { ...withoutLoan(group), plan: null, running: false }), world, group.id);
    case 'manage': {
      const { stance = group.stance, recruits = group.recruits } = order;
      const running = (order.running ?? group.running) && group.plan !== null;
      const next = { ...group, running, stance, recruits };
      // Only a plan that is started moves the front, and one that is stopped leaves it as it was.
      if (running === group.running) return change(next);
      return sendAhead(state, change(startArrow(state, world, withoutLoan(next))), world, group.id);
    }
  }
}

/** How many times the usual share for a province an army sends to where its arrow starts. */
const VANGUARD = 1.5;

/**
 * An army whose arrow starts in a province that is still another one's sends units there at once. By itself it would see how many
 * stand there already, and hardly send any. The closest go, but every province of its front keeps what it needs. If those are
 * too few, each keeps only half, or a start in the middle of a war would send nobody. `before` is the state before the order.
 */
function sendAhead(before: CampaignState, state: CampaignState, world: World, id: string): CampaignState {
  state = freeSent(before, state);
  const { side, front, loan: start } = groupOf(state, id);
  if (start === undefined) return state;
  const army = state.units.filter((unit) => unit.group === id && !isWing(world, unit));
  const there = army.filter(({ province, path }) => (path.at(-1) ?? province) === start);
  const wanted = Math.round((VANGUARD * army.length) / front.length) - there.length;
  if (wanted <= 0) return state;
  const steps = stepsTo(world, [start]);
  const places = [...new Set(army.map(({ province }) => province))].filter((id) => id !== start && !state.battles[id])
    .toSorted((a, b) => (steps.get(a) ?? Infinity) - (steps.get(b) ?? Infinity));
  const ways = new Map<CampaignUnit, readonly string[]>();
  const squads = places.flatMap((from) => {
    const way = findRoute(state, world, side, from, start);
    if (!way?.every((next) => areFriends(state, side, state.holders[next]!))) return [];
    const free = army.filter(({ province, path }) => province === from && path.length === 0);
    if (!front.includes(from)) return [{ way, free, needed: 0, least: 0 }];
    const needed = guardsFor(state, world, side, from, free.length);
    return [{ way, free, needed, least: Math.min(needed, Math.ceil(free.length / 2)) }];
  });
  const send = (way: readonly string[], spare: readonly CampaignUnit[]) => {
    for (const unit of spare.slice(0, wanted - ways.size)) ways.set(unit, way);
  };
  for (const { way, free, needed } of squads) send(way, free.slice(needed));
  for (const { way, free, needed, least } of squads) send(way, free.slice(least, needed));
  return withPaths(state, [...ways.keys()], (unit) => ways.get(unit)!, true);
}

/** How many of its units a province at the front keeps: at least one, and half of them or as many as the enemy has opposite. */
function guardsFor(state: CampaignState, world: World, side: string, id: string, units: number): number {
  const threat = threatTo(state, world, side, id);
  return threat > 0 ? Math.ceil(Math.max(units / 2, threat)) : 1;
}

function train(state: CampaignState, world: World, side: string, region: string, unitType: string): CampaignResult {
  if (!world.rules.battle.unitTypes[unitType]) throw new IllegalActionError(`Unknown unit type "${unitType}"`);
  const problem = trainingProblem(state, world, side, region, unitType);
  if (problem) throw new IllegalActionError(`${region} cannot train ${unitType}: ${problem}`);
  const industry = state.industry[side]!;
  const days = world.rules.trainDays[unitType]! / boost(state, world, side, 'training');
  const ready = state.tick + Math.max(Math.round(days * ticksPerDay(world)), 1);
  return {
    state: {
      ...state,
      industry: { ...state.industry, [side]: { ...industry, pool: take(industry.pool, needsOf(world, unitType)) } },
      training: [...state.training, { side, region, unitType, ready }],
    },
    events: [],
  };
}

/* ---------- Battles on the hex map ---------- */

/** Whether a side has units in the battle for a province, so that it can play it. */
export function canFight(state: CampaignState, world: World, side: string, province: string): boolean {
  if (!state.battles[province] || state.hexBattle || state.winner) return false;
  const attackers = attackersOf(state, world, province);
  const defenders = onGround(world, armyIn(state, province)).filter((unit) => attackers[0] && areEnemies(state, unit.side, attackers[0].side));
  return defenders.length > 0 && [...attackers, ...defenders].some((unit) => unit.side === side);
}

/** The strongest units of an army, as many as fit on the battle map, on at least a little strength. */
function pick(world: World, units: readonly CampaignUnit[], most: number): CampaignUnit[] {
  const worth = ({ type, hp, org }: CampaignUnit) => world.rules.battle.unitTypes[type]!.cost * hp * (20 + org);
  return units.toSorted((a, b) => worth(b) - worth(a)).slice(0, most);
}

function fight(state: CampaignState, world: World, side: string, province: string): CampaignResult {
  if (!canFight(state, world, side, province)) throw new IllegalActionError(`No battle to fight in ${province}`);
  const { units: most, wings: mostWings, reserve } = world.rules.battlefield;
  /** Some armies keep more behind their lines than others. */
  const room = (units: readonly CampaignUnit[]) => most + (doctrineOf(world, units[0]?.side ?? '')?.reserve?.waiting ?? reserve);
  const coming = attackersOf(state, world, province);
  const attacking = pick(world, coming, room(coming));
  const holding = onGround(world, armyIn(state, province)).filter((unit) => areEnemies(state, unit.side, attacking[0]!.side));
  const armies = [attacking, pick(world, holding, room(holding))] as const;
  const [attackers, defenders] = [armies[0].slice(0, most), armies[1].slice(0, most)];
  /** The next best, who wait behind the lines. */
  const waiting = [armies[0].slice(most), armies[1].slice(most)] as const;
  const wings = wingsNear(world, state.units, province);
  const helping = (army: readonly CampaignUnit[]) =>
    pick(world, wings.filter((wing) => areFriends(state, wing.side, army[0]!.side)), mostWings);
  // The hex map knows two sides, so allied units count for the first one's. A player who is there leads.
  const leader = (army: readonly CampaignUnit[]) => army.find((unit) => unit.side === side)?.side ?? army[0]!.side;
  const [attacker, defender] = [leader(attackers), leader(defenders)];
  const all = [[...attackers, ...helping(attackers)], [...defenders, ...helping(defenders)]] as const;
  // Units with little organization left go in weakened, as they would on the big map.
  const fit = (army: readonly CampaignUnit[], as: string) => army.map((unit) => ({ ...unit, side: as, hp: battleHp(world, unit) }));
  const sides = [fit(all[0], attacker), fit(all[1], defender)] as const;
  const behind = [...fit(waiting[0], attacker), ...fit(waiting[1], defender)];
  const scenario = buildBattlefield(world, sides[0], sides[1], province, state.seed, behind);
  const { seed } = nextRandom(state.seed);
  return {
    state: {
      ...state,
      seed,
      hexBattle: {
        province, attacker, defender,
        attackerIds: [...all[0], ...waiting[0]].map(({ id }) => id),
        defenderIds: [...all[1], ...waiting[1]].map(({ id }) => id),
        state: createBattle(scenario, world.rules.battle, state.seed),
      },
    },
    events: [],
  };
}

/** HP on the hex map: whole numbers, and never more than its strength or less than 1. */
export function battleHp(world: World, unit: Pick<CampaignUnit, 'type' | 'hp' | 'org'>): number {
  const { hp } = world.rules.battle.unitTypes[unit.type]!;
  const fit = unit.hp * (world.rules.battle.unitTypes[unit.type]!.air ? 1 : 0.6 + (0.4 * unit.org) / 100);
  return Math.min(Math.max(Math.round(fit), 1), hp);
}

function playBattle(
  state: CampaignState,
  world: World,
  action: Extract<Order, { type: 'battle' }>['action'],
): CampaignResult {
  if (!state.hexBattle) throw new IllegalActionError('There is no battle');
  const result = applyAction(state.hexBattle.state, world.rules.battle, action);
  return {
    state: { ...state, hexBattle: { ...state.hexBattle, state: result.state } },
    events: [{ type: 'hexBattle', events: result.events }],
  };
}

/** Carries the result of a finished hex battle over: losses, and the beaten side stops or falls back. */
function settle(state: CampaignState, world: World): CampaignResult {
  const { hexBattle } = state;
  if (!hexBattle?.state.victory) throw new IllegalActionError('There is no finished battle');
  const { province, attacker, defender, attackerIds, defenderIds, state: hex } = hexBattle;
  const won = hex.victory!.side === attacker;
  const left = new Map([...hex.units, ...hex.wings, ...hex.reserve].map((unit) => [unit.id, unit.hp]));
  const calls = new Map(hex.wings.map((wing) => [wing.id, wing.calls]));
  const fought = new Map<string, boolean>([...attackerIds.map((id) => [id, true] as const), ...defenderIds.map((id) => [id, false] as const)]);
  const losses = { true: 0, false: 0 };
  let { prisoners } = state;
  /** Friends of the defender who are on their way there did not take part in anything yet. */
  const attacks = (unit: CampaignUnit) => unit.path[0] === province && areEnemies(state, unit.side, state.holders[province]!);
  const units = state.units.flatMap((unit): CampaignUnit[] => {
    const attacked = fought.get(unit.id);
    // Those who did not fit on the hex map go the way of the rest.
    const waiting = attacked === undefined && !isWing(world, unit) && (attacks(unit) || unit.province === province);
    if (attacked === undefined && !waiting) return [unit];
    const before = battleHp(world, unit);
    const share = waiting ? 1 : (left.get(unit.id) ?? 0) / before;
    const hp = unit.hp * share;
    if (attacked !== undefined) {
      losses[`${attacked}`] += unit.hp - hp;
      // Strength on the hex map is rounded, and so are those who were taken there.
      const taken = Math.min(((hex.captured[unit.id] ?? 0) * unit.hp) / before, unit.hp - hp);
      if (!isWing(world, unit)) prisoners = withMore(prisoners, attacked ? defender : attacker, unit.side, taken);
    }
    if (hp <= 0) return [];
    const winner = (attacked ?? attacks(unit)) === won;
    if (isWing(world, unit)) {
      const flown = callsOf(world, unit) - (calls.get(unit.id) ?? 0);
      return [{ ...unit, hp, org: Math.max(unit.org - Math.max(flown, 0) * world.rules.battlefield.callOrg, 0) }];
    }
    return [{
      ...unit,
      hp,
      org: winner ? Math.max(unit.org * share, 25) : 5,
      ...(!winner && unit.path[0] === province && { path: [], covered: 0 }),
    }];
  });
  const { [province]: _, ...battles } = state.battles;
  let next: CampaignState = { ...state, units, battles, prisoners, hexBattle: null };
  const events: CampaignEvent[] = [{
    type: 'battleEnded', province, attacker, defender, won, attackerLoss: losses.true, defenderLoss: losses.false,
  }];
  if (won) {
    const beaten = onGround(world, armyIn(next, province)).filter((unit) => areEnemies(state, unit.side, attacker));
    const retreat = fallBackFrom(next, world, province, attacker, beaten.map(({ id }) => id));
    next = retreat.state;
    events.push(...retreat.events);
  }
  return { state: next, events };
}
