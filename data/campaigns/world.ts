import type { Amounts, CampaignScenario, RegionDef } from '../../src/core/campaign/types';
import { mapEdges } from '../map/projection';
import { regionFacts } from '../map/regions';
import { europeRegions, europeResources } from './europe';
import { minorNations } from './nations';
import { provincesFor } from './provinces';

/**
 * The factories of every region of the world, by the country it was a part of at the start of 1936. Those that are not here are
 * in europe.ts. What provinces they are made of and what is next to those comes from the real map, in data/map/provinces.ts.
 */
const byNation: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  germany: {}, hungary: {}, bulgaria: {}, yugoslavia: {}, greece: {}, belgium: {
    leopoldville: 1, stanleyville: 0, elisabethville: 1,
  },
  austria: { vienna: 2, innsbruck: 0 },
  czechoslovakia: { prague: 3, sudetenland: 1, bratislava: 1, kosice: 0 },
  poland: { posen: 1, bialystok: 0, pinsk: 0, lvov: 1, vilnius: 0 },
  estonia: { tallinn: 1 },
  latvia: { riga: 1 },
  lithuania: { kaunas: 1 },
  romania: { kishinev: 0, cluj: 0, dobruja: 0 },
  albania: { tirana: 1 },
  denmark: { reykjavik: 0 },
  norway: { oslo: 1, trondheim: 0, narvik: 0 },
  sweden: { malmo: 1, stockholm: 2, umea: 0 },
  finland: { oulu: 0, viipuri: 0 },
  switzerland: { bern: 1 },
  spain: { tangier: 0, madrid: 1, seville: 0, barcelona: 2, bilbao: 1 },
  portugal: { lisbon: 1, azores: 0, luanda: 0, lourenco: 0, timor: 0 },
  turkey: { istanbul: 1, izmir: 0, ankara: 1, erzurum: 0 },
  persia: { tabriz: 0, tehran: 1, shiraz: 0, mashhad: 0 },
  ussr: {
    gorky: 3, stalingrad: 3, saratov: 1, yaroslavl: 2, moscow: 5,
    murmansk: 0, petrozavodsk: 0, arkhangelsk: 1, syktyvkar: 0, tbilisi: 1, baku: 2, astrakhan: 0,
    kuibyshev: 2, kazan: 1, perm: 1, sverdlovsk: 2, ufa: 1, chelyabinsk: 3, uralsk: 0,
    karaganda: 1, ashgabat: 0, tashkent: 1, almaata: 0, omsk: 1, novosibirsk: 2, krasnoyarsk: 0,
    irkutsk: 0, chita: 0, yakutsk: 0, blagoveshchensk: 0, khabarovsk: 1, vladivostok: 1,
  },
  uk: {
    alexandria: 1, suez: 0, aswan: 0, gibraltar: 0, malta: 0, jerusalem: 0, baghdad: 0, aden: 0, khartoum: 0,
    berbera: 0, nairobi: 0, daressalaam: 0, lusaka: 0, salisbury: 0, lagos: 0, accra: 0, freetown: 0,
    rangoon: 0, mandalay: 0, singapore: 1, kuching: 0, colombo: 0, moresby: 0, rabaul: 0, guadalcanal: 0,
    fiji: 0, kingston: 0, trinidad: 0, bermuda: 0,
  },
  canada: {
    vancouver: 1, calgary: 0, winnipeg: 1, toronto: 3, quebec: 2, halifax: 0, stjohns: 0,
  },
  india: {
    karachi: 0, lahore: 1, delhi: 1, bombay: 2, nagpur: 0, hyderabad: 0, madras: 1, calcutta: 2,
    imphal: 0,
  },
  australia: {
    darwin: 0, townsville: 0, brisbane: 1, sydney: 2, melbourne: 2, adelaide: 0, perth: 0,
  },
  newzealand: { wellington: 1, christchurch: 0 },
  southafrica: { capetown: 1, johannesburg: 2, durban: 0, windhoek: 0 },
  france: {
    casablanca: 0, oran: 0, dakar: 1, bamako: 0, abidjan: 0, fortlamy: 0, bangui: 0,
    brazzaville: 0, tananarive: 1, damascus: 1, hanoi: 1, hue: 0, saigon: 1, noumea: 0,
  },
  italy: { tobruk: 0, fezzan: 0, asmara: 1, mogadishu: 1 },
  ethiopia: { addisababa: 1, harar: 0 },
  netherlands: {
    medan: 0, palembang: 1, batavia: 1, balikpapan: 0, makassar: 0, ambon: 0, hollandia: 0,
  },
  japan: {
    tokyo: 6, osaka: 6, fukuoka: 2, sendai: 1, sapporo: 1, mukden: 3, harbin: 1, hsinking: 1,
    hailar: 0, seoul: 1, taihoku: 1, okinawa: 0, iwojima: 0, saipan: 0, truk: 0, palau: 0, kwajalein: 0,
  },
  china: {
    peking: 1, suiyuan: 0, taiyuan: 1, tsinan: 0, chengchow: 0, suchow: 0, nanking: 1, shanghai: 2,
    hankow: 1, nanchang: 0, foochow: 0, canton: 1, nanning: 0, changsha: 1, kweiyang: 0, chungking: 2,
    chengtu: 0, sian: 1, lanchow: 0, kunming: 0, urumqi: 0,
  },
  mongolia: { ulanbator: 1, khovd: 0 },
  siam: { bangkok: 1 },
  usa: {
    newyork: 8, washington: 4, atlanta: 2, miami: 0, neworleans: 1, dallas: 3, stlouis: 3,
    chicago: 7, detroit: 7, minneapolis: 2, denver: 1, butte: 0, phoenix: 0, losangeles: 4,
    sanfrancisco: 3, seattle: 2, anchorage: 0, hawaii: 1, midway: 0, wake: 0, manila: 1, davao: 0,
    panama: 0, sanjuan: 0,
  },
  // Not a part of the United States, but its bases were there.
  cuba: { havana: 0 },
  mexico: { hermosillo: 0, monterrey: 1, mexicocity: 1, merida: 0 },
  brazil: {
    belem: 0, recife: 1, bahia: 0, rio: 1, saopaulo: 1, portoalegre: 0, matogrosso: 0, manaus: 0,
  },
};

/** On top of what Europe has. */
const resources: Readonly<Record<string, Amounts>> = {
  ...europeResources,
  alexandria: { oil: 1 }, gorky: { steel: 1 }, saratov: { oil: 1 }, stavropol: { oil: 3 },
  umea: { steel: 8 }, narvik: { steel: 1 }, bilbao: { steel: 3 }, erzurum: { steel: 1 },
  baku: { oil: 14 }, sverdlovsk: { steel: 5 }, chelyabinsk: { steel: 6 }, novosibirsk: { steel: 4 }, karaganda: { steel: 1 },
  ufa: { oil: 1 }, kazan: { rubber: 2 },
  shiraz: { oil: 8 }, baghdad: { oil: 4 }, lagos: { rubber: 1 }, johannesburg: { steel: 3 }, elisabethville: { steel: 1 },
  calcutta: { steel: 5 }, rangoon: { oil: 2 }, singapore: { rubber: 10, steel: 1 }, colombo: { rubber: 3 }, kuching: { oil: 2, rubber: 1 },
  sydney: { steel: 4 }, toronto: { steel: 4 }, quebec: { steel: 2 }, calgary: { oil: 1 },
  medan: { rubber: 5, oil: 2 }, palembang: { oil: 7, rubber: 2 }, batavia: { rubber: 2 }, balikpapan: { oil: 4 }, saigon: { rubber: 4 },
  bangkok: { rubber: 1 },
  tokyo: { steel: 1 }, osaka: { steel: 3, rubber: 2 }, sapporo: { steel: 1, oil: 1 }, mukden: { steel: 7, oil: 1 }, seoul: { steel: 2 },
  hankow: { steel: 2 }, taiyuan: { steel: 2 }, chungking: { steel: 2, oil: 1 }, changsha: { steel: 1 },
  detroit: { steel: 9, rubber: 3 }, chicago: { steel: 9 }, newyork: { steel: 7 }, atlanta: { steel: 4 }, minneapolis: { steel: 6 },
  dallas: { oil: 22, rubber: 2 }, losangeles: { oil: 10 }, stlouis: { oil: 4 }, mexicocity: { oil: 3 }, monterrey: { steel: 1 },
  trinidad: { oil: 4 }, manaus: { rubber: 1 }, rio: { steel: 2 },
};

/** Countries that belong to the United Kingdom's side, or lean on somebody else's. */
const sideOf: Readonly<Record<string, string>> = {
  canada: 'uk', india: 'uk', australia: 'uk', newzealand: 'uk', southafrica: 'uk', cuba: 'usa',
};

export const worldNation: Readonly<Record<string, string>> = {
  ...Object.fromEntries(Object.entries(europeRegions).map(([id, [nation]]) => [id, nation])),
  ...Object.fromEntries(Object.entries(byNation).flatMap(([nation, own]) => Object.keys(own).map((id) => [id, nation]))),
};

export interface WorldSetup {
  /** Regions that have become a part of another country since 1936. */
  readonly given?: Readonly<Record<string, string>>;
  /** Regions that another country occupies. */
  readonly heldBy?: Readonly<Record<string, string>>;
}

const listOf = (all: Readonly<Record<string, string>>): Record<string, string> =>
  Object.fromEntries(Object.entries(all).flatMap(([ids, side]) => ids.split(' ').map((id) => [id, side])));

/** The regions of the world on some day, and whose troops stand where others hold the land. */
export function theWorld({ given = {}, heldBy = {} }: WorldSetup = {}): Pick<CampaignScenario, 'regions' | 'provinces' | 'troops'> {
  const now = listOf(given);
  const held = listOf(heldBy);
  const nations = Object.fromEntries(Object.keys(regionFacts).map((id) => [id, now[id] ?? worldNation[id]!]));
  return {
    troops: held,
    provinces: provincesFor(nations, mapEdges),
    regions: Object.fromEntries(Object.keys(regionFacts).map((id): [string, RegionDef] => {
      const nation = nations[id]!;
      const home = sideOf[nation] ?? nation;
      const factories = byNation[worldNation[id]!]?.[id] ?? europeRegions[id]![1];
      const holder = held[id];
      return [id, {
        home, nation,
        ...(holder && holder !== home && { holder }),
        ...(factories > 0 && { factories }),
        ...(resources[id] && { resources: resources[id] }),
        ...(factories > 0 && minorNations[nation] && { trains: minorNations[nation] }),
      }];
    })),
  };
}
