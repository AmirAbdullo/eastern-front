import type { FocusCondition, FocusTree } from '../../src/core/campaign/types';
import {
  annex, any, as, atPeace, atWar, boost, chose, drift, equipment, factories, from, guarantee, holds, industry, inLane, invite, leans, military, not, political, propose,
  request, resources, ruled, send, sway, take, trust, units,
} from './effects';

/*
 * The way of history and two others, and what all of them need: an industry that moves out of reach, and an army that learns to
 * attack in winter. Which way is open depends on what has been decided, see data/decisions/ussr.ts.
 *
 * Only a communist government takes land from its neighbors. Industry, army and the defense against an invasion are for every
 * government, and what they do for the support of ideas has to be true under each of them.
 */

/** A treaty takes two. Without one there is no share of Poland either. */
const refusals: readonly FocusCondition[] = [
  chose('pact', 'none', 'germany'), chose('pact', 'poland', 'germany'), chose('pact', 'none'), chose('pact', 'west'),
];
const noTreaty = any(...refusals);
const treaty = refusals.map(not);
const invaded = atWar('germany');
const soviet = ruled('communist');

const abroad = inLane('sov.history', {
  'sov.farEast': political([0, 0], 35, [units('infantry', 6, 'vladivostok')]),
  'sov.mongolia': political([1, 0], 35, [invite('mongolia', 'comintern')], { when: [soviet] }),
  'sov.security': political([2, 0], 42, [trust('france', 15), trust('uk', 10), trust('czechoslovakia', 15), sway('democratic', 1)], { ai: '1936-05-01' }),
  // The treaty put an end to what Soviet newspapers had written against fascism.
  'sov.berlin': political([0, 1], 35, [resources({ rubber: 3 }), sway('fascist', 2)], {
    needs: ['sov.farEast'], when: [not(ruled('democratic')), ...treaty], ai: '1939-07-20',
  }),
  'sov.neutrality': political([1, 1], 28, [trust('japan', 30), units('infantry', 2, 'moscow')], { needs: ['sov.mongolia'], when: [atPeace('japan')], ai: '1941-03-16' }),
  'sov.poland': political([0, 2], 14, [take(['poland', 'germany'], 'vilnius', 'bialystok', 'pinsk', 'lvov')], {
    needs: ['sov.berlin'], when: [soviet, from('1939-09-01'), ...treaty], ai: '1939-09-03', aiWhen: [atWar('poland', 'germany')],
  }),
  'sov.karelia': political([1, 2], 70, [take(['finland'], 'viipuri'), sway('communist', -2), as('finland', sway('fascist', 2))], {
    needs: ['sov.berlin'], when: [soviet, not(chose('finland', 'settle'))], ai: '1940-01-02',
  }),
  'sov.baltics': political([0, 3], 35, [annex('estonia'), annex('latvia'), annex('lithuania')], { needs: ['sov.poland'], when: [soviet, ...treaty], ai: '1940-05-12' }),
  // The first of the losses that cost the king of Romania his throne ten weeks later.
  'sov.bessarabia': political([1, 3], 21, [take(['romania'], 'kishinev'), as('romania', sway('fascist', 4))], {
    needs: ['sov.poland'], when: [soviet, ...treaty], ai: '1940-06-18',
  }),
  'sov.homeFront': political([0, 4], 28, [boost('training', 25), units('infantry', 8), sway('fascist', -3)], { when: [invaded], ai: '1941-06-01' }),
  'sov.partisans': political([0, 5], 42, [as('germany', boost('repair', -4))], { needs: ['sov.homeFront'], when: [invaded], ai: '1942-07-01' }),
  'sov.allies': political([1, 5], 21, [trust('uk', 10), trust('usa', 10), equipment({ planes: 10 })], {
    needs: ['sov.homeFront'], when: [invaded, atWar('germany', 'uk')], ai: '1941-10-20',
  }),
  'sov.iceRoad': political([2, 5], 28, [boost('repair', 3), units('infantry', 2, 'leningrad')], {
    needs: ['sov.homeFront'], when: [invaded, holds('leningrad'), from('1941-11-20')], ai: '1941-12-28',
  }),
  'sov.neighbors': political([0, 6], 42, [boost('repair', 5), boost('attack', 3)], {
    needs: ['sov.partisans'], when: [invaded, holds('kiev'), holds('smolensk'), from('1943-09-01')], ai: '1943-11-01',
  }),
  'sov.convoys': political([1, 6], 42, [boost('speed', 4), resources({ oil: 1, rubber: 2 })], {
    needs: ['sov.allies'], when: [invaded, atWar('germany', 'uk'), not(chose('lendLease', 'alone'))], ai: '1942-05-01',
  }),
  'sov.tehran': political([1, 7], 28, [trust('uk', 10), trust('usa', 15), propose('uk', request('front')), propose('usa', request('front')), sway('democratic', 1)], {
    needs: ['sov.convoys'], when: [invaded, atWar('germany', 'usa'), from('1943-10-01')], ai: '1943-10-20',
  }),
});

/** Prepared for the attack: whoever set out on that course in 1939, or called the army up in spring 1941. */
const ready = any(chose('course', 'ready'), chose('warnings', 'mobilize'));
const early = inLane('sov.early', {
  'sov.callUp': political([4, 0], 35, [units('infantry', 4, 'moscow'), boost('training', 8)], { when: [ready] }),
  'sov.warGames': military([5, 0], 42, [boost('organization', 5)], { when: [ready] }),
  'sov.oldGuns': military([4, 1], 56, [boost('defense', 4, 'infantry', 'artillery'), equipment({ guns: -20 })], { needs: ['sov.callUp'], when: [ready, not(chose('line', 'new'))] }),
  'sov.mechanized': military([5, 1], 70, [units('tank', 3, 'kiev'), equipment({ tanks: -20 })], { needs: ['sov.warGames'], when: [ready] }),
  'sov.stores': industry([4, 2], 56, [boost('repair', 4), equipment({ guns: 30, artillery: 5 })], { needs: ['sov.callUp'], when: [ready] }),
  'sov.fieldStrips': military([5, 2], 42, [equipment({ planes: 20 }), boost('defense', 5, 'air')], { needs: ['sov.warGames'], when: [ready] }),
  'sov.reserveFront': military([4, 3], 42, [units('infantry', 5, 'smolensk')], { needs: ['sov.stores'], when: [ready] }),
  'sov.movedEarly': industry([5, 3], 70, [factories(3, 'sverdlovsk'), boost('building', -4)], { needs: ['sov.fieldStrips'], when: [ready] }),
  'sov.counterPlan': military([4, 4], 42, [boost('attack', 4), boost('speed', 3)], { needs: ['sov.reserveFront'], when: [ready, invaded] }),
  'sov.secondWave': military([5, 4], 42, [units('tank', 2, 'tula'), units('infantry', 4, 'tula')], { needs: ['sov.movedEarly'], when: [ready, invaded], ai: '1941-09-01' }),
});

/** Together with London and Paris, and in the war while there is still a front in France. */
const withWest = any(chose('course', 'west'), chose('pact', 'west'));
const western = inLane('sov.western', {
  'sov.staffTalks': political([6, 0], 35, [trust('uk', 10), trust('france', 10), sway('democratic', 1)], { when: [withWest], ai: '1939-04-20' }),
  // Also open to those whom Germany has turned down.
  'sov.london': political([7, 1], 49, [trust('uk', 25), trust('france', 25), resources({ rubber: 3 }), as('uk', send(['ussr'], { planes: 3, tanks: 2 })), sway('democratic', 2)], {
    needs: ['sov.security'], when: [noTreaty], ai: '1939-08-01',
  }),
  'sov.oldBorder': political([8, 2], 70, [boost('defense', 6, 'infantry', 'artillery'), units('infantry', 6, 'minsk')], { needs: ['sov.london'], when: [noTreaty], ai: '1939-10-01' }),
  'sov.machineTools': industry([6, 2], 70, [factories(2, 'gorky'), boost('learning', 15)], { needs: ['sov.london'], when: [withWest] }),
  'sov.guarantees': political([7, 2], 28, [guarantee('estonia'), guarantee('latvia'), guarantee('lithuania'), trust('uk', 5)], { needs: ['sov.london'], when: [withWest], ai: '1939-09-20' }),
  'sov.planesWest': political([6, 1], 35, [equipment({ planes: -10 }), as('france', equipment({ planes: 10 })), trust('france', 15)], { needs: ['sov.staffTalks'], when: [withWest, atPeace('france')] }),
  'sov.springPlan': military([7, 3], 56, [boost('attack', 5), units('tank', 2, 'minsk')], { needs: ['sov.guarantees'], when: [withWest], ai: '1940-02-15' }),
  'sov.twoFronts': military([7, 4], 42, [boost('organization', 5), boost('speed', 4)], { needs: ['sov.springPlan'], when: [withWest, invaded], ai: '1940-05-28' }),
  'sov.pooling': industry([6, 4], 49, [as('uk', send(['ussr'], { guns: 4, tanks: 2, planes: 2 })), resources({ rubber: 1, oil: 1 })], {
    needs: ['sov.machineTools'], when: [withWest, invaded, atWar('germany', 'uk')], ai: '1940-07-15',
  }),
  'sov.longWar': political([8, 4], 56, [boost('training', 12), boost('production', 5)], { needs: ['sov.springPlan'], when: [withWest, invaded], ai: '1940-09-10' }),
  'sov.jointStaff': military([7, 5], 56, [boost('attack', 4), propose('uk', request('front')), propose('usa', request('front'))], {
    needs: ['sov.twoFronts'], when: [withWest, invaded, atWar('germany', 'uk')], ai: '1942-02-01',
  }),
});

/**
 * Another government, by votes or by the army. The first row is for the one that is still there: it lets go a little, and those who
 * want another one gain by it. Both wait until enough people ask. The new constitution promised a choice of candidates, and the
 * government took that back in October 1937. Below is what comes after a change, by whatever way it came.
 */
const other = ruled('democratic', 'neutral');
const change = inLane('sov.change', {
  'sov.arrestsStop': political([15, 0], 49, [sway('democratic', 4), sway('neutral', 4), boost('organization', 5), boost('production', -3)], {
    when: [soviet, from('1937-06-12'), any(leans('democratic', 15), leans('neutral', 36))], ai: 'never',
  }),
  'sov.ballot': political([16, 0], 56, [sway('democratic', 8), trust('uk', 5), trust('usa', 5)], {
    when: [soviet, from('1936-12-05'), leans('democratic', 15)], ai: 'never',
  }),
  // Many officers were in the camps, and so were the people who had to dig the canals.
  'sov.campsOpen': political([15, 1], 56, [sway('democratic', 4), boost('organization', 5), trust('usa', 10), boost('building', -8)], {
    needs: ['sov.arrestsStop'], when: [other], aiWhen: [atPeace('germany')],
  }),
  'sov.assembly': political([16, 1], 70, [sway('democratic', 6), drift('democratic', 0.3), trust('uk', 15), trust('usa', 15), boost('production', -3)], {
    needs: ['sov.ballot'], when: [other], aiWhen: [atPeace('germany')],
  }),
  // The end of the collective farms. The works get less grain and fewer hands for a while.
  'sov.villages': industry([15, 2], 70, [sway('communist', -5), drift('communist', -0.3), boost('training', 10), boost('production', -4)], {
    needs: ['sov.campsOpen'], when: [not(soviet)], aiWhen: [atPeace('germany')],
  }),
  'sov.borderTreaties': political([16, 2], 42, [
    guarantee('estonia'), guarantee('latvia'), guarantee('lithuania'), trust('finland', 25), trust('poland', 25), trust('uk', 10),
  ], { needs: ['sov.assembly'], when: [other], aiWhen: [atPeace('germany')] }),
});

/** Whatever the enemy cannot reach decides the war: new works in the east, and then the old ones on trains. */
const economy = inLane('sov.economy', {
  'sov.heavyIndustry': industry([10, 0], 70, [factories(5), sway('communist', 1)]),
  'sov.thirdPlan': industry([9, 1], 70, [factories(5), sway('communist', 1)], { needs: ['sov.heavyIndustry'] }),
  'sov.urals': industry([10, 1], 70, [resources({ steel: 5 }), factories(2, 'gorky')], { needs: ['sov.heavyIndustry'] }),
  'sov.oil': industry([11, 1], 70, [resources({ oil: 5 })], { needs: ['sov.heavyIndustry'] }),
  'sov.standards': industry([9, 2], 70, [boost('learning', 40)], { needs: ['sov.thirdPlan'] }),
  'sov.shadowWorks': industry([10, 2], 56, [factories(2, 'chelyabinsk')], { needs: ['sov.urals'], ai: '1940-07-20' }),
  'sov.stateReserves': industry([11, 2], 49, [equipment({ guns: 30, artillery: 5 }), boost('repair', 2)], { needs: ['sov.oil'], ai: '1940-10-01' }),
  'sov.council': industry([10, 3], 14, [boost('building', 10), boost('speed', 2)], { needs: ['sov.shadowWorks'], when: [invaded], ai: '1941-08-20' }),
  'sov.eastward': industry([10, 4], 56, [factories(4, 'gorky'), boost('production', 10)], { needs: ['sov.urals'], when: [invaded], ai: '1941-07-01' }),
  'sov.tankCity': industry([9, 5], 70, [boost('production', 10), equipment({ tanks: 40 })], { needs: ['sov.eastward'], when: [atWar()] }),
  'sov.easternSteel': industry([10, 5], 56, [resources({ steel: 4 }), boost('learning', 10)], { needs: ['sov.eastward'], when: [invaded], ai: '1942-02-01' }),
  'sov.everybody': industry([11, 5], 42, [boost('production', 5), boost('training', 5)], { needs: ['sov.eastward'], when: [invaded], ai: '1942-03-25' }),
  'sov.railways': industry([11, 6], 70, [boost('speed', 4), boost('building', 10)], { needs: ['sov.everybody'], ai: '1943-02-01' }),
  'sov.repairShops': industry([9, 6], 42, [boost('wear', -8)], { needs: ['sov.tankCity'], when: [invaded], ai: '1943-04-10' }),
  'sov.rebuild': industry([10, 7], 70, [factories(4, 'kharkov'), resources({ steel: 2 })], {
    needs: ['sov.easternSteel'], when: [invaded, holds('kharkov'), holds('stalino'), from('1943-09-01')], ai: '1943-12-15',
  }),
});

/** An army that learns to attack, one winter after the other. */
const army = inLane('sov.army', {
  'sov.officers': military([13, 0], 70, [boost('organization', 10)]),
  'sov.tanks': military([12, 1], 70, [boost('attack', 10, 'tank'), equipment({ tanks: 30 })], { needs: ['sov.officers'] }),
  'sov.guns': military([14, 1], 70, [boost('attack', 15, 'artillery'), equipment({ artillery: 25 })], { needs: ['sov.officers'] }),
  'sov.airfields': military([14, 2], 70, [boost('attack', 10, 'air'), equipment({ planes: 30 })], { needs: ['sov.guns'] }),
  'sov.militia': military([12, 2], 14, [units('infantry', 2, 'moscow'), units('infantry', 1, 'leningrad')], { needs: ['sov.officers'], when: [invaded], ai: '1941-07-05' }),
  'sov.winter': military([13, 3], 42, [boost('defense', 8, 'infantry')], { needs: ['sov.tanks'], when: [atWar()], ai: '1941-09-20' }),
  'sov.moscowWinter': military([13, 4], 28, [boost('attack', 2), units('infantry', 2, 'moscow')], {
    needs: ['sov.winter'], when: [invaded, from('1941-11-01'), holds('moscow')], ai: '1941-11-08',
  }),
  'sov.deep': military([12, 4], 70, [boost('attack', 7), boost('speed', 10)], { needs: ['sov.winter'], when: [atWar()], ai: '1942-09-01' }),
  'sov.guards': military([14, 3], 70, [boost('attack', 7, 'infantry'), boost('organization', 10)], { needs: ['sov.airfields'], when: [atWar()] }),
  'sov.rockets': military([14, 4], 70, [boost('attack', 5, 'artillery'), equipment({ artillery: 20 })], { needs: ['sov.guards'], when: [atWar()], ai: '1943-06-01' }),
  'sov.volgaWinter': military([13, 5], 35, [units('tank', 2, 'saratov'), units('infantry', 2, 'saratov'), boost('attack', 3, 'tank')], {
    needs: ['sov.winter'], when: [invaded, from('1942-11-01')], ai: '1942-11-12',
  }),
  'sov.tankArmies': military([12, 5], 56, [boost('attack', 5, 'tank'), units('tank', 2, 'moscow')], { needs: ['sov.deep'], when: [invaded], ai: '1943-01-05' }),
  'sov.airArmies': military([14, 5], 56, [boost('attack', 6, 'air'), equipment({ planes: 25 })], { needs: ['sov.rockets'], when: [invaded], ai: '1944-03-01' }),
  'sov.thirdWinter': military([13, 6], 35, [boost('organization', 5), boost('attack', 3)], { needs: ['sov.volgaWinter'], when: [invaded, from('1943-12-01')], ai: '1944-01-10' }),
  'sov.summer': military([13, 7], 42, [boost('speed', 5), boost('attack', 3), units('tank', 2, 'smolensk')], {
    needs: ['sov.thirdWinter'], when: [invaded, from('1944-05-01')], ai: '1944-05-10',
  }),
});

export const ussr: FocusTree = { ...abroad, ...early, ...western, ...change, ...economy, ...army };
