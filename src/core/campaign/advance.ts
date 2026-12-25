import { nextRandom } from '../random';
import { hitOn, isSurprised, lineUp } from './combat';
import { boost, focusADay } from './focus';
import { groupForNew, shiftFronts } from './groups';
import { factoriesOf, needsOf, trimLines, workADay } from './industry';
import { backHome, capitulate, mustGiveUp } from './politics';
import { canEnter, daysTo } from './route';
import {
  FULL_ORG, type CampaignEvent, type CampaignResult, type CampaignState, type CampaignUnit, type RegionBattle,
  type World,
} from './types';
import {
  areEnemies, areFriends, dayOf, hasWon, isThere, isWing, neighborsOf, newUnit, regionDef, suppliedRegions,
  ticksPerDay,
} from './world';

type Changeable<T> = { -readonly [K in keyof T]: T[K] };
type MovingUnit = Changeable<CampaignUnit>;

/** The state while one tick is worked out. Everything in it is a copy, so it can be changed in place. */
interface Draft extends Omit<Changeable<CampaignState>, 'units'> {
  units: MovingUnit[];
}

/** One tick: everything that happens in the next few hours. The same state always leads to the same next one. */
export function advance(state: CampaignState, world: World): CampaignResult {
  if (state.winner || state.hexBattle) return { state, events: [] };
  const draft: Draft = { ...state, tick: state.tick + 1, units: state.units.map((unit) => ({ ...unit })) };
  const events: CampaignEvent[] = [];
  const newDay = draft.tick % ticksPerDay(world) === 0;
  const byRegion = groupByRegion(draft.units);
  const busy = fightBattles(draft, world, byRegion, events);
  march(draft, world, byRegion, events);
  recover(draft, world, busy);
  if (newDay) startDay(draft, world, events);
  draft.units = draft.units.filter((unit) => unit.hp > 0);
  if (!draft.winner) checkEnd(draft, world, events);
  if (!newDay || draft.winner) return { state: draft, events };
  let next = focusADay(draft, world, events);
  if (world.scenario.surrender) {
    next = backHome(next, world);
    for (const side of world.scenario.sides) {
      if (isThere(next, world, side) && mustGiveUp(next, world, side)) next = refit(capitulate(next, world, side, events), world);
    }
  }
  return { state: next, events };
}

/** After land has changed hands without a fight: nobody keeps factories on their lines that are gone. */
function refit(state: CampaignState, world: World): CampaignState {
  const industry = Object.fromEntries(world.scenario.sides.map((side) => [side, trimLines(state, world, side)]));
  return { ...state, industry };
}

type Armies = Map<string, MovingUnit[]>;

function groupByRegion(units: readonly MovingUnit[]): Armies {
  const armies: Armies = new Map();
  for (const unit of units) {
    const army = armies.get(unit.region);
    if (army) army.push(unit);
    else armies.set(unit.region, [unit]);
  }
  return armies;
}

function moveTo(armies: Armies, unit: MovingUnit, region: string): void {
  const old = armies.get(unit.region)!;
  old.splice(old.indexOf(unit), 1);
  unit.region = region;
  const army = armies.get(region);
  if (army) army.push(unit);
  else armies.set(region, [unit]);
}

/** The units on the ground that hold a region against a side. */
function defendersOf(draft: Draft, world: World, armies: Armies, region: string, against: string): MovingUnit[] {
  return (armies.get(region) ?? []).filter(
    (unit) => unit.hp > 0 && !isWing(world, unit) && areEnemies(draft, unit.side, against),
  );
}

/* ---------- Battles ---------- */

/** One tick of every battle. Returns the units that were in one. */
function fightBattles(draft: Draft, world: World, armies: Armies, events: CampaignEvent[]): Set<MovingUnit> {
  const { rules } = world;
  const busy = new Set<MovingUnit>();
  const coming = new Map<string, MovingUnit[]>();
  for (const unit of draft.units) {
    const next = unit.path[0];
    if (next === undefined || isWing(world, unit) || !areEnemies(draft, unit.side, draft.owners[next]!)) continue;
    if (isSurprised(draft, world, unit.side)) continue;
    if (!canEnter(draft, world, unit.side, unit.region, next)) continue;
    const group = coming.get(next);
    if (group) group.push(unit);
    else coming.set(next, [unit]);
  }

  const battles: Record<string, RegionBattle> = {};
  const wingsUsed = new Set<MovingUnit>();
  for (const [region, attackers] of [...coming].toSorted(([a], [b]) => (a < b ? -1 : 1))) {
    const defenders = defendersOf(draft, world, armies, region, attackers[0]!.side);
    if (defenders.length === 0) continue;
    const before = draft.battles[region];
    const [attacker, defender] = [attackers[0]!.side, defenders[0]!.side];
    if (!before) events.push({ type: 'battleStarted', region, attacker, defender });
    const loss = fight(draft, world, armies, region, attackers, defenders, wingsUsed);
    for (const unit of [...attackers, ...defenders]) {
      busy.add(unit);
      if (unit.region === region) unit.dug = Math.max(unit.dug - 0.25, 0);
      else unit.dug = 0;
    }
    battles[region] = {
      since: before?.since ?? draft.tick,
      attacker: before?.attacker ?? attacker,
      defender: before?.defender ?? defender,
      attackerLoss: (before?.attackerLoss ?? 0) + loss[0],
      defenderLoss: (before?.defenderLoss ?? 0) + loss[1],
    };
    for (const unit of attackers) {
      if (unit.org < rules.combat.breakOff) unit.path = [];
    }
    fallBack(draft, world, armies, region, defenders.filter((unit) => unit.org <= 0 && unit.hp > 0), events);
  }

  // A battle is over when nobody attacks any more, or nobody defends.
  for (const region in { ...draft.battles, ...battles }) {
    const battle = battles[region] ?? draft.battles[region]!;
    const still = (coming.get(region) ?? []).filter((unit) => unit.path[0] === region && unit.hp > 0);
    const standing = still.length > 0 && defendersOf(draft, world, armies, region, still[0]!.side).length > 0;
    if (battles[region] && standing) continue;
    delete battles[region];
    const { attacker, defender, attackerLoss, defenderLoss } = battle;
    events.push({ type: 'battleEnded', region, attacker, defender, won: still.length > 0, attackerLoss, defenderLoss });
  }
  if (Object.keys(battles).length > 0 || Object.keys(draft.battles).length > 0) draft.battles = battles;
  return busy;
}

/** Both sides shoot at the same time. Returns the strength each side lost. */
function fight(
  draft: Draft,
  world: World,
  armies: Armies,
  region: string,
  attackers: readonly MovingUnit[],
  defenders: readonly MovingUnit[],
  wingsUsed: Set<MovingUnit>,
): [number, number] {
  const { battle, combat } = world.rules;
  const { luck } = battle.combat;
  const random = (): number => {
    const roll = nextRandom(draft.seed);
    draft.seed = roll.seed;
    return roll.value;
  };
  const directions = new Set(attackers.map((unit) => unit.region)).size;
  const lines = [lineUp(world, attackers, directions), lineUp(world, defenders, directions)] as const;
  const wings: [MovingUnit[], MovingUnit[]] = [[], []];
  for (const id of [region, ...neighborsOf(world, region)]) {
    for (const unit of armies.get(id) ?? []) {
      if (!isWing(world, unit) || wingsUsed.has(unit) || unit.hp <= 0) continue;
      const side = areFriends(draft, unit.side, attackers[0]!.side) ? 0 : areFriends(draft, unit.side, defenders[0]!.side) ? 1 : -1;
      if (side < 0) continue;
      wings[side as 0 | 1].push(unit);
      wingsUsed.add(unit);
    }
  }

  const hits: { target: MovingUnit; org: number }[] = [];
  const losses: [number, number] = [0, 0];
  const ground = battle.terrain[regionDef(world, region).terrain]!;
  for (const side of [0, 1] as const) {
    const targets = lines[1 - side]!.front as readonly MovingUnit[];
    if (targets.length === 0) continue;
    for (const shooter of [...lines[side].front, ...lines[side].guns, ...wings[side]] as MovingUnit[]) {
      const target = targets[Math.floor(random() * targets.length)]!;
      const swing = 1 + (random() * 2 - 1) * luck * 2;
      hits.push({ target, org: hitOn(draft, world, shooter, target, { region, attacking: side === 0 }) * swing });
    }
    const flak = ((side === 0 ? (ground.antiAir ?? 0) : 0) + battle.combat.groundFire) * combat.flak;
    for (const wing of wings[side]) {
      const lost = Math.min(flak, wing.hp);
      wing.hp -= lost;
      losses[side] += lost;
    }
  }
  for (const { target, org } of hits) {
    const lost = Math.min(org * combat.bite, target.hp);
    target.org = Math.max(target.org - org, 0);
    target.hp -= lost;
    losses[attackers.includes(target) ? 0 : 1] += lost;
  }
  return losses;
}

/**
 * Beaten units fall back to a neighboring region of their own: a quiet and supplied one first, then the one
 * with the biggest army. Only wings get away over the water. Whoever has no way out is lost, and so is
 * who is cut off from supply: a beaten pocket gives itself up.
 */
function fallBack(
  draft: Draft,
  world: World,
  armies: Armies,
  region: string,
  units: readonly MovingUnit[],
  events: CampaignEvent[],
): void {
  if (units.length === 0) return;
  const { sea } = regionDef(world, region);
  const trapped = new Map<string, number>();
  for (const unit of units) {
    const wing = isWing(world, unit);
    const supplied = suppliedRegions(draft, world, unit.side);
    const surrounded = !wing && !supplied.has(region) &&
      !neighborsOf(world, region).some((id) => supplied.has(id));
    const [place] = neighborsOf(world, region)
      .filter((id) => areFriends(draft, draft.owners[id]!, unit.side) && (wing || !sea?.includes(id)))
      .toSorted((a, b) =>
        Number(supplied.has(b)) - Number(supplied.has(a)) ||
        Number(draft.battles[a] !== undefined) - Number(draft.battles[b] !== undefined) ||
        (armies.get(b)?.length ?? 0) - (armies.get(a)?.length ?? 0));
    if (place === undefined || surrounded) {
      unit.hp = 0;
      trapped.set(unit.side, (trapped.get(unit.side) ?? 0) + 1);
      continue;
    }
    unit.path = [];
    unit.covered = 0;
    unit.dug = 0;
    if (!wing) unit.org = Math.max(unit.org, 5);
    moveTo(armies, unit, place);
  }
  for (const [side, count] of trapped) events.push({ type: 'trapped', side, region, units: count });
}

/** For battles that ended on the hex map: the same consequences as above. */
export function fallBackFrom(
  state: CampaignState,
  world: World,
  region: string,
  ids: readonly string[],
): CampaignResult {
  const draft: Draft = { ...state, units: state.units.map((unit) => ({ ...unit })) };
  const events: CampaignEvent[] = [];
  const beaten = draft.units.filter((unit) => ids.includes(unit.id) && unit.hp > 0);
  fallBack(draft, world, groupByRegion(draft.units), region, beaten, events);
  draft.units = draft.units.filter((unit) => unit.hp > 0);
  return { state: draft, events };
}

/* ---------- Marching ---------- */

function march(draft: Draft, world: World, armies: Armies, events: CampaignEvent[]): void {
  const perTick = 1 / ticksPerDay(world);
  for (const unit of draft.units) {
    const next = unit.path[0];
    if (next === undefined || unit.hp <= 0) continue;
    const { side, region } = unit;
    const wing = isWing(world, unit);
    const friendly = areFriends(draft, side, draft.owners[next]!);
    if (!canEnter(draft, world, side, region, next) || (wing && !friendly)) {
      unit.path = [];
      unit.covered = 0;
      continue;
    }
    if (!friendly) {
      // It has to win the battle first.
      if (isSurprised(draft, world, side) || defendersOf(draft, world, armies, next, side).length > 0) continue;
    }
    const km = regionDef(world, region).neighbors[next]!;
    unit.dug = 0;
    unit.covered += (perTick * km) / daysTo(draft, world, side, unit.type, region, next);
    if (unit.covered < km) continue;
    unit.covered = 0;
    unit.path = unit.path.slice(1);
    moveTo(armies, unit, next);
    if (!friendly) capture(draft, world, armies, unit, region, next, events);
  }
}

/** Takes over a region. Wings that were based there get away or are lost, and training there stops. */
function capture(
  draft: Draft,
  world: World,
  armies: Armies,
  unit: MovingUnit,
  from: string,
  region: string,
  events: CampaignEvent[],
): void {
  const home = draft.homes[region]!;
  // A country that is on our side gets its land back.
  const side = areFriends(draft, home, unit.side) ? home : unit.side;
  const loser = draft.owners[region]!;
  draft.owners = { ...draft.owners, [region]: side };
  draft.training = draft.training.filter((order) => order.region !== region);
  draft.industry = { ...draft.industry, [loser]: trimLines(draft as CampaignState, world, loser) };
  events.push({ type: 'captured', side, from, region });
  const left = (armies.get(region) ?? []).filter(({ side: other }) => !areFriends(draft, other, unit.side));
  fallBack(draft, world, armies, region, left, events);
  shiftFronts(draft, world, region, events);
  if (world.scenario.victory) return;
  // Of several friends with the same goal, the one that has just marched in is named.
  const { goals } = world.scenario;
  for (const winner of [...(goals[side] ? [side] : []), ...Object.keys(goals)]) {
    if (draft.winner || !areFriends(draft, winner, side) || !hasWon(draft, world, winner)) continue;
    draft.winner = winner;
    events.push({ type: 'won', side: winner });
  }
}

/* ---------- Rest, supply, production ---------- */

function recover(draft: Draft, world: World, busy: ReadonlySet<MovingUnit>): void {
  const { rules } = world;
  const part = 1 / ticksPerDay(world);
  // Copies of the pools that repairs take from
  const pools = new Map<string, Record<string, number>>();
  for (const unit of draft.units) {
    if (busy.has(unit)) continue;
    const full = rules.battle.unitTypes[unit.type]!.hp;
    if (!suppliedRegions(draft, world, unit.side).has(unit.region)) {
      unit.org = Math.max(unit.org - rules.hungerOrg * part, 0);
      unit.hp -= rules.hungerHp * part;
      continue;
    }
    const still = unit.path.length === 0;
    const rest = part * (areFriends(draft, draft.homes[unit.region]!, unit.side) ? 1 : rules.farFromHome);
    if (unit.org < FULL_ORG) unit.org = Math.min(unit.org + (still ? rules.restOrg : rules.marchOrg) * rest * boost(draft, world, unit.side, 'organization', unit.type), FULL_ORG);
    if (!still) continue;
    if (unit.dug < rules.combat.digDays) unit.dug = Math.min(unit.dug + part, rules.combat.digDays);
    const gain = Math.min(rules.restHp * rest * boost(draft, world, unit.side, 'repair', unit.type), full - unit.hp);
    if (gain <= 0) continue;
    let pool = pools.get(unit.side);
    if (!pool) pools.set(unit.side, (pool = { ...draft.industry[unit.side]!.pool }));
    const needs = needsOf(world, unit.type);
    // Only as far as there is equipment for it
    let share = 1;
    for (const kind in needs) share = Math.min(share, pool[kind]! / ((needs[kind]! * gain) / full));
    for (const kind in needs) pool[kind] = Math.max(pool[kind]! - ((needs[kind]! * gain) / full) * share, 0);
    unit.hp = Math.min(unit.hp + gain * share, full);
  }
  if (pools.size === 0) return;
  draft.industry = { ...draft.industry };
  for (const [side, pool] of pools) draft.industry = { ...draft.industry, [side]: { ...draft.industry[side]!, pool } };
}

function startDay(draft: Draft, world: World, events: CampaignEvent[]): void {
  workADay(draft, draft.units, world, events);
  const ready = draft.training.filter((order) => order.ready <= draft.tick);
  if (ready.length === 0) return;
  const raised = { ...draft.raised };
  for (const { side, region, unitType } of ready) {
    const { nation = side } = regionDef(world, region);
    const group = groupForNew(draft, world, side, region);
    draft.units.push({ ...newUnit(world, raised, side, nation, unitType, region), group });
    events.push({ type: 'arrived', side, region, unitType });
  }
  draft.raised = raised;
  draft.training = draft.training.filter((order) => order.ready > draft.tick);
}

/** The first side of the faction that has the most factories, wherever they are. */
function strongest(state: CampaignState, world: World): string {
  const { victory = {}, sides } = world.scenario;
  const of = (faction: string) => sides.filter((side) => state.factions[side] === faction);
  const worth = (faction: string) => of(faction).reduce((sum, side) => sum + factoriesOf(state, world, side), 0);
  const [best] = Object.keys(victory).filter((faction) => of(faction).length > 0).toSorted((a, b) => worth(b) - worth(a));
  return best === undefined ? sides[0]! : of(best)[0]!;
}

function checkEnd(draft: Draft, world: World, events: CampaignEvent[]): void {
  const { deadline, victory, sides } = world.scenario;
  const done = victory && sides.find((side) => isThere(draft, world, side) && hasWon(draft, world, side));
  if (!done && (!deadline || dayOf(world, draft.tick) < deadline.date)) return;
  const winner = done ?? deadline!.winner ?? strongest(draft, world);
  draft.winner = winner;
  events.push({ type: 'won', side: winner });
}
