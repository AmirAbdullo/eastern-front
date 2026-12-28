import type { FocusTree } from '../../src/core/campaign/types';
import {
  atWar, boost, chose, equipment, factories, fallen, guarantee, industry, invite, military, not, political, resources, ruled, sway, units,
} from './effects';
import { atHome } from './home';

/** Who stands up for small countries on the continent. */
const free = ruled('democratic', 'neutral');

export const uk: FocusTree = {
  'eng.rearm': political([1, 0], 70, [boost('production', 10)]),
  'eng.shadow': industry([3, 0], 70, [factories(4, 'birmingham')]),
  'eng.army': military([5, 0], 70, [units('infantry', 6), boost('training', 15)]),
  'eng.empire': political([2, 1], 70, [resources({ rubber: 3, oil: 3 }), sway('neutral', 1)], { needs: ['eng.rearm'] }),
  'eng.france': political([0, 1], 35, [invite('france', 'allies')], { needs: ['eng.rearm'], when: [ruled('democratic')], ai: '1938-10-15' }),
  'eng.poland': political([0, 2], 21, [guarantee('poland')], { 
    needs: ['eng.france'], when: [free, not(chose('munich', 'settle', 'germany')), not(chose('prague', 'keep', 'germany'))], ai: '1939-03-16',
  }),
  'eng.lowCountries': political([1, 2], 21, [guarantee('belgium'), guarantee('netherlands'), guarantee('norway'), guarantee('denmark')], {
    needs: ['eng.france'], when: [free], ai: '1939-04-20',
  }),
  'eng.balkans': political([2, 2], 21, [guarantee('greece')], { needs: ['eng.france'], when: [free], ai: '1939-05-20' }),
  'eng.aircraft': industry([4, 1], 70, [factories(2, 'manchester'), equipment({ planes: 30 })], { needs: ['eng.shadow'] }),
  'eng.radar': military([6, 1], 70, [boost('attack', 15, 'air')], { needs: ['eng.army'] }),
  'eng.steel': industry([3, 1], 70, [resources({ steel: 5 })], { needs: ['eng.shadow'] }),
  'eng.tanks': military([5, 1], 70, [boost('attack', 10, 'tank'), equipment({ tanks: 25 })], { needs: ['eng.army'] }),
  'eng.homeGuard': military([6, 2], 35, [units('infantry', 6, 'london'), boost('defense', 5, 'infantry'), sway('democratic', 2)], {
    needs: ['eng.radar'], when: [atWar(), fallen('france')],
  }),
  'eng.desert': military([5, 2], 35, [units('infantry', 4, 'alexandria'), units('tank', 2, 'alexandria')], { needs: ['eng.tanks'], when: [atWar()] }),
  'eng.warEconomy': industry([3, 2], 70, [boost('production', 10), factories(2)], { needs: ['eng.steel'], when: [atWar()] }),
  'eng.atlantic': political([0, 3], 70, [resources({ steel: 5, oil: 5 }), equipment({ guns: 60, tanks: 20 })], {
    needs: ['eng.poland'], when: [free, atWar()], ai: '1940-09-01',
  }),
  'eng.standards': industry([4, 2], 70, [boost('learning', 40)], { needs: ['eng.aircraft'] }),
  'eng.guns': military([6, 3], 70, [boost('attack', 15, 'artillery')], { needs: ['eng.homeGuard'] }),
  'eng.combined': military([5, 3], 70, [boost('landing', 25), boost('organization', 10)], { needs: ['eng.desert'], ai: '1942-08-01' }),
  ...atHome('uk', 7),
};
