import type { CampaignScenario, RegionDef } from '../../src/core/campaign/types';

/** [terrain, output, neighbors]. The neighbors have to match the map in geography.ts; a test checks. */
type Row = readonly [terrain: string, output: number, neighbors: string];

/** Germany and its allies. */
const germany: Readonly<Record<string, Row>> = {
  berlin: ['city', 4, 'breslau danzig posen prague'],
  posen: ['plains', 0, 'berlin breslau danzig warsaw'],
  breslau: ['plains', 3, 'berlin cracow posen prague vienna warsaw'],
  danzig: ['plains', 1, 'berlin konigsberg posen warsaw'],
  konigsberg: ['forest', 1, 'bialystok danzig kaunas warsaw'],
  warsaw: ['plains', 1, 'bialystok breslau cracow danzig konigsberg lvov posen'],
  cracow: ['hills', 0, 'breslau budapest lvov warsaw'],
  prague: ['hills', 2, 'berlin breslau vienna'],
  vienna: ['hills', 2, 'breslau budapest prague'],
  budapest: ['plains', 1, 'belgrade cracow transylvania vienna'],
  belgrade: ['hills', 0, 'bucharest budapest transylvania'],
  transylvania: ['hills', 0, 'belgrade bucharest budapest lvov moldavia'],
  bucharest: ['plains', 2, 'belgrade kishinev moldavia transylvania'],
  moldavia: ['hills', 0, 'bucharest kishinev lvov transylvania vinnitsa'],
};

const ussr: Readonly<Record<string, Row>> = {
  kaunas: ['plains', 0, 'bialystok konigsberg minsk riga'],
  riga: ['forest', 1, 'kaunas minsk pskov tallinn vitebsk'],
  tallinn: ['forest', 0, 'leningrad pskov riga'],
  pskov: ['forest', 0, 'leningrad novgorod riga tallinn vitebsk'],
  leningrad: ['city', 4, 'novgorod pskov tallinn vologda'],
  novgorod: ['forest', 0, 'leningrad pskov rzhev vitebsk vologda'],
  bialystok: ['forest', 0, 'kaunas konigsberg minsk pinsk warsaw'],
  pinsk: ['forest', 0, 'bialystok gomel lvov minsk zhitomir'],
  minsk: ['forest', 1, 'bialystok gomel kaunas pinsk riga vitebsk'],
  vitebsk: ['plains', 0, 'minsk novgorod pskov riga rzhev smolensk'],
  lvov: ['plains', 1, 'cracow moldavia pinsk transylvania vinnitsa warsaw zhitomir'],
  zhitomir: ['plains', 0, 'gomel kiev lvov pinsk vinnitsa'],
  vinnitsa: ['plains', 0, 'kiev kishinev lvov moldavia odessa zhitomir'],
  kishinev: ['plains', 0, 'bucharest moldavia odessa vinnitsa'],
  odessa: ['plains', 1, 'dnepropetrovsk kiev kishinev melitopol sevastopol vinnitsa'],
  kiev: ['city', 2, 'gomel odessa poltava vinnitsa zhitomir'],
  gomel: ['forest', 0, 'bryansk kiev minsk pinsk poltava smolensk zhitomir'],
  smolensk: ['forest', 1, 'bryansk gomel rzhev vitebsk'],
  rzhev: ['forest', 0, 'moscow novgorod smolensk vitebsk vologda'],
  bryansk: ['forest', 0, 'gomel kursk poltava smolensk tula'],
  poltava: ['plains', 0, 'bryansk dnepropetrovsk gomel kharkov kiev kursk'],
  dnepropetrovsk: ['plains', 1, 'kharkov melitopol odessa poltava stalino'],
  melitopol: ['plains', 0, 'dnepropetrovsk odessa sevastopol stalino'],
  sevastopol: ['city', 0, 'melitopol odessa'],
  kharkov: ['plains', 3, 'dnepropetrovsk kursk poltava stalino voronezh'],
  kursk: ['plains', 0, 'bryansk kharkov poltava tula voronezh'],
  tula: ['plains', 2, 'bryansk kursk moscow ryazan voronezh'],
  moscow: ['city', 6, 'ryazan rzhev tula vologda yaroslavl'],
  vologda: ['forest', 0, 'leningrad moscow novgorod rzhev yaroslavl'],
  yaroslavl: ['forest', 3, 'gorky moscow ryazan vologda'],
  gorky: ['forest', 5, 'ryazan saratov tambov yaroslavl'],
  ryazan: ['forest', 0, 'gorky moscow tambov tula yaroslavl'],
  voronezh: ['plains', 2, 'kharkov kursk stalingrad stalino tambov tula'],
  tambov: ['plains', 0, 'gorky ryazan saratov voronezh'],
  stalino: ['plains', 1, 'dnepropetrovsk kharkov melitopol rostov stalingrad voronezh'],
  rostov: ['plains', 1, 'krasnodar stalingrad stalino stavropol'],
  krasnodar: ['plains', 0, 'rostov stavropol'],
  stavropol: ['hills', 0, 'krasnodar rostov stalingrad'],
  stalingrad: ['city', 4, 'rostov saratov stalino stavropol voronezh'],
  saratov: ['plains', 3, 'gorky stalingrad tambov'],
};

function regionsOf(home: string, rows: Readonly<Record<string, Row>>): Record<string, RegionDef> {
  return Object.fromEntries(
    Object.entries(rows).map(([id, [terrain, output, neighbors]]) => [
      id,
      { home, terrain, ...(output > 0 && { output }), neighbors: neighbors.split(' ') },
    ]),
  );
}

/** The German attack on the Soviet Union, 22 June 1941. Unit numbers are for play, not a record. */
export const barbarossa: CampaignScenario = {
  id: 'barbarossa',
  sides: ['germany', 'ussr'],
  startDate: '1941-06-22',
  daysPerTurn: 7,
  goals: { germany: 'moscow', ussr: 'berlin' },
  // Germany surges first, and the Soviet cities, which make more, turn the tide if they hold.
  surprised: { side: 'ussr', hp: 9, movement: 1, turns: 1 },
  regions: { ...regionsOf('germany', germany), ...regionsOf('ussr', ussr) },
  armies: {
    // Army Groups North, Center and South, then the allies in the south, then the reserves
    konigsberg: { infantry: 5, tank: 2, artillery: 1 },
    warsaw: { infantry: 4, tank: 3, artillery: 1 },
    cracow: { infantry: 5, tank: 2, artillery: 1 },
    transylvania: { infantry: 3 },
    moldavia: { infantry: 4, tank: 1, artillery: 1 },
    bucharest: { infantry: 3 },
    danzig: { infantry: 3, tank: 1 },
    posen: { infantry: 2, tank: 1 },
    breslau: { infantry: 3, tank: 1, artillery: 1 },
    berlin: { infantry: 4, artillery: 2 },
    // The Soviet border armies, then what stands behind them
    kaunas: { infantry: 3, tank: 1 },
    bialystok: { infantry: 4, tank: 1, artillery: 1 },
    pinsk: { infantry: 1 },
    lvov: { infantry: 4, tank: 2, artillery: 1 },
    kishinev: { infantry: 2, artillery: 1 },
    riga: { infantry: 1 },
    minsk: { infantry: 2, tank: 1 },
    vinnitsa: { infantry: 1 },
    odessa: { infantry: 1 },
    kiev: { infantry: 2, artillery: 1 },
    smolensk: { infantry: 3, artillery: 1 },
    vitebsk: { infantry: 2 },
    gomel: { infantry: 1 },
    leningrad: { infantry: 2, artillery: 1 },
    kharkov: { infantry: 1 },
    moscow: { infantry: 4, artillery: 2 },
  },
};
