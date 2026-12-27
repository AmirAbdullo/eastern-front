import { applyOrder } from '../core/campaign/orders';
import { stepsTo } from '../core/campaign/route';
import type { ArmyGroup, CampaignState, CampaignUnit, Order, World } from '../core/campaign/types';
import { isWing } from '../core/campaign/world';

/*
 * What the buttons on the army cards do. Each of them gives a few of the usual orders one after the other, so the rules of the
 * game have the last word, and nothing here can do what the player could not do by hand. All of them return the state after
 * that, or null when there is nothing to do.
 */

/** Units without an army join one that is at most so many provinces away. */
const NEARBY = 5;
const FAR = 1e6;

const stateAfter = (state: CampaignState, world: World, side: string, order: Order): CampaignState => applyOrder(state, world, side, order).state;

/** An order that may not be possible any more, such as a plan that starts too far away now. */
function tryOrder(state: CampaignState, world: World, side: string, order: Order): CampaignState {
  try {
    return stateAfter(state, world, side, order);
  } catch (error) {
    if ((error as Error).name !== 'IllegalActionError') throw error;
    return state;
  }
}

const membersOf = (state: CampaignState, id: string): CampaignUnit[] => state.units.filter(({ group }) => group === id);

const farthest = (steps: ReturnType<typeof stepsTo>, ids: readonly string[]): string =>
  ids.reduce((best, id) => ((steps.get(id) ?? FAR) > (steps.get(best) ?? FAR) ? id : best));

/** The front of an army from one end to the other, and how far a province is along it. */
function along(world: World, front: readonly string[]): (id: string) => number {
  const start = farthest(stepsTo(world, [front[0]!]), front);
  const [from, to] = [stepsTo(world, [start]), stepsTo(world, [farthest(stepsTo(world, [start]), front)])];
  return (id) => (from.get(id) ?? FAR) - (to.get(id) ?? FAR);
}

/** Every second one of each type, so that both halves get some of all. */
function everySecond(units: readonly CampaignUnit[]): CampaignUnit[] {
  return Object.values(Object.groupBy(units, ({ type }) => type)).flat()
    .toSorted((a, b) => a!.type.localeCompare(b!.type)).filter((_, i) => i % 2 === 1).map((unit) => unit!);
}

/** Cuts an army and its front in two. The new one gets the plan and the stance of the old one, and is the last in the list. */
export function splitArmy(state: CampaignState, world: World, { id, side, front, plan, running, stance, recruits }: ArmyGroup): CampaignState | null {
  const units = membersOf(state, id);
  if (units.length < 2) return null;
  const canCut = front.length > 1;
  const place = canCut ? along(world, front) : () => 0;
  const ordered = front.toSorted((a, b) => place(a) - place(b));
  const half = ordered.slice(Math.ceil(ordered.length / 2));
  const ground = units.filter((unit) => !isWing(world, unit));
  // Whoever stands at the other half of the front goes there. In the middle, both get some of every type.
  const byPlace = ground.toSorted((a, b) => place(a.province) - place(b.province) || a.type.localeCompare(b.type) || a.number - b.number);
  const leaving = [
    ...(canCut ? byPlace.slice(Math.ceil(byPlace.length / 2)) : everySecond(ground)),
    ...everySecond(units.filter((unit) => isWing(world, unit))),
  ];
  if (leaving.length === 0 || leaving.length === units.length) return null;
  let next = stateAfter(state, world, side, { type: 'assign', unitIds: leaving.map((unit) => unit.id), group: 'new' });
  const group = next.units.find((unit) => unit.id === leaving[0]!.id)!.group!;
  if (half.length > 0) next = tryOrder(next, world, side, { type: 'front', group, provinces: half });
  if (plan) next = tryOrder(next, world, side, { type: 'plan', group, plan });
  // The old one looks for its way anew, because its arrow may have started where the new one stands now.
  if (plan && running) for (const again of [false, true]) next = tryOrder(next, world, side, { type: 'manage', group: id, stance, recruits, running: again });
  return tryOrder(next, world, side, { type: 'manage', group, stance, recruits, ...(plan ? { running } : {}) });
}

/** Puts several armies into the biggest of them. If that one has no plan, it takes over the one of the biggest that has. */
export function mergeArmies(state: CampaignState, world: World, side: string, ids: readonly string[]): { state: CampaignState; into: string } | null {
  const [into, ...others] = ids.toSorted((a, b) => membersOf(state, b).length - membersOf(state, a).length);
  const units = others.flatMap((id) => membersOf(state, id));
  if (into === undefined || units.length === 0) return null;
  const armies = [into, ...others].map((id) => state.groups.find((group) => group.id === id)!);
  let next = stateAfter(state, world, side, { type: 'assign', unitIds: units.map(({ id }) => id), group: into });
  const heir = armies[0]!.plan ? undefined : armies.find(({ plan }) => plan !== null);
  if (heir) {
    const { stance, recruits } = armies[0]!;
    next = tryOrder(next, world, side, { type: 'plan', group: into, plan: heir.plan! });
    next = tryOrder(next, world, side, { type: 'manage', group: into, stance, recruits, running: heir.running });
  }
  return { state: next, into };
}

export interface Tidied {
  readonly state: CampaignState;
  /** How many units came in, and how many went to the armies at whose front they stood. */
  readonly joined: number;
  readonly left: number;
}

/** Puts an army in order: units nearby that nobody leads come in, and those that stand at another army's front go over to that one. */
export function reorganizeArmy(state: CampaignState, world: World, group: ArmyGroup): Tidied | null {
  const { id, side, front } = group;
  const units = membersOf(state, id);
  const places = front.length > 0 ? front : [...new Set(units.map(({ province }) => province))];
  if (places.length === 0) return null;
  const own = state.groups.filter((one) => one.side === side);
  const home = stepsTo(world, places);
  const away = own.filter((one) => one.id !== id && one.front.length > 0).map((one) => stepsTo(world, one.front));
  const joining = state.units.filter((unit) => {
    if (unit.side !== side || unit.group !== null || unit.byHand || isWing(world, unit)) return false;
    const steps = home.get(unit.province) ?? FAR;
    return steps <= NEARBY && away.every((other) => steps <= (other.get(unit.province) ?? FAR));
  });
  const going = new Map<string, string[]>();
  for (const unit of units) {
    if (unit.byHand || isWing(world, unit) || front.includes(unit.province)) continue;
    const host = own.find((one) => one.id !== id && one.front.includes(unit.province));
    if (host) going.set(host.id, [...(going.get(host.id) ?? []), unit.id]);
  }
  const left = [...going.values()].reduce((sum, { length }) => sum + length, 0);
  // Somebody has to stay.
  if (left >= units.length + joining.length) going.clear();
  if (joining.length === 0 && going.size === 0) return null;
  let next = state;
  if (joining.length > 0) next = stateAfter(next, world, side, { type: 'assign', unitIds: joining.map((unit) => unit.id), group: id });
  for (const [to, unitIds] of going) next = stateAfter(next, world, side, { type: 'assign', unitIds, group: to });
  return { state: next, joined: joining.length, left: going.size > 0 ? left : 0 };
}
