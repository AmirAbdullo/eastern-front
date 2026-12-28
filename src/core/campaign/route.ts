import type { CampaignState, World } from './types';
import { scorchedAt } from './doctrine';
import { boost, landingOf } from './focus';
import { areFriends, atlasOf, canInvade, provinceDef } from './world';

/** A province the enemy holds counts as this many times as far, so that armies prefer their own roads. */
const ENEMY_DETOUR = 2.5;
const GUARDED_DETOUR = 4;
/** And the way over the water, with loading and landing. */
const SEA_DETOUR = 1.5;

type Holdings = Pick<CampaignState, 'holders' | 'factions' | 'wars' | 'focus' | 'lasting' | 'truces' | 'homes' | 'scorched' | 'pledges' | 'tick'>;

/** Whether units of a side can go from a province into the next one, fighting if need be. */
export function canEnter(state: Holdings, world: World, side: string, from: string, to: string): boolean {
  return areFriends(state, side, state.holders[to]!) || canInvade(state, world, side, from, to);
}

/** Numbers with a cost, the smallest on top. */
class Heap {
  private readonly items: number[] = [];
  private readonly costs: number[] = [];

  get size(): number {
    return this.items.length;
  }

  push(item: number, cost: number): void {
    const { items, costs } = this;
    let at = items.length;
    while (at > 0) {
      const up = (at - 1) >> 1;
      if (costs[up]! <= cost) break;
      items[at] = items[up]!;
      costs[at] = costs[up]!;
      at = up;
    }
    items[at] = item;
    costs[at] = cost;
  }

  pop(): [item: number, cost: number] {
    const { items, costs } = this;
    const top: [number, number] = [items[0]!, costs[0]!];
    const item = items.pop()!;
    const cost = costs.pop()!;
    const size = items.length;
    if (size === 0) return top;
    let at = 0;
    for (;;) {
      let down = at * 2 + 1;
      if (down >= size) break;
      if (down + 1 < size && costs[down + 1]! < costs[down]!) down++;
      if (costs[down]! >= cost) break;
      items[at] = items[down]!;
      costs[at] = costs[down]!;
      at = down;
    }
    items[at] = item;
    costs[at] = cost;
    return top;
  }
}

/**
 * The quickest way for units of a side: over friendly ground, and through the enemy where that is much
 * shorter. Without the starting province; from several, it is the way from the closest one. Null when there is no way.
 * Wings only cross friendly ground.
 */
export function findRoute(
  state: Holdings,
  world: World,
  side: string,
  from: string | readonly string[],
  to: string,
  { wings = false, guarded }: { wings?: boolean; guarded?: () => ReadonlySet<string> } = {},
): string[] | null {
  const starts = typeof from === 'string' ? [from] : from;
  if (starts.includes(to)) return [];
  const { ids, number, links } = atlasOf(world);
  const goal = number.get(to);
  if (goal === undefined) return null;
  const { ground } = world.rules;
  const best = new Float64Array(ids.length).fill(Infinity);
  const before = new Int32Array(ids.length).fill(-1);
  const open = new Heap();
  for (const id of starts) {
    const at = number.get(id)!;
    best[at] = 0;
    open.push(at, 0);
  }
  while (open.size > 0) {
    const [here, cost] = open.pop();
    if (here === goal) break;
    if (cost > best[here]!) continue;
    const id = ids[here]!;
    const { neighbors, sea } = provinceDef(world, id);
    for (const next of links[here]!) {
      const other = ids[next]!;
      const far = neighbors[other]! * (sea?.includes(other) ? SEA_DETOUR : wings ? 1 : 1 / ground[provinceDef(world, other).terrain]!.speed);
      if (cost + far >= best[next]!) continue;
      const friendly = areFriends(state, side, state.holders[other]!);
      if (!friendly && (wings || !canEnter(state, world, side, id, other))) continue;
      const total = cost + far * (friendly ? 1 : next !== goal && guarded?.().has(other) ? GUARDED_DETOUR : ENEMY_DETOUR);
      if (total >= best[next]!) continue;
      best[next] = total;
      before[next] = here;
      open.push(next, total);
    }
  }
  if (before[goal] === -1) return null;
  const route = [to];
  for (let at = before[goal]!; before[at] !== -1; at = before[at]!) route.push(ids[at]!);
  return route.reverse();
}

/** How many steps it is from every province to the closest of some others. */
export class Steps {
  constructor(private readonly number: ReadonlyMap<string, number>, private readonly ids: readonly string[], private readonly steps: Uint16Array) {}

  /** Undefined where there is no way at all. */
  get(id: string): number | undefined {
    const at = this.number.get(id);
    const steps = at === undefined ? NOWHERE : this.steps[at]!;
    return steps === NOWHERE ? undefined : steps;
  }

  /** The provinces that are at most so far away. */
  within(most: number): string[] {
    return this.ids.filter((_, i) => this.steps[i]! <= most);
  }
}

const NOWHERE = 0xffff;
/** How many of these are remembered. */
const FIELDS = 1500;
const fields = new WeakMap<object, Map<string, Steps>>();

/** Steps from every province to the closest of some others, whoever holds what. Remembered per goal. */
export function stepsTo(world: World, goals: readonly string[]): Steps {
  const { provinces } = world.scenario;
  let known = fields.get(provinces);
  if (!known) fields.set(provinces, (known = new Map()));
  const key = goals.join();
  let field = known.get(key);
  if (!field) {
    const { ids, number, links } = atlasOf(world);
    const steps = new Uint16Array(ids.length).fill(NOWHERE);
    const queue = goals.flatMap((id) => number.get(id) ?? []);
    for (const at of queue) steps[at] = 0;
    for (const at of queue) {
      const next = steps[at]! + 1;
      for (const other of links[at]!) {
        if (steps[other] !== NOWHERE) continue;
        steps[other] = next;
        queue.push(other);
      }
    }
    if (known.size >= FIELDS) known.clear();
    known.set(key, (field = new Steps(number, ids, steps)));
  }
  return field;
}

/** The time from the middle of a province to the next one, in days, at a speed in kilometers a day. */
export function daysTo(state: Holdings, world: World, side: string, type: string, from: string, to: string): number {
  const { neighbors, sea, strait } = provinceDef(world, from);
  const { rules, scenario } = world;
  const { air } = rules.battle.unitTypes[type]!;
  let speed = rules.speed[type]! * boost(state, world, side, 'speed', type);
  if (sea?.includes(to) && !air) speed = rules.seaSpeed;
  else if (!air) speed *= rules.ground[provinceDef(world, to).terrain]!.speed * (scorchedAt(state, world, to)?.speed ?? 1);
  if (areFriends(state, side, state.holders[to]!)) return neighbors[to]! / speed;
  const loading = sea?.includes(to) && !strait?.includes(to) && !air ? (scenario.loading ?? 0) / landingOf(state, world, side, state.holders[to]!) : 0;
  return neighbors[to]! / (speed * rules.enemyGround) + loading;
}

const journeys = new WeakMap<object, Map<string, Float32Array>>();
/** How many of these are remembered. */
const JOURNEYS = 400;

/** About how many days an army on foot needs from one province to another, with ships where it takes them, whoever holds what. */
export function journeyTo(world: World, to: string): (from: string) => number {
  const { provinces } = world.scenario;
  let known = journeys.get(provinces);
  if (!known) journeys.set(provinces, (known = new Map()));
  let days = known.get(to);
  if (!days) {
    days = daysToAny(world, [to]);
    if (known.size >= JOURNEYS) known.clear();
    known.set(to, days);
  }
  const { number } = atlasOf(world);
  const found = days;
  return (from) => found[number.get(from)!]!;
}

/** The same to the closest of several provinces. Never remembered, so not for every unit. */
export function journeyToAny(world: World, places: readonly string[]): (from: string) => number {
  const { number } = atlasOf(world);
  const found = daysToAny(world, places);
  return (from) => found[number.get(from)!]!;
}

function daysToAny(world: World, places: readonly string[]): Float32Array {
  const { ids, number, links } = atlasOf(world);
  const { speed, ground, seaSpeed } = world.rules;
  const pace = Math.min(...Object.values(speed));
  const days = new Float32Array(ids.length).fill(Infinity);
  const open = new Heap();
  for (const place of places) {
    const start = number.get(place)!;
    days[start] = 0;
    open.push(start, 0);
  }
  while (open.size > 0) {
    const [here, cost] = open.pop();
    if (cost > days[here]!) continue;
    const { neighbors, sea, terrain } = provinceDef(world, ids[here]!);
    for (const next of links[here]!) {
      const other = ids[next]!;
      const total = Math.fround(cost + neighbors[other]! / (sea?.includes(other) ? seaSpeed : pace * ground[terrain]!.speed));
      if (total >= days[next]!) continue;
      days[next] = total;
      open.push(next, total);
    }
  }
  return days;
}
