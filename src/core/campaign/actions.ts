import { applyAction, IllegalActionError } from '../actions';
import { createBattle } from '../battle';
import { nextRandom } from '../random';
import type { BattleAction } from '../types';
import { buildBattlefield } from './battlefield';
import { clash, type ClashOutcome } from './clash';
import { attackTargets, marchReach } from './march';
import type {
  CampaignAction, CampaignEvent, CampaignResult, CampaignState, CampaignUnit, ClashLosses,
  TrainingOrder, World,
} from './types';
import {
  aidFor, armyIn, fitsIn, hasWon, income, isWing, marchPoints, newUnit, regionDef, roomIn, suppliedRegions,
  trainingProblem,
} from './world';

/** The only way a campaign changes: takes a state and an action, returns the next state. */
export function applyCampaignAction(
  state: CampaignState,
  world: World,
  action: CampaignAction,
): CampaignResult {
  if (state.winner) throw new IllegalActionError('The campaign is over');
  if (state.battle && action.type !== 'battle' && action.type !== 'settle') {
    throw new IllegalActionError('A battle is being fought');
  }
  switch (action.type) {
    case 'march':
      return march(state, world, army(state, action.unitIds), action.to);
    case 'attack':
      return attack(state, world, army(state, action.unitIds), action.region);
    case 'fight':
      return fight(state, world, army(state, action.unitIds), action.region);
    case 'battle':
      return playBattle(state, world, action.action);
    case 'settle':
      return settle(state, world);
    case 'train':
      return train(state, world, action.region, action.unitType);
    case 'endTurn':
      return endTurn(state, world);
  }
}

/** Looks the units up, and makes sure they can act together. */
function army(state: CampaignState, ids: readonly string[]): CampaignUnit[] {
  const units = state.units.filter((unit) => ids.includes(unit.id));
  if (units.length === 0 || units.length !== ids.length) throw new IllegalActionError('No such units');
  if (units.some((unit) => unit.side !== state.activeSide)) {
    throw new IllegalActionError('It is not their turn');
  }
  if (units.some((unit) => unit.region !== units[0]!.region)) {
    throw new IllegalActionError('They are not in the same region');
  }
  return units;
}

/** Swaps in the changed units, and drops the ones without HP. */
function withUnits(state: CampaignState, changed: readonly CampaignUnit[]): CampaignState {
  const byId = new Map(changed.map((unit) => [unit.id, unit]));
  const units = state.units.map((unit) => byId.get(unit.id) ?? unit).filter((unit) => unit.hp > 0);
  return { ...state, units };
}

function march(
  state: CampaignState,
  world: World,
  units: readonly CampaignUnit[],
  to: string,
): CampaignResult {
  const target = marchReach(state, world, units).get(to);
  if (!target?.canStop || target.cost === 0) throw new IllegalActionError(`They cannot march to ${to}`);
  const moved = units.map((unit) => ({
    ...unit,
    region: to,
    movesLeft: unit.movesLeft - target.cost,
  }));
  return capture(withUnits(state, moved), world, target.path, [
    {
      type: 'marched',
      side: state.activeSide,
      unitIds: units.map((unit) => unit.id),
      path: target.path,
    },
  ]);
}

/** Takes over the regions that are not the active side's yet. Wings that were based there get away or are lost. */
function capture(
  state: CampaignState,
  world: World,
  regions: readonly string[],
  before: readonly CampaignEvent[],
): CampaignResult {
  const side = state.activeSide;
  const taken = regions.filter((id) => state.owners[id] !== side);
  if (taken.length === 0) return { state, events: before };
  const owners = { ...state.owners, ...Object.fromEntries(taken.map((id) => [id, side])) };
  const training = state.training.filter((order) => !taken.includes(order.region));
  const winner = hasWon(owners, world, side) ? side : null;
  let next: CampaignState = { ...state, owners, training, winner };
  for (const region of taken) {
    const wings = armyIn(next, region).filter((unit) => unit.side !== side);
    next = retreatFrom(next, world, region, wings).state;
  }
  return {
    state: next,
    events: [
      ...before,
      ...taken.map((region) => ({ type: 'captured', side, region }) as const),
      ...(winner ? [{ type: 'won', side: winner } as const] : []),
    ],
  };
}

/** The army these units would run into. Throws when they cannot attack it. */
function defendersOf(
  state: CampaignState,
  world: World,
  units: readonly CampaignUnit[],
  region: string,
): CampaignUnit[] {
  if (!attackTargets(state, world, units).includes(region)) {
    throw new IllegalActionError(`They cannot attack ${region}`);
  }
  return armyIn(state, region);
}

function attack(
  state: CampaignState,
  world: World,
  units: readonly CampaignUnit[],
  region: string,
): CampaignResult {
  const defenders = defendersOf(state, world, units, region);
  const { terrain } = regionDef(world, region);
  const result = clash(world.rules, units, defenders, terrain, state.seed);
  return conclude({ ...state, seed: result.seed }, world, region, units, defenders, result);
}

/** Sets up the same attack as a battle. The units stay where they are until it is settled. */
function fight(
  state: CampaignState,
  world: World,
  units: readonly CampaignUnit[],
  region: string,
): CampaignResult {
  const defenders = defendersOf(state, world, units, region);
  const scenario = buildBattlefield(world, units, defenders, region, state.seed);
  const battle = createBattle(scenario, world.rules.battle, state.seed);
  const attackerIds = units.map((unit) => unit.id);
  const { seed } = nextRandom(state.seed);
  return { state: { ...state, seed, battle: { region, attackerIds, state: battle } }, events: [] };
}

function playBattle(state: CampaignState, world: World, action: BattleAction): CampaignResult {
  if (!state.battle) throw new IllegalActionError('There is no battle');
  const result = applyAction(state.battle.state, world.rules.battle, action);
  return {
    state: { ...state, battle: { ...state.battle, state: result.state } },
    events: [{ type: 'battle', events: result.events }],
  };
}

/** Carries the result of a finished battle over to the campaign, just like that of a clash. */
function settle(state: CampaignState, world: World): CampaignResult {
  const { battle } = state;
  if (!battle?.state.victory) throw new IllegalActionError('There is no finished battle');
  const units = state.units.filter((unit) => battle.attackerIds.includes(unit.id));
  const defenders = armyIn(state, battle.region);
  const left = new Map([...battle.state.units, ...battle.state.wings].map((unit) => [unit.id, unit.hp]));
  const survivors = (army: readonly CampaignUnit[]) =>
    army.filter((unit) => left.has(unit.id)).map((unit) => ({ ...unit, hp: left.get(unit.id)! }));
  return conclude({ ...state, battle: null }, world, battle.region, units, defenders, {
    won: battle.state.victory.side === state.activeSide,
    attackers: survivors(units),
    defenders: survivors(defenders),
  });
}

/** What an attack leads to, however it was fought: losses, retreat, and who holds the region. */
function conclude(
  state: CampaignState,
  world: World,
  region: string,
  units: readonly CampaignUnit[],
  defenders: readonly CampaignUnit[],
  result: Pick<ClashOutcome<CampaignUnit>, 'won' | 'attackers' | 'defenders'>,
): CampaignResult {
  const from = units[0]!.region;
  const defendingSide = defenders[0]!.side;

  const attackersLeft = result.attackers.map((unit) => ({
    ...unit,
    region: result.won ? region : from,
    movesLeft: unit.movesLeft - world.rules.enterEnemy,
  }));
  const gone = (before: readonly CampaignUnit[], after: readonly CampaignUnit[]) =>
    before.filter((unit) => !after.some(({ id }) => id === unit.id)).map((u) => ({ ...u, hp: 0 }));
  const fallen = [...gone(units, result.attackers), ...gone(defenders, result.defenders)];
  const fought = withUnits(state, [
    ...attackersLeft, ...result.defenders, ...fallen,
  ]);

  const retreat = result.won
    ? retreatFrom(fought, world, region, result.defenders)
    : { state: fought, to: [], trapped: 0 };
  const event: CampaignEvent = {
    type: 'clashed',
    from,
    region,
    attacker: losses(state.activeSide, units, result.attackers),
    defender: losses(defendingSide, defenders, result.defenders),
    won: result.won,
    retreatedTo: retreat.to,
    trapped: retreat.trapped,
  };
  return capture(retreat.state, world, result.won ? [region] : [], [event]);
}

function losses(
  side: string,
  before: readonly CampaignUnit[],
  after: readonly CampaignUnit[],
): ClashLosses {
  const hp = (units: readonly CampaignUnit[]) => units.reduce((sum, unit) => sum + unit.hp, 0);
  return {
    side,
    units: before.length,
    hp: hp(before) - hp(after),
    destroyed: before.length - after.length,
  };
}

/**
 * Beaten units fall back to neighboring regions of their own: supplied ones first, then those with
 * the biggest armies. Only wings get away over the water. Whoever finds no room is lost, so an encircled
 * army is destroyed.
 */
function retreatFrom(
  state: CampaignState,
  world: World,
  region: string,
  units: readonly CampaignUnit[],
): { state: CampaignState; to: string[]; trapped: number } {
  const side = units[0]?.side;
  if (!side) return { state, to: [], trapped: 0 };
  const supplied = suppliedRegions({ ...state.owners, [region]: state.activeSide }, world, side);
  const { neighbors, sea } = regionDef(world, region);
  const places = neighbors
    .filter((id) => state.owners[id] === side)
    .toSorted((a, b) =>
      Number(supplied.has(b)) - Number(supplied.has(a)) || armyIn(state, b).length - armyIn(state, a).length);

  const to = new Set<string>();
  let trapped = 0;
  let now = state;
  // The strongest get away first.
  for (const unit of units.toSorted((a, b) => b.hp - a.hp)) {
    const place = places.find(
      (id) => roomIn(now, world, id, unit.type) > 0 && (isWing(world, unit) || !sea?.includes(id)),
    );
    if (place) to.add(place);
    else trapped++;
    now = withUnits(now, [place ? { ...unit, region: place } : { ...unit, hp: 0 }]);
  }
  return { state: now, to: [...to], trapped };
}

function train(
  state: CampaignState,
  world: World,
  region: string,
  unitType: string,
): CampaignResult {
  const side = state.activeSide;
  const def = world.rules.battle.unitTypes[unitType];
  if (!def) throw new IllegalActionError(`Unknown unit type "${unitType}"`);
  const problem = trainingProblem(state, world, side, region, unitType);
  if (problem) throw new IllegalActionError(`${region} cannot train ${unitType}: ${problem}`);
  return {
    state: {
      ...state,
      points: { ...state.points, [side]: state.points[side]! - def.cost },
      training: [...state.training, { side, region, unitType }],
    },
    events: [{ type: 'ordered', region, unitType }],
  };
}

/** Hands over to the next side: supply, rest, new units and production points come first. */
function endTurn(state: CampaignState, world: World): CampaignResult {
  const { sides } = state;
  const next = (sides.indexOf(state.activeSide) + 1) % sides.length;
  const side = sides[next]!;
  const { rules } = world;
  const events: CampaignEvent[] = [];
  const turn = state.turn + (next === 0 ? 1 : 0);
  const { deadline } = world.scenario;
  if (deadline && turn > deadline.turn) {
    return { state: { ...state, winner: deadline.winner }, events: [{ type: 'won', side: deadline.winner }] };
  }

  const supplied = suppliedRegions(state.owners, world, side);
  const hungry = new Map<string, { hp: number; destroyed: number }>();
  const units = state.units.flatMap((unit) => {
    if (unit.side !== side) return [unit];
    const movesLeft = marchPoints(world, unit, turn);
    if (supplied.has(unit.region)) {
      const rested = unit.movesLeft >= marchPoints(world, unit, turn - 1) ? rules.restHp : 0;
      const hp = Math.min(rules.battle.unitTypes[unit.type]!.hp, unit.hp + rested);
      return [{ ...unit, hp, movesLeft }];
    }
    const lost = Math.min(rules.hungerHp, unit.hp);
    const sum = hungry.get(unit.region) ?? { hp: 0, destroyed: 0 };
    const dead = lost === unit.hp;
    hungry.set(unit.region, { hp: sum.hp + lost, destroyed: sum.destroyed + Number(dead) });
    return dead ? [] : [{ ...unit, hp: unit.hp - lost, movesLeft }];
  });
  for (const [region, loss] of hungry) events.push({ type: 'starved', side, region, ...loss });

  const raised = { ...state.raised };
  const training: TrainingOrder[] = [];
  for (const order of state.training) {
    const standing = units.filter((unit) => unit.region === order.region);
    // Another side's order, or an army has filled the city meanwhile: it waits.
    if (order.side !== side || !fitsIn(world, [...standing, { type: order.unitType }])) {
      training.push(order);
      continue;
    }
    const { nation = side } = regionDef(world, order.region);
    units.push(newUnit(world, raised, side, nation, order.unitType, order.region));
    events.push({ type: 'arrived', side, region: order.region, unitType: order.unitType });
  }

  const earned = income(state, world, side, turn);
  const aid = aidFor(world, side, turn);
  if (aid > aidFor(world, side, turn - 1)) events.push({ type: 'aid', side, points: aid });
  events.push({ type: 'turnStarted', side, income: earned });
  return {
    state: {
      ...state,
      turn,
      activeSide: side,
      units,
      raised,
      training,
      points: { ...state.points, [side]: state.points[side]! + earned },
    },
    events,
  };
}
