import type { FocusTree } from '../../src/core/campaign/types';
import {
  atWar, boost, chose, equipment, factories, fallen, industry, join, military, not, political, resources, ruled, sway, take, units, war,
} from './effects';
import { atHome } from './home';

/** The wars and the pact were the plans of the officers. A government of another kind drops them. */
const officers = ruled('fascist');

export const japan: FocusTree = {
  'jap.manchuria': industry([3, 0], 70, [factories(3, 'mukden'), resources({ steel: 3 })]),
  'jap.army': military([5, 0], 70, [boost('organization', 10), sway('fascist', 2)]),
  'jap.china': political([1, 0], 35, [war('china')], { when: [officers], ai: '1937-06-02' }),
  'jap.zaibatsu': industry([3, 1], 70, [factories(4), sway('democratic', 1)], { needs: ['jap.manchuria'] }),
  'jap.pact': political([0, 1], 35, [join('axis', true)], {
    needs: ['jap.china'], when: [officers], ai: '1940-08-20', aiWhen: [not(chose('asia', 'china', 'germany'))],
  }),
  'jap.indochina': political([1, 1], 35, [take(['france'], 'hanoi', 'hue', 'saigon')], {
    needs: ['jap.china'], when: [officers, fallen('france')], ai: '1940-08-18',
  }),
  'jap.south': political([0, 2], 35, [war('usa', 90), war('uk', 60), war('netherlands', 60)], {
    needs: ['jap.indochina'], excludes: ['jap.north'], when: [officers], ai: '1941-11-02',
  }),
  'jap.north': political([2, 2], 35, [war('ussr')], { needs: ['jap.china'], excludes: ['jap.south'], when: [officers], ai: 'never' }),
  'jap.synthetics': industry([4, 1], 70, [resources({ oil: 3, rubber: 2 })], { needs: ['jap.manchuria'] }),
  'jap.infiltration': military([5, 1], 70, [boost('attack', 7, 'infantry'), boost('speed', 10, 'infantry')], { needs: ['jap.army'] }),
  'jap.planes': military([6, 1], 70, [boost('attack', 10, 'air'), equipment({ planes: 30 })], { needs: ['jap.army'] }),
  'jap.arms': industry([3, 2], 70, [boost('production', 10)], { needs: ['jap.zaibatsu'] }),
  'jap.landings': military([6, 2], 70, [boost('landing', 35)], { needs: ['jap.planes'] }),
  'jap.standards': industry([4, 2], 70, [boost('learning', 40)], { needs: ['jap.synthetics'] }),
  'jap.tanks': military([5, 2], 70, [boost('attack', 10, 'tank'), equipment({ tanks: 20 })], { needs: ['jap.infiltration'] }),
  'jap.garrison': political([0, 3], 35, [units('infantry', 8)], { needs: ['jap.south'], when: [atWar()] }),
  'jap.warEconomy': industry([3, 3], 70, [boost('production', 10), boost('wear', -10), sway('fascist', -2)], { needs: ['jap.arms'], when: [atWar()] }),
  ...atHome('japan', 7),
};
