import type { FocusTree } from '../../src/core/campaign/types';
import { boost, equipment, factories, industry, military, political, units } from './effects';

/** For every country without a tree of its own. */
export const minor: FocusTree = {
  'any.unity': political([0, 0], 70, [boost('organization', 5)]),
  'any.industry': industry([1, 0], 70, [factories(1)]),
  'any.army': military([2, 0], 70, [units('infantry', 1)]),
  'any.arms': industry([1, 1], 70, [boost('production', 10)], { needs: ['any.industry'] }),
  'any.guns': military([2, 1], 70, [equipment({ guns: 20, artillery: 10 })], { needs: ['any.army'] }),
  'any.reserves': political([0, 1], 70, [boost('training', 20)], { needs: ['any.unity'] }),
  'any.expansion': industry([1, 2], 70, [factories(2)], { needs: ['any.arms'] }),
  'any.defense': military([2, 2], 70, [boost('defense', 7, 'infantry')], { needs: ['any.guns'] }),
};
