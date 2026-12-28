import type { CampaignScenario, Ideology } from '../../src/core/campaign/types';
import { focuses, history } from '../focuses';
import { barbarossa } from './barbarossa';
import { grandCampaign } from './grandCampaign';
import { changedBy1939, coupsFrom, interests, rootsLater, support1936, support1939, support1941, upheavals } from './support';
import { theWorld, type WorldSetup } from './world';

/*
 * The whole world, from three starting dates. What differs between them is who has taken what, who is at war,
 * which focuses are done, and where the armies stand.
 */

const majors = ['germany', 'uk', 'usa', 'ussr', 'france', 'italy', 'japan'];

/** Everybody else: how they were governed in 1936, the capital, and the most units they have the men for. */
const minors: Readonly<Record<string, readonly [Ideology, capital: string, men: number]>> = {
  // China's government went far inland when its capital fell, so here it is there from the start.
  china: ['neutral', 'chungking', 190],
  poland: ['neutral', 'warsaw', 44], czechoslovakia: ['democratic', 'prague', 24], austria: ['neutral', 'vienna', 8],
  hungary: ['neutral', 'budapest', 24], romania: ['democratic', 'bucharest', 36], bulgaria: ['neutral', 'sofia', 18],
  yugoslavia: ['neutral', 'belgrade', 22], greece: ['democratic', 'athens', 18], albania: ['neutral', 'tirana', 2],
  finland: ['democratic', 'helsinki', 18], sweden: ['democratic', 'stockholm', 14], norway: ['democratic', 'oslo', 6],
  denmark: ['democratic', 'denmark', 4], netherlands: ['democratic', 'amsterdam', 14], belgium: ['democratic', 'brussels', 14],
  estonia: ['neutral', 'tallinn', 2], latvia: ['neutral', 'riga', 4], lithuania: ['neutral', 'kaunas', 4],
  luxembourg: ['democratic', 'luxembourg', 2], slovakia: ['fascist', 'bratislava', 6], switzerland: ['democratic', 'bern', 8], spain: ['democratic', 'madrid', 24],
  portugal: ['neutral', 'lisbon', 8], turkey: ['neutral', 'ankara', 28], persia: ['neutral', 'tehran', 8],
  ethiopia: ['neutral', 'addisababa', 14], siam: ['neutral', 'bangkok', 10], mongolia: ['communist', 'ulanbator', 8],
  brazil: ['democratic', 'rio', 12], mexico: ['democratic', 'mexicocity', 8],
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
  interests,
  coupsFrom,
  capitals: {
    germany: 'berlin', uk: 'london', usa: 'washington', ussr: 'moscow', france: 'paris', italy: 'rome', japan: 'tokyo',
    ...Object.fromEntries(Object.entries(minors).map(([id, [, capital]]) => [id, capital])),
  },
  men: {
    germany: 240, ussr: 300, uk: 140, usa: 200, france: 118, italy: 90, japan: 160,
    ...Object.fromEntries(Object.entries(minors).map(([id, [, , men]]) => [id, men])),
  },
  // The German army was ahead of the others until they had learned from it. The Red Army had lost its officers.
  skill: {
    // After Poland the army had to be refitted, and waited for spring.
    germany: [['1936-01-01', 1.6], ['1939-10-25', 0.95], ['1940-04-09', 1.35], ['1941-05-01', 1.6], ['1941-12-01', 1.59], ['1943-07-01', 1.52], ['1944-06-01', 1.47], ['1945-01-01', 1.32]],
    // Nobody had an answer to the tanks of May 1940. Until then the armies sat behind their fortresses.
    france: [['1936-01-01', 1], ['1940-05-01', 0.7], ['1942-06-01', 0.95]],
    uk: [['1936-01-01', 0.85], ['1942-01-01', 0.58], ['1944-01-01', 1]],
    usa: [['1936-01-01', 0.55], ['1944-01-01', 0.95], ['1944-06-01', 1.2], ['1945-01-01', 1.4]],
    ussr: [['1936-01-01', 0.44], ['1941-12-01', 0.53], ['1943-07-01', 0.73], ['1944-01-01', 0.92]],
    italy: [['1936-01-01', 0.9], ['1943-06-01', 0.6]],
    japan: [['1936-01-01', 0.95], ['1941-12-01', 1.45], ['1943-07-01', 1.32], ['1944-07-01', 1.05], ['1945-01-01', 0.65]],
    china: [['1936-01-01', 0.85], ['1938-04-01', 1.05]],
  },
  surrender: { exiles: ['france', 'netherlands', 'belgium', 'luxembourg', 'uk'], limits: { ussr: 0.6, china: 0.95, usa: 0.6, japan: 0.35, italy: 0.3 } },
  followers: { slovakia: 'germany', hungary: 'germany', romania: 'germany', bulgaria: 'germany', finland: 'germany' },
  landing: 0.35,
  loading: 12,
  landings: ['uk', 'usa', 'japan', 'italy'],
  blockades: ['uk', 'usa'],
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

/** 'i6 t2' is six infantry units and two tank units. */
const stand = (armies: Readonly<Record<string, string>>): CampaignScenario['armies'] =>
  Object.fromEntries(Object.entries(armies).map(([region, units]) => [
    region, Object.fromEntries(units.split(' ').map((one) => [TYPES[one[0]!]!, Number(one.slice(1))])),
  ]));

/** The focuses each side has done by a date, and the factories it got for them. */
function past(until: string, atWarSince: Readonly<Record<string, string>>, setup: WorldSetup): Pick<CampaignScenario, 'focuses' | 'regions' | 'provinces' | 'troops'> {
  const { regions, provinces, troops } = theWorld(setup);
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
  return { focuses: done, regions: grown, provinces, ...(troops && { troops }) };
}

/** Garrisons far from home that hardly change. */
const outposts = {
  gibraltar: 'i2', malta: 'i2', jerusalem: 'i2', baghdad: 'i2', nairobi: 'i2', khartoum: 'i2', delhi: 'i4', lahore: 'i2',
  bombay: 'i2', calcutta: 'i2', singapore: 'i4', toronto: 'i2', wellington: 'i2',
  damascus: 'i2', dakar: 'i2', batavia: 'i2', palembang: 'i2', leopoldville: 'i2',
  hawaii: 'i2', manila: 'i4', panama: 'i2', taihoku: 'i2', saipan: 'i2', truk: 'i2', palau: 'i2', kwajalein: 'i2', iwojima: 'i2',
  istanbul: 'i6', ankara: 'i4', erzurum: 'i2', stockholm: 'i4', malmo: 'i2', bern: 'i4', lisbon: 'i2', madrid: 'i4', barcelona: 'i2', seville: 'i2',
  tehran: 'i2', bangkok: 'i4', ulanbator: 'i4', rio: 'i2', portoalegre: 'i2', mexicocity: 'i2',
};

/** Armies of small countries in Europe before the war. */
const europeAtPeace = {
  bucharest: 'i6 a2', moldavia: 'i4', kishinev: 'i2', budapest: 'i6', sofia: 'i4', belgrade: 'i4', zagreb: 'i2', skopje: 'i2',
  salonika: 'i4', athens: 'i2', oslo: 'i2', viipuri: 'i4', helsinki: 'i2', denmark: 'i2', amsterdam: 'i4', brussels: 'i6', riga: 'i2', kaunas: 'i2',
};

const sovietEast = { chita: 'i4 t2', khabarovsk: 'i4', vladivostok: 'i6 a2', tbilisi: 'i2', tashkent: 'i2', baku: 'i2' };

/* ---------- 1936 ---------- */

export const world1936: CampaignScenario = {
  ...common,
  id: 'world1936',
  startDate: '1936-01-01',
  support: support1936,
  upheavals,
  // With five years to build, the Soviet Union gets a third more factories than when the game begins in 1939. The Red Army
  // learns to use them more slowly here, so that the war in the east stays open until 1943.
  skill: {
    ...common.skill,
    germany: [
      ['1936-01-01', 1.6], ['1939-10-25', 0.95], ['1940-04-09', 1.35], ['1941-05-01', 1.7], ['1943-07-01', 1.55], ['1944-06-01', 1.5], ['1945-01-01', 1.35],
    ],
    ussr: [['1936-01-01', 0.42], ['1941-12-01', 0.465], ['1943-07-01', 0.66], ['1944-01-01', 0.86]],
  },
  deadline: { date: '1948-01-01' },
  factions: { germany: 'axis', uk: 'allies', ussr: 'comintern' },
  wars: [['italy', 'ethiopia']],
  aid: chinaAid,
  ...past('1936-01-01', {}, {}),
  stock: { china: { guns: 250, artillery: 30 } },
  armies: stand({
    ...outposts, ...europeAtPeace, ...sovietEast,
    berlin: 'i4 a2 w2', breslau: 'i4', konigsberg: 'i4', hamburg: 'i2', hannover: 'i2', frankfurt: 'i2', stuttgart: 'i2', munich: 'i4', leipzig: 'i2 t2',
    vienna: 'i4', prague: 'i10 a4', tirana: 'i2',
    warsaw: 'i8 a2', posen: 'i4', cracow: 'i4', lvov: 'i2', bialystok: 'i2',
    moscow: 'i8 t4 a2 w2', leningrad: 'i6 a2', minsk: 'i8 t2 a2', kiev: 'i8 t2 a2 w2', vitebsk: 'i2', zhitomir: 'i4', odessa: 'i4',
    pskov: 'i4', smolensk: 'i4', kharkov: 'i4', rostov: 'i2', sverdlovsk: 'i2',
    metz: 'i10 a4', reims: 'i6 t2', paris: 'i6 t2 a2 w2', lyon: 'i4', marseille: 'i4', calais: 'i4', algiers: 'i4', casablanca: 'i2', tunis: 'i2', saigon: 'i2', hanoi: 'i2',
    london: 'i4 a2 w4 t2', birmingham: 'i2', southampton: 'i4', scotland: 'i2', alexandria: 'i2 t2', sydney: 'i2', capetown: 'i2',
    milan: 'i6 a2 t2', venice: 'i6', rome: 'i4 w2', naples: 'i2', tripoli: 'i4', benghazi: 'i2', asmara: 'i8 t2 a2 w2', mogadishu: 'i4',
    addisababa: 'i6', harar: 'i4',
    tokyo: 'i4 a2 w2', osaka: 'i4', fukuoka: 'i4', mukden: 'i8 t2 a2 w2', hsinking: 'i4', harbin: 'i4', hailar: 'i4', seoul: 'i4',
    peking: 'i8', taiyuan: 'i6', nanking: 'i12 a4', shanghai: 'i6', hankow: 'i8', chengchow: 'i6', canton: 'i6', chungking: 'i8', sian: 'i8', changsha: 'i6', kunming: 'i4',
    washington: 'i4 a2 w2', newyork: 'i2', atlanta: 'i2 t2', chicago: 'i2', dallas: 'i2', losangeles: 'i2 w2', sanfrancisco: 'i2',
  }),
};

/* ---------- 1939 ---------- */

const chinaOccupied = {
  'peking tsinan suchow nanking shanghai taiyuan suiyuan hankow canton': 'japan',
};
const axisInAsia = {
  peking: 'i4', taiyuan: 'i6 a2', suchow: 'i4', nanking: 'i4', shanghai: 'i2', hankow: 'i10 t2 a2 w2', canton: 'i6', suiyuan: 'i4',
  mukden: 'i2', hsinking: 'i4', harbin: 'i4 a2', hailar: 'i6 t2', seoul: 'i2', tokyo: 'i4 w2', osaka: 'i4', fukuoka: 'i4 t2',
};
const freeChina = {
  chengchow: 'i8', sian: 'i8', changsha: 'i12 a2', nanchang: 'i8', chungking: 'i10 a2', nanning: 'i4', kweiyang: 'i4', kunming: 'i4', foochow: 'i2', lanchow: 'i4',
};
const annexed = {
  'vienna innsbruck prague sudetenland': 'germany', bratislava: 'slovakia', kosice: 'hungary', tirana: 'italy', 'addisababa harar': 'italy',
};

export const world1939: CampaignScenario = {
  ...common,
  id: 'world1939',
  startDate: '1939-09-01',
  ideologies: { ...common.ideologies, ...changedBy1939 },
  support: support1939,
  roots: rootsLater(support1939),
  deadline: { date: '1948-01-01' },
  factions: { germany: 'axis', italy: 'axis', uk: 'allies', france: 'allies', poland: 'allies', ussr: 'comintern', mongolia: 'comintern' },
  wars: [['germany', 'poland'], ['germany', 'uk'], ['germany', 'france'], ['japan', 'china']],
  aid: chinaAid,
  guarantees: ['belgium', 'netherlands', 'norway', 'denmark', 'greece'].map((id) => ['uk', id] as const),
  ...past('1939-09-01', { japan: '1937-07-07', china: '1937-07-07' }, { given: annexed, heldBy: chinaOccupied }),
  stock: { germany: { guns: 60, artillery: 20, tanks: 25, planes: 20 } },
  armies: stand({
    ...outposts, ...europeAtPeace, ...sovietEast, ...axisInAsia, ...freeChina,
    breslau: 'i14 t6 a4 w4', stettin: 'i8 t2 a2', konigsberg: 'i8 t2', berlin: 'i8 t2 w2', prague: 'i8 t2', vienna: 'i6',
    cologne: 'i8', frankfurt: 'i8 a2', stuttgart: 'i6', hannover: 'i4', munich: 'i4', leipzig: 'i4',
    warsaw: 'i8 a2', posen: 'i8', cracow: 'i8 a2', lvov: 'i4', bialystok: 'i4',
    moscow: 'i8 t4 a4 w2', leningrad: 'i10 t2 a2 w2', minsk: 'i12 t4 a2', kiev: 'i10 t4 a4 w2', vitebsk: 'i4', zhitomir: 'i8 t2', odessa: 'i6',
    pskov: 'i6', smolensk: 'i6', kharkov: 'i6', rostov: 'i2', sverdlovsk: 'i4',
    metz: 'i16 a6 t2', reims: 'i12 t4 a2', paris: 'i8 t2 a2 w4', lyon: 'i6', marseille: 'i6', calais: 'i8', algiers: 'i4', casablanca: 'i2', tunis: 'i4', saigon: 'i2', hanoi: 'i2',
    london: 'i8 a2 w6 t2', birmingham: 'i4', southampton: 'i6 t2', scotland: 'i2', alexandria: 'i4 t2', sydney: 'i2', capetown: 'i2',
    milan: 'i8 a2 t2', venice: 'i8', rome: 'i6 w2', naples: 'i4', tripoli: 'i6', benghazi: 'i6 a2', tobruk: 'i4', asmara: 'i4', addisababa: 'i4', mogadishu: 'i2', tirana: 'i6',
    washington: 'i4 a2 w2', newyork: 'i4', atlanta: 'i4 t2', chicago: 'i4', dallas: 'i2', losangeles: 'i4 w2', sanfrancisco: 'i2',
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
  ideologies: { ...common.ideologies, ...changedBy1939 },
  support: support1941,
  roots: rootsLater(support1941),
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
  // The surprise is a rule of its own here, and the Red Army starts smaller than it gets in the longer campaigns.
  // Here Germany starts with all its armies at the border, not after two years of a war that went its own way.
  skill: {
    ...common.skill,
    germany: [['1936-01-01', 1.35], ['1941-12-01', 1.515], ['1942-10-01', 1.545], ['1944-06-01', 1.35], ['1945-01-01', 1.1]],
    ussr: [['1936-01-01', 0.6], ['1941-12-01', 0.65], ['1943-07-01', 0.77], ['1944-01-01', 0.95]],
  },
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
      oslo: 'i2', narvik: 'i2', oulu: 'i2', murmansk: 'i2', arkhangelsk: 'i2', sofia: 'i4', budapest: 'i4', tirana: 'i2',
      algiers: 'i2', brazzaville: 'i2', hanoi: 'i4', saigon: 'i10 t2 a2 w4', taihoku: 'i8 a2 w2', fukuoka: 'i8 t2 w2', palau: 'i4',
      sydney: 'i4', brisbane: 'i2', singapore: 'i6', rangoon: 'i2', suez: 'i2',
      washington: 'i6 a2 w2 t2', newyork: 'i6 t2', atlanta: 'i6 t2', chicago: 'i4', dallas: 'i4 t2', losangeles: 'i6 w2', sanfrancisco: 'i4', manila: 'i6', hawaii: 'i4',
    }),
    ...westAndSouth,
  },
};
