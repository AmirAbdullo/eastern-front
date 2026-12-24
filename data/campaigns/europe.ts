import type { Amounts, CampaignScenario, RegionDef } from '../../src/core/campaign/types';
import { regionCenters } from './geography';
import { minorNations } from './nations';

/**
 * Every region of the map: its country, the ground it is fought on, its factories, and its
 * neighbors over land. A campaign takes the part it needs. The neighbors have to match the map
 * in geography.ts; a test checks.
 */
export type Row = readonly [nation: string, terrain: string, factories: number, neighbors: string];

export const europeRegions: Readonly<Record<string, Row>> = {
  // Germany and its allies to the southeast
  berlin: ['germany', 'city', 4, 'breslau danzig hamburg hannover leipzig posen prague'],
  posen: ['poland', 'plains', 0, 'berlin breslau danzig warsaw'],
  breslau: ['germany', 'plains', 3, 'berlin cracow posen prague vienna warsaw'],
  danzig: ['germany', 'plains', 1, 'berlin konigsberg posen warsaw'],
  konigsberg: ['germany', 'forest', 1, 'bialystok danzig kaunas warsaw'],
  vienna: ['germany', 'hills', 2, 'breslau budapest innsbruck munich prague zagreb'],
  innsbruck: ['germany', 'hills', 0, 'milan munich stuttgart venice vienna zagreb'],
  leipzig: ['germany', 'plains', 2, 'berlin frankfurt hannover munich prague'],
  hamburg: ['germany', 'plains', 3, 'amsterdam berlin denmark hannover'],
  hannover: ['germany', 'plains', 1, 'amsterdam berlin cologne frankfurt hamburg leipzig'],
  cologne: ['germany', 'city', 4, 'amsterdam brussels frankfurt hannover metz'],
  frankfurt: ['germany', 'hills', 2, 'cologne hannover leipzig metz munich stuttgart'],
  stuttgart: ['germany', 'forest', 2, 'frankfurt innsbruck metz munich'],
  munich: ['germany', 'plains', 2, 'frankfurt innsbruck leipzig prague stuttgart vienna'],
  budapest: ['hungary', 'plains', 2, 'belgrade cracow transylvania vienna zagreb'],
  transylvania: ['romania', 'hills', 0, 'belgrade bucharest budapest lvov moldavia'],
  bucharest: ['romania', 'plains', 2, 'belgrade kishinev moldavia sofia transylvania'],
  moldavia: ['romania', 'hills', 1, 'bucharest kishinev lvov transylvania vinnitsa'],
  sofia: ['bulgaria', 'hills', 1, 'belgrade bucharest salonika skopje'],
  // Countries under occupation in 1941
  warsaw: ['poland', 'plains', 2, 'bialystok breslau cracow danzig konigsberg lvov posen'],
  cracow: ['poland', 'hills', 1, 'breslau budapest lvov warsaw'],
  prague: ['czechoslovakia', 'hills', 2, 'berlin breslau leipzig munich vienna'],
  belgrade: ['yugoslavia', 'hills', 1, 'bucharest budapest sarajevo skopje sofia transylvania zagreb'],
  zagreb: ['yugoslavia', 'hills', 0, 'belgrade budapest innsbruck sarajevo venice vienna'],
  sarajevo: ['yugoslavia', 'hills', 0, 'belgrade skopje zagreb'],
  skopje: ['yugoslavia', 'hills', 0, 'belgrade salonika sarajevo sofia'],
  salonika: ['greece', 'hills', 1, 'athens skopje sofia'],
  athens: ['greece', 'hills', 1, 'salonika'],
  crete: ['greece', 'hills', 0, ''],
  denmark: ['denmark', 'plains', 1, 'hamburg'],
  amsterdam: ['netherlands', 'plains', 2, 'brussels cologne hamburg hannover'],
  brussels: ['belgium', 'plains', 2, 'amsterdam calais cologne reims'],
  // Finland
  helsinki: ['finland', 'forest', 1, 'viipuri'],
  viipuri: ['finland', 'forest', 0, 'helsinki leningrad'],
  // The Soviet Union
  kaunas: ['ussr', 'plains', 0, 'bialystok konigsberg minsk riga'],
  riga: ['ussr', 'forest', 1, 'kaunas minsk pskov tallinn vitebsk'],
  tallinn: ['ussr', 'forest', 0, 'leningrad pskov riga'],
  pskov: ['ussr', 'forest', 0, 'leningrad novgorod riga tallinn vitebsk'],
  leningrad: ['ussr', 'city', 4, 'novgorod pskov tallinn viipuri'],
  novgorod: ['ussr', 'forest', 0, 'leningrad pskov rzhev vitebsk vologda'],
  bialystok: ['ussr', 'forest', 0, 'kaunas konigsberg minsk pinsk warsaw'],
  pinsk: ['ussr', 'forest', 0, 'bialystok gomel lvov minsk zhitomir'],
  minsk: ['ussr', 'forest', 1, 'bialystok gomel kaunas pinsk riga vitebsk'],
  vitebsk: ['ussr', 'plains', 0, 'minsk novgorod pskov riga rzhev smolensk'],
  lvov: ['ussr', 'plains', 1, 'cracow moldavia pinsk transylvania vinnitsa warsaw zhitomir'],
  zhitomir: ['ussr', 'plains', 0, 'gomel kiev lvov pinsk vinnitsa'],
  vinnitsa: ['ussr', 'plains', 0, 'kiev kishinev lvov moldavia odessa zhitomir'],
  kishinev: ['ussr', 'plains', 0, 'bucharest moldavia odessa vinnitsa'],
  odessa: ['ussr', 'plains', 1, 'dnepropetrovsk kiev kishinev melitopol sevastopol vinnitsa'],
  kiev: ['ussr', 'city', 2, 'gomel odessa poltava vinnitsa zhitomir'],
  gomel: ['ussr', 'forest', 0, 'bryansk kiev minsk pinsk poltava smolensk zhitomir'],
  smolensk: ['ussr', 'forest', 1, 'bryansk gomel rzhev vitebsk'],
  rzhev: ['ussr', 'forest', 0, 'moscow novgorod smolensk vitebsk vologda'],
  bryansk: ['ussr', 'forest', 0, 'gomel kursk poltava smolensk tula'],
  poltava: ['ussr', 'plains', 0, 'bryansk dnepropetrovsk gomel kharkov kiev kursk'],
  dnepropetrovsk: ['ussr', 'plains', 1, 'kharkov melitopol odessa poltava stalino'],
  melitopol: ['ussr', 'plains', 0, 'dnepropetrovsk odessa sevastopol stalino'],
  sevastopol: ['ussr', 'city', 0, 'melitopol odessa'],
  kharkov: ['ussr', 'plains', 3, 'dnepropetrovsk kursk poltava stalino voronezh'],
  kursk: ['ussr', 'plains', 0, 'bryansk kharkov poltava tula voronezh'],
  tula: ['ussr', 'plains', 2, 'bryansk kursk moscow ryazan voronezh'],
  moscow: ['ussr', 'city', 6, 'ryazan rzhev tula vologda yaroslavl'],
  vologda: ['ussr', 'forest', 0, 'gorky moscow novgorod rzhev yaroslavl'],
  yaroslavl: ['ussr', 'forest', 3, 'gorky moscow ryazan vologda'],
  gorky: ['ussr', 'forest', 5, 'ryazan saratov tambov vologda yaroslavl'],
  ryazan: ['ussr', 'forest', 0, 'gorky moscow tambov tula yaroslavl'],
  voronezh: ['ussr', 'plains', 2, 'kharkov kursk stalingrad stalino tambov tula'],
  tambov: ['ussr', 'plains', 0, 'gorky ryazan saratov voronezh'],
  stalino: ['ussr', 'plains', 1, 'dnepropetrovsk kharkov melitopol rostov stalingrad voronezh'],
  rostov: ['ussr', 'plains', 1, 'krasnodar stalingrad stalino stavropol'],
  krasnodar: ['ussr', 'plains', 0, 'rostov stavropol'],
  stavropol: ['ussr', 'hills', 0, 'krasnodar rostov stalingrad'],
  stalingrad: ['ussr', 'city', 4, 'rostov saratov stalino stavropol voronezh'],
  saratov: ['ussr', 'plains', 3, 'gorky stalingrad tambov'],
  // Britain, with Egypt
  scotland: ['uk', 'hills', 2, 'york'],
  york: ['uk', 'plains', 1, 'birmingham manchester scotland'],
  manchester: ['uk', 'plains', 3, 'birmingham plymouth york'],
  birmingham: ['uk', 'plains', 3, 'london manchester plymouth southampton york'],
  plymouth: ['uk', 'hills', 1, 'birmingham manchester southampton'],
  southampton: ['uk', 'plains', 2, 'birmingham london plymouth'],
  london: ['uk', 'city', 5, 'birmingham southampton'],
  tobruk: ['uk', 'plains', 0, 'alexandria benghazi'],
  alexandria: ['uk', 'plains', 3, 'tobruk'],
  // France, with Algeria and Tunisia
  calais: ['france', 'plains', 1, 'brussels caen paris reims'],
  caen: ['france', 'forest', 0, 'brest calais nantes paris'],
  brest: ['france', 'hills', 1, 'caen nantes'],
  paris: ['france', 'city', 4, 'bourges caen calais dijon reims'],
  reims: ['france', 'plains', 1, 'brussels calais dijon metz paris'],
  metz: ['france', 'hills', 1, 'cologne dijon frankfurt reims stuttgart'],
  nantes: ['france', 'plains', 1, 'bordeaux bourges brest caen'],
  bourges: ['france', 'plains', 0, 'bordeaux dijon lyon nantes paris'],
  dijon: ['france', 'hills', 0, 'bourges lyon metz paris reims'],
  bordeaux: ['france', 'forest', 1, 'bourges nantes toulouse'],
  toulouse: ['france', 'plains', 1, 'bordeaux lyon marseille'],
  lyon: ['france', 'hills', 2, 'bourges dijon marseille milan toulouse'],
  marseille: ['france', 'hills', 1, 'lyon milan toulouse'],
  corsica: ['france', 'hills', 0, ''],
  algiers: ['france', 'hills', 1, 'tunis'],
  tunis: ['france', 'plains', 1, 'algiers tripoli'],
  // Italy, with Libya
  milan: ['italy', 'plains', 3, 'florence innsbruck lyon marseille venice'],
  venice: ['italy', 'plains', 1, 'florence innsbruck milan zagreb'],
  florence: ['italy', 'hills', 1, 'milan rome venice'],
  rome: ['italy', 'city', 2, 'florence naples'],
  naples: ['italy', 'plains', 1, 'bari rome'],
  bari: ['italy', 'plains', 0, 'calabria naples'],
  calabria: ['italy', 'hills', 0, 'bari'],
  sicily: ['italy', 'hills', 1, ''],
  sardinia: ['italy', 'hills', 0, ''],
  tripoli: ['italy', 'plains', 1, 'benghazi tunis'],
  benghazi: ['italy', 'plains', 0, 'tobruk tripoli'],
};

/** What the ground gives, and plants that make oil and rubber out of coal. */
export const europeResources: Readonly<Record<string, Amounts>> = {
  breslau: { steel: 7 }, cologne: { steel: 9, rubber: 2 }, leipzig: { oil: 4, rubber: 4 }, vienna: { steel: 3, oil: 1 },
  prague: { steel: 4 }, budapest: { steel: 1, oil: 1 }, bucharest: { oil: 9 }, moldavia: { oil: 1 }, belgrade: { steel: 1 },
  brussels: { steel: 3 }, calais: { steel: 2 }, metz: { steel: 5 }, lyon: { steel: 2 }, milan: { steel: 2 },
  stalino: { steel: 7 }, dnepropetrovsk: { steel: 5 }, kharkov: { steel: 2 }, tula: { steel: 3 }, leningrad: { steel: 2 },
  gorky: { steel: 3 }, lvov: { oil: 2 }, krasnodar: { oil: 4 }, stavropol: { oil: 6 }, saratov: { oil: 3 },
  yaroslavl: { rubber: 4 }, voronezh: { rubber: 3 },
  birmingham: { steel: 7 }, scotland: { steel: 3 }, york: { steel: 3 }, alexandria: { oil: 4 },
};

/** Where troops can go by sea. */
export const europeLanes: readonly (readonly [string, string])[] = [
  ['london', 'calais'], ['southampton', 'caen'], ['plymouth', 'brest'],
  ['algiers', 'sardinia'], ['tunis', 'sardinia'], ['tunis', 'sicily'], ['tripoli', 'sicily'],
  ['sicily', 'calabria'], ['sardinia', 'corsica'], ['corsica', 'marseille'], ['corsica', 'florence'],
  ['bari', 'salonika'], ['athens', 'crete'], ['crete', 'tobruk'], ['crete', 'alexandria'],
  ['helsinki', 'tallinn'],
];

export interface Setup {
  /** Which side each country is on. A country that is not named here takes no part. */
  readonly nations: Readonly<Record<string, string>>;
  /** Countries that take part only with these regions. */
  readonly only?: Readonly<Record<string, readonly string[]>>;
  /** Regions that another country holds at the start. */
  readonly heldBy?: Readonly<Record<string, string>>;
  /** Factories in a region, where that differs from the table. */
  readonly factories?: Readonly<Record<string, number>>;
}

/** Kilometers between the middles of two regions, as the crow flies. */
export function distance(a: string, b: string, centers = regionCenters): number {
  const [[lonA, latA], [lonB, latB]] = [centers[a]!, centers[b]!];
  const rad = Math.PI / 180;
  const h = Math.sin(((latB - latA) * rad) / 2) ** 2 +
    Math.cos(latA * rad) * Math.cos(latB * rad) * Math.sin(((lonB - lonA) * rad) / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)));
}

/** The regions of a campaign, and whose troops defend those that are not held by their own country. */
export function takePart({ nations, only = {}, heldBy = {}, factories: changed = {} }: Setup): Pick<CampaignScenario, 'regions' | 'troops'> {
  const taken = Object.entries(europeRegions).filter(
    ([id, [nation]]) => nations[nation] !== undefined && (only[nation]?.includes(id) ?? true),
  );
  const ids = new Set(taken.map(([id]) => id));
  return {
    troops: heldBy,
    regions: Object.fromEntries(
      taken.map(([id, [nation, terrain, normal, near]]): [string, RegionDef] => {
        const home = nations[nation]!;
        const holder = nations[heldBy[id] ?? nation]!;
        const factories = changed[id] ?? normal;
        const sea = europeLanes.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : [])).filter((other) => ids.has(other));
        return [id, {
          home,
          ...(holder !== home && { holder }),
          nation,
          terrain,
          ...(factories > 0 && { factories }),
          ...(europeResources[id] && { resources: europeResources[id] }),
          ...(factories > 0 && minorNations[nation] && { trains: minorNations[nation] }),
          neighbors: Object.fromEntries(
            [...near.split(' ').filter((other) => ids.has(other)), ...sea].map((other) => [other, distance(id, other)]),
          ),
          ...(sea.length > 0 && { sea }),
        }];
      }),
    ),
  };
}
