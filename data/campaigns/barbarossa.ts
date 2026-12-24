import type { CampaignScenario } from '../../src/core/campaign/types';
import { doneBy } from '../focuses';
import { takePart } from './europe';

/** The German attack on the Soviet Union, 22 June 1941. Unit numbers are for play, not a record. */
export const barbarossa: CampaignScenario = {
  id: 'barbarossa',
  sides: ['germany', 'ussr'],
  startDate: '1941-06-22',
  wars: [['germany', 'ussr']],
  goals: { germany: ['moscow'], ussr: ['berlin'] },
  // Germany surges first, and the Soviet cities, which make more, turn the tide if they hold.
  surprised: { side: 'ussr', hp: 9, org: 60, until: '1941-09-01' },
  focuses: {
    germany: { tree: 'germany', done: doneBy('germany', 'ger.standards', 'ger.guns', 'ger.heavy', 'ger.forts', 'ger.fullEconomy') },
    ussr: { tree: 'ussr', done: doneBy('ussr', 'sov.oil', 'sov.homeFront', 'sov.eastward', 'sov.tankCity', 'sov.standards', 'sov.airfields', 'sov.winter', 'sov.deep', 'sov.guards') },
  },
  // Lend-lease: a trickle at first, more once the routes are open
  aid: [
    { side: 'ussr', from: '1942-01-01', equipment: { guns: 3, tanks: 2, planes: 2 } },
    { side: 'ussr', from: '1943-01-01', equipment: { guns: 3, tanks: 2, planes: 2 } },
  ],
  // Germany's west and Swedish ore; the Urals and Baku
  imports: {
    germany: { steel: 16, oil: 5, rubber: 5 },
    ussr: { steel: 14, oil: 8, rubber: 2 },
  },
  stock: { germany: { guns: 40, artillery: 12, tanks: 24, planes: 13 } },
  ...takePart({
    nations: {
      germany: 'germany', slovakia: 'germany', hungary: 'germany', romania: 'germany', finland: 'germany',
      ussr: 'ussr', poland: 'ussr', czechoslovakia: 'ussr', yugoslavia: 'ussr',
    },
    only: {
      germany: ['berlin', 'breslau', 'stettin', 'sudetenland', 'konigsberg', 'vienna'],
      yugoslavia: ['belgrade'],
    },
    heldBy: {
      danzig: 'germany', posen: 'germany', warsaw: 'germany', lublin: 'germany', cracow: 'germany', prague: 'germany', belgrade: 'germany',
    },
  }),
  armies: {
    helsinki: { infantry: 2, artillery: 1 },
    kuopio: { infantry: 1 },
    // Army Groups North, Center and South, then the allies in the south, then the reserves
    konigsberg: { infantry: 5, tank: 2, artillery: 1, air: 1 },
    warsaw: { infantry: 4, tank: 3, artillery: 1, air: 2 },
    lublin: { infantry: 3, tank: 2, artillery: 1 },
    cracow: { infantry: 2, air: 1 },
    transylvania: { infantry: 3 },
    moldavia: { infantry: 4, tank: 1, artillery: 1 },
    bucharest: { infantry: 3 },
    danzig: { infantry: 3, tank: 1 },
    posen: { infantry: 2, tank: 1 },
    breslau: { infantry: 3, tank: 1, artillery: 1 },
    berlin: { infantry: 4, artillery: 2 },
    // The Soviet border armies, then what stands behind them
    viipuri: { infantry: 1 },
    petrozavodsk: { infantry: 1 },
    kaunas: { infantry: 3, tank: 1 },
    bialystok: { infantry: 4, tank: 1, artillery: 1 },
    pinsk: { infantry: 1 },
    lvov: { infantry: 4, tank: 2, artillery: 1 },
    kishinev: { infantry: 2, artillery: 1 },
    riga: { infantry: 1 },
    minsk: { infantry: 2, tank: 1 },
    vinnitsa: { infantry: 1 },
    odessa: { infantry: 1 },
    kiev: { infantry: 2, artillery: 1, air: 1 },
    smolensk: { infantry: 4, tank: 1, artillery: 1, air: 1 },
    vitebsk: { infantry: 2 },
    gomel: { infantry: 1 },
    leningrad: { infantry: 2, artillery: 1, air: 1 },
    kharkov: { infantry: 1 },
    moscow: { infantry: 5, tank: 1, artillery: 2, air: 1 },
  },
};
