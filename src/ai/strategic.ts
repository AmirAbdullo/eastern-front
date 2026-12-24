import { forecastClash, type ClashForecast } from '../core/campaign/clash';
import { attackTargets, marchReach, type MarchTarget } from '../core/campaign/march';
import type {
  CampaignAction, CampaignRules, CampaignState, CampaignUnit, World,
} from '../core/campaign/types';
import {
  areEnemies, canInvade, isWing, onGround, outputFor, suppliedRegions, trainingProblem,
} from '../core/campaign/world';

/** What the AI cares about on the campaign map. The numbers live in data/strategicAi.ts. */
export interface StrategicWeights {
  /** Wanted share of each unit type. */
  readonly mix: Readonly<Record<string, number>>;
  /** Worth of any region, and of each production point its city makes. */
  readonly land: number;
  readonly output: number;
  /** Worth of a region that decides the campaign, ours or theirs. */
  readonly goal: number;
  /** Each step closer to a goal. */
  readonly advance: number;
  /** Enemy units destroyed or damaged, and our own, per point of unit cost. */
  readonly kill: number;
  readonly loss: number;
  /** Enemy units cut off from supply, per point of unit cost. */
  readonly cutOff: number;
  /** Fear of losing a region with the army in it. */
  readonly danger: number;
  /** How much an enemy army two regions away counts, compared with one next door. */
  readonly farThreat: number;
  /** Most units that never leave our capital, however far away the enemy is. */
  readonly guard: number;
  /** Pull of the front regions closest to a goal on units in the rear. */
  readonly mass: number;
  /** Part of a front region's pull that is left for each region farther away. */
  readonly nearness: number;
  /** Gains below this are not worth an order. */
  readonly worthIt: number;
}

/** A region we still have to take, seen from everywhere else. */
interface Goal {
  readonly steps: ReadonlyMap<string, number>;
  /** Steps from the closest front region of ours. */
  readonly nearest: number;
}

/** What the AI works out once per step. */
interface Survey {
  readonly state: CampaignState;
  readonly world: World;
  readonly weights: StrategicWeights;
  readonly side: string;
  readonly armies: ReadonlyMap<string, readonly CampaignUnit[]>;
  readonly goals: readonly Goal[];
  /** Steps from each region to the closest one we must not lose. */
  readonly toHome: ReadonlyMap<string, number>;
  /** Our regions next to an enemy one. */
  readonly front: readonly string[];
  /**
   * From 1 down to 0, the further we are ahead. It scales how much we mind losses and danger, so a
   * side that has all but won masses its armies and storms the last city.
   */
  readonly caution: number;
  /** Power of the enemy armies that could reach each region soon. */
  readonly threats: ReadonlyMap<string, number>;
  /** Filled by `reachOf`. */
  readonly reaches: Map<string, readonly MarchTarget[]>;
}

/**
 * The next order for the active side: train a unit, attack, march, or end the turn. It sees what a
 * player sees and keeps no memory, so the caller applies the action and asks again.
 */
export function planCampaignStep(
  state: CampaignState,
  world: World,
  weights: StrategicWeights,
): CampaignAction {
  const survey = lookAround(state, world, weights);
  return recruit(survey) ?? strike(survey) ?? redeploy(survey) ?? { type: 'endTurn' };
}

function lookAround(state: CampaignState, world: World, weights: StrategicWeights): Survey {
  const side = state.activeSide;
  const { regions, goals } = world.scenario;
  const armies = new Map<string, CampaignUnit[]>();
  for (const unit of state.units) {
    const army = armies.get(unit.region);
    if (army) army.push(unit);
    else armies.set(unit.region, [unit]);
  }
  const isEnemy = new Map(state.sides.map((id) => [id, areEnemies(world, side, id)]));
  const front = Object.keys(regions).filter(
    (id) =>
      state.owners[id] === side &&
      regions[id]!.neighbors.some((other) => isEnemy.get(state.owners[other]!)),
  );
  const strength = (own: boolean) =>
    armyPower(world, state.units.filter((unit) => isEnemy.get(unit.side) !== own));
  const caution = Math.min(strength(false) / Math.max(strength(true), 1), 1);

  const threats = new Map<string, number>();
  for (const [at, army] of armies) {
    if (!isEnemy.get(army[0]!.side)) continue;
    const power = armyStrength(world, army);
    const { side: enemy } = army[0]!;
    const comes = (to: string, from: string) =>
      state.owners[to] === enemy || canInvade(world, enemy, from, to);
    for (const [id, steps] of stepsFrom(world, [at], comes, 2)) {
      if (steps === 0) continue;
      threats.set(id, (threats.get(id) ?? 0) + power * (steps === 1 ? 1 : weights.farThreat));
    }
  }
  return {
    state, world, weights, side, armies, front, caution, threats, reaches: new Map(),
    goals: goals[side]!.filter((id) => isEnemy.get(state.owners[id]!)).map((id) => {
      const steps = stepsFrom(world, [id]);
      return { steps, nearest: Math.min(...front.map((from) => steps.get(from)!)) };
    }),
    toHome: stepsFrom(world, vitalFor(state, world, side)),
  };
}

/** What we must not lose: the enemy's goals among our home regions, or all of them if none is there. */
function vitalFor(state: CampaignState, world: World, side: string): string[] {
  const { goals, regions } = world.scenario;
  const wanted = state.sides.flatMap((other) => (areEnemies(world, side, other) ? goals[other]! : []));
  const ours = wanted.filter((id) => regions[id]!.home === side);
  return ours.length > 0 ? ours : wanted;
}

/** Steps to every region from the closest start, taking only the steps that pass `within`. */
function stepsFrom(
  { scenario }: World,
  starts: readonly string[],
  within?: (to: string, from: string) => boolean,
  farthest = Infinity,
): Map<string, number> {
  const steps = new Map(starts.map((id) => [id, 0]));
  for (const [id, distance] of steps) {
    if (distance === farthest) continue;
    for (const next of scenario.regions[id]!.neighbors) {
      if (!steps.has(next) && (!within || within(next, id))) steps.set(next, distance + 1);
    }
  }
  return steps;
}

/** The power of a whole army. Wings count for nothing without units on the ground to support. */
function armyStrength(world: World, army: readonly CampaignUnit[]): number {
  return onGround(world, army).length > 0 ? armyPower(world, army) : 0;
}

/** What units are worth, wounds included. */
function power({ world }: Survey, units: readonly CampaignUnit[]): number {
  return armyPower(world, units);
}

function armyPower(world: World, units: readonly CampaignUnit[]): number {
  const { unitTypes } = world.rules.battle;
  return units.reduce((sum, { type, hp }) => sum + (unitTypes[type]!.cost * hp) / unitTypes[type]!.hp, 0);
}

function costPerHp({ world }: Survey, units: readonly CampaignUnit[]): number {
  const { unitTypes } = world.rules.battle;
  const cost = units.reduce((sum, { type }) => sum + unitTypes[type]!.cost / unitTypes[type]!.hp, 0);
  return cost / Math.max(units.length, 1);
}

/** Where units can march. Only their region, number, slowest member and how many are wings matter. */
function reachOf(survey: Survey, units: readonly CampaignUnit[]): readonly MarchTarget[] {
  const slowest = Math.min(...units.map((unit) => unit.movesLeft));
  const ground = onGround(survey.world, units).length;
  const key = `${units[0]!.region} ${ground} ${units.length - ground} ${slowest}`;
  let reach = survey.reaches.get(key);
  if (!reach) {
    reach = [...marchReach(survey.state, survey.world, units).values()];
    survey.reaches.set(key, reach);
  }
  return reach;
}

const knownOdds = new WeakMap<CampaignRules, Map<string, ClashForecast>>();
const MOST_ODDS = 5000;

/** Remembers forecasts, since most armies stay the same from one step to the next. */
function oddsOf(
  { world: { rules } }: Survey,
  attackers: readonly CampaignUnit[],
  defenders: readonly CampaignUnit[],
  terrain: string,
): ClashForecast {
  let known = knownOdds.get(rules);
  if (!known || known.size > MOST_ODDS) knownOdds.set(rules, (known = new Map()));
  const list = (units: readonly CampaignUnit[]) => units.map(({ type, hp }) => type + hp).join();
  const key = `${list(attackers)} ${list(defenders)} ${terrain}`;
  let odds = known.get(key);
  if (!odds) known.set(key, (odds = forecastClash(rules, attackers, defenders, terrain, 12)));
  return odds;
}

function worth({ state, world, weights, side }: Survey, id: string): number {
  const { goals } = world.scenario;
  const ours = state.owners[id] === side;
  const vital = state.sides.some(
    (other) => goals[other]!.includes(id) && (ours ? areEnemies(world, side, other) : other === side),
  );
  return weights.land + weights.output * outputFor(state, world, id) + (vital ? weights.goal : 0);
}

/**
 * What we stand to lose in a region that is held by this much power, if it is ours. `without`
 * leaves out the army of a region that is about to be beaten.
 */
function risk(survey: Survey, id: string, held: number, without?: string): number {
  const { weights, armies, toHome, threats, caution } = survey;
  const beaten = without === undefined ? 0 : power(survey, armies.get(without) ?? []);
  const threat = (threats.get(id) ?? 0) - beaten;
  if (threat <= 0) return 0;
  // Two to one against us is nearly a lost region, equal strength is a fair chance to hold.
  const lost = threat ** 2 / (threat ** 2 + (1.3 * held) ** 2);
  // Nothing to lose at home when the enemy only has to hold out.
  const closeness = weights.goal / 2 ** (toHome.get(id) ?? Infinity);
  return weights.danger * caution * lost * (worth(survey, id) + closeness + held * 0.5);
}

/* ---------- Production ---------- */

/** Trains what the army is shortest of, in the free city closest to the front. */
function recruit(survey: Survey): CampaignAction | null {
  const { state, world, weights, side, front } = survey;
  const { unitTypes } = world.rules.battle;
  const count = (type: string) =>
    state.units.filter((unit) => unit.side === side && unit.type === type).length +
    state.training.filter((order) => order.side === side && order.unitType === type).length;
  const [wanted] = Object.keys(weights.mix)
    .filter((type) => unitTypes[type])
    .toSorted((a, b) => count(a) / weights.mix[a]! - count(b) / weights.mix[b]!);
  if (!wanted) return null;

  const toFront = stepsFrom(world, front);
  const [city] = Object.keys(world.scenario.regions)
    .filter((id) => trainingProblem(state, world, side, id, wanted) === null)
    .toSorted((a, b) => (toFront.get(a) ?? 0) - (toFront.get(b) ?? 0));
  return city ? { type: 'train', region: city, unitType: wanted } : null;
}

/* ---------- Attacks and advances ---------- */

/** The attack or advance that gains the most, if any gains enough. */
function strike(survey: Survey): CampaignAction | null {
  const { side, armies, weights } = survey;
  let best: { action: CampaignAction; gain: number } | null = null;
  const consider = (action: CampaignAction, gain: number) => {
    if (gain > (best?.gain ?? weights.worthIt)) best = { action, gain };
  };
  for (const [from, army] of armies) {
    if (army[0]!.side !== side) continue;
    for (const group of groupsOf(survey, army)) {
      const unitIds = group.map((unit) => unit.id);
      const rest = armyStrength(survey.world, army.filter((unit) => !group.includes(unit)));
      for (const region of attackTargets(survey.state, survey.world, group)) {
        consider({ type: 'attack', unitIds, region }, attackGain(survey, from, group, rest, region));
      }
      for (const { path, canStop } of reachOf(survey, group)) {
        const to = path.at(-1)!;
        if (!canStop || survey.state.owners[to] === side) continue;
        consider({ type: 'march', unitIds, to }, advanceGain(survey, path, group, rest));
      }
    }
  }
  return (best as { action: CampaignAction } | null)?.action ?? null;
}

/** The units of an army that may go, the cheapest first and wings last. In the capital some always stay. */
function freeUnits({ world, weights, toHome }: Survey, army: readonly CampaignUnit[]): CampaignUnit[] {
  const { unitTypes } = world.rules.battle;
  const inCapital = toHome.get(army[0]!.region) === 0;
  return army
    .toSorted((a, b) =>
      Number(isWing(world, a)) - Number(isWing(world, b)) ||
      unitTypes[a.type]!.cost - unitTypes[b.type]!.cost || a.hp - b.hp)
    .slice(inCapital ? weights.guard : 0)
    .filter((unit) => unit.movesLeft > 0);
}

/** The parts of an army worth sending: everyone, all but one or two, the fast ones, or one unit on the ground. */
function groupsOf(survey: Survey, army: readonly CampaignUnit[]): CampaignUnit[][] {
  const ready = freeUnits(survey, army);
  const ground = onGround(survey.world, ready);
  if (ground.length === 0) return [];
  const most = Math.max(...ready.map((unit) => unit.movesLeft));
  const groups = [
    ready,
    ready.slice(1),
    ready.slice(2),
    ready.filter((unit) => unit.movesLeft === most),
    ground.slice(0, 1),
    ground.slice(-1),
  ].filter((group) => onGround(survey.world, group).length > 0);
  const seen = new Set<string>();
  return groups.filter((group) => {
    const key = group.map((unit) => unit.id).sort().join();
    return !seen.has(key) && seen.add(key);
  });
}

function progress({ goals, weights }: Survey, from: string, to: string): number {
  if (goals.length === 0) return 0;
  return weights.advance * Math.max(...goals.map(({ steps }) => steps.get(from)! - steps.get(to)!));
}

/** Enemy units that lose their supply when we take these regions. */
function cutOff({ state, world, weights, side, ...rest }: Survey, taken: readonly string[]): number {
  const survey = { state, world, weights, side, ...rest };
  const owners = { ...state.owners, ...Object.fromEntries(taken.map((id) => [id, side])) };
  let total = 0;
  for (const enemy of state.sides) {
    if (!areEnemies(world, side, enemy)) continue;
    const before = suppliedRegions(state.owners, world, enemy);
    const after = suppliedRegions(owners, world, enemy);
    const units = state.units.filter(
      (unit) =>
        unit.side === enemy &&
        before.has(unit.region) && !after.has(unit.region) && !taken.includes(unit.region),
    );
    total += power(survey, units);
  }
  return weights.cutOff * total;
}

function attackGain(
  survey: Survey,
  from: string,
  group: readonly CampaignUnit[],
  rest: number,
  region: string,
): number {
  const { state, world, weights, armies } = survey;
  const defenders = armies.get(region)!;
  const { terrain, neighbors } = world.scenario.regions[region]!;
  const odds = oddsOf(survey, group, defenders, terrain);
  const sent = power(survey, group);
  const left = Math.max(sent - odds.attackerLoss * costPerHp(survey, group), 0);
  const enemyLoss = odds.defenderLoss * costPerHp(survey, defenders);

  const enemy = defenders[0]!.side;
  const trapped = neighbors.every((id) => state.owners[id] !== enemy);
  const prize =
    worth(survey, region) + progress(survey, from, region) + cutOff(survey, [region]) +
    (trapped ? weights.kill * Math.max(power(survey, defenders) - enemyLoss, 0) : 0);
  const ifWon = prize - risk(survey, region, left) - risk(survey, from, rest, region);
  const ifLost = -risk(survey, from, rest + left);
  return (
    odds.win * ifWon + (1 - odds.win) * ifLost + risk(survey, from, rest + sent) +
    weights.kill * enemyLoss - weights.loss * survey.caution * (sent - left)
  );
}

function advanceGain(
  survey: Survey,
  path: readonly string[],
  group: readonly CampaignUnit[],
  rest: number,
): number {
  const { state, side } = survey;
  const from = path[0]!;
  const to = path.at(-1)!;
  const taken = path.filter((id) => state.owners[id] !== side);
  const sent = power(survey, group);
  return (
    taken.reduce((sum, id) => sum + worth(survey, id), 0) +
    progress(survey, from, to) + cutOff(survey, taken) +
    risk(survey, from, rest + sent) - risk(survey, from, rest) - risk(survey, to, sent)
  );
}

/* ---------- Moving up ---------- */

/** Sends one unit to the front region that needs it most, counting what it leaves behind. */
function redeploy(survey: Survey): CampaignAction | null {
  const { state, world, weights, side, armies, front, threats } = survey;
  const own = (id: string) => state.owners[id] === side;
  // A capital can need troops before the enemy stands right next to it.
  const capitals = vitalFor(state, world, side);
  const needy = new Set([...front, ...capitals.filter((id) => own(id) && threats.has(id))]);
  const fields = [...needy].map((id) => ({ id, steps: stepsFrom(world, [id], own) }));

  let best: { action: CampaignAction; gain: number } | null = null;
  for (const [from, army] of armies) {
    if (army[0]!.side !== side) continue;
    const held = armyStrength(world, army);
    // Units of one type and HP are the same to the AI, so one of each is enough to look at.
    const kinds = new Map(
      freeUnits(survey, army).map((u) => [`${u.type} ${u.hp} ${u.movesLeft}`, u]),
    );
    for (const unit of kinds.values()) {
      const mine = power(survey, [unit]);
      const wing = isWing(world, unit);
      const missed =
        risk(survey, from, held - mine) - risk(survey, from, held) +
        (front.includes(from) ? pull(survey, from, held - mine, mine) : 0);
      const reach = reachOf(survey, [unit]);
      for (const { id, steps } of fields) {
        const distance = steps.get(from);
        if (id === from || distance === undefined) continue;
        const there = armyStrength(world, armies.get(id) ?? []);
        if (wing && there === 0) continue;
        const needed =
          risk(survey, id, there) - risk(survey, id, there + mine) + pull(survey, id, there, mine);
        const gain = needed * weights.nearness ** (distance - 1) - missed;
        if (gain <= (best?.gain ?? weights.worthIt)) continue;
        const [stop] = reach
          .filter((place) => place.canStop && own(place.region) && (steps.get(place.region) ?? 99) < distance)
          .toSorted((a, b) => steps.get(a.region)! - steps.get(b.region)! || a.cost - b.cost);
        if (stop) best = { action: { type: 'march', unitIds: [unit.id], to: stop.region }, gain };
      }
    }
  }
  return best?.action ?? null;
}

/** How much a front region close to a goal asks for more units, less so the more it has. */
function pull({ weights, goals, caution }: Survey, id: string, held: number, added: number): number {
  const behind = Math.min(...goals.map(({ steps, nearest }) => steps.get(id)! - nearest));
  return (weights.mass * added) / (1 + Math.max(behind, 0)) / (1 + (caution * held) / 12);
}
