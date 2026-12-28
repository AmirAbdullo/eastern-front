import type { FocusTree } from '../../src/core/campaign/types';
import {
  annex, atWar, boost, chose, enterWars, equipment, factories, fallen, industry, join, military, not, political, resources, ruled, sway, units, war,
} from './effects';
import { atHome } from './home';

/** Without the alliance, Italy looks on. */
const bound = not(chose('steelPact', 'loose', 'germany'));
/** Only the government that Italy begins with wants an empire and the alliance with Germany. */
const imperial = ruled('fascist');

export const italy: FocusTree = {
  'ita.africa': political([1, 0], 35, [units('infantry', 4, 'tripoli')]),
  'ita.selfReliance': industry([3, 0], 70, [factories(2), resources({ steel: 2 }), sway('fascist', 1)]),
  'ita.officers': military([5, 0], 70, [boost('organization', 10)]),
  'ita.albania': political([0, 1], 35, [annex('albania')], { needs: ['ita.africa'], when: [imperial], ai: '1939-03-04' }),
  'ita.pact': political([1, 1], 35, [join('axis', true)], { needs: ['ita.africa'], when: [imperial], ai: '1939-04-17', aiWhen: [bound] }),
  'ita.milan': industry([3, 1], 70, [factories(3, 'milan')], { needs: ['ita.selfReliance'] }),
  // Few people wanted these wars. The one on Greece says nothing about it here: with `sway` in it, it would never count as pointless.
  'ita.enter': political([1, 2], 28, [enterWars('germany'), sway('fascist', -4)], {
    needs: ['ita.pact'], excludes: ['ita.neutral'], when: [imperial, fallen('france')], ai: '1940-05-13', aiWhen: [bound],
  }),
  'ita.greece': political([0, 2], 28, [war('greece')], { needs: ['ita.albania'], when: [imperial], ai: '1940-09-30', aiWhen: [bound] }),
  'ita.neutral': political([2, 2], 70, [boost('building', 25), boost('defense', 5), sway('neutral', 5)], {
    needs: ['ita.africa'], excludes: ['ita.enter'], ai: 'never',
  }),
  'ita.oil': industry([4, 1], 70, [resources({ oil: 3 })], { needs: ['ita.selfReliance'] }),
  'ita.tanks': military([5, 1], 70, [boost('attack', 10, 'tank'), equipment({ tanks: 20 })], { needs: ['ita.officers'] }),
  'ita.planes': military([6, 1], 70, [boost('attack', 10, 'air'), equipment({ planes: 25 })], { needs: ['ita.officers'] }),
  'ita.arms': industry([3, 2], 70, [boost('production', 10)], { needs: ['ita.milan'] }),
  'ita.mountain': military([5, 2], 70, [boost('defense', 8, 'infantry')], { needs: ['ita.tanks'] }),
  'ita.guns': military([6, 2], 70, [boost('attack', 15, 'artillery'), equipment({ artillery: 20 })], { needs: ['ita.planes'] }),
  'ita.standards': industry([4, 2], 70, [boost('learning', 40)], { needs: ['ita.oil'] }),
  'ita.desert': political([1, 3], 35, [units('infantry', 4, 'tripoli'), units('tank', 2, 'tripoli')], { needs: ['ita.enter'], when: [atWar()] }),
  ...atHome('italy', 7),
};
