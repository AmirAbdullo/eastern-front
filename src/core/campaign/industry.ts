import { IllegalActionError } from '../actions';
import { boost, helpFor, openedUp } from './focus';
import { workShare } from './ideology';
import { addTo } from './politics';
import type {
  Amounts, CampaignEvent, CampaignState, CampaignUnit, Industry, ProductionLine, World,
} from './types';
import { areEnemies, areFriends, dayOf, heldShare, isAtWar, neighborsOf, provincesOf, ticksPerDay } from './world';

/*
 * Factories stand in regions and work on production lines: one for each kind of equipment, and one that builds
 * more factories. What they make goes into a pool, and training, repairs and wear take it out again. Lines need
 * resources, which flow in from the regions a side holds and are not stored.
 */

/** The line that builds factories instead of equipment. */
export const BUILDING = 'building';

export function lineIds({ rules }: World): string[] {
  return [...Object.keys(rules.industry.equipment), BUILDING];
}

type Holdings = Pick<CampaignState, 'holders' | 'owners' | 'homes' | 'factories' | 'factions'>;

/**
 * Share of what a region gives that its owner gets, from 0 to 1. It shrinks with every province that is lost, and with the city
 * everything is. Those who have just taken over a region that is not theirs get less out of it.
 */
export function outputShare(state: Omit<Holdings, 'factories'>, world: World, id: string): number {
  const owner = state.owners[id]!;
  if (!areFriends({ factions: state.factions, wars: [] }, owner, state.holders[id]!)) return 0;
  return heldShare(state, world, id) * (owner === state.homes[id] ? 1 : world.rules.capturedOutput);
}

/** The factories in a region that work for its owner. */
export function factoriesFor(state: Holdings, world: World, id: string): number {
  return (state.factories[id] ?? 0) * outputShare(state, world, id);
}

const totals = new WeakMap<object, WeakMap<object, { readonly owners: object; readonly factions: object; readonly sums: ReadonlyMap<string, number> }>>();

/** All factories that work for a side. Whole ones only. */
export function factoriesOf(state: Holdings, world: World, side: string): number {
  let byFactories = totals.get(state.holders);
  if (!byFactories) totals.set(state.holders, (byFactories = new WeakMap()));
  const known = byFactories.get(state.factories);
  let sums = known?.owners === state.owners && known.factions === state.factions ? known.sums : undefined;
  if (!sums) {
    const found = new Map<string, number>();
    for (const id in state.factories) {
      const owner = state.owners[id]!;
      found.set(owner, (found.get(owner) ?? 0) + factoriesFor(state, world, id));
    }
    byFactories.set(state.factories, { owners: state.owners, factions: state.factions, sums: (sums = found) });
  }
  // Shares of provinces do not add up exactly.
  return Math.floor((sums.get(side) ?? 0) + 1e-6);
}

/* ---------- Resources ---------- */

export interface Supply {
  /** What a side's own regions and its imports give, what its lines ask for, and what they get. */
  readonly own: number;
  readonly need: number;
  readonly got: number;
}

const flows = new WeakMap<object, ReadonlyMap<string, Readonly<Record<string, Supply>>>>();

/** The resources of every side. What one has left over goes to its friends who are short of it. */
function resourceFlow(state: CampaignState, world: World): ReadonlyMap<string, Readonly<Record<string, Supply>>> {
  let known = flows.get(state);
  if (known) return known;
  const { scenario, rules } = world;
  const { resources, equipment } = rules.industry;
  const table = new Map(scenario.sides.map((side) => [
    side, Object.fromEntries(resources.map((id) => [
      id, { own: (scenario.imports?.[side]?.[id] ?? 0) + (openedUp(state, world, side)[id] ?? 0), need: 0, got: 0 },
    ])),
  ]));
  for (const id in scenario.regions) {
    const { resources: here } = scenario.regions[id]!;
    if (!here) continue;
    const row = table.get(state.owners[id]!)!;
    const share = outputShare(state, world, id);
    for (const kind in here) row[kind]!.own += here[kind]! * share;
  }
  for (const { a, b, give, get } of state.trades) {
    for (const [from, to, goods] of [[a, b, give], [b, a, get]] as const) {
      for (const kind in goods) {
        table.get(from)![kind]!.own -= goods[kind]!;
        table.get(to)![kind]!.own += goods[kind]!;
      }
    }
  }
  for (const [side, row] of table) {
    for (const [line, { factories }] of Object.entries(state.industry[side]!.lines)) {
      const needs = equipment[line]?.needs ?? {};
      for (const kind in needs) row[kind]!.need += needs[kind]! * factories;
    }
  }
  for (const [side, row] of table) {
    const friends = scenario.sides.filter((other) => areFriends(state, side, other));
    for (const kind of resources) {
      const { own, need } = row[kind]!;
      let spare = 0;
      let missing = 0;
      for (const friend of friends) {
        const theirs = table.get(friend)![kind]!;
        spare += Math.max(theirs.own - theirs.need, 0);
        missing += Math.max(theirs.need - theirs.own, 0);
      }
      const short = Math.max(need - own, 0);
      row[kind]!.got = Math.max(Math.min(own, need), 0) + (missing > 0 ? short * Math.min(spare / missing, 1) : 0);
    }
  }
  flows.set(state, (known = table));
  return known;
}

export function resourcesOf(state: CampaignState, world: World, side: string): Readonly<Record<string, Supply>> {
  return resourceFlow(state, world).get(side)!;
}

/** Share of its work a line can do with the resources there are. It never stops completely. */
export function supplyOf(state: CampaignState, world: World, side: string, line: string): { share: number; short: string | null } {
  const { equipment, shortage } = world.rules.industry;
  const flow = resourcesOf(state, world, side);
  let share = 1;
  let short: string | null = null;
  for (const kind in equipment[line]?.needs ?? {}) {
    const { need, got } = flow[kind]!;
    const part = need > 0 ? got / need : 1;
    if (part < share) [share, short] = [part, kind];
  }
  return { share: Math.max(share, shortage), short };
}

/** What a line makes in a month: pieces of equipment, or months of work on a new factory. */
export function outputOf(state: CampaignState, world: World, side: string, line: string): number {
  const { factories, efficiency } = state.industry[side]!.lines[line]!;
  let work = factories * efficiency * supplyOf(state, world, side, line).share;
  if (line === BUILDING) return work * boost(state, world, side, 'building');
  if (!isAtWar(state, world, side)) work *= world.rules.peaceOutput;
  return (work * boost(state, world, side, 'production') * workShare(state, world, side)) / world.rules.industry.equipment[line]!.cost;
}

/* ---------- What units need ---------- */

export function needsOf({ rules }: World, unitType: string): Amounts {
  return rules.industry.unitNeeds[unitType]!;
}

/** Equipment that wears out in a month. */
export function wearOf(state: Pick<CampaignState, 'units' | 'focus' | 'lasting'>, world: World, side: string): Amounts {
  const sum: Record<string, number> = {};
  const share = world.rules.industry.wear * boost(state, world, side, 'wear');
  for (const unit of state.units) {
    if (unit.side !== side) continue;
    const needs = needsOf(world, unit.type);
    for (const kind in needs) sum[kind] = (sum[kind] ?? 0) + needs[kind]! * share;
  }
  return sum;
}

/** Equipment it would take to bring every unit back to full strength. */
export function missingOf(state: Pick<CampaignState, 'units'>, world: World, side: string): Amounts {
  const sum: Record<string, number> = {};
  for (const { side: owner, type, hp } of state.units) {
    if (owner !== side) continue;
    const share = 1 - hp / world.rules.battle.unitTypes[type]!.hp;
    const needs = needsOf(world, type);
    if (share > 0) for (const kind in needs) sum[kind] = (sum[kind] ?? 0) + needs[kind]! * share;
  }
  return sum;
}

export function hasFor(pool: Amounts, needs: Amounts): boolean {
  for (const kind in needs) if ((pool[kind] ?? 0) < needs[kind]!) return false;
  return true;
}

export function take(pool: Amounts, needs: Amounts, share = 1): Record<string, number> {
  const left = { ...pool };
  for (const kind in needs) left[kind] = Math.max((left[kind] ?? 0) - needs[kind]! * share, 0);
  return left;
}

/* ---------- Setting up, and orders ---------- */

/** The industry a side starts with: running lines, and some equipment in store. */
export function startIndustry(state: Holdings, world: World, side: string): Industry {
  const { startShares, startMonths, equipment } = world.rules.industry;
  const factories = factoriesOf(state, world, side);
  const split = splitFactories(factories, startShares);
  const lines = Object.fromEntries(lineIds(world).map((id) => [id, { factories: split[id] ?? 0, efficiency: 1 }]));
  const stock = world.scenario.stock?.[side];
  const pool = Object.fromEntries(Object.entries(equipment).map(([id, { cost }]) =>
    [id, stock?.[id] ?? Math.round(((split[id] ?? 0) * startMonths) / cost)]));
  return { pool, lines, built: 0, staff: { lines: true, training: true, focuses: false } };
}

/** Whole factories in about these shares. The biggest remainders get what is left over. */
export function splitFactories(count: number, shares: Amounts): Record<string, number> {
  const total = Object.values(shares).reduce((a, b) => a + b, 0);
  if (total <= 0) return {};
  const exact = Object.entries(shares).map(([id, share]) => [id, (share / total) * count] as const);
  const result = Object.fromEntries(exact.map(([id, value]) => [id, Math.floor(value)]));
  const left = count - Object.values(result).reduce((a, b) => a + b, 0);
  for (const [id] of exact.toSorted((a, b) => (b[1] % 1) - (a[1] % 1) || (a[0] < b[0] ? -1 : 1)).slice(0, left)) result[id]!++;
  return result;
}

/** Puts factories to work on lines. New ones on a line have to learn first. */
export function setLines(state: CampaignState, world: World, side: string, wanted: Amounts): Industry {
  const industry = state.industry[side]!;
  const lines: Record<string, ProductionLine> = { ...industry.lines };
  for (const id in wanted) {
    const line = lines[id];
    const factories = wanted[id]!;
    if (!line || !Number.isInteger(factories) || factories < 0) throw new IllegalActionError('No such production line');
    lines[id] = resize(line, factories, world.rules.industry.startEfficiency);
  }
  const used = Object.values(lines).reduce((sum, { factories }) => sum + factories, 0);
  if (used > factoriesOf(state, world, side)) throw new IllegalActionError('There are not enough factories');
  return { ...industry, lines };
}

function resize({ factories: before, efficiency }: ProductionLine, factories: number, fresh: number): ProductionLine {
  if (factories === 0) return { factories, efficiency: fresh };
  if (factories <= before) return { factories, efficiency };
  return { factories, efficiency: (before * efficiency + (factories - before) * fresh) / factories };
}

/* ---------- Every day ---------- */

/** Equipment a side gets from outside in a month, on this day. */
export function aidFor(world: World, side: string, day: string): Amounts {
  const sum: Record<string, number> = {};
  for (const aid of world.scenario.aid ?? []) {
    if (aid.side !== side || aid.from > day) continue;
    for (const kind in aid.equipment) sum[kind] = (sum[kind] ?? 0) + aid.equipment[kind]!;
  }
  return sum;
}

export const DAYS = 30;

/** A day of work in all factories, and a day of wear on everything in use. */
export function workADay(
  draft: { -readonly [K in keyof CampaignState]: CampaignState[K] },
  units: readonly { -readonly [K in keyof CampaignUnit]: CampaignUnit[K] }[],
  world: World,
  events: CampaignEvent[],
): void {
  const { rules, scenario } = world;
  const today = dayOf(world, draft.tick);
  const yesterday = dayOf(world, draft.tick - ticksPerDay(world));
  const industry: Record<string, Industry> = {};
  const state = draft as CampaignState;
  let factories = draft.factories;
  for (const side of scenario.sides) {
    const before = draft.industry[side]!;
    const pool: Record<string, number> = { ...before.pool };
    let { built } = before;
    for (const id in before.lines) {
      const made = outputOf(state, world, side, id) / DAYS;
      if (id === BUILDING) built += made;
      else pool[id] = pool[id]! + made;
    }
    const aid = addTo(aidFor(world, side, today), helpFor(state, world, side));
    for (const kind in aid) pool[kind] = (pool[kind] ?? 0) + aid[kind]! / DAYS;
    const earlier = aidFor(world, side, yesterday);
    const planned = aidFor(world, side, today);
    if (Object.keys(planned).some((kind) => planned[kind]! > (earlier[kind] ?? 0))) events.push({ type: 'aid', side });

    // What is worn out is replaced. Where nothing is left to replace it with, units melt away.
    const wear = wearOf({ units, focus: draft.focus, lasting: draft.lasting }, world, side);
    const lack: Record<string, number> = {};
    for (const kind in wear) {
      const used = wear[kind]! / DAYS;
      if (pool[kind]! < used) lack[kind] = 1 - pool[kind]! / used;
      pool[kind] = Math.max(pool[kind]! - used, 0);
    }
    if (Object.keys(lack).length > 0) {
      for (const unit of units) {
        if (unit.side !== side) continue;
        const full = rules.battle.unitTypes[unit.type]!.hp;
        const worst = Math.max(0, ...Object.keys(needsOf(world, unit.type)).map((kind) => lack[kind] ?? 0));
        // Never all the way down: an army without supplies from home still has its men.
        if (unit.hp > full * 0.4) unit.hp -= (full * rules.industry.wear * worst) / DAYS;
      }
    }

    if (built >= rules.industry.buildCost) {
      const site = buildSite({ ...state, factories }, world, side);
      if (site) {
        built -= rules.industry.buildCost;
        factories = { ...factories, [site]: factories[site]! + 1 };
        events.push({ type: 'built', side, region: site });
      } else built = rules.industry.buildCost;
    }
    industry[side] = { ...before, pool, built, lines: learn(before.lines, world, boost(state, world, side, 'learning')) };
  }
  draft.factories = factories;
  draft.industry = industry;
}

/** Lines get better at what they do for as long as they do it. */
function learn(lines: Industry['lines'], world: World, pace: number): Industry['lines'] {
  const { startEfficiency, learnDays } = world.rules.industry;
  const step = (pace * (1 - startEfficiency)) / learnDays;
  let changed = false;
  const next = Object.fromEntries(Object.entries(lines).map(([id, line]) => {
    if (line.factories === 0 || line.efficiency >= 1) return [id, line];
    changed = true;
    return [id, { ...line, efficiency: Math.min(line.efficiency + step, 1) }];
  }));
  return changed ? next : lines;
}

/** Takes factories that are lost off the biggest lines. */
export function trimLines(state: CampaignState, world: World, side: string): Industry {
  const industry = state.industry[side]!;
  const has = factoriesOf(state, world, side);
  let used = 0;
  for (const id in industry.lines) used += industry.lines[id]!.factories;
  if (used <= has) return industry;
  const lines: Record<string, ProductionLine> = { ...industry.lines };
  for (; used > has; used--) {
    const [id, line] = Object.entries(lines).reduce((a, b) => (b[1].factories > a[1].factories ? b : a));
    lines[id] = { ...line, factories: line.factories - 1 };
  }
  return { ...industry, lines };
}

/** Where the next factory goes: an industrial region at home with room for it, away from the enemy. */
export function buildSite(state: CampaignState, world: World, side: string): string | null {
  const { regions } = world.scenario;
  let best: string | null = null;
  let most = -Infinity;
  for (const id in state.factories) {
    const { factories = 0 } = regions[id]!;
    if (state.owners[id] !== side || state.holders[id] !== side || state.homes[id] !== side || factories === 0) continue;
    const room = factories * 2 + 2 - state.factories[id]!;
    if (room <= 0) continue;
    const danger = provincesOf(world, id).some((part) => neighborsOf(world, part).some((near) => areEnemies(state, side, state.holders[near]!)));
    const score = room - (danger ? 50 : 0);
    if (score > most) [best, most] = [id, score];
  }
  return best;
}

/** After land has changed hands without a fight: nobody keeps factories on their lines that are gone. */
export function refit(state: CampaignState, world: World): CampaignState {
  return { ...state, industry: Object.fromEntries(world.scenario.sides.map((side) => [side, trimLines(state, world, side)])) };
}
