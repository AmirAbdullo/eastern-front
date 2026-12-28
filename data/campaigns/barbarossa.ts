import type { CampaignScenario } from '../../src/core/campaign/types';
import { doneBy } from '../focuses';
import { takePart, views } from './europe';

/** The German attack on the Soviet Union, 22 June 1941. Unit numbers are for play, not a record. */
export const barbarossa: CampaignScenario = {
  id: 'barbarossa',
  sides: ['germany', 'ussr'],
  startDate: '1941-06-22',
  wars: [['germany', 'ussr']],
  goals: { germany: ['moscow'], ussr: ['berlin'] },
  // Germany surges first, and the Soviet cities, which make more, turn the tide if they hold.
  surprised: { side: 'ussr', hp: 9, org: 60, until: '1941-08-24' },
  // The Red Army had lost its officers, and learned from its defeats.
  skill: { ussr: [['1941-06-22', 0.9], ['1942-06-01', 0.97]] },
  focuses: {
    germany: { tree: 'germany', done: doneBy('germany', '1941-06-22', 'ger.standards', 'ger.guns', 'ger.heavy', 'ger.forts', 'ger.fullEconomy', 'ger.ships') },
    ussr: { tree: 'ussr', done: doneBy('ussr', '1941-06-22', 'sov.oil', 'sov.homeFront', 'sov.eastward', 'sov.tankCity', 'sov.standards', 'sov.airfields', 'sov.winter', 'sov.deep', 'sov.guards') },
  },
  // Lend-lease: a trickle at first, more once the routes are open
  aid: [
    { side: 'ussr', from: '1942-01-01', equipment: { guns: 3, tanks: 2, planes: 2 } },
    { side: 'ussr', from: '1943-01-01', equipment: { guns: 3, tanks: 2, planes: 2 } },
  ],
  // Germany's west and Swedish ore; the Urals and Baku
  imports: {
    germany: { steel: 15, oil: 6, rubber: 5 },
    ussr: { steel: 14, oil: 8, rubber: 2 },
  },
  stock: { germany: { guns: 40, artillery: 12, tanks: 24, planes: 13 } },
  ...takePart({
    view: views.barbarossa,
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
    helsinki: { infantry: 4, artillery: 2 },
    kuopio: { infantry: 2 },
    // Army Groups North, Center and South, then the allies in the south, then the reserves
    konigsberg: { infantry: 10, tank: 4, artillery: 2, air: 2 },
    warsaw: { infantry: 8, tank: 6, artillery: 2, air: 4 },
    lublin: { infantry: 6, tank: 4, artillery: 2 },
    cracow: { infantry: 4, air: 2 },
    transylvania: { infantry: 6 },
    moldavia: { infantry: 8, tank: 2, artillery: 2 },
    bucharest: { infantry: 6 },
    danzig: { infantry: 6, tank: 2 },
    posen: { infantry: 4, tank: 2 },
    breslau: { infantry: 6, tank: 2, artillery: 2 },
    berlin: { infantry: 8, artillery: 4 },
    // The Soviet border armies, then what stands behind them
    viipuri: { infantry: 2 },
    petrozavodsk: { infantry: 2 },
    kaunas: { infantry: 6, tank: 2 },
    bialystok: { infantry: 8, tank: 2, artillery: 2 },
    pinsk: { infantry: 2 },
    lvov: { infantry: 8, tank: 4, artillery: 2 },
    kishinev: { infantry: 4, artillery: 2 },
    riga: { infantry: 2 },
    minsk: { infantry: 4, tank: 2 },
    vinnitsa: { infantry: 2 },
    odessa: { infantry: 2 },
    kiev: { infantry: 4, artillery: 2, air: 2 },
    smolensk: { infantry: 8, tank: 2, artillery: 2, air: 2 },
    vitebsk: { infantry: 4 },
    gomel: { infantry: 2 },
    leningrad: { infantry: 4, artillery: 2, air: 2 },
    kharkov: { infantry: 2 },
    moscow: { infantry: 10, tank: 2, artillery: 4, air: 2 },
  },
};
