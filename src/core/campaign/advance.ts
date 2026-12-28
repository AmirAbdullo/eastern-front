import { nextRandom } from '../random';
import { hitOn, isSurprised, lineUp } from './combat';
import { dealProblem, endTrades } from './deals';
import { doctrineOf, keepPledges, regrow, scorch, scorchedAt, watchLandings } from './doctrine';
import { boost, focusADay } from './focus';
import { groupForNew, lookAfterFronts, shiftFronts } from './groups';
import { politicsADay, restShare } from './ideology';
import { factoriesOf, needsOf, refit, trimLines, workADay } from './industry';
import { endTruces } from './peace';
import { backHome, capitulate, handTo, mustGiveUp, settleEstates } from './politics';
import { burdenOf, captorAt, sendHome, watchPockets, withMore } from './prisoners';
import { canEnter, daysTo } from './route';
import { storyADay } from './story';
import {
  FULL_ORG, type CampaignEvent, type CampaignResult, type CampaignState, type CampaignUnit, type ProvinceBattle,
  type World,
} from './types';
import {
  aimsOf, areEnemies, areFriends, atlasOf, dayOf, hasWon, heirOf, homeOf, isOnHold, isThere, isWing, neighborsOf, newUnit, provinceDef,
  provincesWithin, regionDef, regionOf, suppliedProvinces, ticksPerDay,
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
  const byProvince = groupByProvince(draft.units);
  const { busy, waiting } = fightBattles(draft, world, byProvince, events);
  march(draft, world, byProvince, events);
  recover(draft, world, busy, waiting, events);
  if (newDay) {
    mopUp(draft, world, byProvince, events);
    startDay(draft, world, events);
  }
  draft.units = draft.units.filter((unit) => unit.hp > 0);
  if (!draft.winner) checkEnd(draft, world, events);
  const next = newDay && !draft.winner ? dealWithEachOther(draft, world, events) : draft;
  const kept = watchLandings(state, next, world, events);
  return { state: watchPockets(lookAfterFronts(state, kept, world, events), world, events), events };
}

/** What countries do to each other once a day: focuses take effect, and those who have lost too much give up. */
function dealWithEachOther(draft: CampaignState, world: World, events: CampaignEvent[]): CampaignState {
  let next = politicsADay(focusADay(storyADay(draft, world, events), world, events), world, events);
  if (next.holders !== draft.holders || next.factions !== draft.factions || next.owners !== draft.owners) next = refit(next, world);
  if (world.scenario.surrender) {
    next = backHome(next, world);
    // Those who lost their last land today still have to give up. Whoever is off the map for good has no wars.
    for (const side of world.scenario.sides) {
      if (mustGiveUp(next, world, side)) next = refit(capitulate(next, world, side, events), world);
    }
  }
  const settled = settleEstates(next, world, events);
  if (settled !== next) next = refit(settled, world);
  return clearTable(endTrades(keepPledges(regrow(sendHome(endTruces(next, events), world, events)), world, events), world), world);
}

/** Offers that nobody has answered in time, or that have lost their point, are off the table. */
function clearTable(state: CampaignState, world: World): CampaignState {
  const offers = state.offers.filter((offer) => offer.until > state.tick && dealProblem(state, world, offer.from, offer.to, offer.deal) === null);
  return offers.length === state.offers.length ? state : { ...state, offers };
}

type Armies = Map<string, MovingUnit[]>;

function groupByProvince(units: readonly MovingUnit[]): Armies {
  const armies: Armies = new Map();
  for (const unit of units) {
    const army = armies.get(unit.province);
    if (army) army.push(unit);
    else armies.set(unit.province, [unit]);
  }
  return armies;
}

function moveTo(armies: Armies, unit: MovingUnit, province: string): void {
  const old = armies.get(unit.province)!;
  old.splice(old.indexOf(unit), 1);
  unit.province = province;
  const army = armies.get(province);
  if (army) army.push(unit);
  else armies.set(province, [unit]);
}

/** The units on the ground that hold a province against a side. */
function defendersOf(draft: Draft, world: World, armies: Armies, province: string, against: string): MovingUnit[] {
  return (armies.get(province) ?? []).filter(
    (unit) => unit.hp > 0 && !isWing(world, unit) && areEnemies(draft, unit.side, against),
  );
}

/* ---------- Battles ---------- */

/** One tick of every battle. Returns the units that were in one, and those of them who only waited their turn, with how well they rest. */
function fightBattles(draft: Draft, world: World, armies: Armies, events: CampaignEvent[]): { busy: Set<MovingUnit>; waiting: Map<MovingUnit, number> } {
  const { rules } = world;
  const busy = new Set<MovingUnit>();
  const waiting = new Map<MovingUnit, number>();
  const coming = new Map<string, MovingUnit[]>();
  for (const unit of draft.units) {
    const next = unit.path[0];
    if (next === undefined || isWing(world, unit) || !areEnemies(draft, unit.side, draft.holders[next]!)) continue;
    if (isSurprised(draft, world, unit.side)) continue;
    if (!canEnter(draft, world, unit.side, unit.province, next)) continue;
    const group = coming.get(next);
    if (group) group.push(unit);
    else coming.set(next, [unit]);
  }

  const battles: Record<string, ProvinceBattle> = {};
  const wingsUsed = new Set<MovingUnit>();
  for (const [province, attackers] of [...coming].toSorted(([a], [b]) => (a < b ? -1 : 1))) {
    const defenders = defendersOf(draft, world, armies, province, attackers[0]!.side);
    if (defenders.length === 0) continue;
    const before = draft.battles[province];
    const [attacker, defender] = [attackers[0]!.side, defenders[0]!.side];
    if (!before) events.push({ type: 'battleStarted', province, attacker, defender });
    const loss = fight(draft, world, armies, province, attackers, defenders, wingsUsed, waiting);
    for (const unit of [...attackers, ...defenders]) {
      busy.add(unit);
      if (unit.province === province) unit.dug = Math.max(unit.dug - 0.25, 0);
      else unit.dug = 0;
    }
    battles[province] = {
      since: before?.since ?? draft.tick,
      attacker: before?.attacker ?? attacker,
      defender: before?.defender ?? defender,
      attackerLoss: (before?.attackerLoss ?? 0) + loss[0],
      defenderLoss: (before?.defenderLoss ?? 0) + loss[1],
    };
    for (const unit of attackers) {
      if (unit.org < rules.combat.breakOff) unit.path = [];
    }
    fallBack(draft, world, armies, province, attacker, defenders.filter((unit) => unit.org <= 0 && unit.hp > 0), events);
  }

  // A battle is over when nobody attacks any more, or nobody defends.
  for (const province in { ...draft.battles, ...battles }) {
    const battle = battles[province] ?? draft.battles[province]!;
    const still = (coming.get(province) ?? []).filter((unit) => unit.path[0] === province && unit.hp > 0);
    const standing = still.length > 0 && defendersOf(draft, world, armies, province, still[0]!.side).length > 0;
    if (battles[province] && standing) continue;
    delete battles[province];
    const { attacker, defender, attackerLoss, defenderLoss } = battle;
    events.push({ type: 'battleEnded', province, attacker, defender, won: still.length > 0, attackerLoss, defenderLoss });
  }
  if (Object.keys(battles).length > 0 || Object.keys(draft.battles).length > 0) draft.battles = battles;
  return { busy, waiting };
}

/** Both sides shoot at the same time. Returns the strength each side lost. */
function fight(
  draft: Draft,
  world: World,
  armies: Armies,
  province: string,
  attackers: readonly MovingUnit[],
  defenders: readonly MovingUnit[],
  wingsUsed: Set<MovingUnit>,
  waiting: Map<MovingUnit, number>,
): [number, number] {
  const { battle, combat } = world.rules;
  const { luck } = battle.combat;
  const random = (): number => {
    const roll = nextRandom(draft.seed);
    draft.seed = roll.seed;
    return roll.value;
  };
  const directions = new Set(attackers.map((unit) => unit.province)).size;
  const lines = [lineUp(world, attackers, directions), lineUp(world, defenders, directions)] as const;
  [attackers, defenders].forEach((army, i) => {
    for (const unit of army) {
      const rest = doctrineOf(world, unit.side)?.reserve?.rest;
      if (rest !== undefined && !lines[i]!.front.includes(unit) && !lines[i]!.guns.includes(unit)) waiting.set(unit, rest);
    }
  });
  const wings: [MovingUnit[], MovingUnit[]] = [[], []];
  for (const id of provincesWithin(world, province, combat.airRange)) {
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
  const ground = battle.terrain[world.rules.ground[provinceDef(world, province).terrain]!.like]!;
  for (const side of [0, 1] as const) {
    const targets = lines[1 - side]!.front as readonly MovingUnit[];
    if (targets.length === 0) continue;
    for (const shooter of [...lines[side].front, ...lines[side].guns, ...wings[side]] as MovingUnit[]) {
      const target = targets[Math.floor(random() * targets.length)]!;
      const swing = 1 + (random() * 2 - 1) * luck * 2;
      hits.push({ target, org: hitOn(draft, world, shooter, target, { province, attacking: side === 0 }) * swing });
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
 * Beaten units fall back to a neighboring province of their own: a quiet and supplied one away from the enemy first, then
 * the one with the biggest army. Only wings get away over the water. Whoever has no way out is taken prisoner, and so is
 * who is cut off from supply: a beaten pocket gives itself up.
 */
function fallBack(
  draft: Draft,
  world: World,
  armies: Armies,
  province: string,
  by: string,
  units: readonly MovingUnit[],
  events: CampaignEvent[],
): void {
  if (units.length === 0) return;
  const { sea } = provinceDef(world, province);
  const trapped = new Map<string, { units: number; men: number }>();
  /** How many enemies are next to a place. */
  const pressure = (id: string, side: string) =>
    neighborsOf(world, id).reduce((sum, near) => sum + Number(areEnemies(draft, side, draft.holders[near]!)), 0);
  for (const unit of units) {
    const wing = isWing(world, unit);
    const supplied = suppliedProvinces(draft, world, unit.side);
    const surrounded = !wing && !supplied.has(province) &&
      !neighborsOf(world, province).some((id) => supplied.has(id));
    const [place] = neighborsOf(world, province)
      .filter((id) => areFriends(draft, draft.holders[id]!, unit.side) && (wing || !sea?.includes(id)))
      .toSorted((a, b) =>
        Number(supplied.has(b)) - Number(supplied.has(a)) ||
        Number(draft.battles[a] !== undefined) - Number(draft.battles[b] !== undefined) ||
        pressure(a, unit.side) - pressure(b, unit.side) ||
        (armies.get(b)?.length ?? 0) - (armies.get(a)?.length ?? 0));
    if (place === undefined || surrounded) {
      const { units: count, men } = trapped.get(unit.side) ?? { units: 0, men: 0 };
      // Of a wing, mostly planes are lost.
      trapped.set(unit.side, { units: count + 1, men: men + (wing ? 0 : unit.hp) });
      unit.hp = 0;
      continue;
    }
    unit.path = [];
    unit.covered = 0;
    unit.dug = 0;
    if (!wing) unit.org = Math.max(unit.org, 5);
    moveTo(armies, unit, place);
  }
  for (const [side, { units: count, men }] of trapped) {
    events.push({ type: 'trapped', side, by, province, units: count, men });
    draft.prisoners = withMore(draft.prisoners, by, side, men);
  }
}

/** For battles that ended on the hex map: the same consequences as above. */
export function fallBackFrom(
  state: CampaignState,
  world: World,
  province: string,
  by: string,
  ids: readonly string[],
): CampaignResult {
  const draft: Draft = { ...state, units: state.units.map((unit) => ({ ...unit })) };
  const events: CampaignEvent[] = [];
  const beaten = draft.units.filter((unit) => ids.includes(unit.id) && unit.hp > 0);
  fallBack(draft, world, groupByProvince(draft.units), province, by, beaten, events);
  draft.units = draft.units.filter((unit) => unit.hp > 0);
  return { state: draft, events };
}

/* ---------- Marching ---------- */

function march(draft: Draft, world: World, armies: Armies, events: CampaignEvent[]): void {
  const perTick = 1 / ticksPerDay(world);
  for (const unit of draft.units) {
    const next = unit.path[0];
    if (next === undefined || unit.hp <= 0) continue;
    const { side, province } = unit;
    const wing = isWing(world, unit);
    const friendly = areFriends(draft, side, draft.holders[next]!);
    if (!canEnter(draft, world, side, province, next) || (wing && !friendly)) {
      unit.path = [];
      unit.covered = 0;
      continue;
    }
    if (!friendly) {
      // It has to win the battle first.
      if (isSurprised(draft, world, side) || defendersOf(draft, world, armies, next, side).length > 0) continue;
    }
    const km = provinceDef(world, province).neighbors[next]!;
    unit.dug = 0;
    unit.covered += (perTick * km) / daysTo(draft, world, side, unit.type, province, next);
    if (unit.covered < km) continue;
    unit.covered = 0;
    unit.path = unit.path.slice(1);
    moveTo(armies, unit, next);
    if (friendly) continue;
    events.push({ type: 'captured', side: takeProvince(draft, world, armies, side, next, events), from: province, province: next });
    checkGoals(draft, world, draft.holders[next]!, events);
  }
}

/**
 * Takes over a province. Wings that were based there get away or are lost. With its city, training stops in a region, and with
 * its last province the region itself changes hands. Returns the side that has the province now.
 */
function takeProvince(draft: Draft, world: World, armies: Armies, by: string, province: string, events: CampaignEvent[]): string {
  const home = homeOf(draft, world, province);
  // A country that is on our side gets its land back.
  const side = areFriends(draft, home, by) ? home : by;
  const region = regionOf(world, province);
  const owner = draft.owners[region]!;
  draft.scorched = scorch(draft, world, home, draft.holders[province]!, by, province);
  draft.holders = { ...draft.holders, [province]: side };
  if (province === region) draft.training = draft.training.filter((order) => order.region !== region);
  const heir = heirOf(draft, world, region);
  if (heir !== null) {
    ({ owners: draft.owners, holders: draft.holders } = handTo(draft, world, region, heir));
    events.push({ type: 'regionTaken', side: heir, from: owner, region });
  }
  draft.industry = { ...draft.industry, [owner]: trimLines(draft as CampaignState, world, owner) };
  const left = (armies.get(province) ?? []).filter(({ side: other }) => !areFriends(draft, other, by));
  fallBack(draft, world, armies, province, by, left, events);
  shiftFronts(draft, world, province);
  return draft.holders[province]!;
}

/** Whether taking a city has decided the campaign. */
function checkGoals(draft: Draft, world: World, side: string, events: CampaignEvent[]): void {
  if (world.scenario.victory) return;
  // Of several friends with the same goal, the one that has just marched in is named.
  const { goals } = world.scenario;
  for (const winner of [...(goals[side] ? [side] : []), ...Object.keys(goals)]) {
    if (draft.winner || !areFriends(draft, winner, side) || !hasWon(draft, world, winner)) continue;
    draft.winner = winner;
    events.push({ type: 'won', side: winner });
  }
}

/** Most provinces of a pocket that gives itself up when nobody is left to defend it. */
const POCKET = 4;

/** Small pockets behind the front, without troops and without supply, go over to whoever is all around them. */
function mopUp(draft: Draft, world: World, armies: Armies, events: CampaignEvent[]): void {
  const done = new Set<string>();
  for (const start of atlasOf(world).ids) {
    const holder = draft.holders[start]!;
    if (done.has(start) || suppliedProvinces(draft, world, holder).has(start)) continue;
    const pocket = new Set([start]);
    const winners = new Map<string, number>();
    let open = false;
    for (const id of pocket) {
      done.add(id);
      open ||= pocket.size > POCKET || (armies.get(id) ?? []).some((unit) => unit.hp > 0 && !isWing(world, unit));
      if (open) break;
      const { sea } = provinceDef(world, id);
      for (const near of neighborsOf(world, id)) {
        if (sea?.includes(near)) continue;
        const other = draft.holders[near]!;
        if (areFriends(draft, holder, other)) pocket.add(near);
        else if (areEnemies(draft, holder, other) && !isOnHold(draft, holder, other)) winners.set(other, (winners.get(other) ?? 0) + 1);
        else open = true;
      }
    }
    if (open || winners.size === 0) continue;
    const [winner] = [...winners].reduce((best, one) => (one[1] > best[1] ? one : best));
    for (const id of pocket) checkGoals(draft, world, takeProvince(draft, world, armies, winner, id, events), events);
  }
}

/* ---------- Rest, supply, production ---------- */

function recover(draft: Draft, world: World, busy: ReadonlySet<MovingUnit>, waiting: ReadonlyMap<MovingUnit, number>, events: CampaignEvent[]): void {
  const { rules } = world;
  const part = 1 / ticksPerDay(world);
  // Copies of the pools that repairs take from
  const pools = new Map<string, Record<string, number>>();
  const burdens = new Map<string, number>();
  for (const unit of draft.units) {
    // Who is behind the line of a battle gets some rest, if the army is used to taking turns.
    const turn = waiting.get(unit) ?? 1;
    if (busy.has(unit) && !waiting.has(unit)) continue;
    const full = rules.battle.unitTypes[unit.type]!.hp;
    if (!suppliedProvinces(draft, world, unit.side).has(unit.province)) {
      unit.org = Math.max(unit.org - rules.hungerOrg * part, 0);
      unit.hp -= rules.hungerHp * part;
      if (unit.hp > rules.prisoners.starved || isWing(world, unit)) continue;
      const by = captorAt(draft, world, unit.side, [unit.province]);
      if (by === null) continue;
      const men = Math.max(unit.hp, 0);
      events.push({ type: 'surrendered', side: unit.side, by, province: unit.province, units: 1, men });
      draft.prisoners = withMore(draft.prisoners, by, unit.side, men);
      unit.hp = 0;
      continue;
    }
    const still = unit.path.length === 0;
    let burden = burdens.get(unit.side);
    if (burden === undefined) burdens.set(unit.side, (burden = 1 - (1 - burdenOf(draft, world, unit.side)) * restShare(draft, world, unit.side)));
    const rest = part * (areFriends(draft, homeOf(draft, world, unit.province), unit.side) ? 1 : rules.farFromHome) * (1 - burden) * turn *
      (scorchedAt(draft, world, unit.province)?.rest ?? 1);
    if (unit.org < FULL_ORG) unit.org = Math.min(unit.org + (still ? rules.restOrg : rules.marchOrg) * rest * boost(draft, world, unit.side, 'organization', unit.type), FULL_ORG);
    if (!still || busy.has(unit)) continue;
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

/** The first side of the faction that has come closest to its goal. If two are as close, their factories decide. */
function strongest(state: CampaignState, world: World): string {
  const { victory = {}, sides } = world.scenario;
  const of = (faction: string) => sides.filter((side) => state.factions[side] === faction);
  const worth = (faction: string) => of(faction).reduce((sum, side) => sum + factoriesOf(state, world, side), 0);
  const share = (faction: string) => {
    // The capital of a member that has come over from the other side is nothing that the faction has achieved.
    const cameOver = (side: string) => typeof state.politics[side]?.since === 'number' && state.factions[side] === faction;
    const cities = aimsOf(state, world, faction).filter((id) => !cameOver(world.scenario.regions[id]!.home));
    return cities.filter((id) => areFriends(state, of(faction)[0]!, state.holders[id]!)).length / Math.max(cities.length, 1);
  };
  const [best] = Object.keys(victory).filter((faction) => of(faction).length > 0).toSorted((a, b) => share(b) - share(a) || worth(b) - worth(a));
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
