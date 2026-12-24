import type { FocusTree } from '../../src/core/campaign/types';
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

function workOut(name: string, until: string, atWarSince: string): string[] {
  const tree = focuses[name]!;
  const done: string[] = [];
  const end = Date.parse(until);
  let now = Date.parse('1936-01-01');
  const day = (time: number) => new Date(time).toISOString().slice(0, 10);
  while (now < end) {
    const today = day(now);
    const open = Object.keys(tree).filter((id) => {
      const { needs = [], when = [], ai, excludes = [] } = tree[id]!;
      return !done.includes(id) && ai !== 'never' && (ai ?? '') <= today && needs.every((other) => done.includes(other)) &&
        !excludes.some((other) => done.includes(other)) && (!when.some(({ type }) => type === 'atWar') || atWarSince <= today);
    });
    const next = open.find((id) => tree[id]!.ai) ?? open[0];
    if (next === undefined) {
      now += DAY;
      continue;
    }
    now += tree[next]!.days * DAY;
    if (now <= end) done.push(next);
  }
  return done;
}

/** The focuses of a tree that lead somewhere else than to better factories and troops. */
export function doneBy(tree: string, ...later: readonly string[]): string[] {
  return Object.keys(focuses[tree]!).filter((id) => !later.includes(id));
}
