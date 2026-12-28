import type { CampaignScenario } from '../../src/core/campaign/types';
import { doneBy } from '../focuses';
import { barbarossa } from './barbarossa';
import { takePart, views } from './europe';

/** The whole war in Europe from 22 June 1941: Germany between the Western Allies and the USSR. */
export const grandCampaign: CampaignScenario = {
  id: 'grandCampaign',
  sides: ['germany', 'ussr', 'allies'],
  factions: { ussr: 'united', allies: 'united' },
  wars: [['germany', 'ussr'], ['germany', 'allies']],
  startDate: '1941-06-22',
  // Alexandria stands for the Suez Canal.
  goals: { germany: ['moscow', 'alexandria'], ussr: ['berlin'], allies: ['berlin'] },
  landing: 0.4,
  loading: 12,
  landings: ['allies'],
  deadline: { date: '1945-05-08', winner: 'germany' },
  surprised: { ...barbarossa.surprised!, org: 65, until: '1941-08-10' },
  aid: barbarossa.aid!,
  // The Red Army had lost its officers, and here others share its war.
  skill: { ussr: [['1941-06-22', 0.84]] },
  focuses: {
    ...barbarossa.focuses,
    allies: { tree: 'uk', done: doneBy('uk', '1941-06-22', 'eng.standards', 'eng.desert', 'eng.combined', 'eng.guns', 'eng.steel') },
  },
  // Swedish ore and Romanian oil; the Urals and Baku; America and the Empire
  imports: {
    germany: { steel: 6, oil: 2, rubber: 2 },
    ussr: { steel: 14, oil: 8, rubber: 2 },
    allies: { steel: 6, oil: 6, rubber: 8 },
  },
  ...takePart({
    view: views.grandCampaign,
    nations: {
      germany: 'germany', italy: 'germany', slovakia: 'germany', hungary: 'germany', romania: 'germany', bulgaria: 'germany',
      finland: 'germany', vichy: 'germany',
      ussr: 'ussr', poland: 'ussr', czechoslovakia: 'ussr',
      uk: 'allies', france: 'allies', belgium: 'allies', luxembourg: 'allies', netherlands: 'allies', denmark: 'allies',
      yugoslavia: 'allies', greece: 'allies',
    },
    heldBy: {
      danzig: 'germany', posen: 'germany', warsaw: 'germany', lublin: 'germany', cracow: 'germany', prague: 'germany',
      calais: 'germany', caen: 'germany', brest: 'germany', paris: 'germany', reims: 'germany',
      metz: 'germany', nancy: 'germany', nantes: 'germany', bourges: 'germany', dijon: 'germany', bordeaux: 'germany',
      brussels: 'germany', liege: 'germany', luxembourg: 'germany', amsterdam: 'germany', denmark: 'germany',
      belgrade: 'germany', zagreb: 'germany', sarajevo: 'italy', skopje: 'bulgaria', kavala: 'bulgaria', ljubljana: 'germany', podgorica: 'italy',
      salonika: 'germany', athens: 'italy', crete: 'germany',
      // The part of France that Germany left to the government in Vichy
      toulouse: 'vichy', lyon: 'vichy', marseille: 'vichy', corsica: 'vichy', algiers: 'vichy', tunis: 'vichy',
    },
  }),
  armies: {
    ...barbarossa.armies,
    kharkov: { infantry: 2, tank: 2 },
    // Germany's west and its allies around the Mediterranean
    calais: { infantry: 6, artillery: 2, air: 2 },
    caen: { infantry: 4 },
    brest: { infantry: 4 },
    paris: { infantry: 6, tank: 2 },
    bordeaux: { infantry: 2 },
    brussels: { infantry: 2 },
    amsterdam: { infantry: 2 },
    denmark: { infantry: 2 },
    cologne: { infantry: 4 },
    marseille: { infantry: 2 },
    algiers: { infantry: 2 },
    tunis: { infantry: 2 },
    rome: { infantry: 4 },
    sicily: { infantry: 4, air: 2 },
    tripoli: { infantry: 4, tank: 2 },
    benghazi: { infantry: 4, tank: 2, artillery: 2 },
    athens: { infantry: 2 },
    crete: { infantry: 2 },
    skopje: { infantry: 2 },
    // Britain and its army in Egypt
    london: { infantry: 8, artillery: 2, air: 4 },
    southampton: { infantry: 6, tank: 2 },
    plymouth: { infantry: 4 },
    birmingham: { infantry: 2, tank: 2 },
    york: { infantry: 2 },
    scotland: { infantry: 2 },
    tobruk: { infantry: 6, tank: 2 },
    alexandria: { infantry: 6, tank: 2, artillery: 2, air: 2 },
  },
};
