import type { FocusTree } from '../../src/core/campaign/types';
import {
  annex, any, as, atPeace, atWar, boost, chose, equipment, factories, from, holds, industry, inLane, invite, military, not, political, resources, take, trust, units,
} from './effects';

/** Germany has turned the treaty down: then there is none, and no share of Poland either. */
const noTreaty = any(chose('pact', 'none', 'germany'), chose('pact', 'poland', 'germany'));

const abroad = inLane('sov.abroad', {
  'sov.farEast': political([0, 0], 35, [units('infantry', 6, 'vladivostok')]),
  'sov.mongolia': political([1, 0], 35, [invite('mongolia', 'comintern')]),
  'sov.security': political([2, 0], 42, [trust('france', 15), trust('uk', 10), trust('czechoslovakia', 15)], { ai: '1936-05-01' }),
  'sov.berlin': political([0, 1], 35, [resources({ rubber: 3 })], { needs: ['sov.farEast'], when: [not(chose('pact', 'none', 'germany')), not(chose('pact', 'poland', 'germany'))], ai: '1939-07-20' }),
  // The road that was not taken in August 1939
  'sov.london': political([2, 1], 49, [trust('uk', 25), trust('france', 25), resources({ rubber: 3 }), as('uk', { type: 'send', to: ['ussr'], equipment: { planes: 3, tanks: 2 } })], {
    needs: ['sov.security'], when: [noTreaty], ai: '1939-08-01',
  }),
  'sov.poland': political([0, 2], 14, [take(['poland', 'germany'], 'vilnius', 'bialystok', 'pinsk', 'lvov')], {
    needs: ['sov.berlin'], when: [from('1939-09-01'), not(chose('pact', 'none', 'germany')), not(chose('pact', 'poland', 'germany'))], ai: '1939-09-03', aiWhen: [atWar('poland', 'germany')],
  }),
  'sov.karelia': political([1, 2], 70, [take(['finland'], 'viipuri')], { needs: ['sov.berlin'], ai: '1940-01-02' }),
  'sov.oldBorder': political([2, 2], 70, [boost('defense', 6, 'infantry', 'artillery'), units('infantry', 6, 'minsk')], { needs: ['sov.london'], when: [noTreaty], ai: '1939-10-01' }),
  'sov.baltics': political([0, 3], 35, [annex('estonia'), annex('latvia'), annex('lithuania')], { needs: ['sov.poland'], ai: '1940-05-12' }),
  'sov.bessarabia': political([1, 3], 21, [take(['romania'], 'kishinev')], { needs: ['sov.poland'], ai: '1940-06-18' }),
  'sov.neutrality': political([1, 1], 28, [trust('japan', 30), units('infantry', 2, 'moscow')], { needs: ['sov.mongolia'], when: [atPeace('japan')], ai: '1941-03-16' }),
  'sov.homeFront': political([0, 4], 28, [boost('training', 25), units('infantry', 8)], { when: [atWar('germany')], ai: '1941-06-01' }),
  'sov.convoys': political([1, 5], 42, [boost('speed', 4), resources({ oil: 1, rubber: 2 })], { needs: ['sov.homeFront'], when: [atWar('germany'), atWar('germany', 'uk')], ai: '1942-05-01' }),
  'sov.partisans': political([0, 5], 42, [as('germany', boost('repair', -4))], { needs: ['sov.homeFront'], when: [atWar('germany')], ai: '1942-07-01' }),
  'sov.neighbors': political([0, 6], 42, [boost('repair', 5), boost('attack', 3)], { needs: ['sov.partisans'], when: [atWar('germany'), holds('kiev'), holds('smolensk'), from('1943-09-01')], ai: '1943-11-01' }),
});

const economy = inLane('sov.economy', {
  'sov.heavyIndustry': industry([4, 0], 70, [factories(5)]),
  'sov.urals': industry([4, 1], 70, [resources({ steel: 5 }), factories(2, 'gorky')], { needs: ['sov.heavyIndustry'] }),
  'sov.thirdPlan': industry([3, 1], 70, [factories(5)], { needs: ['sov.heavyIndustry'] }),
  'sov.oil': industry([5, 1], 70, [resources({ oil: 5 })], { needs: ['sov.heavyIndustry'] }),
  'sov.standards': industry([3, 2], 70, [boost('learning', 40)], { needs: ['sov.thirdPlan'] }),
  'sov.eastward': industry([4, 2], 70, [factories(4, 'gorky'), boost('production', 10)], {
    needs: ['sov.urals'], when: [atWar('germany')], ai: '1941-07-01',
  }),
  'sov.tankCity': industry([4, 3], 70, [boost('production', 10), equipment({ tanks: 40 })], { needs: ['sov.eastward'], when: [atWar()] }),
  'sov.railways': industry([5, 3], 70, [boost('speed', 4), boost('building', 10)], { needs: ['sov.oil'], ai: '1943-02-01' }),
});

const army = inLane('sov.army', {
  'sov.officers': military([6, 0], 70, [boost('organization', 10)]),
  'sov.tanks': military([6, 1], 70, [boost('attack', 10, 'tank'), equipment({ tanks: 30 })], { needs: ['sov.officers'] }),
  'sov.guns': military([7, 1], 70, [boost('attack', 15, 'artillery'), equipment({ artillery: 25 })], { needs: ['sov.officers'] }),
  'sov.airfields': military([7, 2], 70, [boost('attack', 10, 'air'), equipment({ planes: 30 })], { needs: ['sov.guns'] }),
  'sov.winter': military([6, 2], 70, [boost('defense', 8, 'infantry')], { needs: ['sov.tanks'], when: [atWar()], ai: '1941-10-01' }),
  'sov.deep': military([6, 3], 70, [boost('attack', 7), boost('speed', 10)], { needs: ['sov.winter'], when: [atWar()], ai: '1942-09-01' }),
  'sov.guards': military([7, 3], 70, [boost('attack', 7, 'infantry'), boost('organization', 10)], { needs: ['sov.airfields'], when: [atWar()] }),
  'sov.rockets': military([7, 4], 70, [boost('attack', 5, 'artillery'), equipment({ artillery: 20 })], { needs: ['sov.guards'], when: [atWar()], ai: '1943-06-01' }),
});

export const ussr: FocusTree = { ...abroad, ...economy, ...army };
