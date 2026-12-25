import type { CampaignScenario } from '../../src/core/campaign/types';
import { takePart, views } from './europe';

/**
 * The tutorial: the Soviet counterstroke that took back Rostov in the last days of November 1941, the first time in the
 * war that a German army had to give up a large city. It is small, and it is meant to be won. src/screens/lessons.ts
 * has the lessons that go with it.
 */
const part = takePart({
  view: views.rostov,
  nations: { ussr: 'ussr', germany: 'germany' },
  only: { germany: [], ussr: ['rostov', 'stalino', 'melitopol', 'dnepropetrovsk', 'voronezh', 'stalingrad', 'stavropol', 'krasnodar'] },
  heldBy: { rostov: 'germany', stalino: 'germany', melitopol: 'germany', dnepropetrovsk: 'germany' },
  factories: { voronezh: 3, stalingrad: 5 },
});

export const rostov: CampaignScenario = {
  id: 'rostov',
  sides: ['ussr', 'germany'],
  playable: ['ussr'],
  startDate: '1941-11-17',
  wars: [['germany', 'ussr']],
  goals: { ussr: ['rostov', 'stalino'], germany: ['stalingrad', 'voronezh'] },
  // The German tanks have come a long way, and are at the end of their supplies.
  surprised: { side: 'germany', hp: 7, org: 55, until: '1942-02-01' },
  skill: { ussr: [['1941-11-17', 1.1]] },
  imports: { ussr: { steel: 10, oil: 6, rubber: 4 }, germany: { steel: 2, oil: 1 } },
  // Enough to train the first units at once
  stock: { ussr: { guns: 40, artillery: 12, tanks: 22, planes: 6 }, germany: { guns: 6, artillery: 2, tanks: 4 } },
  ...part,
  // The German supplies come from the west, over the bridges of the Dnieper. Nothing is trained there.
  regions: { ...part.regions, dnepropetrovsk: { ...part.regions.dnepropetrovsk!, home: 'germany', trains: [] } },
  armies: {
    krasnodar: { infantry: 6, tank: 2 },
    stavropol: { infantry: 6, artillery: 2 },
    stalingrad: { infantry: 2, tank: 2 },
    voronezh: { infantry: 4, tank: 2 },
    rostov: { infantry: 6, tank: 2 },
    stalino: { infantry: 4, artillery: 2 },
    dnepropetrovsk: { infantry: 2 },
  },
};
