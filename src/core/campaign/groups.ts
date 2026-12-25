import { IllegalActionError } from '../actions';
import { findRoute, stepsTo } from './route';
import type { ArmyGroup, CampaignEvent, CampaignState, CampaignUnit, GroupPlan, World } from './types';
import { areEnemies, areFriends, atlasOf, canInvade, contactsOf, neighborsOf, provinceDef } from './world';

/*
 * Armies of the player: groups of units with a part of the front to look after, and maybe a plan. What they do
 * from day to day is up to `planGroup` in the AI. Here is what an army is, and how its front moves with the war.
 */

/** When the armies are set up by themselves: most provinces of the front for one, and about how many units. */
const SECTOR = 10;
const UNITS = 24;
/** A new unit rather goes to an army this many steps farther away than to one that is too big by half of that. */
const CROWD = 8;
/** How many steps on foot an army takes over a part of the front that nobody looks after. */
const REACH = 8;
/** How far to the side of the shortest way an army goes that is to reach a line. */
const SLACK = 3;
/** More steps than there are to anywhere. */
const NEVER = 9999;

/** Provinces of a side or its friends that touch an enemy who can come over, or whom it can attack. */
export function frontProvinces(state: CampaignState, world: World, side: string): string[] {
  const front = new Set<string>();
  for (const [a, b] of contactsOf(state, world)) {
    for (const [id, other] of [[a, b], [b, a]] as const) {
      const holder = state.holders[other]!;
      if (!areEnemies(state, side, holder) || front.has(id) || !areFriends(state, side, state.holders[id]!)) continue;
      if (canInvade(state, world, holder, other, id) || canInvade(state, world, side, id, other)) front.add(id);
    }
  }
  return atlasOf(world).ids.filter((id) => front.has(id));
}

export function isFront(
  state: Pick<CampaignState, 'holders' | 'factions' | 'wars' | 'focus'>, world: World, side: string, id: string,
): boolean {
  return areFriends(state, side, state.holders[id]!) && neighborsOf(world, id).some((other) => {
    const owner = state.holders[other]!;
    return areEnemies(state, side, owner) && (canInvade(state, world, owner, other, id) || canInvade(state, world, side, id, other));
  });
}

/** Whether an army can look after a province: it is at the front, or on the border of a country that stands aside. */
export function canGuard(
  state: Pick<CampaignState, 'holders' | 'factions' | 'wars' | 'focus'>, world: World, side: string, id: string,
): boolean {
  if (isFront(state, world, side, id)) return true;
  const { neighbors, sea = [] } = world.scenario.provinces[id]!;
  return areFriends(state, side, state.holders[id]!) &&
    Object.keys(neighbors).some((other) => !sea.includes(other) && !areFriends(state, side, state.holders[other]!));
}

/** The front, or in peace the borders over land. */
function placesToGuard(state: CampaignState, world: World, side: string): string[] {
  const front = frontProvinces(state, world, side);
  return front.length > 0 ? front : Object.keys(world.scenario.provinces).filter((id) => canGuard(state, world, side, id));
}

export function groupOf(state: CampaignState, id: string): ArmyGroup {
  const group = state.groups.find((one) => one.id === id);
  if (!group) throw new IllegalActionError('No such army');
  return group;
}

/**
 * Whether a plan has nothing left to do: its line is reached, or the point of its arrow. What a country that is no enemy has
 * taken in the meantime is not waited for, as long as something of it has become ours.
 */
export function isDone(state: Pick<CampaignState, 'holders' | 'factions' | 'wars'>, side: string, { type, provinces }: GroupPlan): boolean {
  const ours = (id: string) => areFriends(state, side, state.holders[id]!);
  if (type === 'arrow' && ours(provinces.at(-1)!)) return true;
  return provinces.some(ours) && !provinces.some((id) => areEnemies(state, side, state.holders[id]!));
}

/** An army of its own for some units, at the part of the front they are closest to. */
export function newGroup(state: CampaignState, world: World, side: string, units: readonly CampaignUnit[]): ArmyGroup {
  const taken = new Set(state.groups.filter((group) => group.side === side).map(({ number }) => number));
  let number = 1;
  while (taken.has(number)) number++;
  return {
    id: `${side}-${number}`, side, number, plan: null, running: false, stance: 'balanced', recruits: false,
    front: closestFront(state, world, side, units.map(({ province }) => province)),
  };
}

/** The part of the front closest to some provinces: the closest province of it, and the ones next to that. */
function closestFront(state: CampaignState, world: World, side: string, from: readonly string[]): string[] {
  const front = placesToGuard(state, world, side);
  const already = [...new Set(from)].filter((id) => front.includes(id));
  if (already.length > 0) return already;
  const steps = stepsTo(world, front);
  const start = from.toSorted((a, b) => (steps.get(a) ?? NEVER) - (steps.get(b) ?? NEVER))[0];
  if (start === undefined) return [];
  const away = stepsTo(world, [start]);
  const [closest] = front.toSorted((a, b) => (away.get(a) ?? NEVER) - (away.get(b) ?? NEVER));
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
        if (!steps.has(next) && areFriends(friends, side, state.holders[next]!)) steps.set(next, step + 1);
      }
    }
    return steps;
  });
  const members = sectors.map((): string[] => []);
  for (const { id, province } of own) {
    let best = -1;
    distances.forEach((steps, i) => {
      const step = steps.get(province);
      if (step === undefined) return;
      // The same way to two of them: the smaller one needs it more.
      const other = best < 0 ? Infinity : distances[best]!.get(province)!;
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
export function groupForNew(state: Pick<CampaignState, 'groups' | 'units'>, world: World, side: string, province: string): string | null {
  let best: string | null = null;
  let least = Infinity;
  for (const { id, side: owner, recruits, front } of state.groups) {
    if (owner !== side || !recruits || front.length === 0) continue;
    const size = state.units.reduce((sum, { group }) => sum + (group === id ? 1 : 0), 0);
    const score = (stepsTo(world, front).get(province) ?? NEVER) + (CROWD * size) / (UNITS * Math.max(front.length / SECTOR, 0.5));
    if (score < least) [best, least] = [id, score];
  }
  return best;
}

/** The provinces of a set that hang together with one of them, the farthest last. */
function stretchFrom(world: World, start: string, set: ReadonlySet<string>): string[] {
  const found = new Set([start]);
  for (const id of found) {
    const near = neighborsOf(world, id);
    // Two front provinces can also meet only across one that lies between them.
    for (const next of [...near, ...near.flatMap((other) => neighborsOf(world, other))]) if (set.has(next)) found.add(next);
  }
  return [...found];
}

/**
 * Turns what was drawn into a plan for an army, and returns all armies. An arrow becomes a chain of provinces from the front to
 * its point. The way there may first go along our own side of the border: then the army moves over to where it crosses it.
 */
export function givePlan(state: CampaignState, world: World, group: ArmyGroup, { type, provinces }: GroupPlan): readonly ArmyGroup[] {
  if (provinces.length === 0 || !provinces.every((id) => state.holders[id])) throw new IllegalActionError('A plan needs provinces');
  const { side } = group;
  const ours = (id: string) => areFriends(state, side, state.holders[id]!);
  const wanted = [...new Set(provinces)].filter((id) => !ours(id));
  if (type === 'line' ? wanted.length === 0 : ours(provinces.at(-1)!)) throw new IllegalActionError('That is ours already');
  const withPlan = (groups: readonly ArmyGroup[], plan: GroupPlan) => groups.map((one) => (one.id === group.id ? { ...one, plan } : one));
  if (type === 'line') return withPlan(state.groups, { type, provinces: wanted });
  const first = wanted[0]!;
  const starts = group.front.length > 0 ? group.front : frontProvinces(state, world, side);
  const start = starts.length > 0 ? findRoute(state, world, side, starts, first) : null;
  if (!start) throw new IllegalActionError('There is no way there');
  const chain = [...start];
  for (const id of provinces.slice(provinces.indexOf(first) + 1)) {
    const way = findRoute(state, world, side, chain.at(-1)!, id);
    if (!way) throw new IllegalActionError('There is no way there');
    chain.push(...way);
  }
  const crossing = chain.findIndex((id) => !ours(id));
  const gate = crossing > 0 ? chain[crossing - 1]!
    : neighborsOf(world, chain[0]!).find((id) => starts.includes(id) && canInvade(state, world, side, id, chain[0]!))!;
  // Going back and forth would only confuse the drawing.
  return withPlan(moveOver(state, world, group, gate), { type, provinces: [...new Set(chain)].filter((id) => !ours(id)) });
}

/**
 * An army looks after one more province, in place of the one that did. When its front gets too long that way, the far end of it
 * goes to the closest other army.
 */
function moveOver(state: CampaignState, world: World, { id: mover, side, front }: ArmyGroup, gate: string): readonly ArmyGroup[] {
  if (front.includes(gate)) return state.groups;
  const away = stepsTo(world, [gate]);
  const far = front.toSorted((a, b) => (away.get(b) ?? NEVER) - (away.get(a) ?? NEVER))[0];
  const stepsFrom = (group: ArmyGroup) => stepsTo(world, group.front).get(far!) ?? NEVER;
  const heir = front.length < SECTOR ? undefined
    : state.groups.filter((one) => one.side === side && one.id !== mover && one.front.length > 0 && stepsFrom(one) <= REACH)
      .toSorted((a, b) => stepsFrom(a) - stepsFrom(b))[0];
  return state.groups.map((one) => {
    if (one.id === mover) return { ...one, front: [...front.filter((id) => !heir || id !== far), gate] };
    if (one.side !== side) return one;
    // Whoever has nothing else, or a plan that may begin there, looks after it as well.
    const rest = one.plan || one.front.length === 1 ? one.front : one.front.filter((id) => id !== gate);
    return { ...one, front: one === heir ? [...new Set([...rest, far!])] : rest };
  });
}

/** Provinces the plan wants to take: those on the arrow, or everything between the front and the line. */
export function planZone(state: CampaignState, world: World, { side, front, plan }: ArmyGroup): Set<string> {
  if (!plan) return new Set();
  const enemy = (id: string) => areEnemies(state, side, state.holders[id]!);
  if (plan.type === 'arrow') return new Set(plan.provinces.filter(enemy));
  const zone = new Set<string>();
  const fromFront = stepsTo(world, front);
  for (const goal of plan.provinces) {
    if (!enemy(goal)) continue;
    const toGoal = stepsTo(world, [goal]);
    const shortest = fromFront.get(goal) ?? NEVER;
    for (const id of toGoal.within(shortest + SLACK)) {
      const steps = fromFront.get(id) ?? NEVER;
      // Detours are fine, but nothing beyond the line.
      if (enemy(id) && steps <= shortest && toGoal.get(id)! + steps <= shortest + SLACK) zone.add(id);
    }
  }
  return zone;
}

/** What an army goes on looking after: those of its provinces at the front, or else at a border, or else the closest part of the front. */
function stillToGuard(state: CampaignState, world: World, side: string, front: readonly string[]): readonly string[] {
  if (front.length === 0) return front;
  for (const matters of [isFront, canGuard]) {
    const left = front.filter((id) => matters(state, world, side, id));
    if (left.length > 0) return left;
  }
  return closestFront(state, world, side, front);
}

/** After a province has changed hands, the fronts of the armies on both sides of it move along. */
export function shiftFronts(
  state: { -readonly [K in keyof CampaignState]: CampaignState[K] },
  world: World,
  province: string,
): void {
  if (state.groups.length === 0) return;
  const near = neighborsOf(world, province);
  const winner = state.holders[province]!;
  // The army next to it takes it over. Of several, the one that is after it: others would cut it off from the rest of its plan.
  const beside = state.groups.filter(({ side, front }) =>
    areFriends(state, side, winner) && !front.includes(province) && front.some((id) => near.includes(id)));
  const taker = beside.find(({ running, plan }) => running && plan!.provinces.includes(province)) ?? beside[0];
  state.groups = state.groups.map((group) => {
    const { side, front } = group;
    const next = [...front];
    if (group === taker) next.push(province);
    else if (!areFriends(state, side, winner) && front.includes(province)) {
      const others = new Set(state.groups.filter((other) => other !== group && other.side === side).flatMap((other) => other.front));
      next.push(...near.filter((id) => !next.includes(id) && !others.has(id)));
    }
    return withFront(group, stillToGuard(state, world, side, next));
  });
}

function withFront(group: ArmyGroup, front: readonly string[]): ArmyGroup {
  return front.length === group.front.length && front.every((id, i) => id === group.front[i]) ? group : { ...group, front };
}

/**
 * After land, wars or alliances have changed, however that came about: plans with nothing left to do end, the armies leave what
 * is no front any more, and what has become one without an army goes to the closest that takes recruits.
 */
export function lookAfterFronts(before: CampaignState, state: CampaignState, world: World, events: CampaignEvent[]): CampaignState {
  if (state.groups.length === 0) return state;
  if (before.holders === state.holders && before.wars === state.wars && before.factions === state.factions) return state;
  let groups: readonly ArmyGroup[] = state.groups.map((group) => {
    const { id, side, plan } = group;
    const next = withFront(group, stillToGuard(state, world, side, group.front));
    if (!plan || !isDone(state, side, plan)) return next;
    const last = plan.provinces.findLast((one) => areFriends(state, side, state.holders[one]!))!;
    events.push({ type: 'planDone', side, group: id, province: last });
    return { ...next, plan: null, running: false };
  });
  for (const side of new Set(groups.map((group) => group.side))) groups = coverFront({ ...state, groups }, world, side);
  return { ...state, groups };
}

/** Gives the front provinces of a side that have no army to the closest one that takes recruits, if it can walk there. */
function coverFront(state: CampaignState, world: World, side: string): readonly ArmyGroup[] {
  const own = state.groups.filter((group) => group.side === side);
  const covered = new Set(own.flatMap(({ front }) => front));
  const open = frontProvinces(state, world, side).filter((id) => state.holders[id] === side && !covered.has(id));
  if (open.length === 0) return state.groups;
  const armies = own.filter(({ recruits }) => recruits).map(({ id, front }) => ({
    id,
    front: [...front],
    // Where it is now, so that it does not creep along a coast province by province. One without a front is where its units are.
    places: new Set(front.length > 0 ? front : state.units.filter(({ group }) => group === id).map(({ province }) => province)),
  }));
  for (const place of open) {
    const steps = stepsOnFoot(state, world, side, place);
    const far = ({ places }: (typeof armies)[number]) => Math.min(...[...places].map((id) => steps.get(id) ?? NEVER));
    // An army with a long front only takes it when no other is near.
    const [closest] = armies.filter((army) => far(army) <= REACH).toSorted((a, b) =>
      Number(a.front.length >= SECTOR) - Number(b.front.length >= SECTOR) || far(a) - far(b) || a.front.length - b.front.length);
    closest?.front.push(place);
  }
  return state.groups.map((group) => withFront(group, armies.find(({ id }) => id === group.id)?.front ?? group.front));
}

/** How many steps it is from a province to those that can be reached on foot over friendly land, as far as an army looks. */
function stepsOnFoot(state: CampaignState, world: World, side: string, from: string): ReadonlyMap<string, number> {
  const found = new Map([[from, 0]]);
  for (const [at, steps] of found) {
    if (steps === REACH) continue;
    const { sea, strait } = provinceDef(world, at);
    for (const next of neighborsOf(world, at)) {
      const dry = !sea?.includes(next) || strait?.includes(next);
      if (dry && !found.has(next) && areFriends(state, side, state.holders[next]!)) found.set(next, steps + 1);
    }
  }
  return found;
}
