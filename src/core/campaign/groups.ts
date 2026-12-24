import { IllegalActionError } from '../actions';
import { findRoute, stepsTo } from './route';
import type { ArmyGroup, CampaignEvent, CampaignState, CampaignUnit, GroupPlan, World } from './types';
import { areEnemies, areFriends, canInvade, neighborsOf } from './world';

/*
 * Armies of the player: groups of units with a part of the front to look after, and maybe a plan. What they do
 * from day to day is up to `planGroup` in the AI. Here is what an army is, and how its front moves with the war.
 */

/** When the armies are set up by themselves: most regions of the front for one, and about how many units. */
const SECTOR = 5;
const UNITS = 18;

/** Regions of a side or its friends that touch an enemy who can come over, or whom it can attack. */
export function frontRegions(state: CampaignState, world: World, side: string): string[] {
  return Object.keys(world.scenario.regions).filter((id) => isFront(state, world, side, id));
}

export function isFront(
  state: Pick<CampaignState, 'owners' | 'factions' | 'wars' | 'focus'>, world: World, side: string, id: string,
): boolean {
  return areFriends(state, side, state.owners[id]!) && neighborsOf(world, id).some((other) => {
    const owner = state.owners[other]!;
    return areEnemies(state, side, owner) && (canInvade(state, world, owner, other, id) || canInvade(state, world, side, id, other));
  });
}

/** Whether an army can look after a region: it is at the front, or on the border of a country that stands aside. */
export function canGuard(
  state: Pick<CampaignState, 'owners' | 'factions' | 'wars' | 'focus'>, world: World, side: string, id: string,
): boolean {
  if (isFront(state, world, side, id)) return true;
  const { neighbors, sea = [] } = world.scenario.regions[id]!;
  return areFriends(state, side, state.owners[id]!) &&
    Object.keys(neighbors).some((other) => !sea.includes(other) && !areFriends(state, side, state.owners[other]!));
}

/** The front, or in peace the borders over land. */
function placesToGuard(state: CampaignState, world: World, side: string): string[] {
  const front = frontRegions(state, world, side);
  return front.length > 0 ? front : Object.keys(world.scenario.regions).filter((id) => canGuard(state, world, side, id));
}

export function groupOf(state: CampaignState, id: string): ArmyGroup {
  const group = state.groups.find((one) => one.id === id);
  if (!group) throw new IllegalActionError('No such army');
  return group;
}

/** Whether a plan has nothing left to do: its line is reached, or the point of its arrow. */
export function isDone(state: Pick<CampaignState, 'owners' | 'factions'>, side: string, { type, regions }: GroupPlan): boolean {
  const ours = (id: string) => areFriends({ ...state, wars: [] }, side, state.owners[id]!);
  return type === 'arrow' ? ours(regions.at(-1)!) : regions.every(ours);
}

/** An army of its own for some units, at the part of the front they are closest to. */
export function newGroup(state: CampaignState, world: World, side: string, units: readonly CampaignUnit[]): ArmyGroup {
  const taken = new Set(state.groups.filter((group) => group.side === side).map(({ number }) => number));
  let number = 1;
  while (taken.has(number)) number++;
  return {
    id: `${side}-${number}`, side, number, plan: null, running: false, stance: 'balanced', recruits: false,
    front: closestFront(state, world, side, units.map(({ region }) => region)),
  };
}

/** The part of the front closest to some regions: the closest region of it, and the ones next to that. */
function closestFront(state: CampaignState, world: World, side: string, from: readonly string[]): string[] {
  const front = placesToGuard(state, world, side);
  const already = [...new Set(from)].filter((id) => front.includes(id));
  if (already.length > 0) return already;
  const steps = stepsTo(world, front);
  const start = from.toSorted((a, b) => (steps.get(a) ?? 99) - (steps.get(b) ?? 99))[0];
  if (start === undefined) return [];
  const away = stepsTo(world, [start]);
  const [closest] = front.toSorted((a, b) => (away.get(a) ?? 99) - (away.get(b) ?? 99));
  return closest === undefined ? [] : [closest, ...neighborsOf(world, closest).filter((id) => front.includes(id))];
}

/** Splits the whole front between new armies and gives every unit to the closest one. */
export function organize(state: CampaignState, world: World, side: string): CampaignState {
  const own = state.units.filter((unit) => unit.side === side);
  const front = placesToGuard(state, world, side);
  const sectors: string[][] = [];
  const left = new Set(front);
  while (left.size > 0) {
    // From one end of a stretch to the other, so that every army gets a connected piece.
    let stretch = stretchFrom(world, [...left][0]!, left);
    stretch = stretchFrom(world, stretch.at(-1)!, left);
    for (const id of stretch) left.delete(id);
    const share = (own.length * stretch.length) / front.length;
    const parts = Math.max(Math.ceil(stretch.length / SECTOR), Math.min(Math.round(share / UNITS), Math.floor(stretch.length / 2)));
    for (let i = 0; i < parts; i++) {
      sectors.push(stretch.slice(Math.round((i * stretch.length) / parts), Math.round(((i + 1) * stretch.length) / parts)));
    }
  }
  const friends = { ...state, wars: [] };
  const distances = sectors.map((sector) => {
    // Over friendly ground only: a unit in Finland is of no use at the other end of the Baltic.
    const steps = new Map(sector.map((id) => [id, 0]));
    for (const [id, step] of steps) {
      for (const next of neighborsOf(world, id)) {
        if (!steps.has(next) && areFriends(friends, side, state.owners[next]!)) steps.set(next, step + 1);
      }
    }
    return steps;
  });
  const members = sectors.map((): string[] => []);
  for (const { id, region } of own) {
    let best = -1;
    distances.forEach((steps, i) => {
      const step = steps.get(region);
      if (step === undefined) return;
      // The same way to two of them: the smaller one needs it more.
      const other = best < 0 ? Infinity : distances[best]!.get(region)!;
      if (step < other || (step === other && members[i]!.length < members[best]!.length)) best = i;
    });
    if (best >= 0) members[best]!.push(id);
  }
  const groups: ArmyGroup[] = [];
  const groupFor = new Map<string, string>();
  sectors.forEach((sector, i) => {
    if (members[i]!.length === 0) return;
    const number = groups.length + 1;
    const group: ArmyGroup = {
      id: `${side}-${number}`, side, number, front: sector, plan: null, running: false, stance: 'balanced', recruits: true,
    };
    groups.push(group);
    for (const id of members[i]!) groupFor.set(id, group.id);
  });
  return {
    ...state,
    groups: [...state.groups.filter((group) => group.side !== side), ...groups],
    units: state.units.map((unit) => (unit.side === side ? { ...unit, group: groupFor.get(unit.id) ?? null } : unit)),
  };
}

/** The army for a new unit: one that takes any, whose front is close and which is not too big already. */
export function groupForNew(state: Pick<CampaignState, 'groups' | 'units'>, world: World, side: string, region: string): string | null {
  let best: string | null = null;
  let least = Infinity;
  for (const { id, side: owner, recruits, front } of state.groups) {
    if (owner !== side || !recruits || front.length === 0) continue;
    const size = state.units.reduce((sum, { group }) => sum + (group === id ? 1 : 0), 0);
    const score = (stepsTo(world, front).get(region) ?? 99) + (3 * size) / (UNITS * Math.max(front.length / SECTOR, 0.5));
    if (score < least) [best, least] = [id, score];
  }
  return best;
}

/** The regions of a set that hang together with one of them, the farthest last. */
function stretchFrom(world: World, start: string, set: ReadonlySet<string>): string[] {
  const found = new Set([start]);
  for (const id of found) {
    const near = neighborsOf(world, id);
    // Two front regions can also meet only across one that lies between them.
    for (const next of [...near, ...near.flatMap((other) => neighborsOf(world, other))]) if (set.has(next)) found.add(next);
  }
  return [...found];
}

/** Turns what was drawn into a plan. An arrow becomes a chain of regions from the front to its point. */
export function makePlan(state: CampaignState, world: World, group: ArmyGroup, { type, regions }: GroupPlan): GroupPlan {
  if (regions.length === 0 || !regions.every((id) => state.owners[id])) throw new IllegalActionError('A plan needs regions');
  const { side } = group;
  if (isDone(state, side, { type, regions })) throw new IllegalActionError('That is ours already');
  if (type === 'line') return { type, regions: [...new Set(regions)] };
  const [first] = regions.filter((id) => !areFriends(state, side, state.owners[id]!));
  const starts = group.front.length > 0 ? group.front : frontRegions(state, world, side);
  const ways = starts
    .map((from) => findRoute(state, world, side, from, first!))
    .filter((way) => way !== null)
    .toSorted((a, b) => a.length - b.length);
  if (ways.length === 0) throw new IllegalActionError('There is no way there');
  const chain = [...ways[0]!];
  for (const id of regions.slice(regions.indexOf(first!) + 1)) {
    const way = findRoute(state, world, side, chain.at(-1)!, id);
    if (!way) throw new IllegalActionError('There is no way there');
    chain.push(...way);
  }
  // Going back and forth would only confuse the drawing.
  return { type, regions: [...new Set(chain)].filter((id) => !areFriends(state, side, state.owners[id]!) || id === chain.at(-1)) };
}

/** Regions the plan wants to take: those on the arrow, or everything between the front and the line. */
export function planZone(state: CampaignState, world: World, { side, front, plan }: ArmyGroup): Set<string> {
  if (!plan) return new Set();
  const enemy = (id: string) => areEnemies(state, side, state.owners[id]!);
  if (plan.type === 'arrow') return new Set(plan.regions.filter(enemy));
  const zone = new Set<string>();
  const fromFront = stepsTo(world, front);
  for (const goal of plan.regions) {
    if (!enemy(goal)) continue;
    const toGoal = stepsTo(world, [goal]);
    const shortest = fromFront.get(goal) ?? 99;
    for (const [id, steps] of toGoal) {
      if (steps + (fromFront.get(id) ?? 99) <= shortest + 1 && enemy(id)) zone.add(id);
    }
  }
  return zone;
}

/** After a region has changed hands, the fronts of the armies on both sides of it move along. */
export function shiftFronts(
  state: { -readonly [K in keyof CampaignState]: CampaignState[K] },
  world: World,
  region: string,
  events: CampaignEvent[],
): void {
  if (state.groups.length === 0) return;
  const near = neighborsOf(world, region);
  const winner = state.owners[region]!;
  let given = false;
  state.groups = state.groups.map((group) => {
    const { side, front, plan } = group;
    let next = [...front];
    if (areFriends(state, side, winner)) {
      // The army next to it takes it over.
      if (!given && !front.includes(region) && front.some((id) => near.includes(id))) {
        next.push(region);
        given = true;
      }
    } else if (front.includes(region)) {
      const others = new Set(state.groups.filter((other) => other !== group && other.side === side).flatMap((other) => other.front));
      next.push(...near.filter((id) => !next.includes(id) && !others.has(id)));
    }
    const atFront = next.filter((id) => isFront(state, world, side, id));
    next = atFront.length > 0 ? atFront : next.filter((id) => canGuard(state, world, side, id));
    if (next.length === 0 && front.length > 0) next = closestFront(state as CampaignState, world, side, front);
    if (plan && isDone(state, side, plan)) {
      events.push({ type: 'planDone', side, group: group.id, region: plan.regions.at(-1)! });
      return { ...group, front: next, plan: null, running: false };
    }
    if (next.length === front.length && next.every((id, i) => id === front[i])) return group;
    return { ...group, front: next };
  });
}
