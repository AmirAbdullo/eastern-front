import type { Amounts, CampaignScenario, RegionDef } from '../../src/core/campaign/types';
import { regionFacts } from '../map/regions';
import { minorNations } from './nations';

/**
 * The regions of Europe that the shorter campaigns are about: their country in June 1941 and their factories. What kind of
 * ground they are and what is next to them comes from the real map, in data/map/regions.ts. A campaign takes the part it needs.
 */
export type Row = readonly [nation: string, factories: number];

export const europeRegions: Readonly<Record<string, Row>> = {
  // Germany and its allies to the southeast
  berlin: ['germany', 4],
  posen: ['poland', 0],
  breslau: ['germany', 3],
  konigsberg: ['germany', 1],
  stettin: ['germany', 1],
  sudetenland: ['germany', 1],
  vienna: ['germany', 2],
  innsbruck: ['germany', 0],
  leipzig: ['germany', 2],
  hamburg: ['germany', 3],
  hannover: ['germany', 1],
  cologne: ['germany', 4],
  frankfurt: ['germany', 2],
  stuttgart: ['germany', 2],
  munich: ['germany', 2],
  budapest: ['hungary', 2],
  kosice: ['hungary', 0],
  cluj: ['hungary', 0],
  bratislava: ['slovakia', 1],
  transylvania: ['romania', 0],
  bucharest: ['romania', 2],
  moldavia: ['romania', 1],
  sofia: ['bulgaria', 1],
  dobruja: ['bulgaria', 0],
  // Countries under occupation in 1941
  warsaw: ['poland', 2],
  cracow: ['poland', 1],
  danzig: ['poland', 1],
  lublin: ['poland', 0],
  prague: ['czechoslovakia', 2],
  belgrade: ['yugoslavia', 1],
  zagreb: ['yugoslavia', 0],
  sarajevo: ['yugoslavia', 0],
  skopje: ['yugoslavia', 0],
  ljubljana: ['yugoslavia', 0],
  podgorica: ['yugoslavia', 0],
  salonika: ['greece', 1],
  athens: ['greece', 1],
  crete: ['greece', 0],
  kavala: ['greece', 0],
  denmark: ['denmark', 1],
  amsterdam: ['netherlands', 2],
  brussels: ['belgium', 1],
  liege: ['belgium', 1],
  luxembourg: ['luxembourg', 1],
  // Finland
  helsinki: ['finland', 1],
  kuopio: ['finland', 0],
  // The Soviet Union, with what it had taken since 1939
  viipuri: ['ussr', 0],
  petrozavodsk: ['ussr', 0],
  vilnius: ['ussr', 0],
  kaunas: ['ussr', 0],
  riga: ['ussr', 1],
  tallinn: ['ussr', 0],
  pskov: ['ussr', 0],
  leningrad: ['ussr', 4],
  novgorod: ['ussr', 0],
  bialystok: ['ussr', 0],
  pinsk: ['ussr', 0],
  minsk: ['ussr', 1],
  vitebsk: ['ussr', 0],
  lvov: ['ussr', 1],
  zhitomir: ['ussr', 0],
  vinnitsa: ['ussr', 0],
  kishinev: ['ussr', 0],
  odessa: ['ussr', 1],
  kiev: ['ussr', 2],
  gomel: ['ussr', 0],
  smolensk: ['ussr', 1],
  rzhev: ['ussr', 0],
  bryansk: ['ussr', 0],
  poltava: ['ussr', 0],
  dnepropetrovsk: ['ussr', 1],
  melitopol: ['ussr', 0],
  sevastopol: ['ussr', 0],
  kharkov: ['ussr', 3],
  kursk: ['ussr', 0],
  tula: ['ussr', 2],
  moscow: ['ussr', 6],
  vologda: ['ussr', 0],
  yaroslavl: ['ussr', 3],
  gorky: ['ussr', 5],
  ryazan: ['ussr', 0],
  voronezh: ['ussr', 2],
  tambov: ['ussr', 0],
  stalino: ['ussr', 1],
  rostov: ['ussr', 1],
  krasnodar: ['ussr', 0],
  stavropol: ['ussr', 0],
  stalingrad: ['ussr', 4],
  saratov: ['ussr', 3],
  // Britain, with Egypt
  scotland: ['uk', 2],
  york: ['uk', 1],
  manchester: ['uk', 3],
  birmingham: ['uk', 3],
  plymouth: ['uk', 1],
  southampton: ['uk', 2],
  london: ['uk', 5],
  belfast: ['uk', 0],
  tobruk: ['uk', 0],
  alexandria: ['uk', 3],
  // France, with Algeria and Tunisia
  calais: ['france', 1],
  caen: ['france', 0],
  brest: ['france', 1],
  paris: ['france', 4],
  reims: ['france', 1],
  metz: ['france', 1],
  nancy: ['france', 1],
  nantes: ['france', 1],
  bourges: ['france', 0],
  dijon: ['france', 0],
  bordeaux: ['france', 1],
  toulouse: ['france', 1],
  lyon: ['france', 2],
  marseille: ['france', 1],
  corsica: ['france', 0],
  algiers: ['france', 1],
  tunis: ['france', 1],
  // Italy, with Libya
  milan: ['italy', 3],
  venice: ['italy', 1],
  florence: ['italy', 1],
  rome: ['italy', 2],
  naples: ['italy', 1],
  bari: ['italy', 0],
  calabria: ['italy', 0],
  sicily: ['italy', 1],
  sardinia: ['italy', 0],
  tripoli: ['italy', 1],
  benghazi: ['italy', 0],
};

/** What the ground gives, and plants that make oil and rubber out of coal. */
export const europeResources: Readonly<Record<string, Amounts>> = {
  breslau: { steel: 7 }, cologne: { steel: 9, rubber: 2 }, leipzig: { oil: 4, rubber: 4 }, vienna: { steel: 3, oil: 1 },
  prague: { steel: 4 }, budapest: { steel: 1, oil: 1 }, bucharest: { oil: 9 }, moldavia: { oil: 1 }, belgrade: { steel: 1 },
  brussels: { steel: 3 }, calais: { steel: 2 }, metz: { steel: 2 }, nancy: { steel: 3 }, luxembourg: { steel: 1 }, lyon: { steel: 2 }, milan: { steel: 2 },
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
  ['helsinki', 'tallinn'], ['belfast', 'scotland'], ['belfast', 'manchester'],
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

/** Kilometers between the cities of two regions, as the crow flies. */
export function distance(a: string, b: string): number {
  const [[lonA, latA], [lonB, latB]] = [regionFacts[a]!.city, regionFacts[b]!.city];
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
      taken.map(([id, [nation, normal]]): [string, RegionDef] => {
        const { terrain, near } = regionFacts[id]!;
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
          neighbors: Object.fromEntries([
            ...Object.entries(near).filter(([other]) => ids.has(other)), ...sea.map((other) => [other, distance(id, other)] as const),
          ]),
          ...(sea.length > 0 && { sea }),
        }];
      }),
    ),
  };
}
