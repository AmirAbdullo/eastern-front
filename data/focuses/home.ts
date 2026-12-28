import type { FocusCondition, FocusTree, Ideology } from '../../src/core/campaign/types';
import { politics } from '../ideology';
import { any, boost, inLane, leans, political, ruled, sway } from './effects';

const kinds: readonly Ideology[] = ['democratic', 'neutral', 'fascist', 'communist'];

/** When the computer secures the place of a government: others have a following, but the country is not split. */
export const whenRivalsRise = (rule: Ideology): FocusCondition[] => [leans(rule, 55), any(...kinds.filter((id) => id !== rule).map((id) => leans(id, 25)))];

/** How each kind of government secures its place: what people think of it, and what else it changes. */
export const homeEffects = {
  coalition: [sway('democratic', 4), boost('building', 5)],
  decrees: [sway('neutral', 4), boost('organization', 3)],
  oneParty: [sway('fascist', 4), boost('training', 10), boost('learning', -10)],
  stateLand: [sway('communist', 4), boost('building', 10), boost('production', -3)],
} as const;

/**
 * The same ways for a great power, as a column of their own beside its tree, for whoever governs it. The computer takes the way of a
 * government that history did not have, and leaves out that of the real one, which did what is in the rest of the tree.
 */
export function atHome(country: string, column: number): FocusTree {
  const way = (rule: Ideology, row: number, effects: (typeof homeEffects)[keyof typeof homeEffects]) => political([column, row], 70, effects, {
    when: [ruled(rule), leans(rule, 30)], ...((politics.history[country] ?? 'neutral') === rule ? { ai: 'never' as const } : { aiWhen: whenRivalsRise(rule) }),
  });
  return inLane('home', {
    'any.coalition': way('democratic', 0, homeEffects.coalition), 'any.decrees': way('neutral', 1, homeEffects.decrees),
    'any.oneParty': way('fascist', 2, homeEffects.oneParty), 'any.stateLand': way('communist', 3, homeEffects.stateLand),
  });
}
