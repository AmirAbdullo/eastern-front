import { describe, expect, it } from 'vitest';
import { campsOf, coupReasons, ideologies, startPolitics, swayed, type Cause } from '../src/core/campaign/ideology';
import type { CampaignState, FocusCondition, FocusEffect, Ideology, WayOfChange, World } from '../src/core/campaign/types';
import { createCampaign } from '../src/core/campaign/world';
import { campaignRules } from './campaigns/campaignRules';
import { world1936 } from './campaigns/worldWar';
import { decisions } from './decisions';
import { focuses } from './focuses';
import { politics } from './ideology';
import text from './textEnglish.json';

const world: World = { scenario: world1936, rules: campaignRules };
const start = createCampaign(world);

describe('the words for what the engine says', () => {
  /** The type sees to it that none of them is left out. */
  const causes: Readonly<Record<Cause['id'], true>> = {
    focus: true, adviser: true, government: true, exhaustion: true, neighbor: true, campaign: true, roots: true,
  };
  const ways: Readonly<Record<WayOfChange, true>> = { referendum: true, coup: true, civilWar: true };
  const reasons = ['guards', 'leverage', 'support', 'trust', 'worn'];
  const camps = ['abroad', 'army', 'government', 'rebels'];
  const ids = (list: readonly { readonly id: string }[]): string[] => list.map(({ id }) => id).toSorted();

  it('are there for everybody who can sit next to the head of the government', () => {
    for (const id in politics.advisers) {
      expect(text).toHaveProperty([`adviser.${id}`]);
      expect(text).toHaveProperty([`adviserAbout.${id}`]);
    }
  });

  it('are there for the causes, the kinds of ideas and the ways of change', () => {
    for (const id in causes) expect(text).toHaveProperty([`cause.${id}`]);
    for (const id of ideologies) expect(text).toHaveProperty([`ideology.${id}`]);
    for (const id in ways) expect(text).toHaveProperty([`way.${id}`]);
  });

  it('are there for all that counts in a coup', () => {
    // Germany wants Romania, which Britain has promised to help, while the war there goes badly.
    const state: CampaignState = {
      ...start, guarantees: ['uk|romania'], trust: { 'germany|romania': 30 }, wars: ['romania|ussr'], attackers: { 'romania|ussr': 'romania' },
      tick: 4 * 900,
    };
    expect(ids(coupReasons(state, world, 'germany', 'romania'))).toEqual(reasons);
    for (const id of reasons) expect(text).toHaveProperty([`coup.${id}`]);
  });

  it('are there for the camps of a civil war', () => {
    const war = { to: 'neutral', since: 0, until: 400, help: { italy: 1 } } as const;
    const state: CampaignState = { ...start, politics: { ...start.politics, spain: { ...start.politics.spain!, war } } };
    expect(ids(campsOf(state, world, 'spain'))).toEqual(camps);
    for (const id of camps) expect(text).toHaveProperty([`camp.${id}`]);
  });
});

describe('the numbers', () => {
  it('give every kind of government somebody who speaks for it', () => {
    for (const id of ideologies) {
      expect(politics.advisers[`organizer.${id}`]?.drift).toHaveProperty(id);
      expect(politics.advisers[`speaker.${id}`]?.drift).toHaveProperty(id);
    }
  });

  it('put the thresholds in the right order', () => {
    const { lastStand, stand, push, majority, overthrow } = politics;
    expect([lastStand, stand, push, majority]).toEqual([lastStand, stand, push, majority].toSorted((a, b) => a - b));
    expect(overthrow.from).toBeLessThan(majority);
    for (const pair in politics.kin) expect(pair).toBe(pair.split('|').toSorted().join('|'));
  });
});

/* ---------- How far focuses and decisions go by themselves ---------- */

const END = '1937-01-01';
const DAYS = (Date.parse(END) - Date.parse(world1936.startDate)) / 86_400_000;

/** Whether something could be so in 1936 without a change of government. Whatever is not known counts as possible. */
function canBe(condition: FocusCondition, side: string): boolean {
  switch (condition.type) {
    case 'date':
      return condition.from < END;
    case 'rule':
      return world1936.ideologies![condition.side ?? side] === condition.ideology;
    case 'chose':
      return (decisions[condition.side ?? side]?.[condition.decision]?.from ?? END) < END;
    case 'not':
      return condition.of.type !== 'rule' || !canBe(condition.of, side);
    case 'any':
      return condition.of.some((one) => canBe(one, side));
    default:
      return true;
  }
}

interface Push {
  sways: (readonly [Ideology, number])[];
  /** Points a month, times the months it had. */
  drift: number;
}

/** What some effects do for one kind of ideas in one country: support for them, or less for its government. */
function pushOf(effects: readonly FocusEffect[], by: string, on: string, to: Ideology, months: number): Push {
  const push: Push = { sways: [], drift: 0 };
  for (const effect of effects) {
    const [who, what] = effect.type === 'as' ? [effect.side, effect.effect] : [by, effect];
    if (who !== on || (what.type !== 'sway' && what.type !== 'drift')) continue;
    const helps = what.ideology === to ? what.by > 0 : what.by < 0;
    if (!helps) continue;
    if (what.type === 'sway') push.sways.push([what.ideology, what.by]);
    else if (what.ideology === to) push.drift += what.by * months;
  }
  return push;
}

const join = (list: readonly Push[]): Push => ({ sways: list.flatMap(({ sways }) => sways), drift: list.reduce((sum, { drift }) => sum + drift, 0) });
const treeName = (side: string): string => world1936.focuses![side]!.tree;

/** What is in reach of a country's support for some ideas with all of that. The months of every drift are capped like in the rules. */
function reached(side: string, to: Ideology, { sways, drift }: Push): number {
  const all = sways.reduce((support, [ideology, by]) => swayed(support, ideology, by), startPolitics(world)[side]!.support);
  return swayed(all, to, Math.min(drift, (politics.mostDrift * DAYS) / 30))[to];
}

/** The best that all countries can decide for it in that year, and what comes of it by then. */
function byDecisions(side: string, to: Ideology): Push {
  const best: Push[] = [];
  for (const by of world1936.sides) {
    for (const { from, when = [], options } of Object.values(decisions[treeName(by)] ?? {})) {
      if (from >= END || !when.every((one) => canBe(one, by))) continue;
      const left = (Date.parse(END) - Date.parse(from)) / 86_400_000;
      const pushes = Object.values(options).filter((option) => (option.when ?? []).every((one) => canBe(one, by))).map(({ effects = [], later = [] }) => join([
        pushOf(effects, by, side, to, left / 30),
        ...later.filter(({ after }) => after < left).map((one) => pushOf(one.effects, by, side, to, (left - one.after) / 30)),
      ]));
      best.push(pushes.reduce((a, b) => (reached(side, to, b) > reached(side, to, a) ? b : a), { sways: [], drift: 0 }));
    }
  }
  return join(best);
}

/** The best choice of focuses that fits into the year, with everything that has to come before each. */
function byFocuses(side: string, to: Ideology, before: Push): number {
  const tree = focuses[treeName(side)]!;
  const open = (id: string) => (tree[id]!.when ?? []).every((one) => canBe(one, side));
  const all = Object.keys(tree).filter((id) => {
    const { sways, drift } = pushOf(tree[id]!.effects, side, side, to, 1);
    return open(id) && (sways.length > 0 || drift > 0);
  });
  // What is closed to a government does not stand in the way of what comes after it.
  const withNeeds = (id: string, list: ReadonlySet<string>): ReadonlySet<string> =>
    list.has(id) || !open(id) ? list : (tree[id]!.needs ?? []).reduce((now, need) => withNeeds(need, now), new Set([...list, id]) as ReadonlySet<string>);
  const daysOf = (list: ReadonlySet<string>) => [...list].reduce((sum, id) => sum + tree[id]!.days, 0);
  const tryFrom = (at: number, list: ReadonlySet<string>): number => {
    // Every drift counts from the first day on. That is more than there can be.
    let best = reached(side, to, join([before, ...[...list].map((id) => pushOf(tree[id]!.effects, side, side, to, DAYS / 30))]));
    for (let i = at; i < all.length; i++) {
      const next = withNeeds(all[i]!, list);
      if (next.size > list.size && daysOf(next) <= DAYS) best = Math.max(best, tryFrom(i + 1, next));
    }
    return best;
  };
  return tryFrom(0, new Set());
}

describe('focuses and decisions alone', () => {
  it('bring no country to a majority for another kind of government in the first year', () => {
    const near: string[] = [];
    for (const side of world1936.sides) {
      for (const to of ideologies.filter((id) => id !== world1936.ideologies![side])) {
        if (byFocuses(side, to, byDecisions(side, to)) >= politics.majority) near.push(`${side} ${to}`);
      }
    }
    expect(near).toEqual([]);
  });

  it('do not change a government in that year without asking the people', () => {
    const flips = (effects: readonly FocusEffect[]) => effects.some((effect) => effect.type === 'regime' || (effect.type === 'as' && effect.effect.type === 'regime'));
    const isFree = (when: readonly FocusCondition[], side: string) => when.every((one) => one.type !== 'support' && canBe(one, side));
    const found: string[] = [];
    for (const side of world1936.sides) {
      for (const [id, { when = [], effects }] of Object.entries(focuses[treeName(side)]!)) if (flips(effects) && isFree(when, side)) found.push(id);
      for (const [id, { from, when = [], options }] of Object.entries(decisions[treeName(side)] ?? {})) {
        if (from >= END) continue;
        for (const [option, { when: own = [], effects = [], later = [] }] of Object.entries(options)) {
          const all = [...when, ...own];
          const soon = later.filter(({ after, when: then = [] }) => after < DAYS && isFree(then, side)).flatMap((one) => one.effects);
          if (isFree(all, side) && flips([...effects, ...soon])) found.push(`${side} ${id} ${option}`);
        }
      }
    }
    expect(found).toEqual([]);
  });
});
