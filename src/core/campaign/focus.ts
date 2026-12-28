import { IllegalActionError } from '../actions';
import {
  addTo, annex, catchOffGuard, declareWar, enterWars, joinFaction, mainRegion, takeRegions, trusted, isInDisorder } from './politics';
import { dealProblem, makeOffer } from './deals';
import { hasPromisedFront } from './doctrine';
import { bringIn, kinOf, swayed } from './ideology';
import { isRuledOut, lastingEffect, pastStory } from './story';
import type {
  Amounts, CampaignEvent, CampaignState, FocusCondition, FocusDef, FocusEffect, FocusTree, Ideology, Stat, World,
} from './types';
import { areEnemies, areFriends, dayOf, isAtWar, isThere, newUnit, pairOf, ruleOf, ticksPerDay } from './world';

/*
 * National focuses. A side works on one at a time. When it is done, its effects happen: some once, like new
 * factories or a declaration of war, and some for good, like better tanks. The trees are data.
 */

export function treeOf({ scenario, rules }: World, side: string): FocusTree {
  return rules.focuses[scenario.focuses?.[side]?.tree ?? ''] ?? {};
}

type Doing = Pick<CampaignState, 'focus' | 'lasting'>;

/** Effects that count all the time: those of the focuses that are done, and of decisions. */
function lastingOf(state: Doing, world: World, side: string, counts: (id: string) => boolean = () => true): FocusEffect[] {
  const tree = treeOf(world, side);
  return [
    ...(state.focus[side]?.done ?? []).flatMap((id) => (counts(id) ? tree[id]?.effects ?? [] : [])),
    ...(state.lasting[side] ?? []).flatMap((key) => lastingEffect(world, key) ?? []),
  ];
}

/* ---------- What is done stays ---------- */

const NOTHING: readonly string[] = [];
const totals = new WeakMap<readonly string[], WeakMap<readonly string[], Map<string, Map<string, number>>>>();

/** What a side's focuses do to one of its numbers: 1.1 is a tenth more. Some only count for some unit types. */
export function boost(state: Doing, world: World, side: string, stat: Stat, unitType = ''): number {
  const done = state.focus[side]?.done ?? NOTHING;
  const lasting = state.lasting[side] ?? NOTHING;
  if (done.length === 0 && lasting.length === 0) return 1;
  let byDone = totals.get(done);
  if (!byDone) totals.set(done, (byDone = new WeakMap()));
  let known = byDone.get(lasting);
  if (!known) byDone.set(lasting, (known = new Map()));
  let ofStat = known.get(stat);
  if (!ofStat) known.set(stat, (ofStat = new Map()));
  let sum = ofStat.get(unitType);
  if (sum === undefined) {
    sum = 1;
    for (const effect of lastingOf(state, world, side)) {
      if (effect.type === 'boost' && effect.stat === stat && (!effect.units || effect.units.includes(unitType))) sum += effect.by;
    }
    ofStat.set(unitType, (sum = Math.max(sum, 0.1)));
  }
  return sum;
}

/** Resources that a side's focuses and decisions have opened up, all together. */
export function openedUp(state: Doing, world: World, side: string): Amounts {
  const sum: Record<string, number> = {};
  for (const effect of lastingOf(state, world, side)) {
    if (effect.type === 'resources') for (const kind in effect.amounts) sum[kind] = (sum[kind] ?? 0) + effect.amounts[kind]!;
  }
  return sum;
}

/** What a landing of a side is worth where another holds the coast: more with the right training and ships, and when it has been promised and prepared for. */
export const landingOf = (state: Doing & Pick<CampaignState, 'pledges' | 'factions' | 'wars'>, world: World, side: string, holder: string): number =>
  boost(state, world, side, 'landing') * (hasPromisedFront(state, side, holder) ? 1 + world.rules.requests.landing : 1);

/** What a side's focuses and decisions do to the support for each kind of ideas, in points a month. */
export function driftOf(state: Doing, world: World, side: string): Partial<Record<Ideology, number>> {
  const sum: Partial<Record<Ideology, number>> = {};
  for (const effect of lastingOf(state, world, side)) if (effect.type === 'drift') sum[effect.ideology] = (sum[effect.ideology] ?? 0) + effect.by;
  const { mostDrift } = world.rules.politics;
  return Object.fromEntries(Object.entries(sum).map(([id, by]) => [id, Math.min(Math.max(by, -mostDrift), mostDrift)]));
}

/** Whether a side has been warned, and cannot be caught off guard any more. */
export const isAlert = (state: Doing, world: World, side: string): boolean => lastingOf(state, world, side).some(({ type }) => type === 'alert');

/** Equipment that others send to a side every month because of their focuses. Another government does not go on with it. */
export function helpFor(state: CampaignState, world: World, side: string): Amounts {
  let sum: Amounts = {};
  for (const from of world.scenario.sides) {
    const tree = treeOf(world, from);
    for (const effect of lastingOf(state, world, from, (id) => !isBarred(state, world, from, tree[id]?.when ?? []))) {
      if (effect.type !== 'send' || !effect.to.includes(side)) continue;
      if (isAtWar(state, world, side) && !areEnemies(state, from, side)) sum = addTo(sum, effect.equipment);
    }
  }
  // Whoever gets less than nothing gets nothing.
  return Object.fromEntries(Object.entries(sum).filter(([, count]) => count > 0));
}

/* ---------- What can be picked ---------- */

/** How a country is governed. In a campaign that is only about the war, that is as in history. */
const governs = (state: Pick<CampaignState, 'politics'>, { rules }: World, side: string): Ideology =>
  state.politics[side]?.rule ?? rules.politics.history[side] ?? 'neutral';

/** What the government a country has now says about a condition. Undefined when that has nothing to do with it. */
function byRule(state: Pick<CampaignState, 'politics'>, world: World, side: string, condition: FocusCondition): boolean | undefined {
  if (condition.type === 'rule') return (condition.side ?? side) === side ? governs(state, world, side) === condition.ideology : undefined;
  if (condition.type === 'not') {
    const is = byRule(state, world, side, condition.of);
    return is === undefined ? undefined : !is;
  }
  if (condition.type !== 'any') return undefined;
  const all = condition.of.map((one) => byRule(state, world, side, one));
  return all.includes(true) ? true : all.includes(undefined) ? undefined : false;
}

/** Whether something is not for the government that a country has now. Another one can still take it up. */
export const isBarred = (state: CampaignState, world: World, side: string, conditions: readonly FocusCondition[]): boolean =>
  conditions.some((condition) => byRule(state, world, side, condition) === false);

export function isMet(state: CampaignState, world: World, side: string, condition: FocusCondition): boolean {
  switch (condition.type) {
    case 'date':
      return dayOf(world, state.tick) >= condition.from;
    case 'atWar':
      return isAtWar(state, world, condition.who ?? side, condition.on);
    case 'chose':
      return state.story[condition.side ?? side]?.taken[condition.decision] === condition.option;
    case 'trust':
      return trustOf(state, side, condition.side) >= condition.atLeast;
    case 'friends':
      return isThere(state, world, condition.side) && areFriends(state, side, condition.side);
    case 'rule':
      return governs(state, world, condition.side ?? side) === condition.ideology;
    case 'support':
      return (state.politics[condition.side ?? side]?.support[condition.ideology] ?? 0) >= condition.atLeast;
    case 'not':
      return !isMet(state, world, side, condition.of);
    case 'any':
      return condition.of.some((one) => isMet(state, world, side, one));
    case 'atPeace':
      return !isAtWar(state, world, side, condition.on);
    case 'fallen': {
      const capital = world.scenario.capitals?.[condition.side];
      return capital === undefined || state.holders[capital] !== condition.side;
    }
    case 'holds':
      return areFriends(state, side, state.holders[condition.region] ?? '');
  }
}

export const trustOf = ({ trust }: Pick<CampaignState, 'trust'>, a: string, b: string): number => trust[pairOf(a, b)] ?? 0;

/** Whether a country stands in another faction with a great power. Nobody gets land there without a war. */
function isShielded(state: CampaignState, world: World, side: string, other: string): boolean {
  const faction = state.factions[other];
  if (faction === undefined || faction === state.factions[side] || areEnemies(state, side, other)) return false;
  return (world.scenario.majors ?? []).some((id) => id !== side && state.factions[id] === faction && isThere(state, world, id));
}

/** Those out of a list who own a region and can be made to give it away. */
const canGive = (state: CampaignState, world: World, side: string, from: readonly string[], region: string): boolean =>
  from.includes(state.owners[region] ?? '') && !isShielded(state, world, side, state.owners[region]!);

/** Whether the government of a country can stand with a faction. Without ideologies, everybody can. */
function fits(state: CampaignState, world: World, side: string, faction: string): boolean {
  const bloc = world.scenario.blocs?.[faction];
  return bloc === undefined || !state.politics[side] || kinOf(world, bloc, ruleOf(state, side)) >= 0.5;
}

/** Whether an effect would change anything. In a campaign without Austria, nobody can annex it. */
export function matters(state: CampaignState, world: World, side: string, effect: FocusEffect): boolean {
  switch (effect.type) {
    case 'war':
      return isThere(state, world, effect.on) && !areEnemies(state, side, effect.on) && !areFriends(state, side, effect.on);
    case 'annex':
      return isThere(state, world, effect.side) && !areEnemies(state, side, effect.side) && !isShielded(state, world, side, effect.side);
    case 'take':
      return effect.regions.some((id) => canGive(state, world, side, effect.from, id));
    case 'invite':
      // Whoever has changed its government since goes its own way. The others follow history, as Finland did.
      return isThere(state, world, effect.side) && !state.factions[effect.side] && !areEnemies(state, side, effect.side) &&
        (typeof state.politics[effect.side]?.since !== 'number' || fits(state, world, effect.side, state.factions[side] ?? effect.faction));
    case 'guarantee':
      return isThere(state, world, effect.side) && !areEnemies(state, side, effect.side);
    case 'join':
      return state.factions[side] !== effect.faction && fits(state, world, side, effect.faction) &&
        (Object.values(state.factions).includes(effect.faction) || world.scenario.blocs?.[effect.faction] === ruleOf(state, side));
    case 'enterWars':
      return isThere(state, world, effect.with);
    case 'send':
      return effect.to.some((other) => isThere(state, world, other));
    case 'trust':
      return isThere(state, world, effect.side);
    case 'sway':
    case 'drift':
      return state.politics[side] !== undefined;
    case 'regime':
      return state.politics[side] !== undefined && ruleOf(state, side) !== effect.ideology;
    case 'propose':
      return dealProblem(state, world, side, effect.to, effect.deal) === null;
    case 'finish':
      return !state.focus[side]?.done.includes(effect.focus) && treeOf(world, side)[effect.focus] !== undefined;
    case 'as':
      return isThere(state, world, effect.side) && matters(state, world, effect.side, effect.effect);
    default:
      return true;
  }
}

/** Whether an effect is only about what people think, at home or in another country. */
export function isOpinion(effect: FocusEffect): boolean {
  const { type } = effect.type === 'as' ? effect.effect : effect;
  return type === 'sway' || type === 'drift';
}

/** What people think of a step is no reason to take it: if it has another aim, that one must still be there to reach. */
function isWorthwhile(state: CampaignState, world: World, side: string, effects: readonly FocusEffect[]): boolean {
  const aims = effects.filter((effect) => !isOpinion(effect));
  return (aims.length ? aims : effects).some((effect) => matters(state, world, side, effect));
}

export type FocusStatus =
  | 'done' | 'current' | 'open'
  /** Something else has to be done first. */
  | 'locked'
  /** The world is not ready for it. */
  | 'waiting'
  /** It excludes one that is done. */
  | 'excluded'
  /** A decision speaks against it. What comes after it does not need it any more. */
  | 'ruledOut'
  /** The government of now does not want it. What comes after it does not need it either. */
  | 'barred'
  /** It would change nothing, so what comes after it does not need it. */
  | 'pointless';

export function focusStatus(state: CampaignState, world: World, side: string, id: string): FocusStatus {
  const tree = treeOf(world, side);
  const def = tree[id];
  const own = state.focus[side];
  if (!def || !own) return 'locked';
  if (own.done.includes(id)) return 'done';
  if (own.current === id) return 'current';
  if (own.done.some((other) => def.excludes?.includes(other) || tree[other]?.excludes?.includes(id))) return 'excluded';
  if (!isWorthwhile(state, world, side, def.effects)) return 'pointless';
  if (isRuledOut(state, side, def.when ?? [])) return 'ruledOut';
  if (isBarred(state, world, side, def.when ?? [])) return 'barred';
  const ready = (other: string) => ['done', 'pointless', 'ruledOut', 'barred'].includes(focusStatus(state, world, side, other));
  if (!(def.needs ?? []).every(ready)) return 'locked';
  return (def.when ?? []).every((condition) => isMet(state, world, side, condition)) ? 'open' : 'waiting';
}

/**
 * The focuses that a campaign can still bring, or has behind it. What was decided against before its first day is left out,
 * and in a campaign that is only about the war, so is what another government would do.
 */
export function stillPossible(world: World, side: string): ReadonlySet<string> {
  const story = pastStory(world);
  const done = world.scenario.focuses?.[side]?.done ?? [];
  const { ideologies, sides } = world.scenario;
  const asks = (condition: FocusCondition): boolean => condition.type === 'support' || (condition.type === 'any' && condition.of.every(asks));
  const isIdle = (effect: FocusEffect) => isOpinion(effect) || (effect.type === 'trust' && !sides.includes(effect.side));
  const isLeftOut = ({ when = [], effects }: FocusDef) => isRuledOut({ story }, side, when) || (!ideologies &&
    (effects.every(isIdle) || when.some((condition) => asks(condition) || byRule({ politics: {} }, world, side, condition) === false)));
  return new Set(Object.entries(treeOf(world, side)).flatMap(([id, def]) => (done.includes(id) || !isLeftOut(def) ? [id] : [])));
}

export function pickFocus(state: CampaignState, world: World, side: string, id: string | null): CampaignState {
  const own = state.focus[side]!;
  if (id === own.current) return state;
  if (id !== null && focusStatus(state, world, side, id) !== 'open') throw new IllegalActionError('That focus cannot be picked now');
  return { ...state, focus: { ...state.focus, [side]: { ...own, current: id, days: 0 } } };
}

/** Days that a step of history may be late because of something else. */
const LATE = 14;

/** The computer takes them in the order of the tree, and leaves history's big steps for their day. */
export function nextFocus(state: CampaignState, world: World, side: string): string | null {
  const tree = treeOf(world, side);
  const today = dayOf(world, state.tick);
  // Nothing starts that would still be under way when one of history's steps is due.
  const room = Math.min(...Object.entries(tree).flatMap(([id, { ai, when = [], aiWhen = [] }]) =>
    (ai !== undefined && ai !== 'never' && ai > today && !state.focus[side]!.done.includes(id) && !isRuledOut(state, side, [...when, ...aiWhen]) && !isBarred(state, world, side, [...when, ...aiWhen]) ? [daysBetween(today, ai)] : []))) + LATE;
  let spare: string | null = null;
  for (const id in tree) {
    const { ai } = tree[id]!;
    if (ai === 'never' || (ai !== undefined && ai > today)) continue;
    if (focusStatus(state, world, side, id) !== 'open') continue;
    if (!(tree[id]!.aiWhen ?? []).every((condition) => isMet(state, world, side, condition))) continue;
    // What has a date is not to be missed.
    if (ai !== undefined) return id;
    if (tree[id]!.days <= room) spare ??= id;
  }
  return spare;
}

function daysBetween(a: string, b: string): number {
  return (Date.parse(b) - Date.parse(a)) / 86_400_000;
}

/* ---------- Every day ---------- */

/** A day of work on every side's focus. Those that get done take effect at once. */
export function focusADay(state: CampaignState, world: World, events: CampaignEvent[]): CampaignState {
  for (const side of world.scenario.sides) {
    const own = state.focus[side]!;
    if (own.current === null || (own.days === 0 && !isThere(state, world, side))) continue;
    const def = treeOf(world, side)[own.current];
    if (!def || !isThere(state, world, side)) {
      state = { ...state, focus: { ...state.focus, [side]: { ...own, current: null, days: 0 } } };
      continue;
    }
    if (isHeldUp(state, world, side)) continue;
    if (own.days + 1 < def.days) {
      state = { ...state, focus: { ...state.focus, [side]: { ...own, days: own.days + 1 } } };
      continue;
    }
    const focus = own.current;
    state = { ...state, focus: { ...state.focus, [side]: { done: [...own.done, focus], current: null, days: 0 } } };
    events.push({ type: 'focusDone', side, focus });
    state = carryOut(state, world, side, def, events);
  }
  return state;
}

export function carryOut(state: CampaignState, world: World, side: string, def: FocusDef, events: CampaignEvent[]): CampaignState {
  for (const effect of def.effects) {
    if (matters(state, world, side, effect)) state = apply(state, world, side, effect, events);
  }
  return state;
}

/** Where new factories or troops go: to the region that is meant for them, or to the main one while the enemy has its city. */
function siteFor(state: CampaignState, world: World, side: string, wanted: string | undefined): string | null {
  const open = wanted !== undefined && state.owners[wanted] === side && areFriends(state, side, state.holders[wanted]!);
  return open ? wanted : mainRegion(state, world, side);
}

export function apply(state: CampaignState, world: World, side: string, effect: FocusEffect, events: CampaignEvent[]): CampaignState {
  switch (effect.type) {
    case 'trust':
      return trusted(state, side, effect.side, effect.by);
    case 'propose':
      return matters(state, world, side, effect) ? makeOffer(state, world, side, effect.to, effect.deal, events) : state;
    case 'aim': {
      const faction = state.factions[side];
      return faction ? { ...state, aims: { ...state.aims, [faction]: effect.cities } } : state;
    }
    case 'finish': {
      const own = state.focus[side]!;
      const def = treeOf(world, side)[effect.focus]!;
      const current = own.current === effect.focus ? { current: null, days: 0 } : {};
      return carryOut({ ...state, focus: { ...state.focus, [side]: { ...own, ...current, done: [...own.done, effect.focus] } } }, world, side, def, events);
    }
    case 'sway': {
      const own = state.politics[side];
      return own ? { ...state, politics: { ...state.politics, [side]: { ...own, support: swayed(own.support, effect.ideology, effect.by) } } } : state;
    }
    case 'regime':
      return bringIn(state, world, side, effect.ideology, effect.way, events);
    case 'as':
      return apply(state, world, effect.side, effect.effect, events);
    case 'factories': {
      const at = siteFor(state, world, side, effect.region);
      return at === null ? state : { ...state, factories: addTo(state.factories, { [at]: effect.count }) };
    }
    case 'equipment': {
      const own = state.industry[side]!;
      return { ...state, industry: { ...state.industry, [side]: { ...own, pool: addTo(own.pool, effect.amounts) } } };
    }
    case 'units': {
      const { region: wanted, unitType, count } = effect;
      const at = siteFor(state, world, side, wanted);
      if (at === null) return state;
      const raised = { ...state.raised };
      const nation = world.scenario.regions[at]!.nation ?? side;
      const units = Array.from({ length: count }, () => newUnit(world, raised, side, nation, unitType, at));
      return { ...state, raised, units: [...state.units, ...units] };
    }
    case 'war':
      if (isInDisorder(state, side)) return state;
      if (effect.surprise && !isAlert(state, world, effect.on)) {
        const until = dayOf(world, state.tick + effect.surprise * ticksPerDay(world));
        state = catchOffGuard(state, world, effect.on, until);
      }
      return declareWar(state, world, side, effect.on, events);
    case 'annex':
      return annex(state, world, side, effect.side, events);
    case 'take':
      return takeRegions(state, world, effect.to ?? side, effect.regions.filter((id) => canGive(state, world, side, effect.from, id)), events);
    case 'invite': {
      const faction = state.factions[side] ?? effect.faction;
      if (!state.factions[side]) state = joinFaction(state, world, side, faction, events);
      return joinFaction(state, world, effect.side, faction, events, effect.onPaper);
    }
    case 'join':
      return isInDisorder(state, side) ? state : joinFaction(state, world, side, effect.faction, events, effect.onPaper);
    case 'enterWars':
      return isInDisorder(state, side) ? state : enterWars(state, world, side, effect.with, events);
    case 'guarantee': {
      const promise = `${side}|${effect.side}`;
      if (state.guarantees.includes(promise)) return state;
      events.push({ type: 'guaranteed', side, other: effect.side });
      return { ...state, guarantees: [...state.guarantees, promise] };
    }
    // These count for as long as the focus is done.
    case 'boost':
    case 'resources':
    case 'ships':
    case 'alert':
    case 'send':
    case 'drift':
      return state;
  }
}

/** Countries a side's current focus will attack. Its army gets ready for that. */
export function plannedWars(state: Doing, world: World, side: string): string[] {
  const { current } = state.focus[side]!;
  const def = current === null ? undefined : treeOf(world, side)[current];
  return def?.effects.flatMap((effect) => (effect.type === 'war' ? [effect.on] : [])) ?? [];
}

/** What a country in disorder does not do. */
const BOLD: ReadonlySet<FocusEffect['type']> = new Set(['war', 'join', 'enterWars']);

/** Whether the focus of a side stands still: a country in disorder starts no war and joins nobody. The plan waits until it is over. */
export function isHeldUp(state: CampaignState, world: World, side: string): boolean {
  const current = state.focus[side]?.current ?? null;
  return current !== null && isInDisorder(state, side) && (treeOf(world, side)[current]?.effects.some(({ type }) => BOLD.has(type)) ?? false);
}

/** Days until a side's current focus is done. */
export function daysLeft(state: CampaignState, world: World, side: string): number {
  const { current, days } = state.focus[side]!;
  const def = current === null ? undefined : treeOf(world, side)[current];
  return def ? def.days - days - (state.tick % ticksPerDay(world)) / ticksPerDay(world) : 0;
}
