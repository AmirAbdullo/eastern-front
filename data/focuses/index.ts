import type { FocusCondition, FocusTree } from '../../src/core/campaign/types';
import { decisions } from '../decisions';
import { politics } from '../ideology';
import { china } from './china';
import { france } from './france';
import { germany } from './germany';
import { italy } from './italy';
import { japan } from './japan';
import { minor } from './minor';
import { uk } from './uk';
import { ussr } from './ussr';
import { usa } from './usa';

/** All focus trees. A campaign says which side uses which one. */
export const focuses: Readonly<Record<string, FocusTree>> = { germany, ussr, uk, usa, france, italy, japan, china, minor };

const DAY = 86_400_000;
/** Days that a step of history may be late because of something else. */
const LATE = 14;

/**
 * What the computer would have done of a tree by a date, one focus after the other from 1936 on. Some focuses
 * have to wait for a war, so it takes the day on which the country was in one.
 */
export function history(name: string, until: string, atWarSince = '9999'): readonly string[] {
  const key = [name, until, atWarSince].join();
  const known = histories.get(key) ?? workOut(name, until, atWarSince);
  histories.set(key, known);
  return known;
}

/** Most countries share a tree, so many ask for the same. */
const histories = new Map<string, readonly string[]>();

/** Whether something was so in history, as far as that is written down here. */
function wasSo(condition: FocusCondition, name: string, today: string, atWarSince: string): boolean | undefined {
  switch (condition.type) {
    case 'chose':
      // The first option is the one that history took.
      return Object.keys(decisions[condition.side ?? name]?.[condition.decision]?.options ?? {})[0] === condition.option;
    case 'date':
      return condition.from <= today;
    case 'rule':
      return (politics.history[condition.side ?? name] ?? 'neutral') === condition.ideology;
    case 'support':
      // What only another mood would have made possible did not happen.
      return false;
    case 'atWar':
      // Nothing is known here about the wars of others.
      return condition.who ? undefined : atWarSince <= today;
    case 'not': {
      const is = wasSo(condition.of, name, today, atWarSince);
      return is === undefined ? undefined : !is;
    }
    case 'any': {
      const all = condition.of.map((one) => wasSo(one, name, today, atWarSince));
      return all.includes(true) ? true : all.includes(undefined) ? undefined : false;
    }
    default:
      return undefined;
  }
}

function workOut(name: string, until: string, atWarSince: string): string[] {
  const tree = focuses[name]!;
  const done: string[] = [];
  const end = Date.parse(until);
  let now = Date.parse('1936-01-01');
  const day = (time: number) => new Date(time).toISOString().slice(0, 10);
  while (now < end) {
    const today = day(now);
    const open = Object.keys(tree).filter((id) => {
      const { needs = [], when = [], aiWhen = [], ai, excludes = [] } = tree[id]!;
      return !done.includes(id) && ai !== 'never' && (ai ?? '') <= today && needs.every((other) => done.includes(other)) &&
        !excludes.some((other) => done.includes(other)) && [...when, ...aiWhen].every((condition) => wasSo(condition, name, today, atWarSince) !== false);
    });
    // What has a date comes first, and nothing else starts that would still be under way then. See `nextFocus` in the rules.
    const dates = Object.keys(tree).flatMap((id) => {
      const { ai, when = [], aiWhen = [] } = tree[id]!;
      const off = [...when, ...aiWhen].some((condition) => wasSo(condition, name, ai ?? '', atWarSince) === false);
      return ai && ai !== 'never' && ai > today && !off ? [Date.parse(ai)] : [];
    });
    const room = (Math.min(...dates) - now) / DAY + LATE;
    const next = open.find((id) => tree[id]!.ai) ?? open.find((id) => tree[id]!.days <= room);
    if (next === undefined) {
      now += DAY;
      continue;
    }
    now += tree[next]!.days * DAY;
    if (now <= end) done.push(next);
  }
  return done;
}

/** Everything in a tree that was done in history by a date, in a war, but for what is still to come in a campaign. */
export function doneBy(tree: string, until: string, ...later: readonly string[]): string[] {
  return Object.entries(focuses[tree]!).flatMap(([id, { ai = '', when = [], aiWhen = [] }]) =>
    later.includes(id) || ai === 'never' || ai >= until || [...when, ...aiWhen].some((condition) => wasSo(condition, tree, until, '') === false) ? [] : [id]);
}
