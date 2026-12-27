import type { FocusTree } from '../../src/core/campaign/types';
import {
  annex, atWar, boost, chose, equipment, factories, from, industry, invite, military, not, political, resources, take, units,
} from './effects';

export const ussr: FocusTree = {
  'sov.heavyIndustry': industry([4, 0], 70, [factories(5)]),
  'sov.farEast': political([0, 0], 35, [units('infantry', 6, 'vladivostok')]),
  'sov.officers': military([6, 0], 70, [boost('organization', 10)]),
  'sov.mongolia': political([1, 0], 35, [invite('mongolia', 'comintern')]),
  'sov.berlin': political([0, 1], 35, [resources({ rubber: 3 })], {
    needs: ['sov.farEast'], when: [not(chose('pact', 'none', 'germany')), not(chose('pact', 'poland', 'germany'))], ai: '1939-07-20',
  }),
  'sov.poland': political([0, 2], 14, [take(['poland', 'germany'], 'vilnius', 'bialystok', 'pinsk', 'lvov')], {
    
    needs: ['sov.berlin'], when: [from('1939-09-01'), not(chose('pact', 'none', 'germany')), not(chose('pact', 'poland', 'germany'))], ai: '1939-09-03', aiWhen: [atWar('poland', 'germany')],
  }),
  'sov.karelia': political([1, 2], 70, [take(['finland'], 'viipuri')], { needs: ['sov.berlin'], ai: '1940-01-02' }),
  'sov.baltics': political([0, 3], 35, [annex('estonia'), annex('latvia'), annex('lithuania')], { needs: ['sov.poland'], ai: '1940-05-12' }),
  'sov.bessarabia': political([1, 3], 21, [take(['romania'], 'kishinev')], { needs: ['sov.poland'], ai: '1940-06-18' }),
  'sov.urals': industry([4, 1], 70, [resources({ steel: 5 }), factories(2, 'gorky')], { needs: ['sov.heavyIndustry'] }),
  'sov.thirdPlan': industry([3, 1], 70, [factories(5)], { needs: ['sov.heavyIndustry'] }),
  'sov.tanks': military([6, 1], 70, [boost('attack', 10, 'tank'), equipment({ tanks: 30 })], { needs: ['sov.officers'] }),
  'sov.oil': industry([5, 1], 70, [resources({ oil: 5 })], { needs: ['sov.heavyIndustry'] }),
  'sov.guns': military([7, 1], 70, [boost('attack', 15, 'artillery'), equipment({ artillery: 25 })], { needs: ['sov.officers'] }),
  'sov.standards': industry([3, 2], 70, [boost('learning', 40)], { needs: ['sov.thirdPlan'] }),
  'sov.airfields': military([7, 2], 70, [boost('attack', 10, 'air'), equipment({ planes: 30 })], { needs: ['sov.guns'] }),
  'sov.homeFront': political([0, 4], 28, [boost('training', 25), units('infantry', 8)], { when: [atWar('germany')], ai: '1941-06-01' }),
  'sov.eastward': industry([4, 2], 70, [factories(4, 'gorky'), boost('production', 10)], {
    needs: ['sov.urals'], when: [atWar('germany')], ai: '1941-07-01',
  }),
  'sov.winter': military([6, 2], 70, [boost('defense', 8, 'infantry')], { needs: ['sov.tanks'], when: [atWar()], ai: '1941-10-01' }),
  'sov.tankCity': industry([4, 3], 70, [boost('production', 10), equipment({ tanks: 40 })], { needs: ['sov.eastward'], when: [atWar()] }),
  'sov.deep': military([6, 3], 70, [boost('attack', 7), boost('speed', 10)], { needs: ['sov.winter'], when: [atWar()], ai: '1942-09-01' }),
  'sov.guards': military([7, 3], 70, [boost('attack', 7, 'infantry'), boost('organization', 10)], { needs: ['sov.airfields'], when: [atWar()] }),
};
