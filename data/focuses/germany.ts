import type { FocusCondition, FocusDef, FocusTree } from '../../src/core/campaign/types';
import {
  annex, any, as, atPeace, atWar, boost, chose, drift, equipment, factories, fallen, friends, from, give, guarantee, holds, industry, inLane, invite, join, leans, military, not, peace,
  political, propose, resources, ruled, ruledIn, ships, sway, take, trust, trusts, units, war,
} from './effects';

/*
 * Three ways through the war, and what all of them need. Which way is open depends on what has been decided (`strategy` and the
 * decisions after it, in data/decisions/germany.ts): the others count as ruled out then, so nothing hangs on them. All three belong
 * to the government of 1936. Another one does not go on with its conquests, and has a part of the tree of its own.
 *
 * What a conquest does to the mood at home is a matter of the decision about it. With `sway` in it, a focus would never count as
 * pointless, not even when there is nobody left to conquer.
 */

const fascist = ruled('fascist');
/** For every government but that of 1936. */
const changed = not(fascist);

/** The steps that were taken. Most of them are also open to those who have other plans. */
const history = inLane('ger.history', {
  'ger.rhineland': political([1, 0], 35, [units('infantry', 4, 'cologne'), sway('fascist', 2)], { when: [chose('rhineland', 'march')], ai: '1936-01-02' }),
  'ger.italy': political([2, 1], 70, [invite('italy', 'axis', true)], { needs: ['ger.rhineland'], when: [fascist], ai: '1936-10-01' }),
  'ger.tokyo': political([3, 1], 35, [trust('japan', 15), trust('ussr', -10)], { needs: ['ger.rhineland'], when: [fascist, not(chose('asia', 'china'))], ai: '1936-12-15' }),
  'ger.austria': political([0, 1], 70, [annex('austria')], { needs: ['ger.rhineland'], when: [fascist, chose('austria', 'march')], ai: '1938-01-02' }),
  'ger.westWall': political([1, 2], 70, [boost('defense', 3, 'infantry')], { needs: ['ger.rhineland'], ai: '1938-04-01' }),
  'ger.sudeten': political([0, 2], 70, [take(['czechoslovakia'], 'sudetenland'), give('hungary', ['czechoslovakia'], 'kosice')], {
    needs: ['ger.austria'], when: [fascist, chose('munich', 'conference')], ai: '1938-07-22',
  }),
  'ger.prague': political([0, 3], 35, [give('slovakia', ['czechoslovakia'], 'bratislava'), annex('czechoslovakia')], {
    needs: ['ger.sudeten'], when: [fascist, chose('prague', 'occupy')], ai: '1939-02-08',
  }),
  'ger.rome': political([2, 3], 35, [trust('italy', 10), as('italy', equipment({ tanks: 10, planes: 10 }))], {
    needs: ['ger.italy'], when: [fascist, chose('steelPact', 'sign')], ai: '1939-04-17',
  }),
  'ger.moscow': political([1, 4], 35, [resources({ steel: 2, oil: 3 })], {
    needs: ['ger.prague'], when: [ruled('fascist', 'communist'), chose('pact', 'sign'), not(chose('pact', 'none', 'ussr')), not(chose('pact', 'west', 'ussr'))], ai: '1939-07-01',
  }),
  'ger.danzig': political([0, 4], 28, [war('poland', 30)], { needs: ['ger.prague'], when: [fascist, not(chose('pact', 'poland'))], ai: '1939-08-04' }),
  'ger.north': political([1, 5], 35, [war('denmark', 20), war('norway', 40)], {
    needs: ['ger.danzig'], when: [fascist, not(chose('north', 'ore'))], ai: '1940-03-05', aiWhen: [chose('north', 'invade')],
  }),
  'ger.west': political([0, 5], 28, [war('netherlands', 30), war('belgium', 30), war('luxembourg', 30), war('france', 40)], {
    needs: ['ger.danzig'], when: [fascist], ai: '1940-04-12', aiWhen: [any(atWar('france'), not(chose('pact', 'poland')))],
  }),
  'ger.partners': political([2, 5], 35, [
    give('hungary', ['romania'], 'cluj'), give('bulgaria', ['romania'], 'dobruja'),
    invite('hungary', 'axis', true), invite('romania', 'axis', true), invite('bulgaria', 'axis', true),
  ], {
    needs: ['ger.danzig'], when: [fascist], ai: '1940-10-15',
  }),
  'ger.transit': political([3, 5], 35, [trust('finland', 20), resources({ steel: 1 })], { needs: ['ger.danzig'], when: [fascist, atPeace('finland')], ai: '1940-08-20' }),
  'ger.balkans': political([2, 6], 28, [war('yugoslavia', 30), war('greece')], { needs: ['ger.partners'], when: [fascist, chose('balkans', 'attack')], ai: '1941-03-09' }),
  'ger.africa': political([3, 6], 28, [as('italy', units('tank', 2, 'tripoli')), trust('italy', 5)], { needs: ['ger.partners'], when: [atWar('uk'), friends('italy')], ai: '1941-01-10' }),
  'ger.east': political([0, 6], 35, [war('ussr', 100)], { needs: ['ger.danzig'], when: [fascist, chose('barbarossa', 'prepare'), not(chose('strategy', 'east'))], ai: '1941-05-18' }),
  'ger.rails': political([0, 7], 42, [boost('repair', 5), boost('speed', 3)], { needs: ['ger.east'], when: [atWar('ussr')], ai: '1941-09-20' }),
  'ger.summer': political([0, 8], 42, [equipment({ tanks: 30, artillery: 10 })], { needs: ['ger.rails'], when: [fascist, atWar('ussr'), chose('retreat', 'hold')], ai: '1943-04-10' }),
  // Another government gives up ground even where the old one had decided to hold it.
  'ger.shortFront': political([1, 8], 42, [boost('defense', 3, 'infantry', 'artillery'), boost('wear', -5)], {
    needs: ['ger.rails'], when: [atWar('ussr'), any(not(chose('retreat', 'hold')), changed), from('1943-03-01')], ai: '1943-04-10',
  }),
  'ger.lastLevy': political([0, 9], 28, [units('infantry', 6, 'berlin'), boost('organization', -5), sway('fascist', -6)], { when: [atWar('usa'), from('1944-10-01')], ai: '1944-10-10' }),
});

const withWest = (more: readonly FocusCondition[] = []): readonly FocusCondition[] => [fascist, chose('strategy', 'west'), ...more];
type Rest = Partial<Pick<FocusDef, 'needs' | 'when' | 'ai' | 'aiWhen'>>;

/** Britain first: a fleet of submarines and barges, the Mediterranean, and quiet in the east for as long as it lasts. */
const west = inLane('ger.western', {
  'ger.navalStaff': political([5, 0], 49, [boost('landing', 5), trust('uk', -5)], { when: withWest() }),
  'ger.shipyards': industry([4, 1], 70, [factories(3, 'hamburg')], { needs: ['ger.navalStaff'], when: withWest() }),
  'ger.longRange': military([6, 1], 70, [boost('attack', 8, 'air'), equipment({ planes: 25 })], { needs: ['ger.navalStaff'], when: withWest() }),
  'ger.boats': military([5, 2], 70, [as('uk', resources({ steel: -3, oil: -3 }))], { needs: ['ger.navalStaff'], when: withWest([atWar('uk')]) }),
  'ger.airborne': military([6, 3], 70, [boost('landing', 5), units('infantry', 3, 'munich')], { needs: ['ger.longRange'], when: withWest() }),
  'ger.longTreaty': political([4, 3], 42, [resources({ oil: 3, steel: 3 }), trust('ussr', 15), sway('communist', 2)], {
    when: withWest([atPeace('ussr'), chose('pact', 'sign'), not(chose('barbarossa', 'prepare'))]),
  }),
  'ger.channel': political([5, 4], 35, [units('infantry', 4, 'calais'), boost('landing', 5)], { needs: ['ger.boats'], when: withWest([atWar('uk'), holds('calais')]) }),
  'ger.convoys': military([4, 5], 70, [as('uk', boost('production', -8))], { needs: ['ger.channel'], when: withWest([atWar('uk')]) }),
  // Open with every strategy, as a road not taken: with it, an invasion of Britain is possible.
  'ger.ships': political([5, 6], 70, [ships], { needs: ['ger.west'], when: [fascist, fallen('france')], ai: '1941-02-01', aiWhen: [chose('strategy', 'west')] }),
  'ger.gibraltar': political([6, 5], 42, [as('spain', join('axis'))], { needs: ['ger.channel'], when: withWest([atWar('uk'), fallen('france'), trusts('spain', 20), ruledIn('spain', 'neutral', 'fascist')]) }),
  'ger.desert': military([6, 6], 49, [as('italy', units('tank', 3, 'tripoli')), as('italy', boost('attack', 8, 'tank'))], {
    needs: ['ger.channel'], when: withWest([atWar('uk'), friends('italy')]),
  }),
  'ger.island': industry([5, 7], 70, [factories(4), boost('repair', 8)], { needs: ['ger.ships'], when: withWest([holds('london')]) }),
  'ger.westPeace': political([4, 7], 28, [propose('uk', peace('lines')), trust('usa', 5)], { needs: ['ger.convoys'], when: withWest([atWar('uk'), fallen('france')]) }),
});

const withEast = (more: readonly FocusCondition[] = []): readonly FocusCondition[] => [fascist, chose('strategy', 'east'), ...more];
const inEast = (more: readonly FocusCondition[], rest: Rest = {}): Rest => ({ ...rest, when: withEast(more) });

/** The Soviet Union first and alone: Poland as a partner, and nothing that would bring in Britain and France. */
const east = inLane('ger.eastern', {
  'ger.eastStaff': political([8, 0], 49, [boost('speed', 3), trust('ussr', -10)], inEast([])),
  'ger.warsaw': political([7, 1], 49, [trust('poland', 20), resources({ steel: 1 })], inEast([atPeace('poland')], { needs: ['ger.eastStaff'] })),
  'ger.quietWest': political([9, 1], 49, [trust('uk', 15), trust('france', 15), sway('democratic', 1)], inEast([atPeace('uk'), atPeace('france')], { needs: ['ger.eastStaff'] })),
  'ger.borderRails': industry([8, 1], 70, [boost('repair', 5), factories(2, 'konigsberg')], inEast([], { needs: ['ger.eastStaff'] })),
  'ger.overseas': industry([9, 2], 49, [resources({ oil: 3, rubber: 2 }), trust('usa', 10), sway('democratic', 1)], inEast([atPeace('uk'), atPeace('usa')], { needs: ['ger.quietWest'] })),
  'ger.polishArmy': military([7, 3], 49, [as('poland', equipment({ guns: 80, tanks: 15, artillery: 15 })), as('poland', boost('organization', 10))],
    inEast([chose('pact', 'poland')], { needs: ['ger.warsaw'] })),
  'ger.fuel': military([8, 3], 70, [boost('speed', 5), equipment({ tanks: 25 })], inEast([], { needs: ['ger.borderRails'] })),
  'ger.baltic': political([7, 4], 42, [invite('lithuania', 'axis', true), invite('latvia', 'axis', true), invite('estonia', 'axis', true)],
    inEast([chose('pact', 'poland'), atPeace('ussr')], { needs: ['ger.polishArmy'] })),
  // Whoever arms against somebody for years does not take him by surprise.
  'ger.campaign': political([8, 4], 35, [war('ussr', 20)], inEast([chose('barbarossa', 'prepare')], { needs: ['ger.fuel'], ai: '1941-05-18' })),
  'ger.finns': political([7, 5], 42, [trust('finland', 25), as('finland', equipment({ guns: 50, artillery: 10 })), invite('finland', 'axis', true)],
    inEast([chose('pact', 'poland')], { needs: ['ger.baltic'] })),
  'ger.winterGear': military([9, 5], 49, [boost('defense', 4, 'infantry'), boost('wear', -8)], inEast([], { needs: ['ger.overseas'] })),
  'ger.dnieper': industry([8, 6], 70, [resources({ steel: 4 }), factories(2)], inEast([atWar('ussr'), holds('kiev')], { needs: ['ger.campaign'] })),
  'ger.wells': industry([9, 7], 70, [resources({ oil: 6 })], inEast([atWar('ussr'), holds('krasnodar')], { needs: ['ger.dnieper'] })),
  'ger.eastPeace': political([7, 7], 28, [propose('ussr', peace('lines')), trust('uk', 5)], inEast([atWar('ussr'), holds('kiev'), holds('smolensk')], { needs: ['ger.dnieper'] })),
});

/**
 * Another government. The way there begins under the old one, with the officers who warned of a war. What comes after it undoes what the
 * old one did at home, and then abroad. The republic and the councils each begin with a step of their own; an army government or a
 * monarchy has neither, and goes straight on to the rest.
 */
const change = inLane('ger.change', {
  // In November 1937 the heads of the army heard of the plans for a war, and two of them spoke against it. In a campaign that is only
  // about the war this changes nothing, and has to count as pointless there. So it has no price but the time.
  'ger.caution': political([11, 0], 49, [sway('neutral', 5), sway('democratic', 2), trust('uk', 5)], {
    // In the middle of a war, only when many already think so.
    when: [fascist, any(atPeace('uk'), leans('neutral', 20)), from('1937-11-05')], ai: 'never',
  }),
  'ger.constitution': political([10, 1], 70, [drift('democratic', 0.3), sway('democratic', 4), trust('uk', 15), trust('france', 15), trust('usa', 10)], {
    needs: ['ger.caution'], when: [ruled('democratic')],
  }),
  'ger.councils': industry([12, 1], 70, [drift('communist', 0.2), sway('communist', 4), factories(2), trust('ussr', 20), trust('uk', -10)], { when: [ruled('communist')] }),
  'ger.repeal': political([11, 2], 35, [sway('fascist', -4), boost('learning', 15), trust('usa', 10), trust('uk', 5)], {
    needs: ['ger.constitution', 'ger.councils'], when: [changed],
  }),
  'ger.exports': industry([10, 3], 70, [resources({ oil: 3, rubber: 2 }), factories(2), boost('attack', -4), trust('usa', 5)], {
    needs: ['ger.repeal'], when: [changed, atPeace('uk')],
  }),
  // Whoever is at war with one of them, or finds nobody to give anything back to, does the rest of it.
  'ger.neighbors': political([12, 3], 42, [
    give('czechoslovakia', ['germany'], 'prague'), guarantee('czechoslovakia'), guarantee('poland'), trust('poland', 20), trust('france', 15), trust('uk', 10),
  ], { needs: ['ger.repeal'], when: [changed] }),
});

const economy = inLane('ger.economy', {
  'ger.fourYears': industry([2, 11], 70, [factories(4), sway('fascist', 2)]),
  'ger.synthetics': industry([1, 12], 70, [resources({ oil: 4, rubber: 3 })], { needs: ['ger.fourYears'] }),
  'ger.roads': industry([3, 12], 70, [boost('building', 20)], { needs: ['ger.fourYears'] }),
  'ger.arms': industry([1, 13], 70, [boost('production', 10)], { needs: ['ger.synthetics'] }),
  'ger.standards': industry([3, 13], 70, [boost('learning', 40), factories(3)], { needs: ['ger.roads'] }),
  'ger.fullEconomy': industry([1, 14], 70, [boost('production', 15), boost('wear', -15), sway('fascist', -2)], { needs: ['ger.arms'], when: [atWar(), not(chose('economy', 'total'))], ai: '1942-03-01' }),
  'ger.ore': industry([0, 13], 70, [resources({ steel: 3 })], { needs: ['ger.synthetics'], ai: '1942-10-01' }),
  'ger.fewerTypes': industry([3, 14], 70, [boost('learning', 15), boost('production', 3)], { needs: ['ger.standards'], when: [atWar()], ai: '1943-07-01' }),
  'ger.spread': industry([2, 15], 70, [boost('building', 15), boost('repair', 4)], { needs: ['ger.fullEconomy', 'ger.fewerTypes'], when: [atWar()], ai: '1944-01-10' }),
});

const army = inLane('ger.army', {
  'ger.officers': military([7, 11], 70, [boost('organization', 10)]),
  'ger.armored': military([6, 12], 70, [boost('attack', 10, 'tank'), equipment({ tanks: 30 })], { needs: ['ger.officers'] }),
  'ger.airfields': military([8, 12], 70, [boost('attack', 10, 'air'), equipment({ planes: 30 })], { needs: ['ger.officers'] }),
  'ger.combined': military([6, 13], 70, [boost('attack', 5), boost('speed', 10)], { needs: ['ger.armored'] }),
  'ger.guns': military([8, 13], 70, [boost('attack', 15, 'artillery'), equipment({ artillery: 25 })], { needs: ['ger.airfields'] }),
  'ger.heavy': military([6, 14], 70, [boost('attack', 10, 'tank'), boost('defense', 10, 'tank')], { needs: ['ger.combined'] }),
  'ger.forts': military([8, 14], 70, [boost('defense', 8, 'infantry')], { needs: ['ger.guns'] }),
  'ger.radios': military([5, 13], 70, [boost('organization', 4, 'tank'), boost('attack', 3, 'tank')], { needs: ['ger.armored'], ai: '1942-08-01' }),
  'ger.flak': military([9, 13], 70, [boost('defense', 3), equipment({ artillery: 15 })], { needs: ['ger.airfields'], when: [atWar()], ai: '1943-09-15' }),
  'ger.jets': military([9, 14], 70, [boost('attack', 8, 'air')], { needs: ['ger.flak'], when: [from('1944-04-01')], ai: '1944-04-05' }),
});

/** The computer takes what comes first, so its own way comes before what is good for every war. */
export const germany: FocusTree = { ...history, ...west, ...east, ...change, ...economy, ...army };
