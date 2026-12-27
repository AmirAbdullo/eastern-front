import { IllegalActionError } from '../actions';
import { findRoute, stepsTo } from './route';
import type { ArmyGroup, CampaignEvent, CampaignState, CampaignUnit, GroupPlan, World } from './types';
import {
  areEnemies, areFriends, armyIn, atlasOf, canInvade, contactsOf, couldInvade, neighborsOf, onGround, provinceDef, ticksPerDay,
} from './world';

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
/** For how many days after its first units have come an army shares the start of its arrow at most. */
const PATIENCE = 21;
/** More steps than there are to anywhere. */
const NEVER = 9999;

/** What an army looks after by itself, without what it has on loan. */
export const ownFront = ({ front, loan }: ArmyGroup): readonly string[] => front.filter((id) => id !== loan);

/** Provinces of a side or its friends that touch an enemy who can come over, or whom it can attack. */
export function frontProvinces(state: CampaignState, world: World, side: string): string[] {
  const front = new Set<string>();
  for (const [a, b] of contactsOf(state, world)) {
    for (const [id, other] of [[a, b], [b, a]] as const) {
      const holder = state.holders[other]!;
      if (!areEnemies(state, side, holder) || front.has(id) || !areFriends(state, side, state.holders[id]!)) continue;
      if (couldInvade(state, world, holder, other, id) || couldInvade(state, world, side, id, other)) front.add(id);
    }
  }
  return atlasOf(world).ids.filter((id) => front.has(id));
}

export function isFront(
  state: Pick<CampaignState, 'holders' | 'factions' | 'wars' | 'focus' | 'lasting'>, world: World, side: string, id: string,
): boolean {
  return areFriends(state, side, state.holders[id]!) && neighborsOf(world, id).some((other) => {
    const owner = state.holders[other]!;
    return areEnemies(state, side, owner) && (couldInvade(state, world, owner, other, id) || couldInvade(state, world, side, id, other));
  });
}

/** Whether an army can look after a province: it is at the front, or on the border of a country that stands aside. */
export function canGuard(
  state: Pick<CampaignState, 'holders' | 'factions' | 'wars' | 'focus' | 'lasting'>, world: World, side: string, id: string,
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
 * Turns what was drawn into a plan for an army. An arrow becomes a chain of provinces from the front to its point. The way there
 * may first go along our own side of the border. Until the plan is started, that changes nothing for anybody.
 */
export function givePlan(state: CampaignState, world: World, army: ArmyGroup, { type, provinces }: GroupPlan): ArmyGroup {
  if (provinces.length === 0 || !provinces.every((id) => state.holders[id])) throw new IllegalActionError('A plan needs provinces');
  // The start of the last arrow is not the start of this one.
  const group = withoutLoan(army);
  const { side } = group;
  const ours = (id: string) => areFriends(state, side, state.holders[id]!);
  const wanted = [...new Set(provinces)].filter((id) => !ours(id));
  if (type === 'line' ? wanted.length === 0 : ours(provinces.at(-1)!)) throw new IllegalActionError('That is ours already');
  if (type === 'line') return { ...group, plan: { type, provinces: wanted } };
  const first = wanted[0]!;
  const start = wayFromFront(state, world, group, first);
  if (!start) throw new IllegalActionError('There is no way there');
  const chain = [...start];
  for (const id of provinces.slice(provinces.indexOf(first) + 1)) {
    const way = findRoute(state, world, side, chain.at(-1)!, id);
    if (!way) throw new IllegalActionError('There is no way there');
    chain.push(...way);
  }
  // Going back and forth would only confuse the drawing.
  return startArrow(state, world, { ...group, plan: { type, provinces: [...new Set(chain)].filter((id) => !ours(id)) } });
}

/** The way of an army from its front to a province. Without a front, it may start anywhere. */
function wayFromFront(state: CampaignState, world: World, { side, front }: ArmyGroup, to: string): string[] | null {
  const starts = front.length > 0 ? front : frontProvinces(state, world, side);
  return starts.length > 0 ? findRoute(state, world, side, starts, to) : null;
}

/** Whether an army under way along an arrow can attack something of it from its front. */
function hasStart(state: CampaignState, world: World, { side, front, plan }: ArmyGroup): boolean {
  const goals = plan!.provinces.filter((id) => areEnemies(state, side, state.holders[id]!));
  return goals.some((goal) => neighborsOf(world, goal).some((id) => front.includes(id) && canInvade(state, world, side, id, goal)));
}

/**
 * An arrow that is under way has to start next to the front of its army. Where it does not, the army borrows the province in
 * which the way there crosses the border. What the enemy has taken on that way becomes a part of the arrow.
 */
export function startArrow(state: CampaignState, world: World, group: ArmyGroup): ArmyGroup {
  const { side, plan, running, front } = group;
  if (!running || plan?.type !== 'arrow' || hasStart(state, world, group)) return group;
  const ours = (id: string) => areFriends(state, side, state.holders[id]!);
  for (const [i, goal] of plan.provinces.entries()) {
    const way = areEnemies(state, side, state.holders[goal]!) ? wayFromFront(state, world, group, goal) : null;
    if (!way) continue;
    const provinces = plan.provinces.toSpliced(i, 0, ...way.filter((id) => !ours(id) && !plan.provinces.includes(id)));
    const gate = way[way.findIndex((id) => !ours(id)) - 1];
    const next = { ...group, plan: { ...plan, provinces } };
    if (gate !== undefined) return { ...next, front: [...front, gate], loan: gate };
    // Without a front of its own, it has only looked at where it could begin.
    const begin = front.length > 0 ? undefined : neighborsOf(world, way[0]!).find((id) => ours(id) && canInvade(state, world, side, id, way[0]!));
    return begin === undefined ? next : { ...next, front: [begin], loan: begin };
  }
  return group;
}

/** An army gives up what it has only borrowed, unless it has nothing else to look after. */
export function withoutLoan(group: ArmyGroup): ArmyGroup {
  if (group.loan === undefined) return group;
  const front = ownFront(group);
  return front.length > 0 ? { ...paidOff(group), front } : paidOff(group);
}

function paidOff({ loan: _, loanSince: __, ...group }: ArmyGroup): ArmyGroup {
  return group;
}

/** An army looks after some more provinces from now on. If it had one of them on loan, that is its own then. */
export function takeOver(group: ArmyGroup, provinces: readonly string[]): ArmyGroup {
  const next = group.loan !== undefined && provinces.includes(group.loan) ? paidOff(group) : group;
  return withFront(next, [...new Set([...next.front, ...provinces])]);
}

/**
 * About how many enemy units on the ground stand against a province. Those who could go to several places count for a part in each.
 */
export function threatTo(state: CampaignState, world: World, side: string, id: string): number {
  return neighborsOf(world, id).reduce((sum, near) => {
    const holder = state.holders[near]!;
    if (!areEnemies(state, side, holder) || !couldInvade(state, world, holder, near, id)) return sum;
    const places = neighborsOf(world, near).filter((next) =>
      areFriends(state, side, state.holders[next]!) && couldInvade(state, world, holder, near, next));
    return sum + onGround(world, armyIn(state, near)).length / places.length;
  }, 0);
}

/**
 * A province on loan belongs to the army that has borrowed it alone as soon as that has as many units there as those who have
 * looked after it until then, or enough against the enemies opposite. With fewer, the enemy would walk in once the others have
 * left. But a small army may never have so many, so some weeks after the first of them has come, it has to do with whoever is there.
 */
function endLoans(state: CampaignState, world: World): readonly ArmyGroup[] {
  let { groups } = state;
  for (const { id } of groups) {
    const group = groups.find((one) => one.id === id)!;
    const { side, loan, loanSince } = group;
    if (loan === undefined) continue;
    const guards = groups.filter((one) => one !== group && one.side === side && ownFront(one).includes(loan)).map((one) => one.id);
    const there = onGround(world, armyIn(state, loan));
    const own = there.filter((unit) => unit.group === id).length;
    const others = there.filter((unit) => unit.group !== null && guards.includes(unit.group)).length;
    if (own === 0 && loanSince === undefined) continue;
    const late = state.tick - (loanSince ?? state.tick) >= PATIENCE * ticksPerDay(world);
    if (late || (own > 0 && own >= others) || own >= Math.max(threatTo(state, world, side, loan), 2)) groups = moveIn({ ...state, groups }, world, group, loan);
    else if (loanSince === undefined) groups = groups.map((one) => (one === group ? { ...one, loanSince: state.tick } : one));
  }
  return groups;
}

/** When the front of an army that has moved in at the start of its arrow is too long now, the closest other army borrows its far end. */
function moveIn(state: CampaignState, world: World, group: ArmyGroup, gate: string): readonly ArmyGroup[] {
  const { id: mover, side, front } = group;
  const beginsAt = (one: ArmyGroup) => {
    const zone = one.running ? planZone(state, world, one) : new Set();
    return neighborsOf(world, gate).some((id) => zone.has(id));
  };
  const away = stepsTo(world, [gate]);
  const far = front.toSorted((a, b) => (away.get(b) ?? NEVER) - (away.get(a) ?? NEVER))[0]!;
  const stepsFrom = (one: ArmyGroup) => stepsTo(world, one.front).get(far) ?? NEVER;
  const heir = front.length <= SECTOR || !beginsAt(group) ? undefined
    : state.groups.filter((one) => one.side === side && one.id !== mover && one.loan === undefined && one.front.length > 0 &&
      !one.front.includes(far) && stepsFrom(one) <= REACH).toSorted((a, b) => stepsFrom(a) - stepsFrom(b))[0];
  return state.groups.map((one) => {
    if (one.id === mover) return paidOff(one);
    if (one.side !== side) return one;
    // Whoever has nothing else, or a plan that begins there, looks after it as well.
    const rest = one.front.length === 1 || beginsAt(one) ? one : withFront(one, one.front.filter((id) => id !== gate));
    return one === heir ? { ...rest, front: [...rest.front, far], loan: far } : rest;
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
  // Who has not come yet to where its arrow starts leaves it to those who have.
  const beside = [ownFront, ({ front }: ArmyGroup) => front].map((frontOf) => state.groups.filter((group) =>
    areFriends(state, group.side, winner) && !group.front.includes(province) && frontOf(group).some((id) => near.includes(id))),
  ).find((found) => found.length > 0) ?? [];
  const taker = beside.find(({ running, plan }) => running && plan!.provinces.includes(province)) ?? beside[0];
  state.groups = state.groups.map((group) => {
    const { side, front } = group;
    const next = [...front];
    if (group === taker) next.push(province);
    else if (!areFriends(state, side, winner) && front.includes(province) && group.loan !== province) {
      const others = new Set(state.groups.filter((other) => other !== group && other.side === side).flatMap(ownFront));
      next.push(...near.filter((id) => !next.includes(id) && !others.has(id)));
    }
    return withFront(group, stillToGuard(state, world, side, next));
  });
}

export function withFront(group: ArmyGroup, front: readonly string[]): ArmyGroup {
  if (front.length === group.front.length && front.every((id, i) => id === group.front[i])) return group;
  return { ...(group.loan !== undefined && front.includes(group.loan) ? group : paidOff(group)), front };
}

/**
 * Units that were sent ahead to the start of an arrow are free again when that is no longer on loan, or when the enemy has come
 * between: otherwise they would attack there all by themselves. Where their army has the start for itself now, they march on.
 */
export function freeSent(before: CampaignState, state: CampaignState): CampaignState {
  const starts = new Map(before.groups.flatMap(({ id, loan }) => (loan === undefined ? [] : [[id, loan] as const])));
  if (starts.size === 0) return state;
  // They may just have been put into another army.
  const sentBy = new Map(before.units.map(({ id, group }) => [id, group]));
  const groups = new Map(state.groups.map((group) => [group.id, group]));
  let changed = false;
  const units = state.units.map((unit) => {
    const { id, side, group: army, byHand, path } = unit;
    const start = starts.get(sentBy.get(id) ?? '');
    if (start === undefined || !byHand || path.at(-1) !== start) return unit;
    const group = groups.get(army ?? '');
    const open = path.every((next) => areFriends(state, side, state.holders[next]!));
    if (open && group?.loan === start) return unit;
    changed = true;
    return open && group?.front.includes(start) ? { ...unit, byHand: false } : { ...unit, byHand: false, path: [], covered: 0 };
  });
  return changed ? { ...state, units } : state;
}

/**
 * After every tick, and after orders that change wars or alliances: who has arrived takes over what was on loan. When land, wars
 * or alliances have changed, however that came about, plans with nothing left to do end, the armies leave what is no front any
 * more, arrows whose start is lost get a new one, and what has become front without an army goes to the closest that takes recruits.
 */
export function lookAfterFronts(before: CampaignState, state: CampaignState, world: World, events: CampaignEvent[]): CampaignState {
  if (state.groups.length === 0) return state;
  if (state.groups.some(({ loan }) => loan !== undefined)) state = { ...state, groups: endLoans(state, world) };
  return freeSent(before, followWar(before, state, world, events));
}

function followWar(before: CampaignState, state: CampaignState, world: World, events: CampaignEvent[]): CampaignState {
  if (before.holders === state.holders && before.wars === state.wars && before.factions === state.factions) return state;
  // Only what this change has cut off: an army whose player has taken the start out of its front stays where it was put.
  const hadStart = (id: string) => before.groups.some((one) => one.id === id && one.running && one.plan?.type === 'arrow' && hasStart(before, world, one));
  const restart = (group: ArmyGroup) => (hasStart(state, world, group) ? group : startArrow(state, world, withoutLoan(group)));
  let groups: readonly ArmyGroup[] = state.groups.map((group) => {
    const { id, side, plan } = group;
    const next = withFront(group, stillToGuard(state, world, side, group.front));
    if (!plan || !isDone(state, side, plan)) return hadStart(id) ? restart(next) : next;
    const last = plan.provinces.findLast((one) => areFriends(state, side, state.holders[one]!))!;
    events.push({ type: 'planDone', side, group: id, province: last });
    return { ...withoutLoan(next), plan: null, running: false };
  });
  for (const side of new Set(groups.map((group) => group.side))) groups = coverFront(before, { ...state, groups }, world, side);
  return { ...state, groups };
}

/**
 * Gives the front provinces of a side that have lost their army or become front just now to the closest one that takes recruits, if
 * it can walk there. What had no army before was left out on purpose, so that others are stronger.
 */
function coverFront(before: CampaignState, state: CampaignState, world: World, side: string): readonly ArmyGroup[] {
  const own = state.groups.filter((group) => group.side === side);
  const covered = new Set(own.flatMap(({ front }) => front));
  let open = frontProvinces(state, world, side).filter((id) => state.holders[id] === side && !covered.has(id));
  if (open.length === 0) return state.groups;
  const guarded = new Set(before.groups.filter((group) => group.side === side).flatMap(ownFront));
  const leftOut = new Set(frontProvinces(before, world, side).filter((id) => before.holders[id] === side && !guarded.has(id)));
  open = open.filter((id) => !leftOut.has(id));
  return shareOut(state, world, side, open);
}

/** Gives provinces that no army looks after to the closest ones that take recruits. */
export function shareOut(state: CampaignState, world: World, side: string, open: readonly string[]): readonly ArmyGroup[] {
  const armies = state.groups.filter((group) => group.side === side && group.recruits).map(({ id, front }) => ({
    id,
    size: front.length,
    more: [] as string[],
    // Where it is now, so that it does not creep along a coast province by province. One without a front is where its units are.
    places: new Set(front.length > 0 ? front : state.units.filter(({ group }) => group === id).map(({ province }) => province)),
  }));
  for (const place of open) {
    const steps = stepsOnFoot(state, world, side, place);
    const far = ({ places }: (typeof armies)[number]) => Math.min(...[...places].map((id) => steps.get(id) ?? NEVER));
    // An army with a long front only takes it when no other is near.
    const [closest] = armies.filter((army) => far(army) <= REACH).toSorted((a, b) =>
      Number(a.size >= SECTOR) - Number(b.size >= SECTOR) || far(a) - far(b) || a.size - b.size);
    if (!closest) continue;
    closest.size++;
    closest.more.push(place);
  }
  return state.groups.map((group) => takeOver(group, armies.find(({ id }) => id === group.id)?.more ?? []));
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
