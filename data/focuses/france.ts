import type { FocusTree } from '../../src/core/campaign/types';
import {
  atWar, boost, chose, equipment, factories, fallen, guarantee, industry, join, military, not, political, resources, ruled, sway, units,
} from './effects';
import { atHome } from './home';

export const france: FocusTree = {
  'fra.reforms': political([1, 0], 70, [boost('organization', 5), boost('building', 10), sway('democratic', 4)]),
  'fra.factories': industry([3, 0], 70, [factories(3)]),
  'fra.fortifications': military([5, 0], 70, [boost('defense', 8, 'infantry')]),
  'fra.littleEntente': political([0, 1], 35, [guarantee('czechoslovakia'), guarantee('romania'), guarantee('yugoslavia')], {
    needs: ['fra.reforms'], when: [ruled('democratic', 'neutral')], ai: 'never',
  }),
  'fra.britain': political([1, 1], 35, [join('allies')], { needs: ['fra.reforms'], when: [ruled('democratic')], ai: '1939-02-01' }),
  'fra.poland': political([1, 2], 21, [guarantee('poland')], {
    needs: ['fra.britain'], ai: '1939-04-01',
    when: [ruled('democratic', 'neutral'), not(chose('munich', 'settle', 'germany')), not(chose('prague', 'keep', 'germany'))],
  }),
  'fra.colonies': political([2, 1], 35, [units('infantry', 6, 'algiers')], { needs: ['fra.reforms'] }),
  'fra.lorraine': industry([4, 1], 70, [resources({ steel: 4 })], { needs: ['fra.factories'] }),
  'fra.nationalize': industry([3, 1], 70, [boost('production', 10), sway('communist', 2)], { needs: ['fra.factories'] }),
  'fra.tanks': military([5, 1], 70, [boost('attack', 10, 'tank'), equipment({ tanks: 25 })], { needs: ['fra.fortifications'] }),
  'fra.planes': military([6, 1], 70, [equipment({ planes: 40 })], { needs: ['fra.fortifications'] }),
  'fra.ardennes': military([5, 2], 70, [units('infantry', 6, 'reims'), units('artillery', 2, 'reims')], { needs: ['fra.tanks'] }),
  'fra.south': industry([4, 2], 70, [factories(3, 'toulouse')], { needs: ['fra.lorraine'] }),
  'fra.command': military([6, 2], 70, [boost('organization', 15)], { needs: ['fra.planes'] }),
  'fra.standards': industry([3, 2], 70, [boost('learning', 40)], { needs: ['fra.nationalize'] }),
  'fra.fightOn': political([2, 2], 21, [units('infantry', 8, 'algiers'), units('tank', 2, 'algiers'), sway('democratic', 5)], {
    needs: ['fra.colonies'], when: [atWar(), fallen('france')],
  }),
  'fra.liberation': political([2, 3], 70, [boost('attack', 10), boost('training', 20), sway('democratic', 2)], { needs: ['fra.fightOn'], when: [atWar()] }),
  ...atHome('france', 7),
};
