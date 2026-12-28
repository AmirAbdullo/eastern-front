import type { FocusCondition, FocusTree, Ideology } from '../../src/core/campaign/types';
import { any, boost, equipment, factories, industry, leans, military, political, ruled, sway, units } from './effects';

const kinds: readonly Ideology[] = ['democratic', 'neutral', 'fascist', 'communist'];
/**
 * For one kind of government only. The computer waits until others have a following, so a calm country does the same as in history.
 * And a government that has lost most of the people does not get that far any more: the Spanish one of 1937 would win its war with it.
 */
const home = (rule: Ideology): { needs: string[]; when: FocusCondition[]; aiWhen: FocusCondition[] } => ({
  needs: ['any.reserves'], when: [ruled(rule)], aiWhen: [leans(rule, 55), any(...kinds.filter((id) => id !== rule).map((id) => leans(id, 25)))],
});

/** For every country without a tree of its own. */
export const minor: FocusTree = {
  'any.unity': political([0, 0], 70, [boost('organization', 5)]),
  'any.industry': industry([1, 0], 70, [factories(1)]),
  'any.army': military([2, 0], 70, [units('infantry', 2)]),
  'any.arms': industry([1, 1], 70, [boost('production', 10)], { needs: ['any.industry'] }),
  'any.guns': military([2, 1], 70, [equipment({ guns: 20, artillery: 10 })], { needs: ['any.army'] }),
  'any.reserves': political([0, 1], 70, [boost('training', 20)], { needs: ['any.unity'] }),
  'any.expansion': industry([1, 2], 70, [factories(2)], { needs: ['any.arms'] }),
  'any.defense': military([2, 2], 70, [boost('defense', 7, 'infantry')], { needs: ['any.guns'] }),
  // How a government secures its place. Each country sees the way of its own as open, and the others as barred.
  'any.coalition': political([0, 3], 70, [sway('democratic', 4), boost('building', 5)], home('democratic')),
  'any.decrees': political([1, 3], 70, [sway('neutral', 4), boost('organization', 3)], home('neutral')),
  'any.oneParty': political([2, 3], 70, [sway('fascist', 4), boost('training', 10), boost('learning', -10)], home('fascist')),
  'any.stateLand': political([3, 3], 70, [sway('communist', 4), boost('building', 10), boost('production', -3)], home('communist')),
};
