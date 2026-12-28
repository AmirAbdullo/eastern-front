import type { FocusTree } from '../../src/core/campaign/types';
import {
  any, atPeace, atWar, boost, chose, enterWars, equipment, factories, from, industry, join, military, not, political, resources, ruled, send, sway, units,
} from './effects';
import { atHome } from './home';

/** Help for the Allies, and the war on their side, take a government of their kind. */
const elected = ruled('democratic');

export const usa: FocusTree = {
  'usa.newDeal': industry([3, 0], 70, [factories(5), sway('democratic', 3)]),
  'usa.neutrality': political([1, 0], 70, [boost('building', 15), sway('neutral', 1)]),
  'usa.army': military([5, 0], 70, [boost('training', 20)], { when: [from('1939-06-01')] }),
  'usa.dams': industry([4, 1], 70, [factories(4), sway('democratic', 1)], { needs: ['usa.newDeal'] }),
  'usa.oil': industry([3, 1], 70, [resources({ oil: 8, steel: 6 })], { needs: ['usa.newDeal'] }),
  'usa.cashAndCarry': political([1, 1], 35, [send(['uk', 'france'], { guns: 6 })], {
    needs: ['usa.neutrality'], when: [elected, from('1939-09-01')], ai: '1939-10-01',
  }),
  'usa.arsenal': industry([3, 2], 70, [factories(8)], { needs: ['usa.oil'], when: [from('1940-05-01')] }),
  'usa.lendLease': political([1, 2], 70, [send(['uk', 'ussr', 'china'], { guns: 10, tanks: 5, planes: 5 })], {
    needs: ['usa.cashAndCarry'], when: [elected], ai: '1941-01-01',
  }),
  'usa.rubber': industry([4, 2], 70, [resources({ rubber: 8 })], { needs: ['usa.dams'] }),
  'usa.airfields': military([6, 1], 70, [boost('attack', 10, 'air'), equipment({ planes: 40 })], { needs: ['usa.army'] }),
  'usa.tanks': military([5, 1], 70, [boost('production', 5), equipment({ tanks: 40 })], { needs: ['usa.army'] }),
  'usa.allies': political([0, 3], 21, [join('allies')], {
    needs: ['usa.neutrality'], when: [elected, atWar()], ai: '1941-12-01',
    aiWhen: [not(chose('america', 'silent', 'germany')), any(atWar('germany'), from('1941-12-20'))],
  }),
  'usa.intervene': political([2, 3], 70, [enterWars('uk'), join('allies')], {
    needs: ['usa.lendLease'], when: [elected, atPeace(), from('1941-06-01')], ai: '1942-06-01',
  }),
  'usa.fullEconomy': industry([3, 3], 70, [boost('production', 20), factories(8)], { needs: ['usa.arsenal'], when: [atWar()] }),
  'usa.standards': industry([4, 3], 70, [boost('learning', 50)], { needs: ['usa.rubber'] }),
  'usa.marines': military([6, 2], 70, [boost('landing', 25), units('infantry', 6)], { needs: ['usa.airfields'], ai: '1942-06-01' }),
  'usa.guns': military([5, 2], 70, [boost('attack', 15, 'artillery')], { needs: ['usa.tanks'] }),
  'usa.motors': military([5, 3], 70, [boost('speed', 10), boost('wear', -15)], { needs: ['usa.guns'] }),
  'usa.armies': military([6, 3], 70, [units('infantry', 10), units('tank', 4)], { needs: ['usa.marines'], when: [atWar()] }),
  ...atHome('usa', 7),
};
