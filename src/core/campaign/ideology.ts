import { IllegalActionError } from '../actions';
import { driftOf, isBarred, isMet, treeOf } from './focus';
import { refit } from './industry';
import { makePeace } from './peace';
import { enemiesOf, goBack, isInDisorder, mainRegion, shareLost, trusted } from './politics';
import { consequenceOf, decisionsOf } from './story';
import type {
  AdviserDef, Amounts, CampaignEvent, CampaignState, FocusEffect, Ideology, Influence, Politics, Reason, Support, WayOfChange, World,
} from './types';
import {
  areEnemies, areFriends, contactsOf, dayOf, isAtWar, isThere, pairOf, provinceDef, regionOf, ruleOf, sizeOf, ticksPerDay,
} from './world';

/*
 * What the people of a country want, and who governs them. Support moves a little every day, for reasons that a player can read:
 * `causesOf` lists them, and the day step adds up the same list. Nothing here is left to chance. With a majority against it, a
 * government has to go. All numbers are in `rules.politics`, and IDEOLOGY.md explains them.
 */

export const ideologies: readonly Ideology[] = ['democratic', 'fascist', 'communist', 'neutral'];

const DAYS = 30;
/** Nobody disappears altogether. */
const LEAST = 1;

/** What a country is like about which nothing is written down. */
const plain = (rule: Ideology): Support =>
  Object.fromEntries(ideologies.map((id) => [id, id === rule ? 64 : 12])) as Record<Ideology, number>;


/** The governments on the first day. A campaign that is only about the war has none. */
export function startPolitics(world: World): Readonly<Record<string, Politics>> {
  const { ideologies: rules, sides, support = {}, roots = {} } = world.scenario;
  if (!rules) return {};
  return Object.fromEntries(sides.map((side) => {
    const rule = rules[side] ?? 'neutral';
    const now = support[side] ?? roots[side] ?? plain(rule);
    return [side, { rule, support: now, roots: roots[side] ?? now, advisers: [], crisis: null, war: null, unrest: 0, since: null, lostThen: 0 }];
  }));
}

/** The governments that history has brought by a tick, for a campaign that ran until then without any. Nothing else changes with them. */
export function pastPolitics(world: World, tick: number): Readonly<Record<string, Politics>> {
  const { startDate, upheavals = [] } = world.scenario;
  const { honeymoon, settled } = world.rules.politics;
  const tickOn = (day: string): number => ((Date.parse(day) - Date.parse(startDate)) / 86_400_000) * ticksPerDay(world);
  const politics: Record<string, Politics> = { ...startPolitics(world) };
  for (const { side, on, to, until, mood, below } of upheavals) {
    const own = politics[side];
    if (!own || own.rule === to || tickOn(on) > tick || own.support[own.rule] >= below) continue;
    const stirred = swayed(own.support, to, mood);
    const since = tickOn(until ?? on);
    if (since > tick) {
      politics[side] = { ...own, support: stirred, war: { to, since: tickOn(on), until: since, help: {} } };
      continue;
    }
    const support = swayed(stirred, to, honeymoon);
    const roots = Object.fromEntries(ideologies.map((id) => [id, own.roots[id] * (1 - settled) + support[id] * settled])) as Record<Ideology, number>;
    politics[side] = { ...own, rule: to, support, roots, since };
  }
  return politics;
}

/** More support for some ideas, or less. The others lose or gain it in proportion to what they have. */
export function swayed(support: Support, ideology: Ideology, by: number): Support {
  const now = Math.min(Math.max(support[ideology] + by, LEAST), 100 - 3 * LEAST);
  const share = (100 - now) / Math.max(100 - support[ideology], 1e-9);
  const next: Record<Ideology, number> = { ...support, [ideology]: now };
  let short = 0;
  for (const id of ideologies) {
    if (id === ideology) continue;
    next[id] = Math.max(support[id] * share, LEAST);
    short += next[id] - support[id] * share;
  }
  // Whoever is at the bottom is held up by the biggest of the others.
  if (short > 0) {
    const [top] = ideologies.filter((id) => id !== ideology).toSorted((a, b) => next[b] - next[a]);
    next[top!] -= short;
  }
  return next;
}

/** How near two kinds of government are to each other, from 0 to 1. */
export const kinOf = ({ rules }: World, a: Ideology, b: Ideology): number => (a === b ? 1 : rules.politics.kin[pairOf(a, b)] ?? 0);

export const isMajority = ({ rules }: World, share: number): boolean => share >= rules.politics.majority;

/** The ideas with the most support, apart from those of the government. */
export function rivalOf({ rule, support }: Politics): Ideology {
  return ideologies.filter((id) => id !== rule).reduce((a, b) => (support[b] > support[a] ? b : a));
}

const withPolitics = (state: CampaignState, side: string, change: Partial<Politics>): CampaignState =>
  ({ ...state, politics: { ...state.politics, [side]: { ...state.politics[side]!, ...change } } });

/* ---------- Why support moves ---------- */

export interface Cause {
  readonly id: 'focus' | 'adviser' | 'government' | 'exhaustion' | 'neighbor' | 'campaign' | 'roots';
  /** The adviser or the country it comes from. */
  readonly about?: string;
  readonly ideology: Ideology;
  /** Points a month. */
  readonly by: number;
}

const near = new WeakMap<object, ReadonlySet<string>>();

/** Whether two countries hold land next to each other, not across water. */
export function isNextTo(state: Pick<CampaignState, 'holders'>, world: World, a: string, b: string): boolean {
  let pairs = near.get(state.holders);
  if (!pairs) {
    const found = new Set<string>();
    for (const [one, other] of contactsOf(state, world)) {
      if (!provinceDef(world, one).sea?.includes(other)) found.add(pairOf(state.holders[one]!, state.holders[other]!));
    }
    near.set(state.holders, (pairs = found));
  }
  return pairs.has(pairOf(a, b));
}

const isGreat = ({ scenario }: World, side: string): boolean => scenario.majors?.includes(side) ?? false;

/** How much bigger one army is, from 0 to 1. */
function weight(state: CampaignState, a: string, b: string): number {
  const [one, other] = [sizeOf(state, a), sizeOf(state, b)];
  return one / Math.max(one + other, 1);
}

/** The advisers who have found their way around. */
const activeAdvisers = (state: CampaignState, world: World, side: string): readonly (readonly [string, AdviserDef])[] => {
  const { advisers, settleDays } = world.rules.politics;
  return (state.politics[side]?.advisers ?? []).flatMap(({ id, since }) =>
    (state.tick - since >= settleDays * ticksPerDay(world) && advisers[id] ? [[id, advisers[id]] as const] : []));
};

const sumFor = (state: CampaignState, world: World, side: string, what: 'production' | 'shield' | 'calm' | 'reach'): number =>
  activeAdvisers(state, world, side).reduce((sum, [, def]) => sum + (def[what] ?? 0), 0);

/** How tired of the war a country is: 0 in peace. A new government is only blamed for what comes after it. */
export function exhaustionOf(state: CampaignState, world: World, side: string): number {
  const { exhaustion } = world.rules.politics;
  const { majors, capitals } = world.scenario;
  const enemies = enemiesOf(state, side).filter((id) => isThere(state, world, id));
  if (enemies.length === 0) return 0;
  const { since, lostThen } = state.politics[side] ?? { since: null, lostThen: 0 };
  const great = enemies.filter((id) => majors?.includes(id) ?? true);
  // Wars of the start have no date, so they count from the first day.
  const from = Math.max(Math.min(...great.map((id) => state.begun[pairOf(side, id)] ?? 0)), since ?? 0);
  const time = Math.min(Math.max(state.tick - from, 0) / ticksPerDay(world) / DAYS / exhaustion.months, exhaustion.time);
  const calm = Math.max(1 - sumFor(state, world, side, 'calm'), 0);
  if (!enemies.some((id) => state.attackers[pairOf(side, id)] === side)) return time * exhaustion.attacked * calm;
  const capital = capitals?.[side];
  const lost = capital !== undefined && lostThen < 1 && enemies.includes(state.holders[capital]!);
  const land = Math.max(shareLost(state, world, side) - lostThen, 0);
  return Math.min(time + exhaustion.land * land + (lost ? exhaustion.capital : 0), exhaustion.most) * calm;
}

/** How much a country can do for its ideas in another one, from 0 to 1. */
export function leverageOf(state: CampaignState, world: World, by: string, on: string): number {
  const { campaign, resist } = world.rules.politics;
  const reach = areFriends(state, by, on) || isNextTo(state, world, by, on) ? 1 : campaign.far;
  const trust = 1 + (state.trust[pairOf(by, on)] ?? 0) / 200;
  const guarded = Math.max(1 - sumFor(state, world, on, 'shield'), 0) * (isGreat(world, on) ? resist : 1);
  return Math.min(weight(state, by, on) * reach * trust * (1 + sumFor(state, world, by, 'reach')) * guarded, 1);
}

/** Everything that moves the support in a country now, in points a month. While others occupy all of it, nothing does. */
export function causesOf(state: CampaignState, world: World, side: string): Cause[] {
  const own = state.politics[side];
  // In a civil war everybody has taken a side. What counts then is in `campsOf`.
  if (!own || own.war || state.fallen.includes(side)) return [];
  const { rule, support, roots } = own;
  const { politics } = world.rules;
  const causes: Cause[] = [];
  const add = (id: Cause['id'], ideology: Ideology, by: number, about?: string) => {
    if (Math.abs(by) > 0.005) causes.push({ id, ideology, by, ...(about !== undefined && { about }) });
  };
  for (const [ideology, by] of Object.entries(driftOf(state, world, side))) add('focus', ideology as Ideology, by);
  for (const [id, { drift = {} }] of activeAdvisers(state, world, side)) {
    for (const [ideology, by] of Object.entries(drift)) add('adviser', ideology as Ideology, by, id);
  }
  if (rule !== 'democratic') add('government', rule, politics.incumbent);
  add('exhaustion', rule, -exhaustionOf(state, world, side) * politics.exhaustion.cost);

  const shield = Math.max(1 - sumFor(state, world, side, 'shield'), 0) * (isGreat(world, side) ? politics.resist : 1);
  const neighbors = (world.scenario.majors ?? []).filter((id) =>
    id !== side && isThere(state, world, id) && !areEnemies(state, side, id) && isNextTo(state, world, side, id));
  const pushes = neighbors.map((id) => politics.neighbor.push * weight(state, id, side) * shield);
  const all = pushes.reduce((sum, by) => sum + by, 0);
  neighbors.forEach((id, i) => add('neighbor', ruleOf(state, id), pushes[i]! * Math.min((politics.neighbor.most * shield) / Math.max(all, 1e-9), 1), id));
  for (const { by, on } of state.influence) {
    if (on === side) add('campaign', ruleOf(state, by), politics.campaign.push * leverageOf(state, world, by, on), by);
  }
  // These four add up to nothing, so none of them can be left out, however small.
  for (const ideology of ideologies) causes.push({ id: 'roots', ideology, by: (roots[ideology] - support[ideology]) * politics.roots });
  return causes;
}

/** What all of that comes to for each kind of ideas, in points a month. */
export function trendOf(state: CampaignState, world: World, side: string): Support {
  const own = state.politics[side]!;
  const next = moved(own, causesOf(state, world, side), 1);
  return Object.fromEntries(ideologies.map((id) => [id, next[id] - own.support[id]])) as Record<Ideology, number>;
}

function moved(own: Politics, causes: readonly Cause[], months: number): Support {
  const push: Partial<Record<Ideology, number>> = {};
  const next: Record<Ideology, number> = { ...own.support };
  let tired = 0;
  for (const { id, ideology, by } of causes) {
    // The way back adds up to nothing by itself, so nobody has to make room for it.
    if (id === 'roots') next[ideology] += by * months;
    else if (id === 'exhaustion') tired -= by * months;
    else push[ideology] = (push[ideology] ?? 0) + by * months;
  }
  let support: Support = next;
  for (const id of ideologies) if (push[id]) support = swayed(support, id, push[id]);
  // Who has had enough of the government goes to whoever is most likely to replace it.
  if (tired > 0) {
    const rival = rivalOf({ ...own, support });
    const gone = Math.min(tired, Math.max(support[own.rule] - LEAST, 0));
    support = { ...support, [own.rule]: support[own.rule] - gone, [rival]: support[rival] + gone };
  }
  const total = ideologies.reduce((all, id) => all + support[id], 0);
  return Object.fromEntries(ideologies.map((id) => [id, (support[id] * 100) / total])) as Record<Ideology, number>;
}

/** What disorder, advisers and campaigns abroad leave of the output of a country. */
export function workShare(state: CampaignState, world: World, side: string): number {
  const own = state.politics[side];
  if (!own) return 1;
  const { politics } = world.rules;
  const abroad = state.influence.reduce((sum, { by }) => sum + (by === side ? politics.campaign.cost : 0), 0);
  const order = own.war ? politics.civilWar.output : own.unrest > state.tick ? politics.unrest.output : 1;
  return order * Math.max(1 + sumFor(state, world, side, 'production') - abroad, 0.1);
}

/** What disorder leaves of the rest that its troops get. */
export function restShare(state: Pick<CampaignState, 'politics' | 'tick'>, world: World, side: string): number {
  const own = state.politics[side];
  if (!own) return 1;
  const { civilWar, unrest } = world.rules.politics;
  return own.war ? civilWar.rest : own.unrest > state.tick ? unrest.rest : 1;
}

/* ---------- Another government ---------- */

/** Whether an enemy holds the capital. Then nobody fights about the government: it is a coup, or nothing. */
function hasLostCapital(state: CampaignState, world: World, side: string): boolean {
  const holder = state.holders[world.scenario.capitals?.[side] ?? ''];
  return holder !== undefined && areEnemies(state, side, holder);
}

/** How the government of a country would give way to another one now. Only a majority wins a vote. */
export function wayOf(state: CampaignState, world: World, side: string, to: Ideology): WayOfChange {
  const { rule, support } = state.politics[side]!;
  const { majority, stand } = world.rules.politics;
  const wins = support[to] >= majority;
  if (wins && rule === 'democratic' && shareLost(state, world, side) === 0) return 'referendum';
  if (support[rule] >= stand && !hasLostCapital(state, world, side)) return 'civilWar';
  return wins && to === 'democratic' && !isAtWar(state, world, side) ? 'referendum' : 'coup';
}

/** How a crisis ends when its time is up. A government that has let it come to this does not fight. */
export function endOfCrisis(state: CampaignState, world: World, side: string, to: Ideology): WayOfChange {
  const way = wayOf(state, world, side, to);
  return way === 'civilWar' ? 'coup' : way;
}

/** The change itself, or the civil war about it. */
export function bringIn(state: CampaignState, world: World, side: string, to: Ideology, way: WayOfChange, events: CampaignEvent[], by?: string): CampaignState {
  return way === 'civilWar' ? riseUp(state, world, side, to, null, events) : changeRule(state, world, side, to, way, events, by);
}

/** A country falls out with itself, until a day or for as long as the rules say. */
function riseUp(state: CampaignState, world: World, side: string, to: Ideology, until: string | null, events: CampaignEvent[]): CampaignState {
  const days = until === null ? world.rules.politics.civilWar.days
    : (Date.parse(until) - Date.parse(dayOf(world, state.tick))) / 86_400_000;
  events.push({ type: 'civilWar', side, to });
  return withPolitics(state, side, { crisis: null, war: { to, since: state.tick, until: state.tick + days * ticksPerDay(world), help: {} } });
}

/** What so many deliveries of arms from one country are worth. Below zero they went to the government. */
const worthOf = ({ rules }: World, count: number): number =>
  Math.sign(count) * rules.politics.civilWar.help.slice(0, Math.abs(count)).reduce((all, by) => all + by, 0);

/** What speaks for the rebels in a civil war, and against them. Above zero they win. */
export function campsOf(state: CampaignState, world: World, side: string): Reason[] {
  const { rule, support, war } = state.politics[side]!;
  if (!war) return [];
  const { army, most } = world.rules.politics.civilWar;
  const help = Object.values(war.help).reduce((all, count) => all + worthOf(world, count), 0);
  return [
    { id: 'rebels', weight: support[war.to] },
    { id: 'government', weight: -support[rule] },
    { id: 'army', weight: army[war.to] - army[rule] },
    { id: 'abroad', weight: Math.min(Math.max(help, -most), most) },
  ].filter((reason) => reason.weight !== 0);
}

const sum = (reasons: readonly Reason[]): number => reasons.reduce((all, reason) => all + reason.weight, 0);

function endWar(state: CampaignState, world: World, side: string, won: boolean, events: CampaignEvent[]): CampaignState {
  const { rule, war } = state.politics[side]!;
  const { loss } = world.rules.politics.civilWar;
  events.push({ type: 'civilWar', side, to: war!.to, won });
  state = {
    ...withPolitics(state, side, { war: null }),
    units: state.units.map((unit) => (unit.side === side ? { ...unit, hp: unit.hp * (1 - loss) } : unit)),
  };
  if (won) return changeRule(state, world, side, war!.to, 'civilWar', events);
  // Whoever has won sits firmly.
  const { honeymoon, unrest } = world.rules.politics;
  return withPolitics(state, side, { support: swayed(state.politics[side]!.support, rule, honeymoon), unrest: state.tick + unrest.civilWar * ticksPerDay(world) });
}

/** What no government does for one it has just thrown out: wars, conquests, and the friends of the others. */
const OLD_PLANS: ReadonlySet<FocusEffect['type']> = new Set(['war', 'annex', 'take', 'invite', 'join', 'enterWars', 'aim', 'guarantee']);
const isOldPlan = (effect: FocusEffect): boolean => OLD_PLANS.has(effect.type === 'as' ? effect.effect.type : effect.type);

/** Drops what the old government had under way and the new one does not want. */
function dropPlans(state: CampaignState, world: World, side: string): CampaignState {
  const own = state.focus[side];
  const def = own?.current ? treeOf(world, side)[own.current] : undefined;
  if (def && (def.effects.some(isOldPlan) || isBarred(state, world, side, def.when ?? []))) {
    state = { ...state, focus: { ...state.focus, [side]: { ...own!, current: null, days: 0 } } };
  }
  const story = state.story[side];
  if (!story) return state;
  const decisions = decisionsOf(world, side);
  return { ...state, story: { ...state.story, [side]: {
    ...story,
    pending: story.pending.filter((one) => !consequenceOf(world, side, one)?.effects.some(isOldPlan)),
    open: story.open.filter(({ id }) => (decisions[id]?.when ?? []).every((condition) => isMet(state, world, side, condition))),
  } } };
}

/**
 * A new kind of government. It has its own friends: it leaves a faction that stands for the opposite. A small country is out of the
 * war with that. A great one has to talk to its enemies, unless it cannot go on: then the guns fall silent where they stand.
 */
export function changeRule(
  state: CampaignState, world: World, side: string, to: Ideology, way: WayOfChange, events: CampaignEvent[], by?: string,
): CampaignState {
  const own = state.politics[side];
  if (!own || own.rule === to) return state;
  const { honeymoon, unrest, advisers, settled, exhaustion, thanks } = world.rules.politics;
  const { blocs = {}, majors = [], sides } = world.scenario;
  const isBroken = exhaustionOf(state, world, side) >= exhaustion.broken;
  events.push({ type: 'regime', side, from: own.rule, to, way, ...(by !== undefined && { by }) });
  const support = swayed(own.support, to, honeymoon);
  state = withPolitics(state, side, {
    rule: to, crisis: null, war: null, support,
    roots: Object.fromEntries(ideologies.map((id) => [id, own.roots[id] * (1 - settled) + support[id] * settled])) as Record<Ideology, number>,
    since: state.tick, lostThen: shareLost(state, world, side),
    unrest: state.tick + unrest[way] * ticksPerDay(world),
    // Those who worked for the old ideas have to go with them.
    advisers: own.advisers.filter(({ id }) => Object.keys(advisers[id]?.drift ?? {}).every((ideology) => ideology === to)),
  });
  state = {
    ...state,
    // Nobody campaigns abroad for what has just been voted out, and nobody has to win over a friend.
    influence: state.influence.filter((one) => one.by !== side && (one.on !== side || ruleOf(state, one.by) !== to)),
    // Its word was that of the others, and theirs was given to them.
    guarantees: state.guarantees.filter((promise) => {
      const [giver, taker] = promise.split('|') as [string, string];
      return giver !== side && (taker !== side || kinOf(world, ruleOf(state, giver), to) >= 0.5);
    }),
  };
  state = dropPlans(state, world, side);
  const faction = state.factions[side];
  const bloc = faction === undefined ? undefined : blocs[faction];
  const leaves = bloc !== undefined && (kinOf(world, bloc, to) < 0.5 || isBroken);
  if (leaves) state = leaveFaction(state, world, side, events);
  if (isBroken || (leaves && !isGreat(world, side))) {
    // The great ones first, because they sign for the others.
    for (const other of [...sides].toSorted((a, b) => Number(isGreat(world, b)) - Number(isGreat(world, a)))) {
      if (!areEnemies(state, side, other) || !isThere(state, world, other) || !isThere(state, world, side)) continue;
      state = makePeace(state, world, side, other, isGreat(world, side) ? 'lines' : 'before', events);
    }
  }
  // It answers for what is lost from here on, and not for what the peace has brought back.
  state = withPolitics(state, side, { lostThen: shareLost(state, world, side) });
  const kin = by ?? majors.find((id) => id !== side && blocs[state.factions[id] ?? ''] === to && isThere(state, world, id));
  if (kin !== undefined) state = trusted(state, side, kin, by === undefined ? thanks[1] : thanks[0]);
  return refit(state, world);
}

/** Leaves a faction. Everybody takes back what belongs to them, and goes home. */
export function leaveFaction(state: CampaignState, world: World, side: string, events: CampaignEvent[]): CampaignState {
  const faction = state.factions[side];
  if (faction === undefined) return state;
  const wasFriend = (id: string) => id !== side && state.factions[id] === faction;
  const owners = { ...state.owners };
  for (const region in owners) {
    const [owner, home] = [owners[region]!, state.homes[region]!];
    if ((owner === side && wasFriend(home) && isThere(state, world, home)) || (wasFriend(owner) && home === side)) owners[region] = home;
  }
  const holders = { ...state.holders };
  const moved = new Set<string>();
  for (const id in holders) {
    const [holder, owner] = [holders[id]!, owners[regionOf(world, id)]!];
    if (holder === owner || !((holder === side && wasFriend(owner)) || (owner === side && wasFriend(holder)))) continue;
    holders[id] = owner;
    moved.add(id);
  }
  const { [side]: _, ...factions } = state.factions;
  events.push({ type: 'left', side, faction });
  const next: CampaignState = {
    ...state, factions, owners, holders,
    training: state.training.filter((order) => owners[order.region] === order.side),
    // What was planned together is off.
    pledges: state.pledges.filter((pledge) => ![pledge.by, pledge.to].includes(side)),
  };
  const strangers = new Set(next.units.flatMap((unit) => (areFriends(next, next.holders[unit.province]!, unit.side) ? [] : [unit.province])));
  const back = new Map(goBack(next, world, strangers).map((unit) => [unit.id, unit]));
  const units = next.units.flatMap((unit) => {
    // Whoever has no way on foot comes home by sea or rail, and needs a while to recover.
    const at = back.has(unit.id) ? null : mainRegion(next, world, unit.side);
    const now = back.get(unit.id) ?? (at === null ? null : { ...unit, province: at, path: [], covered: 0, dug: 0, org: Math.min(unit.org, 20) });
    if (!now) return [];
    // Only the split has closed ways: the land of an enemy is where an attack is meant to go.
    const isClosed = (id: string) => !areFriends(next, next.holders[id]!, now.side) && !areEnemies(next, next.holders[id]!, now.side);
    return [now.path.some(isClosed) ? { ...now, path: [], covered: 0 } : now];
  });
  return {
    ...next, units,
    battles: Object.fromEntries(Object.entries(next.battles).filter(([id, { attacker, defender }]) => !moved.has(id) && areEnemies(next, attacker, defender))),
    groups: next.groups.map((group) => (group.side === side || wasFriend(group.side) ? { ...group, plan: null, running: false } : group)),
  };
}

/* ---------- What a government can do ---------- */

/** Why a government cannot be changed from inside now, or null when it can. */
export function reformProblem(state: CampaignState, world: World, side: string, to: Ideology): 'same' | 'occupied' | 'busy' | 'support' | null {
  const own = state.politics[side];
  if (!own || own.rule === to) return 'same';
  if (state.fallen.includes(side) || !isThere(state, world, side)) return 'occupied';
  if (own.war || own.crisis || own.unrest > state.tick) return 'busy';
  return own.support[to] >= world.rules.politics.push ? null : 'support';
}

export function reform(state: CampaignState, world: World, side: string, to: Ideology, events: CampaignEvent[]): CampaignState {
  if (reformProblem(state, world, side, to)) throw new IllegalActionError('The country is not ready for that');
  return bringIn(state, world, side, to, wayOf(state, world, side, to), events);
}

/** Why a government cannot fight the majority, or null when it can: an elected one may not, and others need people and a capital. */
export function resistProblem(state: CampaignState, world: World, side: string): 'calm' | 'law' | 'capital' | 'weak' | null {
  const own = state.politics[side];
  if (!own?.crisis) return 'calm';
  if (own.rule === 'democratic') return 'law';
  if (hasLostCapital(state, world, side)) return 'capital';
  return own.support[own.rule] >= world.rules.politics.lastStand ? null : 'weak';
}

export function resist(state: CampaignState, world: World, side: string, events: CampaignEvent[]): CampaignState {
  if (resistProblem(state, world, side)) throw new IllegalActionError('There is nothing to hold on to');
  return riseUp(state, world, side, state.politics[side]!.crisis!.to, null, events);
}

/** Changes what the great powers that something is true of think of a country. */
function distrust(state: CampaignState, world: World, side: string, by: number, of: (great: string) => boolean): CampaignState {
  const all = (world.scenario.majors ?? []).filter((id) => id !== side && isThere(state, world, id) && of(id));
  return all.reduce((now, id) => trusted(now, side, id, by), state);
}

export function appointProblem(state: CampaignState, world: World, side: string, id: string): 'seat' | 'taken' | 'unknown' | null {
  const own = state.politics[side];
  const { advisers, seats } = world.rules.politics;
  if (!own || !Object.hasOwn(advisers, id)) return 'unknown';
  if (own.advisers.some((one) => one.id === id)) return 'taken';
  return own.advisers.length >= seats[isGreat(world, side) ? 0 : 1] ? 'seat' : null;
}

/** The tick from which on an adviser can be sent away. */
export const freeToGo = (world: World, since: number): number => since + world.rules.politics.stayDays * ticksPerDay(world);

export function appoint(state: CampaignState, world: World, side: string, id: string, out: boolean): CampaignState {
  const own = state.politics[side];
  if (!out) {
    if (appointProblem(state, world, side, id)) throw new IllegalActionError('There is no seat for them');
    const { trust = 0, drift = {} } = world.rules.politics.advisers[id]!;
    // Those who speak for the ideas of some great powers offend the others.
    const [ideas = own!.rule] = Object.keys(drift) as Ideology[];
    if (trust !== 0) state = distrust(state, world, side, trust, (great) => ruleOf(state, great) !== ideas);
    return withPolitics(state, side, { advisers: [...own!.advisers, { id, since: state.tick }] });
  }
  const seated = own?.advisers.find((one) => one.id === id);
  if (!seated || freeToGo(world, seated.since) > state.tick) throw new IllegalActionError('They stay for now');
  return withPolitics(state, side, { advisers: own!.advisers.filter((one) => one !== seated) });
}

export const campaignsBy = ({ influence }: Pick<CampaignState, 'influence'>, side: string): readonly Influence[] => influence.filter(({ by }) => by === side);

export function influenceProblem(state: CampaignState, world: World, side: string, on: string): 'country' | 'war' | 'same' | 'running' | 'civilWar' | 'most' | 'busy' | null {
  const own = state.politics[side];
  const { most } = world.rules.politics.campaign;
  if (!own || side === on || !isThere(state, world, on) || !isThere(state, world, side) || state.fallen.includes(on)) return 'country';
  if (areEnemies(state, side, on)) return 'war';
  if (state.influence.some((one) => one.by === side && one.on === on)) return 'running';
  if (state.politics[on]!.war) return 'civilWar';
  if (ruleOf(state, on) === own.rule) return 'same';
  if (own.war || own.unrest > state.tick) return 'busy';
  return campaignsBy(state, side).length >= most[isGreat(world, side) ? 0 : 1] ? 'most' : null;
}

export function influence(state: CampaignState, world: World, side: string, on: string, stop: boolean, events: CampaignEvent[]): CampaignState {
  if (stop) {
    if (!state.influence.some((one) => one.by === side && one.on === on)) throw new IllegalActionError('There is no campaign there');
  } else if (influenceProblem(state, world, side, on)) throw new IllegalActionError('That campaign cannot start now');
  events.push({ type: 'influence', by: side, on, stop });
  if (stop) return { ...state, influence: state.influence.filter((one) => one.by !== side || one.on !== on) };
  return { ...state, influence: [...state.influence, { by: side, on, since: state.tick }] };
}

/** What speaks for and against a coup that a country backs in another one. */
export function coupReasons(state: CampaignState, world: World, side: string, on: string): Reason[] {
  const { overthrow, majority } = world.rules.politics;
  const [own, target] = [ruleOf(state, side), state.politics[on]!];
  const guards = (world.scenario.majors ?? []).filter((id) =>
    id !== side && id !== on && isThere(state, world, id) && ruleOf(state, id) !== own &&
    (areFriends(state, id, on) || state.guarantees.includes(`${id}|${on}`)));
  return [
    { id: 'support', weight: target.support[own] - majority },
    { id: 'leverage', weight: leverageOf(state, world, side, on) * overthrow.leverage },
    { id: 'trust', weight: ((state.trust[pairOf(side, on)] ?? 0) / 100) * overthrow.trust },
    { id: 'worn', weight: exhaustionOf(state, world, on) * overthrow.worn },
    { id: 'guards', weight: -guards.length * overthrow.guard },
  ].filter((reason) => Math.abs(reason.weight) >= 0.05);
}

const canPay = (pool: Amounts, price: Amounts): boolean => Object.entries(price).every(([kind, count]) => (pool[kind] ?? 0) >= count);

function pay(state: CampaignState, side: string, price: Amounts): CampaignState {
  const own = state.industry[side]!;
  const pool = Object.fromEntries(Object.entries(own.pool).map(([kind, count]) => [kind, count - (price[kind] ?? 0)]));
  return { ...state, industry: { ...state.industry, [side]: { ...own, pool } } };
}

/** What a coup in a country takes: the bigger its army could be, the more. */
export function priceOf({ rules, scenario }: World, on: string): Amounts {
  const { arms, perMan } = rules.politics.overthrow;
  return Object.fromEntries(Object.entries(arms).map(([kind, count]) => [kind, Math.max(count, Math.round((scenario.men?.[on] ?? 0) * perMan))]));
}

const coupKey = (side: string): string => `${side}|coup`;

/** The tick from which on a country can back a coup in another one: some time after the last ones. */
export function coupFrom(state: CampaignState, world: World, side: string, on: string): number {
  const last = Math.max(state.politics[on]?.since ?? -Infinity, state.asked[coupKey(side)] ?? -Infinity);
  return last + world.rules.politics.overthrow.pause * ticksPerDay(world);
}

export function overthrowProblem(
  state: CampaignState, world: World, side: string, on: string,
): 'country' | 'campaign' | 'busy' | 'disorder' | 'pause' | 'support' | 'odds' | 'arms' | null {
  const target = state.politics[on];
  const { overthrow } = world.rules.politics;
  if (!target || !state.politics[side] || !isThere(state, world, on) || ruleOf(state, side) === target.rule || areEnemies(state, side, on)) return 'country';
  const running = state.influence.find((one) => one.by === side && one.on === on);
  if (!running || state.tick - running.since < overthrow.days * ticksPerDay(world)) return 'campaign';
  if (target.war) return 'busy';
  if (isInDisorder(state, side)) return 'disorder';
  if (coupFrom(state, world, side, on) > state.tick) return 'pause';
  if (target.support[ruleOf(state, side)] < overthrow.from) return 'support';
  if (sum(coupReasons(state, world, side, on)) < 0) return 'odds';
  return canPay(state.industry[side]!.pool, priceOf(world, on)) ? null : 'arms';
}

export function overthrow(state: CampaignState, world: World, side: string, on: string, events: CampaignEvent[]): CampaignState {
  if (overthrowProblem(state, world, side, on)) throw new IllegalActionError('It is not the time for that');
  state = pay(state, side, priceOf(world, on));
  state = { ...state, asked: { ...state.asked, [coupKey(side)]: state.tick } };
  // Those who stood with the old government will not forget it.
  state = distrust(state, world, side, -world.rules.politics.overthrow.guard, (id) => ruleOf(state, id) !== ruleOf(state, side));
  return changeRule(state, world, on, ruleOf(state, side), 'coup', events, side);
}

/** The key under which it is written down when a country last sent arms. */
const armsKey = (side: string, on: string): string => `${side}|${on}|arms`;

export function armProblem(state: CampaignState, world: World, side: string, on: string, rebels: boolean): 'country' | 'most' | 'pause' | 'arms' | null {
  const { again, arms, help } = world.rules.politics.civilWar;
  const war = state.politics[on]?.war;
  if (side === on || !war || !isThere(state, world, side) || areEnemies(state, side, on)) return 'country';
  const sent = war.help[side] ?? 0;
  // Whoever has helped one camp does not help the other.
  if (Math.abs(sent) >= help.length || (sent !== 0 && sent > 0 !== rebels)) return 'most';
  if (state.tick - (state.asked[armsKey(side, on)] ?? -Infinity) < again * ticksPerDay(world)) return 'pause';
  return canPay(state.industry[side]!.pool, arms) ? null : 'arms';
}

export function arm(state: CampaignState, world: World, side: string, on: string, rebels: boolean, events: CampaignEvent[]): CampaignState {
  if (armProblem(state, world, side, on, rebels)) throw new IllegalActionError('No arms can go there now');
  const { arms, trust } = world.rules.politics.civilWar;
  const { war } = state.politics[on]!;
  events.push({ type: 'armed', by: side, on, rebels });
  state = { ...pay(state, side, arms), asked: { ...state.asked, [armsKey(side, on)]: state.tick } };
  state = distrust(state, world, side, trust, (id) => (rebels ? (war!.help[id] ?? 0) < 0 : (war!.help[id] ?? 0) > 0));
  return withPolitics(state, on, { war: { ...war!, help: { ...war!.help, [side]: (war!.help[side] ?? 0) + (rebels ? 1 : -1) } } });
}

/* ---------- Every day ---------- */

/** A day in the politics of all countries: support moves, and governments that have lost the majority go. */
export function politicsADay(state: CampaignState, world: World, events: CampaignEvent[]): CampaignState {
  if (!world.scenario.ideologies) return state;
  const { scenario } = world;
  const today = dayOf(world, state.tick);
  const kept = state.influence.filter(({ by, on }) =>
    isThere(state, world, by) && isThere(state, world, on) && !state.fallen.includes(on) && !areEnemies(state, by, on) && ruleOf(state, by) !== ruleOf(state, on));
  if (kept.length < state.influence.length) state = { ...state, influence: kept };

  const politics: Record<string, Politics> = { ...state.politics };
  const awake = scenario.sides.filter((side) => politics[side] && isThere(state, world, side) && !state.fallen.includes(side));
  for (const side of awake) politics[side] = { ...politics[side]!, support: moved(politics[side]!, causesOf(state, world, side), 1 / DAYS) };
  // Whoever lost the country has settled the quarrel too. It would break out again on the day of the liberation.
  for (const side in politics) if (!awake.includes(side) && (politics[side]!.crisis || politics[side]!.war)) politics[side] = { ...politics[side]!, crisis: null, war: null };
  state = { ...state, politics };

  for (const { side, on, to, until, mood, below } of scenario.upheavals ?? []) {
    if (on !== today || !awake.includes(side)) continue;
    const { rule, support, war } = state.politics[side]!;
    if (rule === to || war || support[rule] >= below) continue;
    state = withPolitics(state, side, { support: swayed(support, to, mood) });
    state = until === undefined ? changeRule(state, world, side, to, 'coup', events) : riseUp(state, world, side, to, until, events);
  }
  for (const side of awake) state = dealWithCrisis(state, world, side, events);
  return today.endsWith('-01') ? growTogether(state, world) : state;
}

function dealWithCrisis(state: CampaignState, world: World, side: string, events: CampaignEvent[]): CampaignState {
  // Somebody else's change may have ended this country today.
  if (!isThere(state, world, side)) return state;
  const own = state.politics[side]!;
  if (own.war) {
    const { since, until } = own.war;
    // Nobody fights over the government any more when a foreign army is on its way in. A war of its own making does not bring a country together.
    const isAttacked = enemiesOf(state, side).some((id) =>
      isThere(state, world, id) && (state.begun[pairOf(side, id)] ?? 0) > since && state.attackers[pairOf(side, id)] !== side);
    if (isAttacked || hasLostCapital(state, world, side)) return endWar(state, world, side, false, events);
    return until <= state.tick ? endWar(state, world, side, sum(campsOf(state, world, side)) >= 0, events) : state;
  }
  const { crisisDays, majority } = world.rules.politics;
  if (own.crisis) {
    const { to, until } = own.crisis;
    if (own.support[to] < majority) {
      events.push({ type: 'crisisOver', side });
      return withPolitics(state, side, { crisis: null });
    }
    if (until > state.tick) return state;
    return changeRule(state, world, side, to, endOfCrisis(state, world, side, to), events);
  }
  const to = rivalOf(own);
  if (own.support[to] < majority || own.unrest > state.tick) return state;
  const way = wayOf(state, world, side, to);
  events.push({ type: 'crisis', side, to, way });
  return withPolitics(state, side, { crisis: { to, way, until: state.tick + crisisDays * ticksPerDay(world) } });
}

/** Once a month: governments of the same kind come closer, and great powers of opposite kinds drift apart. */
function growTogether(state: CampaignState, world: World): CampaignState {
  const { same, opposed, most } = world.rules.politics.bond;
  const { majors = [], sides } = world.scenario;
  const trust: Record<string, number> = { ...state.trust };
  for (const great of majors) {
    if (!isThere(state, world, great)) continue;
    for (const other of sides) {
      if (other === great || (majors.includes(other) && other < great) || !isThere(state, world, other) || areEnemies(state, great, other)) continue;
      const kin = kinOf(world, ruleOf(state, great), ruleOf(state, other));
      const by = kin === 1 ? same : kin === 0 && majors.includes(other) ? -opposed : 0;
      const pair = pairOf(great, other);
      const now = trust[pair] ?? 0;
      // It goes so far and no further. Whoever trusts the other for a reason of their own goes on with it.
      if (by > 0 && now < most) trust[pair] = Math.min(now + by, most);
      else if (by < 0 && now <= 0 && now > -most) trust[pair] = Math.max(now + by, -most);
    }
  }
  return { ...state, trust };
}
