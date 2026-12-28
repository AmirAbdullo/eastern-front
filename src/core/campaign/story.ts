import { IllegalActionError } from '../actions';
import { nextRandom } from '../random';
import { apply, isMet, isOpinion, matters } from './focus';
import type {
  CampaignEvent, CampaignState, Consequence, DecisionDef, FocusCondition, FocusEffect, OptionDef, SideStory, World,
} from './types';
import { dayOf, isThere, pairOf, ticksPerDay } from './world';

/*
 * Decisions: what a government had to make up its mind about, and what came of it months or years later. A decision comes up by
 * itself when its day has come and the world is ready for it. Some of what it does happens at once, and the rest when its
 * time has come. The first option of each is what happened in the real war.
 */

export const NO_STORY: SideStory = { taken: {}, open: [], pending: [], came: [] };

export function decisionsOf({ scenario, rules }: World, side: string): Readonly<Record<string, DecisionDef>> {
  return rules.decisions[scenario.focuses?.[side]?.tree ?? ''] ?? {};
}

export const historyOf = ({ options }: DecisionDef): string => Object.keys(options)[0]!;

const addDays = (day: string, days: number): string => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);

/* ---------- The start ---------- */

/**
 * What the sides had decided before the first day: as in history. What that did at once is a part of the set-up, and what it
 * leads to later is still to come.
 */
export function pastStory(world: World): Readonly<Record<string, SideStory>> {
  const { sides, startDate } = world.scenario;
  return Object.fromEntries(sides.flatMap((side) => {
    const taken: Record<string, string> = {};
    const pending: SideStory['pending'][number][] = [];
    for (const [decision, def] of Object.entries(decisionsOf(world, side))) {
      if (def.from >= startDate) continue;
      const option = historyOf(def);
      taken[decision] = option;
      (def.options[option]!.later ?? []).forEach(({ after }, index) => {
        const on = addDays(def.from, after);
        if (on >= startDate) pending.push({ decision, option, index, on });
      });
    }
    return Object.keys(decisionsOf(world, side)).length === 0 ? [] : [[side, { ...NO_STORY, taken, pending }]];
  }));
}

/** What the sides think of each other after all that. */
export function pastTrust(world: World): Readonly<Record<string, number>> {
  const trust: Record<string, number> = {};
  for (const [side, { taken }] of Object.entries(pastStory(world))) {
    for (const [decision, option] of Object.entries(taken)) {
      for (const effect of decisionsOf(world, side)[decision]!.options[option]!.effects ?? []) {
        if (effect.type !== 'trust' || !world.scenario.sides.includes(effect.side)) continue;
        const pair = pairOf(side, effect.side);
        trust[pair] = Math.min(Math.max((trust[pair] ?? 0) + effect.by, -100), 100);
      }
    }
  }
  return trust;
}

/** The path that the computer takes with each country, drawn from the seed. Whoever has none follows history. */
export function drawPaths(world: World, seed: number): Readonly<Record<string, string>> {
  return Object.fromEntries(world.scenario.sides.flatMap((side, i) => {
    const paths = Object.entries(world.rules.paths[world.scenario.focuses?.[side]?.tree ?? ''] ?? {});
    if (paths.length === 0) return [];
    // A path that begins before the campaign does is no longer open.
    const open = paths.filter(([, { choices }]) => Object.entries(choices).every(([id, option]) => {
      const def = decisionsOf(world, side)[id]!;
      return def.from >= world.scenario.startDate || historyOf(def) === option;
    }));
    const all = open.reduce((sum, [, { weight }]) => sum + weight, 0);
    let at = nextRandom(Math.imul(seed + i * 7919, 2654435761) >>> 0).value * all;
    const found = open.find(([, { weight }]) => (at -= weight) < 0);
    return found ? [[side, found[0]]] : [];
  }));
}

/* ---------- Deciding ---------- */

/** Why an option cannot be taken: conditions of its own that are not met. */
export const isPossible = (state: CampaignState, world: World, side: string, { when = [] }: OptionDef): boolean =>
  when.every((condition) => isMet(state, world, side, condition));

/** What the computer decides: along its path if it has one, or else as in history. */
export function choiceOf(state: CampaignState, world: World, side: string, id: string): string {
  const { options } = decisionsOf(world, side)[id]!;
  const path = world.rules.paths[world.scenario.focuses?.[side]?.tree ?? '']?.[state.paths[side] ?? ''];
  const wanted = path?.choices[id];
  if (wanted !== undefined && isPossible(state, world, side, options[wanted]!)) return wanted;
  return Object.keys(options).find((option) => isPossible(state, world, side, options[option]!)) ?? Object.keys(options)[0]!;
}

const withStory = (state: CampaignState, side: string, story: Partial<SideStory>): CampaignState =>
  ({ ...state, story: { ...state.story, [side]: { ...(state.story[side] ?? NO_STORY), ...story } } });

export function decide(state: CampaignState, world: World, side: string, id: string, option: string, events: CampaignEvent[]): CampaignState {
  const def = decisionsOf(world, side)[id];
  const own = state.story[side] ?? NO_STORY;
  const chosen = def && Object.hasOwn(def.options, option) ? def.options[option]! : undefined;
  if (!chosen || !own.open.some((one) => one.id === id)) throw new IllegalActionError('That is not open');
  if (!isPossible(state, world, side, chosen)) throw new IllegalActionError('That is not possible now');
  const today = dayOf(world, state.tick);
  state = withStory(state, side, {
    taken: { ...own.taken, [id]: option },
    open: own.open.filter((one) => one.id !== id),
    pending: [...own.pending, ...(chosen.later ?? []).map(({ after }, index) => ({ decision: id, option, index, on: addDays(today, after) }))],
  });
  events.push({ type: 'decided', side, decision: id, option });
  return take(state, world, side, chosen.effects ?? [], `${id}.${option}.now`, events);
}

/* ---------- What comes of it ---------- */

/** Effects that count from now on are kept by where they are written down. The others happen. */
function take(state: CampaignState, world: World, side: string, effects: readonly FocusEffect[], from: string, events: CampaignEvent[]): CampaignState {
  effects.forEach((effect, i) => {
    const [who, what] = effect.type === 'as' ? [effect.side, effect.effect] : [side, effect];
    if (!world.scenario.sides.includes(who) || !matters(state, world, who, what)) return;
    if (LASTING.has(what.type)) {
      const key = `${side}.${from}.${i}`;
      state = { ...state, lasting: { ...state.lasting, [who]: [...(state.lasting[who] ?? []), key] } };
    } else state = apply(state, world, who, what, events);
  });
  return state;
}

export const LASTING: ReadonlySet<FocusEffect['type']> = new Set(['boost', 'resources', 'send', 'ships', 'alert', 'drift']);

/** The effect that a key of `lasting` stands for: "side.decision.option.now-or-number.place in the list". */
export function lastingEffect(world: World, key: string): FocusEffect | null {
  const [side, id, option, when, place] = key.split('.') as [string, string, string, string, string];
  const def = decisionsOf(world, side)[id]?.options[option];
  const effect = (when === 'now' ? def?.effects : def?.later?.[Number(when)]?.effects)?.[Number(place)];
  return effect ? (effect.type === 'as' ? effect.effect : effect) : null;
}

export const consequenceOf = (world: World, side: string, { decision, option, index }: Pick<SideStory['pending'][number], 'decision' | 'option' | 'index'>): Consequence | null =>
  decisionsOf(world, side)[decision]?.options[option]?.later?.[index] ?? null;

/** Once a day: what is due happens, new decisions come up, and those that nobody has made in time go as they did in history. */
export function storyADay(state: CampaignState, world: World, events: CampaignEvent[]): CampaignState {
  const today = dayOf(world, state.tick);
  for (const side of world.scenario.sides) {
    const defs = decisionsOf(world, side);
    if (Object.keys(defs).length === 0) continue;
    const own = state.story[side] ?? NO_STORY;
    const due = own.pending.filter(({ on }) => on <= today);
    if (due.length > 0) {
      state = withStory(state, side, { pending: own.pending.filter(({ on }) => on > today) });
      for (const one of due) {
        const what = consequenceOf(world, side, one);
        if (!what || !(what.when ?? []).every((condition) => isMet(state, world, side, condition))) continue;
        // Where nobody counts what people think, there is nothing to report.
        if (!world.scenario.ideologies && what.effects.every(isOpinion)) continue;
        const { came } = state.story[side]!;
        state = withStory(state, side, { came: [...came, { ...one, on: today }] });
        events.push({ type: 'consequence', side, decision: one.decision, option: one.option, index: one.index });
        state = take(state, world, side, what.effects, `${one.decision}.${one.option}.${one.index}`, events);
      }
    }
    if (!isThere(state, world, side) || state.fallen.includes(side)) continue;
    for (const [id, def] of Object.entries(defs)) {
      const now = state.story[side] ?? NO_STORY;
      if (now.taken[id] !== undefined || today < def.from || today >= (def.until ?? '9999')) continue;
      if (now.open.some((one) => one.id === id) || !(def.when ?? []).every((condition) => isMet(state, world, side, condition))) continue;
      state = withStory(state, side, { open: [...now.open, { id, until: state.tick + def.days * ticksPerDay(world) }] });
      events.push({ type: 'decision', side, decision: id });
    }
    for (const { id, until } of state.story[side]?.open ?? []) {
      if (until <= state.tick) state = decide(state, world, side, id, choiceOf({ ...state, paths: {} }, world, side, id), events);
    }
  }
  return state;
}

/** Whether a decision has made a focus impossible: then it no longer stands in the way of what comes after it. */
export function isRuledOut(state: Pick<CampaignState, 'story'>, side: string, conditions: readonly FocusCondition[]): boolean {
  return conditions.some((condition) => settledBy(state, side, condition) === false);
}

/** What the decisions alone say about a condition, for good. Undefined as long as it can still go either way. */
function settledBy(state: Pick<CampaignState, 'story'>, side: string, condition: FocusCondition): boolean | undefined {
  if (condition.type === 'chose') {
    const taken = state.story[condition.side ?? side]?.taken[condition.decision];
    return taken === undefined ? undefined : taken === condition.option;
  }
  if (condition.type === 'not') {
    const is = settledBy(state, side, condition.of);
    return is === undefined ? undefined : !is;
  }
  if (condition.type !== 'any') return undefined;
  const all = condition.of.map((one) => settledBy(state, side, one));
  return all.includes(true) ? true : all.includes(undefined) ? undefined : false;
}
