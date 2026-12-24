import type { CampaignScenario } from '../../src/core/campaign/types';
import { doneBy } from '../focuses';
import { barbarossa } from './barbarossa';
import { takePart } from './europe';

/** The whole war in Europe from 22 June 1941: Germany between the Western Allies and the USSR. */
export const grandCampaign: CampaignScenario = {
  id: 'grandCampaign',
  sides: ['germany', 'ussr', 'allies'],
  factions: { ussr: 'united', allies: 'united' },
  wars: [['germany', 'ussr'], ['germany', 'allies']],
  startDate: '1941-06-22',
  // Alexandria stands for the Suez Canal.
  goals: { germany: ['moscow', 'alexandria'], ussr: ['berlin'], allies: ['berlin'] },
  landings: ['allies'],
  deadline: { date: '1945-05-08', winner: 'germany' },
  surprised: { ...barbarossa.surprised!, until: '1941-10-01' },
  aid: barbarossa.aid!,
  focuses: {
    ...barbarossa.focuses,
    allies: { tree: 'uk', done: doneBy('uk', 'eng.standards', 'eng.desert', 'eng.combined', 'eng.guns', 'eng.steel') },
  },
  // Swedish ore; the Urals and Baku; America and the Empire
  imports: {
    germany: { steel: 5 },
    ussr: { steel: 14, oil: 8, rubber: 2 },
    allies: { steel: 6, oil: 6, rubber: 8 },
  },
  ...takePart({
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
    kharkov: { infantry: 1, tank: 1 },
    // Germany's west and its allies around the Mediterranean
    calais: { infantry: 3, artillery: 1, air: 1 },
    caen: { infantry: 2 },
    brest: { infantry: 2 },
    paris: { infantry: 3, tank: 1 },
    bordeaux: { infantry: 1 },
    brussels: { infantry: 1 },
    amsterdam: { infantry: 1 },
    denmark: { infantry: 1 },
    cologne: { infantry: 2 },
    marseille: { infantry: 1 },
    algiers: { infantry: 1 },
    tunis: { infantry: 1 },
    rome: { infantry: 2 },
    sicily: { infantry: 2, air: 1 },
    tripoli: { infantry: 2, tank: 1 },
    benghazi: { infantry: 2, tank: 1, artillery: 1 },
    athens: { infantry: 1 },
    crete: { infantry: 1 },
    skopje: { infantry: 1 },
    // Britain and its army in Egypt
    london: { infantry: 4, artillery: 1, air: 2 },
    southampton: { infantry: 3, tank: 1 },
    plymouth: { infantry: 2 },
    birmingham: { infantry: 1, tank: 1 },
    york: { infantry: 1 },
    scotland: { infantry: 1 },
    tobruk: { infantry: 3, tank: 1 },
    alexandria: { infantry: 3, tank: 1, artillery: 1, air: 1 },
  },
};
