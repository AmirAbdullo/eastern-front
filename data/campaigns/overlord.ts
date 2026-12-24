import type { CampaignScenario } from '../../src/core/campaign/types';
import { doneBy } from '../focuses';
import { takePart } from './europe';

/** The landing in France and the road to Berlin, from 6 June 1944. */
export const overlord: CampaignScenario = {
  id: 'overlord',
  sides: ['allies', 'germany'],
  startDate: '1944-06-06',
  wars: [['allies', 'germany']],
  goals: { allies: ['berlin'], germany: [] },
  landings: ['allies'],
  // Nobody in Germany expects them in Normandy.
  surprised: { side: 'germany', hp: 9, org: 60, until: '1944-06-20' },
  deadline: { date: '1945-05-08', winner: 'germany' },
  focuses: {
    allies: { tree: 'usa', done: doneBy('usa', 'usa.standards', 'usa.guns', 'usa.motors', 'usa.armies') },
    germany: { tree: 'germany', done: doneBy('germany', 'ger.standards', 'ger.forts', 'ger.heavy', 'ger.fullEconomy') },
  },
  // America, and what is left of Germany's east
  imports: {
    allies: { steel: 12, oil: 14, rubber: 10 },
    germany: { steel: 12, oil: 8, rubber: 4 },
  },
  stock: { germany: { guns: 45, artillery: 15, tanks: 24, planes: 12 } },
  ...takePart({
    nations: {
      uk: 'allies', usa: 'allies', france: 'allies', belgium: 'allies', luxembourg: 'allies', netherlands: 'allies',
      denmark: 'allies', czechoslovakia: 'allies', yugoslavia: 'allies',
      germany: 'germany', italy: 'germany',
    },
    only: {
      uk: ['scotland', 'york', 'manchester', 'birmingham', 'plymouth', 'southampton', 'london'],
      germany: [
        'berlin', 'leipzig', 'hamburg', 'hannover', 'cologne', 'frankfurt', 'stuttgart', 'munich',
        'innsbruck', 'vienna', 'stettin', 'sudetenland',
      ],
      italy: ['milan', 'venice', 'florence', 'rome', 'naples', 'bari', 'calabria', 'sicily', 'sardinia'],
      yugoslavia: ['zagreb', 'ljubljana'],
    },
    heldBy: {
      calais: 'germany', caen: 'germany', brest: 'germany', paris: 'germany', reims: 'germany',
      metz: 'germany', nancy: 'germany', nantes: 'germany', bourges: 'germany', dijon: 'germany', bordeaux: 'germany',
      toulouse: 'germany', lyon: 'germany', marseille: 'germany', brussels: 'germany', liege: 'germany', luxembourg: 'germany',
      amsterdam: 'germany', denmark: 'germany', prague: 'germany', zagreb: 'germany', ljubljana: 'germany',
      plymouth: 'usa', manchester: 'usa',
      rome: 'usa', naples: 'usa', sardinia: 'usa', bari: 'uk', calabria: 'uk', sicily: 'uk',
    },
  }),
  armies: {
    // The invasion force, then what follows it, then the armies in Italy and on Corsica
    southampton: { infantry: 5, tank: 2, artillery: 1, air: 2 },
    plymouth: { infantry: 5, tank: 2, artillery: 1, air: 1 },
    london: { infantry: 4, tank: 2, artillery: 1, air: 2 },
    manchester: { infantry: 3, tank: 2 },
    birmingham: { infantry: 3, tank: 1, artillery: 1 },
    rome: { infantry: 4, tank: 1, artillery: 1, air: 1 },
    naples: { infantry: 3, tank: 1 },
    corsica: { infantry: 4, tank: 1 },
    // The Atlantic Wall and its reserves
    caen: { infantry: 3, tank: 1 },
    calais: { infantry: 5, tank: 1, artillery: 1 },
    brest: { infantry: 3 },
    paris: { infantry: 4, tank: 3, air: 1 },
    reims: { infantry: 2, tank: 1 },
    nantes: { infantry: 1 },
    bordeaux: { infantry: 2 },
    toulouse: { tank: 1 },
    marseille: { infantry: 2 },
    lyon: { infantry: 1 },
    brussels: { infantry: 2, tank: 1 },
    amsterdam: { infantry: 2 },
    denmark: { infantry: 1 },
    // Italy, then the homeland
    florence: { infantry: 4, tank: 1, artillery: 1 },
    venice: { infantry: 1 },
    milan: { infantry: 2 },
    metz: { infantry: 3 },
    cologne: { infantry: 4, tank: 1, artillery: 1, air: 1 },
    munich: { infantry: 1 },
    vienna: { infantry: 1 },
    berlin: { infantry: 4, artillery: 2, air: 1 },
  },
};
