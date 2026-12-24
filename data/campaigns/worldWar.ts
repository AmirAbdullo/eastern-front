import type { CampaignScenario, Ideology } from '../../src/core/campaign/types';
import { focuses, history } from '../focuses';
import { barbarossa } from './barbarossa';
import { grandCampaign } from './grandCampaign';
import { theWorld, type WorldSetup } from './world';

/*
 * The whole world, from three starting dates. What differs between them is who has taken what, who is at war,
 * which focuses are done, and where the armies stand.
 */

const majors = ['germany', 'uk', 'usa', 'ussr', 'france', 'italy', 'japan'];

/** Everybody else: how they are governed, the capital, and the most units they have the men for. */
const minors: Readonly<Record<string, readonly [Ideology, capital: string, men: number]>> = {
  // China's government went far inland when its capital fell, so here it is there from the start.
  china: ['neutral', 'chungking', 95],
  poland: ['neutral', 'warsaw', 22], czechoslovakia: ['democratic', 'prague', 12], austria: ['neutral', 'vienna', 4],
  hungary: ['fascist', 'budapest', 12], romania: ['neutral', 'bucharest', 18], bulgaria: ['neutral', 'sofia', 9],
  yugoslavia: ['neutral', 'belgrade', 11], greece: ['neutral', 'athens', 9], albania: ['neutral', 'tirana', 1],
  finland: ['democratic', 'helsinki', 9], sweden: ['democratic', 'stockholm', 7], norway: ['democratic', 'oslo', 3],
  denmark: ['democratic', 'denmark', 2], netherlands: ['democratic', 'amsterdam', 7], belgium: ['democratic', 'brussels', 7],
  estonia: ['neutral', 'tallinn', 1], latvia: ['neutral', 'riga', 2], lithuania: ['neutral', 'kaunas', 2],
  luxembourg: ['democratic', 'luxembourg', 1], slovakia: ['fascist', 'bratislava', 3], switzerland: ['democratic', 'bern', 4], spain: ['neutral', 'madrid', 12],
  portugal: ['neutral', 'lisbon', 4], turkey: ['neutral', 'ankara', 14], persia: ['neutral', 'tehran', 4],
  ethiopia: ['neutral', 'addisababa', 7], siam: ['neutral', 'bangkok', 5], mongolia: ['communist', 'ulanbator', 4],
  brazil: ['neutral', 'rio', 6], mexico: ['neutral', 'mexicocity', 4],
};

const sides = [...majors, ...Object.keys(minors)];
const { surprised, aid } = barbarossa;

const common = {
  sides,
  playable: [...majors, 'china', 'poland', 'turkey'],
  majors,
  victory: {
    axis: ['london', 'paris', 'moscow'],
    allies: ['berlin', 'rome', 'tokyo'],
    comintern: ['berlin', 'rome', 'tokyo'],
  },
  goals: {
    germany: ['paris', 'moscow', 'london'], uk: ['berlin', 'rome', 'tokyo'], usa: ['tokyo', 'berlin'], ussr: ['berlin'],
    france: ['berlin'], italy: ['athens', 'suez'], japan: ['nanking', 'singapore', 'manila', 'batavia'],
    china: ['nanking', 'peking', 'mukden'], poland: ['warsaw'],
  },
  blocs: { axis: 'fascist', allies: 'democratic', comintern: 'communist' },
  ideologies: {
    germany: 'fascist', italy: 'fascist', japan: 'fascist', uk: 'democratic', usa: 'democratic', france: 'democratic', ussr: 'communist',
    ...Object.fromEntries(Object.entries(minors).map(([id, [ideology]]) => [id, ideology])),
  },
  capitals: {
    germany: 'berlin', uk: 'london', usa: 'washington', ussr: 'moscow', france: 'paris', italy: 'rome', japan: 'tokyo',
    ...Object.fromEntries(Object.entries(minors).map(([id, [, capital]]) => [id, capital])),
  },
  men: {
    germany: 120, ussr: 150, uk: 70, usa: 100, france: 60, italy: 45, japan: 80,
    ...Object.fromEntries(Object.entries(minors).map(([id, [, , men]]) => [id, men])),
  },
  // The German army was ahead of the others until they had learned from it. The Red Army had lost its officers.
  skill: {
    germany: [['1936-01-01', 1.3], ['1941-12-01', 1.25], ['1943-02-01', 1.15], ['1944-06-01', 1.05], ['1945-01-01', 0.9]],
    france: [['1936-01-01', 0.75], ['1942-06-01', 0.95]],
    uk: [['1936-01-01', 0.85], ['1942-10-01', 1]],
    usa: [['1936-01-01', 0.8], ['1943-03-01', 1], ['1944-06-01', 1.2], ['1945-01-01', 1.4]],
    ussr: [['1936-01-01', 0.75], ['1941-12-01', 0.9], ['1942-11-01', 1], ['1943-07-01', 1.1]],
    italy: [['1936-01-01', 0.75], ['1943-01-01', 0.6]],
    japan: [['1936-01-01', 1.15], ['1941-12-01', 1.3], ['1943-07-01', 1.1], ['1944-07-01', 0.8], ['1945-01-01', 0.55]],
    china: [['1936-01-01', 0.85], ['1938-04-01', 1.05]],
  },
  surrender: { exiles: ['france', 'netherlands', 'belgium', 'luxembourg', 'uk'], limits: { ussr: 0.6, china: 0.95, usa: 0.6, japan: 0.35, italy: 0.3 } },
  followers: { slovakia: 'germany', hungary: 'germany', romania: 'germany', bulgaria: 'germany', finland: 'germany' },
  landing: 0.35,
  landings: ['uk', 'usa', 'japan', 'italy'],
  // Trade with countries that are not at war, and synthetic goods
  imports: {
    germany: { steel: 10, oil: 4, rubber: 4 }, italy: { steel: 4, oil: 3, rubber: 2 }, japan: { steel: 4, oil: 5, rubber: 2 },
    france: { steel: 2, oil: 5, rubber: 3 }, usa: { rubber: 10 }, ussr: { steel: 2, rubber: 3 },
    ...Object.fromEntries(Object.keys(minors).map((id) => [id, { steel: 2 }])),
    china: { steel: 3, oil: 1, rubber: 1 }, poland: { steel: 2, oil: 1 },
  },
} satisfies Partial<CampaignScenario>;

/** What came to China over land, first from the Soviet Union and later from India. */
const chinaAid = [{ side: 'china', from: '1937-08-01', equipment: { guns: 60, artillery: 6 } }];

/* ---------- What the dates have in common ---------- */

const TYPES: Readonly<Record<string, string>> = { i: 'infantry', t: 'tank', a: 'artillery', w: 'air' };

/** 'i3 t1' is three infantry units and a tank unit. */
const stand = (armies: Readonly<Record<string, string>>): CampaignScenario['armies'] =>
  Object.fromEntries(Object.entries(armies).map(([region, units]) => [
    region, Object.fromEntries(units.split(' ').map((one) => [TYPES[one[0]!]!, Number(one.slice(1))])),
  ]));

/** The focuses each side has done by a date, and the factories it got for them. */
function past(until: string, atWarSince: Readonly<Record<string, string>>, setup: WorldSetup): Pick<CampaignScenario, 'focuses' | 'regions' | 'troops'> {
  const { regions, troops } = theWorld(setup);
  const grown = { ...regions };
  const done = Object.fromEntries(sides.map((side) => {
    const tree = focuses[side] ? side : 'minor';
    // China starts with its armies divided.
    const list = [...new Set([...(tree === 'china' ? ['chi.warlords'] : []), ...history(tree, until, atWarSince[side])])];
    const capital = common.capitals[side as keyof typeof common.capitals];
    for (const id of list) {
      for (const effect of focuses[tree]![id]!.effects) {
        if (effect.type !== 'factories') continue;
        const at = effect.region && grown[effect.region]?.home === side ? effect.region : capital;
        grown[at] = { ...grown[at]!, factories: (grown[at]!.factories ?? 0) + effect.count };
      }
    }
    return [side, { tree, done: list }];
  }));
  return { focuses: done, regions: grown, ...(troops && { troops }) };
}

/** Garrisons far from home that hardly change. */
const outposts = {
  gibraltar: 'i1', malta: 'i1', jerusalem: 'i1', baghdad: 'i1', nairobi: 'i1', khartoum: 'i1', delhi: 'i2', lahore: 'i1',
  bombay: 'i1', calcutta: 'i1', singapore: 'i2', toronto: 'i1', wellington: 'i1',
  damascus: 'i1', dakar: 'i1', batavia: 'i1', palembang: 'i1', leopoldville: 'i1',
  hawaii: 'i1', manila: 'i2', panama: 'i1', taihoku: 'i1', saipan: 'i1', truk: 'i1', palau: 'i1', kwajalein: 'i1', iwojima: 'i1',
  istanbul: 'i3', ankara: 'i2', erzurum: 'i1', stockholm: 'i2', malmo: 'i1', bern: 'i2', lisbon: 'i1', madrid: 'i2', barcelona: 'i1', seville: 'i1',
  tehran: 'i1', bangkok: 'i2', ulanbator: 'i2', rio: 'i1', portoalegre: 'i1', mexicocity: 'i1',
};

/** Armies of small countries in Europe before the war. */
const europeAtPeace = {
  bucharest: 'i3 a1', moldavia: 'i2', kishinev: 'i1', budapest: 'i3', sofia: 'i2', belgrade: 'i2', zagreb: 'i1', skopje: 'i1',
  salonika: 'i2', athens: 'i1', oslo: 'i1', viipuri: 'i2', helsinki: 'i1', denmark: 'i1', amsterdam: 'i2', brussels: 'i3', riga: 'i1', kaunas: 'i1',
};

const sovietEast = { chita: 'i2 t1', khabarovsk: 'i2', vladivostok: 'i3 a1', tbilisi: 'i1', tashkent: 'i1', baku: 'i1' };

/* ---------- 1936 ---------- */

export const world1936: CampaignScenario = {
  ...common,
  id: 'world1936',
  startDate: '1936-01-01',
  deadline: { date: '1948-01-01' },
  factions: { germany: 'axis', uk: 'allies', ussr: 'comintern' },
  wars: [['italy', 'ethiopia']],
  aid: chinaAid,
  ...past('1936-01-01', {}, {}),
  stock: { china: { guns: 250, artillery: 30 } },
  armies: stand({
    ...outposts, ...europeAtPeace, ...sovietEast,
    berlin: 'i2 a1 w1', breslau: 'i2', konigsberg: 'i2', hamburg: 'i1', hannover: 'i1', frankfurt: 'i1', stuttgart: 'i1', munich: 'i2', leipzig: 'i1 t1',
    vienna: 'i2', prague: 'i5 a2', tirana: 'i1',
    warsaw: 'i4 a1', posen: 'i2', cracow: 'i2', lvov: 'i1', bialystok: 'i1',
    moscow: 'i4 t2 a1 w1', leningrad: 'i3 a1', minsk: 'i4 t1 a1', kiev: 'i4 t1 a1 w1', vitebsk: 'i1', zhitomir: 'i2', odessa: 'i2',
    pskov: 'i2', smolensk: 'i2', kharkov: 'i2', rostov: 'i1', sverdlovsk: 'i1',
    metz: 'i5 a2', reims: 'i3 t1', paris: 'i3 t1 a1 w1', lyon: 'i2', marseille: 'i2', calais: 'i2', algiers: 'i2', casablanca: 'i1', tunis: 'i1', saigon: 'i1', hanoi: 'i1',
    london: 'i2 a1 w2 t1', birmingham: 'i1', southampton: 'i2', scotland: 'i1', alexandria: 'i1 t1', sydney: 'i1', capetown: 'i1',
    milan: 'i3 a1 t1', venice: 'i3', rome: 'i2 w1', naples: 'i1', tripoli: 'i2', benghazi: 'i1', asmara: 'i4 t1 a1 w1', mogadishu: 'i2',
    addisababa: 'i3', harar: 'i2',
    tokyo: 'i2 a1 w1', osaka: 'i2', fukuoka: 'i2', mukden: 'i4 t1 a1 w1', hsinking: 'i2', harbin: 'i2', hailar: 'i2', seoul: 'i2',
    peking: 'i4', taiyuan: 'i3', nanking: 'i6 a2', shanghai: 'i3', hankow: 'i4', chengchow: 'i3', canton: 'i3', chungking: 'i4', sian: 'i4', changsha: 'i3', kunming: 'i2',
    washington: 'i2 a1 w1', newyork: 'i1', atlanta: 'i1 t1', chicago: 'i1', dallas: 'i1', losangeles: 'i1 w1', sanfrancisco: 'i1',
  }),
};

/* ---------- 1939 ---------- */

const chinaOccupied = {
  'peking tsinan suchow nanking shanghai taiyuan suiyuan hankow canton': 'japan',
};
const axisInAsia = {
  peking: 'i2', taiyuan: 'i3 a1', suchow: 'i2', nanking: 'i2', shanghai: 'i1', hankow: 'i5 t1 a1 w1', canton: 'i3', suiyuan: 'i2',
  mukden: 'i1', hsinking: 'i2', harbin: 'i2 a1', hailar: 'i3 t1', seoul: 'i1', tokyo: 'i2 w1', osaka: 'i2', fukuoka: 'i2 t1',
};
const freeChina = {
  chengchow: 'i4', sian: 'i4', changsha: 'i6 a1', nanchang: 'i4', chungking: 'i5 a1', nanning: 'i2', kweiyang: 'i2', kunming: 'i2', foochow: 'i1', lanchow: 'i2',
};
const annexed = {
  'vienna innsbruck prague sudetenland': 'germany', bratislava: 'slovakia', kosice: 'hungary', tirana: 'italy', 'addisababa harar': 'italy',
};

export const world1939: CampaignScenario = {
  ...common,
  id: 'world1939',
  startDate: '1939-09-01',
  deadline: { date: '1948-01-01' },
  factions: { germany: 'axis', italy: 'axis', uk: 'allies', france: 'allies', poland: 'allies', ussr: 'comintern', mongolia: 'comintern' },
  wars: [['germany', 'poland'], ['germany', 'uk'], ['germany', 'france'], ['japan', 'china']],
  aid: chinaAid,
  guarantees: ['belgium', 'netherlands', 'norway', 'denmark', 'greece'].map((id) => ['uk', id] as const),
  ...past('1939-09-01', { japan: '1937-07-07', china: '1937-07-07' }, { given: annexed, heldBy: chinaOccupied }),
  stock: { germany: { guns: 60, artillery: 20, tanks: 25, planes: 20 } },
  armies: stand({
    ...outposts, ...europeAtPeace, ...sovietEast, ...axisInAsia, ...freeChina,
    breslau: 'i7 t3 a2 w2', stettin: 'i4 t1 a1', konigsberg: 'i4 t1', berlin: 'i4 t1 w1', prague: 'i4 t1', vienna: 'i3',
    cologne: 'i4', frankfurt: 'i4 a1', stuttgart: 'i3', hannover: 'i2', munich: 'i2', leipzig: 'i2',
    warsaw: 'i4 a1', posen: 'i4', cracow: 'i4 a1', lvov: 'i2', bialystok: 'i2',
    moscow: 'i4 t2 a2 w1', leningrad: 'i5 t1 a1 w1', minsk: 'i6 t2 a1', kiev: 'i5 t2 a2 w1', vitebsk: 'i2', zhitomir: 'i4 t1', odessa: 'i3',
    pskov: 'i3', smolensk: 'i3', kharkov: 'i3', rostov: 'i1', sverdlovsk: 'i2',
    metz: 'i8 a3 t1', reims: 'i6 t2 a1', paris: 'i4 t1 a1 w2', lyon: 'i3', marseille: 'i3', calais: 'i4', algiers: 'i2', casablanca: 'i1', tunis: 'i2', saigon: 'i1', hanoi: 'i1',
    london: 'i4 a1 w3 t1', birmingham: 'i2', southampton: 'i3 t1', scotland: 'i1', alexandria: 'i2 t1', sydney: 'i1', capetown: 'i1',
    milan: 'i4 a1 t1', venice: 'i4', rome: 'i3 w1', naples: 'i2', tripoli: 'i3', benghazi: 'i3 a1', tobruk: 'i2', asmara: 'i2', addisababa: 'i2', mogadishu: 'i1', tirana: 'i3',
    washington: 'i2 a1 w1', newyork: 'i2', atlanta: 'i2 t1', chicago: 'i2', dallas: 'i1', losangeles: 'i2 w1', sanfrancisco: 'i1',
  }),
};

/* ---------- 1941 ---------- */

const occupied = {
  'oslo trondheim narvik denmark amsterdam brussels posen warsaw cracow': 'germany',
  'danzig lublin luxembourg liege ljubljana': 'germany',
  'calais caen brest paris reims metz nancy nantes bourges dijon bordeaux toulouse lyon marseille corsica': 'germany',
  'belgrade zagreb salonika crete': 'germany', 'sarajevo athens': 'italy', 'skopje kavala': 'bulgaria', podgorica: 'italy',
  reykjavik: 'uk', 'tobruk addisababa harar asmara mogadishu': 'uk',
  'hanoi hue saigon': 'japan',
};
const axisAttacked = ['uk', 'france', 'poland', 'norway', 'netherlands', 'belgium', 'luxembourg', 'greece', 'yugoslavia', 'denmark'];
const { algiers: _algiers, tunis: _tunis, sarajevo: _sarajevo, ...westAndSouth } = grandCampaign.armies as Record<string, CampaignScenario['armies'][string]>;

export const world1941: CampaignScenario = {
  ...common,
  id: 'world1941',
  startDate: '1941-06-22',
  deadline: { date: '1948-01-01' },
  factions: {
    germany: 'axis', italy: 'axis', slovakia: 'axis', hungary: 'axis', romania: 'axis', bulgaria: 'axis', finland: 'axis', japan: 'axis',
    ...Object.fromEntries(axisAttacked.map((id) => [id, 'allies'])), ussr: 'comintern', mongolia: 'comintern',
  },
  wars: [
    ...['germany', 'italy', 'slovakia', 'hungary', 'romania', 'finland'].map((id) => [id, 'ussr'] as const),
    ...axisAttacked.flatMap((id) => [['germany', id], ['italy', id]] as const),
    ['japan', 'china'],
  ],
  surprised: { ...surprised!, until: '1941-10-01' },
  aid: [...aid!, ...chinaAid],
  ...past('1941-06-22', {
    germany: '1939-09-01', uk: '1939-09-03', france: '1939-09-03', italy: '1940-06-10', japan: '1937-07-07', china: '1937-07-07',
  }, {
    given: {
      'vienna innsbruck prague sudetenland': 'germany', bratislava: 'slovakia', 'kosice cluj': 'hungary', dobruja: 'bulgaria', tirana: 'italy',
      'kaunas riga tallinn vilnius bialystok pinsk lvov kishinev viipuri': 'ussr',
    },
    heldBy: { ...chinaOccupied, ...occupied },
  }),
  stock: {
    germany: { guns: 40, artillery: 12, tanks: 24, planes: 13 }, uk: { guns: 40, artillery: 10, tanks: 10, planes: 15 },
    japan: { guns: 200, artillery: 30, tanks: 20, planes: 50 },
  },
  armies: {
    ...stand({
      ...outposts, ...sovietEast, ...axisInAsia, ...freeChina,
      oslo: 'i1', narvik: 'i1', oulu: 'i1', murmansk: 'i1', arkhangelsk: 'i1', sofia: 'i2', budapest: 'i2', tirana: 'i1',
      algiers: 'i1', brazzaville: 'i1', hanoi: 'i2', saigon: 'i5 t1 a1 w2', taihoku: 'i4 a1 w1', fukuoka: 'i4 t1 w1', palau: 'i2',
      sydney: 'i2', brisbane: 'i1', singapore: 'i3', rangoon: 'i1', suez: 'i1',
      washington: 'i3 a1 w1 t1', newyork: 'i3 t1', atlanta: 'i3 t1', chicago: 'i2', dallas: 'i2 t1', losangeles: 'i3 w1', sanfrancisco: 'i2', manila: 'i3', hawaii: 'i2',
    }),
    ...westAndSouth,
  },
};
