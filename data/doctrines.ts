import type { Doctrine } from '../src/core/campaign/types';
import { chose } from './focuses/effects';

/*
 * What is special about how a country fights and talks, by the name of its focus tree. A country without an entry goes by the
 * rules that everybody has.
 */
export const doctrines: Readonly<Record<string, Doctrine>> = {
  ussr: {
    // The Red Army kept whole armies far behind the front, and sent them in when the first line was worn out.
    reserve: { waiting: 4, rest: 0.3 },
    scorched: { days: 45, rest: 0.7, speed: 0.9, when: [chose('scorched', 'burn')] },
    views: [
      // Order 270 of 16 August 1941 called those who were taken prisoner traitors. No exchange of prisoners ever took place.
      { about: 'exchange', id: 'order270', weight: -9, when: [chose('prisoners', 'order')] },
      { about: 'pocket', id: 'order270', weight: 0.4, when: [chose('prisoners', 'order')] },
    ],
    asks: ['aid', 'front'],
    pleas: [
      { about: 'front', id: 'pressed', weight: 0.5, when: [chose('secondFront', 'press')] },
      { about: 'aid', id: 'suppliesFirst', weight: 0.8, when: [chose('secondFront', 'supplies')] },
      { about: 'front', id: 'ownPeace', weight: 0.9, when: [chose('secondFront', 'doubt')] },
      { about: 'aid', id: 'ownPeace', weight: 0.6, when: [chose('secondFront', 'doubt')] },
    ],
  },
};
