import type { CampaignScenario } from '../../src/core/campaign/types';
import { doneBy } from '../focuses';
import { takePart, views } from './europe';

/** The landing in France and the road to Berlin, from 6 June 1944. */
export const overlord: CampaignScenario = {
  id: 'overlord',
  sides: ['allies', 'germany'],
  startDate: '1944-06-06',
  wars: [['allies', 'germany']],
  goals: { allies: ['berlin'], germany: [] },
  landings: ['allies'],
  // Nobody in Germany expects them in Normandy.
  surprised: { side: 'germany', hp: 9, org: 60, until: '1944-06-22' },
  deadline: { date: '1945-05-08', winner: 'germany' },
  focuses: {
    allies: { tree: 'usa', done: doneBy('usa', '1944-06-06', 'usa.standards', 'usa.guns', 'usa.motors', 'usa.armies') },
    germany: { tree: 'germany', done: doneBy('germany', '1944-06-06', 'ger.standards', 'ger.forts', 'ger.heavy', 'ger.fullEconomy', 'ger.ships') },
  },
  // America, and what is left of Germany's east
  imports: {
    allies: { steel: 12, oil: 14, rubber: 10 },
    germany: { steel: 6, oil: 3, rubber: 2 },
  },
  stock: { germany: { guns: 31, artillery: 10, tanks: 16, planes: 8 } },
  ...takePart({
    view: views.overlord,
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
    southampton: { infantry: 10, tank: 4, artillery: 2, air: 4 },
    plymouth: { infantry: 10, tank: 4, artillery: 2, air: 2 },
    london: { infantry: 8, tank: 4, artillery: 2, air: 4 },
    manchester: { infantry: 6, tank: 4 },
    birmingham: { infantry: 6, tank: 2, artillery: 2 },
    rome: { infantry: 8, tank: 2, artillery: 2, air: 2 },
    naples: { infantry: 6, tank: 2 },
    corsica: { infantry: 8, tank: 2 },
    // The Atlantic Wall and its reserves
    caen: { infantry: 6, tank: 2 },
    calais: { infantry: 10, tank: 2, artillery: 2 },
    brest: { infantry: 6 },
    paris: { infantry: 8, tank: 6, air: 2 },
    reims: { infantry: 4, tank: 2 },
    nantes: { infantry: 2 },
    bordeaux: { infantry: 4 },
    toulouse: { tank: 2 },
    marseille: { infantry: 4 },
    lyon: { infantry: 2 },
    brussels: { infantry: 4, tank: 2 },
    amsterdam: { infantry: 4 },
    denmark: { infantry: 2 },
    // Italy, then the homeland
    florence: { infantry: 8, tank: 2, artillery: 2 },
    venice: { infantry: 2 },
    milan: { infantry: 4 },
    metz: { infantry: 6 },
    cologne: { infantry: 8, tank: 2, artillery: 2, air: 2 },
    munich: { infantry: 2 },
    vienna: { infantry: 2 },
    berlin: { infantry: 8, artillery: 4, air: 2 },
  },
};
