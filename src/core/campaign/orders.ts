import { applyAction, IllegalActionError } from '../actions';
import { createBattle } from '../battle';
import { nextRandom } from '../random';
import { fallBackFrom } from './advance';
import { buildBattlefield } from './battlefield';
import { attackersOf, wingsNear } from './combat';
import { findRoute } from './route';
import type { CampaignEvent, CampaignResult, CampaignState, CampaignUnit, Order, World } from './types';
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
      return move(state, world, side, order.unitIds, order.to);
    case 'halt':
      return { state: withPaths(state, unitsOf(state, side, order.unitIds), () => []), events: [] };
    case 'train':
      return train(state, world, side, order.region, order.unitType);
    case 'fight':
      return fight(state, world, side, order.region);
    case 'battle':
      return playBattle(state, world, order.action);
    case 'settle':
      return settle(state, world);
  }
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
): CampaignState {
  const paths = new Map(units.map((unit) => [unit.id, pathOf(unit)]));
  return {
    ...state,
    units: state.units.map((unit) => {
      const path = paths.get(unit.id);
      if (!path) return unit;
      // Who goes on in the same direction keeps what they have covered.
      return { ...unit, path, covered: path[0] === unit.path[0] ? unit.covered : 0 };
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
  const guarded = (id: string) =>
    state.units.some((unit) => unit.region === id && !isWing(world, unit) && areEnemies(state, unit.side, first.side));
  return findRoute(state, world, first.side, first.region, to, {
    wings: units.some((unit) => isWing(world, unit)), guarded,
  });
}

function move(state: CampaignState, world: World, side: string, ids: readonly string[], to: string): CampaignResult {
  const units = unitsOf(state, side, ids);
  if (!state.owners[to]) throw new IllegalActionError(`Unknown region "${to}"`);
  // Units from different places each take their own way, and wings stop where the ground units go on.
  const routes = new Map<string, readonly string[]>();
  for (const unit of units) {
    const key = `${unit.region} ${isWing(world, unit)}`;
    if (routes.has(key)) continue;
    const route = routeFor(state, world, [unit], to);
    if (!route && !isWing(world, unit)) throw new IllegalActionError(`They cannot get to ${to}`);
    routes.set(key, route ?? []);
  }
  return {
    state: withPaths(state, units, (unit) => routes.get(`${unit.region} ${isWing(world, unit)}`)!),
    events: [],
  };
}

function train(state: CampaignState, world: World, side: string, region: string, unitType: string): CampaignResult {
  const def = world.rules.battle.unitTypes[unitType];
  if (!def) throw new IllegalActionError(`Unknown unit type "${unitType}"`);
  const problem = trainingProblem(state, world, side, region, unitType);
  if (problem) throw new IllegalActionError(`${region} cannot train ${unitType}: ${problem}`);
  const ready = state.tick + world.rules.trainDays[unitType]! * ticksPerDay(world);
  return {
    state: {
      ...state,
      points: { ...state.points, [side]: state.points[side]! - def.cost },
      training: [...state.training, { side, region, unitType, ready }],
    },
    events: [],
  };
}

/* ---------- Battles on the hex map ---------- */

/** Whether a side has units in the battle for a region, so that it can play it. */
export function canFight(state: CampaignState, world: World, side: string, region: string): boolean {
  if (!state.battles[region] || state.hexBattle || state.winner) return false;
  const attackers = attackersOf(state, world, region);
  if (attackers.length === 0 || onGround(world, armyIn(state, region)).length === 0) return false;
  return [...attackers, ...onGround(world, armyIn(state, region))].some((unit) => unit.side === side);
}

/** The strongest units of an army, as many as fit on the battle map, on at least a little strength. */
function pick(world: World, units: readonly CampaignUnit[], most: number): CampaignUnit[] {
  const worth = ({ type, hp, org }: CampaignUnit) => world.rules.battle.unitTypes[type]!.cost * hp * (20 + org);
  return units.toSorted((a, b) => worth(b) - worth(a)).slice(0, most);
}

function fight(state: CampaignState, world: World, side: string, region: string): CampaignResult {
  if (!canFight(state, world, side, region)) throw new IllegalActionError(`No battle to fight in ${region}`);
  const { units: most, wings: mostWings } = world.rules.battlefield;
  const attackers = pick(world, attackersOf(state, world, region), most);
  const defenders = pick(
    world, onGround(world, armyIn(state, region)).filter((unit) => areEnemies(state, unit.side, attackers[0]!.side)), most,
  );
  const wings = wingsNear(world, state.units, region);
  const helping = (army: readonly CampaignUnit[]) =>
    pick(world, wings.filter((wing) => areFriends(state, wing.side, army[0]!.side)), mostWings);
  // The hex map knows two sides, so allied units count for the first one's. A player who is there leads.
  const leader = (army: readonly CampaignUnit[]) => army.find((unit) => unit.side === side)?.side ?? army[0]!.side;
  const [attacker, defender] = [leader(attackers), leader(defenders)];
  const all = [[...attackers, ...helping(attackers)], [...defenders, ...helping(defenders)]] as const;
  // Units with little organization left go in weakened, as they would on the big map.
  const fit = (army: readonly CampaignUnit[], as: string) => army.map((unit) => ({ ...unit, side: as, hp: battleHp(world, unit) }));
  const sides = [fit(all[0], attacker), fit(all[1], defender)] as const;
  const scenario = buildBattlefield(world, sides[0], sides[1], region, state.seed);
  const { seed } = nextRandom(state.seed);
  return {
    state: {
      ...state,
      seed,
      hexBattle: {
        region, attacker, defender,
        attackerIds: all[0].map(({ id }) => id),
        defenderIds: all[1].map(({ id }) => id),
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
  const { region, attacker, defender, attackerIds, defenderIds, state: hex } = hexBattle;
  const won = hex.victory!.side === attacker;
  const left = new Map([...hex.units, ...hex.wings].map((unit) => [unit.id, unit.hp]));
  const fought = new Map<string, boolean>([...attackerIds.map((id) => [id, true] as const), ...defenderIds.map((id) => [id, false] as const)]);
  const losses = { true: 0, false: 0 };
  const units = state.units.flatMap((unit): CampaignUnit[] => {
    const attacked = fought.get(unit.id);
    // Those who did not fit on the hex map go the way of the rest.
    const waiting = attacked === undefined && !isWing(world, unit) && (unit.path[0] === region || unit.region === region);
    if (attacked === undefined && !waiting) return [unit];
    const before = battleHp(world, unit);
    const share = waiting ? 1 : (left.get(unit.id) ?? 0) / before;
    const hp = unit.hp * share;
    if (attacked !== undefined) losses[`${attacked}`] += unit.hp - hp;
    if (hp <= 0) return [];
    const winner = (attacked ?? unit.path[0] === region) === won;
    if (isWing(world, unit)) return [{ ...unit, hp }];
    return [{
      ...unit,
      hp,
      org: winner ? Math.max(unit.org * share, 25) : 5,
      ...(!winner && unit.path[0] === region && { path: [], covered: 0 }),
    }];
  });
  const { [region]: _, ...battles } = state.battles;
  let next: CampaignState = { ...state, units, battles, hexBattle: null };
  const events: CampaignEvent[] = [{
    type: 'battleEnded', region, attacker, defender, won, attackerLoss: losses.true, defenderLoss: losses.false,
  }];
  if (won) {
    const beaten = onGround(world, armyIn(next, region)).filter((unit) => areEnemies(state, unit.side, attacker));
    const retreat = fallBackFrom(next, world, region, beaten.map(({ id }) => id));
    next = retreat.state;
    events.push(...retreat.events);
  }
  return { state: next, events };
}
