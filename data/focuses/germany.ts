import type { FocusTree } from '../../src/core/campaign/types';
import {
  annex, any, atWar, boost, chose, equipment, factories, fallen, give, industry, invite, military, not, political, resources, ships, take, units, war,
} from './effects';

export const germany: FocusTree = {
  'ger.rhineland': political([1, 0], 35, [units('infantry', 4, 'cologne')], { when: [chose('rhineland', 'march')], ai: '1936-01-02' }),
  'ger.fourYears': industry([4, 0], 70, [factories(4)]),
  'ger.officers': military([6, 0], 70, [boost('organization', 10)]),
  'ger.italy': political([2, 1], 70, [invite('italy', 'axis', true)], { needs: ['ger.rhineland'], ai: '1936-10-01' }),
  'ger.austria': political([0, 1], 70, [annex('austria')], { needs: ['ger.rhineland'], when: [chose('austria', 'march')], ai: '1938-01-02' }),
  'ger.sudeten': political([0, 2], 70, [take(['czechoslovakia'], 'sudetenland'), give('hungary', ['czechoslovakia'], 'kosice')], {
    needs: ['ger.austria'], when: [chose('munich', 'conference')], ai: '1938-07-22',
  }),
  'ger.prague': political([0, 3], 35, [give('slovakia', ['czechoslovakia'], 'bratislava'), annex('czechoslovakia')], {
    needs: ['ger.sudeten'], when: [chose('prague', 'occupy')], ai: '1939-02-08',
  }),
  'ger.moscow': political([1, 4], 35, [resources({ steel: 2, oil: 3 })], { needs: ['ger.prague'], when: [chose('pact', 'sign')], ai: '1939-07-01' }),
  'ger.danzig': political([0, 4], 28, [war('poland', 30)], { needs: ['ger.prague'], when: [not(chose('pact', 'poland'))], ai: '1939-08-04' }),
  'ger.north': political([1, 5], 35, [war('denmark', 20), war('norway', 40)], {
    needs: ['ger.danzig'], when: [not(chose('north', 'ore'))], ai: '1940-03-05', aiWhen: [chose('north', 'invade')],
  }),
  'ger.west': political([0, 5], 28, [war('netherlands', 30), war('belgium', 30), war('luxembourg', 30), war('france', 40)], {
    needs: ['ger.danzig'], ai: '1940-04-12', aiWhen: [any(atWar('france'), not(chose('pact', 'poland')))],
  }),
  // A road not taken: with it, an invasion of Britain is possible.
  'ger.ships': political([1, 6], 70, [ships], { needs: ['ger.west'], when: [fallen('france')], ai: 'never' }),
  'ger.partners': political([2, 5], 35, [
    give('hungary', ['romania'], 'cluj'), give('bulgaria', ['romania'], 'dobruja'),
    invite('hungary', 'axis', true), invite('romania', 'axis', true), invite('bulgaria', 'axis', true),
  ], {
    needs: ['ger.danzig'], ai: '1940-10-15',
  }),
  'ger.balkans': political([2, 6], 28, [war('yugoslavia', 30), war('greece')], { needs: ['ger.partners'], when: [chose('balkans', 'attack')], ai: '1941-03-09' }),
  'ger.east': political([0, 6], 35, [war('ussr', 100)], { needs: ['ger.danzig'], when: [chose('barbarossa', 'prepare')], ai: '1941-05-18' }),
  'ger.synthetics': industry([4, 1], 70, [resources({ oil: 4, rubber: 3 })], { needs: ['ger.fourYears'] }),
  'ger.armored': military([6, 1], 70, [boost('attack', 10, 'tank'), equipment({ tanks: 30 })], { needs: ['ger.officers'] }),
  'ger.roads': industry([5, 1], 70, [boost('building', 20)], { needs: ['ger.fourYears'] }),
  'ger.airfields': military([7, 1], 70, [boost('attack', 10, 'air'), equipment({ planes: 30 })], { needs: ['ger.officers'] }),
  'ger.arms': industry([4, 2], 70, [boost('production', 10)], { needs: ['ger.synthetics'] }),
  'ger.combined': military([6, 2], 70, [boost('attack', 5), boost('speed', 10)], { needs: ['ger.armored'] }),
  'ger.standards': industry([5, 2], 70, [boost('learning', 40), factories(3)], { needs: ['ger.roads'] }),
  'ger.guns': military([7, 2], 70, [boost('attack', 15, 'artillery'), equipment({ artillery: 25 })], { needs: ['ger.airfields'] }),
  'ger.heavy': military([6, 3], 70, [boost('attack', 10, 'tank'), boost('defense', 10, 'tank')], { needs: ['ger.combined'] }),
  'ger.forts': military([7, 3], 70, [boost('defense', 8, 'infantry')], { needs: ['ger.guns'] }),
  'ger.fullEconomy': industry([4, 3], 70, [boost('production', 15), boost('wear', -15)], { needs: ['ger.arms'], when: [atWar(), not(chose('economy', 'total'))], ai: '1942-03-01' }),
};
