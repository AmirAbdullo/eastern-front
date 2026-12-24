import type { Amounts, CampaignScenario, RegionDef } from '../../src/core/campaign/types';
import { distance, europeLanes, europeRegions, europeResources } from './europe';
import { minorNations } from './nations';
import { regionCenters } from './worldMap';
import { worldNeighbors } from './worldNeighbors';

/**
 * Every region of the world as it was at the start of 1936: its country, the ground, and its factories. Europe's
 * come from europe.ts, and these are added or put in place of them. The neighbors over land are in worldNeighbors.ts,
 * which `node scripts/run-neighbors.mjs` makes from the drawing.
 */
type Entry = readonly [terrain: string, factories?: number];

const [P, F, H, C] = ['plains', 'forest', 'hills', 'city'];

const byNation: Readonly<Record<string, Readonly<Record<string, Entry>>>> = {
  germany: {}, hungary: {}, bulgaria: {}, yugoslavia: {}, greece: {}, belgium: {
    leopoldville: [F, 1], stanleyville: [F], elisabethville: [H, 1],
  },
  austria: { vienna: [H, 2], innsbruck: [H] },
  czechoslovakia: { prague: [H, 4] },
  poland: { posen: [P, 1], bialystok: [F], pinsk: [F], lvov: [P, 1] },
  baltics: { kaunas: [P], riga: [F, 1], tallinn: [F] },
  romania: { kishinev: [P] },
  albania: { tirana: [H, 1] },
  denmark: { reykjavik: [H] },
  norway: { oslo: [H, 1], trondheim: [H], narvik: [H] },
  sweden: { malmo: [F, 1], stockholm: [F, 2], umea: [F] },
  finland: { oulu: [F] },
  switzerland: { bern: [H, 1] },
  spain: { madrid: [H, 1], seville: [P], barcelona: [H, 2], bilbao: [H, 1] },
  portugal: { lisbon: [H, 1], azores: [H], luanda: [P], lourenco: [P], timor: [F] },
  turkey: { istanbul: [P, 1], izmir: [H], ankara: [H, 1], erzurum: [H] },
  persia: { tabriz: [H], tehran: [H, 1], shiraz: [H], mashhad: [P] },
  ussr: {
    gorky: [F, 3], stalingrad: [C, 3], saratov: [P, 1], yaroslavl: [F, 2], moscow: [C, 5],
    murmansk: [F], petrozavodsk: [F], arkhangelsk: [F, 1], syktyvkar: [F], tbilisi: [H, 1], baku: [H, 2], astrakhan: [P],
    kuibyshev: [P, 2], kazan: [F, 1], perm: [F, 1], sverdlovsk: [H, 2], ufa: [H, 1], chelyabinsk: [P, 3], uralsk: [P],
    karaganda: [P, 1], ashgabat: [P], tashkent: [P, 1], almaata: [H], omsk: [P, 1], novosibirsk: [F, 2], krasnoyarsk: [F],
    irkutsk: [F], chita: [F], yakutsk: [F], blagoveshchensk: [F], khabarovsk: [F, 1], vladivostok: [H, 1],
  },
  uk: {
    alexandria: [P, 1], suez: [P], aswan: [P], gibraltar: [H], malta: [C], jerusalem: [H], baghdad: [P], aden: [H], khartoum: [P],
    berbera: [P], nairobi: [P], daressalaam: [P], lusaka: [F], salisbury: [P], lagos: [F], accra: [F], freetown: [F],
    rangoon: [F], mandalay: [H], singapore: [F, 1], kuching: [F], colombo: [F], moresby: [F], rabaul: [F], guadalcanal: [F],
    fiji: [F], kingston: [H], trinidad: [F], bermuda: [P],
  },
  canada: {
    vancouver: [H, 1], calgary: [P], winnipeg: [P, 1], toronto: [F, 3], quebec: [F, 2], halifax: [F], stjohns: [F],
  },
  india: {
    karachi: [P], lahore: [P, 1], delhi: [P, 1], bombay: [P, 2], nagpur: [F], hyderabad: [P], madras: [P, 1], calcutta: [P, 2],
    imphal: [H],
  },
  australia: {
    darwin: [P], townsville: [F], brisbane: [P, 1], sydney: [P, 2], melbourne: [P, 2], adelaide: [P], perth: [P],
  },
  newzealand: { wellington: [H, 1], christchurch: [H] },
  southafrica: { capetown: [P, 1], johannesburg: [P, 2], durban: [H], windhoek: [P] },
  france: {
    casablanca: [P], tangier: [H], oran: [H], dakar: [P, 1], bamako: [P], abidjan: [F], fortlamy: [P], bangui: [F],
    brazzaville: [F], tananarive: [H, 1], damascus: [H, 1], hanoi: [F, 1], hue: [F], saigon: [F, 1], noumea: [H],
  },
  italy: { tobruk: [P], fezzan: [P], asmara: [H, 1], mogadishu: [P, 1] },
  ethiopia: { addisababa: [H, 1], harar: [H] },
  netherlands: {
    medan: [F], palembang: [F, 1], batavia: [F, 1], balikpapan: [F], makassar: [F], ambon: [F], hollandia: [F],
  },
  japan: {
    tokyo: [C, 6], osaka: [H, 6], fukuoka: [H, 2], sendai: [H, 1], sapporo: [F, 1], mukden: [P, 3], harbin: [F, 1], hsinking: [P, 1],
    hailar: [P], seoul: [H, 1], taihoku: [H, 1], okinawa: [H], iwojima: [H], saipan: [H], truk: [H], palau: [H], kwajalein: [P],
  },
  china: {
    peking: [P, 1], suiyuan: [P], taiyuan: [H, 1], tsinan: [P], chengchow: [P], suchow: [P], nanking: [P, 1], shanghai: [C, 2],
    hankow: [P, 1], nanchang: [H], foochow: [H], canton: [H, 1], nanning: [H], changsha: [H, 1], kweiyang: [H], chungking: [H, 2],
    chengtu: [H], sian: [H, 1], lanchow: [H], kunming: [H], urumqi: [H],
  },
  mongolia: { ulanbator: [P, 1], khovd: [H] },
  siam: { bangkok: [P, 1] },
  usa: {
    newyork: [C, 8], washington: [H, 4], atlanta: [F, 2], miami: [F], neworleans: [F, 1], dallas: [P, 3], stlouis: [P, 3],
    chicago: [C, 7], detroit: [P, 7], minneapolis: [P, 2], denver: [H, 1], butte: [H], phoenix: [P], losangeles: [P, 4],
    sanfrancisco: [H, 3], seattle: [F, 2], anchorage: [F], hawaii: [H, 1], midway: [P], wake: [P], manila: [F, 1], davao: [F],
    panama: [F], sanjuan: [H],
  },
  // Not a part of the United States, but its bases were there.
  cuba: { havana: [P] },
  mexico: { hermosillo: [P], monterrey: [H, 1], mexicocity: [H, 1], merida: [F] },
  brazil: {
    belem: [F], recife: [P, 1], bahia: [P], rio: [H, 1], saopaulo: [F, 1], portoalegre: [P], matogrosso: [P], manaus: [F],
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

/** Lines of bunkers along a border, rocks in the sea, and mountains that keep everybody out. */
const forts: Readonly<Record<string, number>> = {
  metz: 1.2, reims: 0.3, cologne: 0.5, frankfurt: 0.4, stuttgart: 0.5, gibraltar: 1.5, malta: 1, singapore: 0.3, bern: 1, viipuri: 0.7,
  leningrad: 0.3, sevastopol: 0.5, chungking: 0.8, chengtu: 0.5, sian: 0.5, changsha: 0.4, iwojima: 0.8, okinawa: 0.6,
};

/** Where troops can go by sea. Everybody can cross a strait against an enemy, the rest takes landing ships. */
const straits: readonly (readonly [string, string])[] = [
  ['denmark', 'oslo'], ['denmark', 'malmo'], ['sicily', 'calabria'], ['gibraltar', 'tangier'], ['bari', 'tirana'],
  ['wellington', 'christchurch'], ['osaka', 'fukuoka'], ['sendai', 'sapporo'], ['singapore', 'medan'],
];

const lanes: readonly (readonly [string, string])[] = [
  ...europeLanes.filter(([a, b]) => `${a} ${b}` !== 'sicily calabria'), ...straits,
  // The Atlantic
  ['scotland', 'oslo'], ['scotland', 'trondheim'], ['scotland', 'narvik'], ['scotland', 'reykjavik'], ['reykjavik', 'stjohns'],
  ['stjohns', 'halifax'], ['halifax', 'plymouth'], ['newyork', 'plymouth'], ['newyork', 'bermuda'], ['bermuda', 'azores'], ['bermuda', 'miami'],
  ['azores', 'lisbon'], ['azores', 'casablanca'], ['newyork', 'casablanca'], ['plymouth', 'lisbon'], ['plymouth', 'gibraltar'], ['plymouth', 'nantes'],
  ['gibraltar', 'casablanca'], ['gibraltar', 'freetown'], ['freetown', 'recife'], ['dakar', 'recife'], ['freetown', 'lagos'],
  ['lagos', 'capetown'], ['trinidad', 'belem'], ['trinidad', 'sanjuan'], ['sanjuan', 'miami'], ['sanjuan', 'bermuda'],
  ['kingston', 'havana'], ['kingston', 'panama'], ['kingston', 'sanjuan'], ['havana', 'miami'], ['panama', 'neworleans'], ['panama', 'losangeles'],
  // The Mediterranean
  ['gibraltar', 'algiers'], ['gibraltar', 'malta'], ['malta', 'sicily'], ['malta', 'tunis'], ['malta', 'tripoli'], ['malta', 'alexandria'],
  ['marseille', 'algiers'], ['bari', 'athens'], ['athens', 'izmir'], ['naples', 'sicily'], ['naples', 'sardinia'],
  ['damascus', 'alexandria'], ['stockholm', 'helsinki'],
  // The Indian Ocean
  ['suez', 'aden'], ['aden', 'berbera'], ['aden', 'bombay'], ['aden', 'nairobi'], ['nairobi', 'tananarive'], ['tananarive', 'durban'],
  ['lourenco', 'tananarive'], ['asmara', 'aden'], ['tananarive', 'colombo'], ['colombo', 'madras'], ['colombo', 'singapore'], ['colombo', 'perth'],
  ['calcutta', 'rangoon'], ['shiraz', 'karachi'], ['baku', 'ashgabat'],
  // Around the East Indies
  ['palembang', 'singapore'], ['palembang', 'batavia'], ['singapore', 'saigon'], ['singapore', 'kuching'], ['kuching', 'manila'],
  ['manila', 'davao'], ['manila', 'taihoku'], ['manila', 'saigon'], ['canton', 'saigon'], ['davao', 'palau'], ['davao', 'makassar'], ['davao', 'kuching'],
  ['balikpapan', 'makassar'], ['batavia', 'balikpapan'], ['batavia', 'timor'], ['makassar', 'timor'], ['makassar', 'ambon'],
  ['ambon', 'hollandia'], ['ambon', 'palau'], ['ambon', 'timor'], ['timor', 'darwin'], ['batavia', 'perth'],
  ['moresby', 'townsville'], ['moresby', 'rabaul'], ['rabaul', 'guadalcanal'], ['darwin', 'moresby'],
  // The Pacific
  ['rabaul', 'truk'], ['truk', 'saipan'], ['truk', 'palau'], ['truk', 'kwajalein'], ['kwajalein', 'wake'], ['wake', 'midway'],
  ['wake', 'saipan'], ['saipan', 'iwojima'], ['saipan', 'palau'], ['iwojima', 'tokyo'], ['iwojima', 'okinawa'], ['okinawa', 'fukuoka'],
  ['okinawa', 'taihoku'], ['okinawa', 'shanghai'], ['taihoku', 'foochow'], ['taihoku', 'canton'], ['taihoku', 'fukuoka'],
  ['fukuoka', 'seoul'], ['fukuoka', 'shanghai'], ['osaka', 'seoul'], ['sapporo', 'khabarovsk'], ['sendai', 'vladivostok'],
  ['midway', 'hawaii'], ['hawaii', 'losangeles'], ['hawaii', 'sanfrancisco'], ['hawaii', 'fiji'], ['hawaii', 'kwajalein'],
  ['kwajalein', 'guadalcanal'], ['fiji', 'noumea'], ['fiji', 'wellington'], ['fiji', 'guadalcanal'], ['noumea', 'guadalcanal'],
  ['noumea', 'brisbane'], ['wellington', 'sydney'], ['seattle', 'anchorage'], ['vancouver', 'anchorage'],
];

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
export function theWorld({ given = {}, heldBy = {} }: WorldSetup = {}): Pick<CampaignScenario, 'regions' | 'troops'> {
  const now = listOf(given);
  const held = listOf(heldBy);
  const across = (pairs: typeof lanes, id: string) => pairs.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []));
  return {
    troops: held,
    regions: Object.fromEntries(Object.keys(regionCenters).map((id): [string, RegionDef] => {
      const nation = now[id] ?? worldNation[id]!;
      const home = sideOf[nation] ?? nation;
      const own = byNation[worldNation[id]!]?.[id];
      const terrain = own?.[0] ?? europeRegions[id]![1];
      const factories = (own ? own[1] : europeRegions[id]![2]) ?? 0;
      const sea = across(lanes, id);
      // Some touch on the drawing where there is only a narrow piece of sea between them.
      const near = worldNeighbors[id]!.split(' ').filter((other) => other !== '' && !sea.includes(other));
      const strait = across(straits, id).filter((other) => sea.includes(other));
      const holder = held[id];
      return [id, {
        home, nation, terrain,
        ...(holder && holder !== home && { holder }),
        ...(factories > 0 && { factories }),
        ...(resources[id] && { resources: resources[id] }),
        ...(factories > 0 && minorNations[nation] && { trains: minorNations[nation] }),
        neighbors: Object.fromEntries([
          ...near.map((other) => [other, distance(id, other, regionCenters)] as const),
          ...sea.map((other) => [other, sailing(distance(id, other, regionCenters))] as const),
        ]),
        ...(forts[id] && { fort: forts[id] }),
        ...(sea.length > 0 && { sea }),
        ...(strait.length > 0 && { strait }),
      }];
    })),
  };
}

/** Most of the time goes into loading and landing, so a long way takes less for each kilometer. */
const sailing = (km: number): number => Math.round(km <= 900 ? km : 900 + (km - 900) / 4);
