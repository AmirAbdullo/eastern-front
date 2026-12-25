import { describe, expect, it } from 'vitest';
import { placeName } from '../../src/render/placeNames';
import { campaignRules } from '../campaigns/campaignRules';
import { world1936, world1939 } from '../campaigns/worldWar';
import { loadMap, map } from './index';
import { decodeArcs, decodeSteps, ringsOf } from './lines';
import { mapEdges, project } from './projection';
import { provinceFacts, provinceWays, type Way } from './provinces';
import { regionFacts } from './regions';

await loadMap();
const borders = decodeArcs(map!.borders);
const rings = ringsOf(borders);
const ids = Object.keys(provinceFacts);
const inRegion = Map.groupBy(ids, (id) => provinceFacts[id]!.region);

/** Everywhere that can be reached from a province on ways that are good enough. */
function reachable(from: string, isGood: (way: Way) => boolean = () => true): ReadonlySet<string> {
  const found = new Set([from]);
  for (const id of found) for (const way of provinceWays[id]!) if (isGood(way)) found.add(way.to);
  return found;
}

/** The province with a town, by the name of the town or of its region. */
const named = (name: string): string => ids.find((id) => id === name || provinceFacts[id]!.name === name)!;
const wayBetween = (from: string, to: string): Way | undefined => provinceWays[named(from)]!.find((way) => way.to === named(to));

/** Regions in more than one part, with somebody else's land in between. */
const divided: Readonly<Record<string, string>> = {
  belgrade: 'The land around Bitola stayed with Yugoslavia on the map of 1941, when Bulgaria had taken Skopje.',
  halifax: 'A corner of Labrador is on the side of Canada.',
  kosice: 'What Hungary took from Czechoslovakia is a strip along the old border, with gaps in it.',
  sudetenland: 'Germany took the edges of Bohemia and of Moravia, which do not touch.',
  warsaw: 'Suwalki went to Germany in 1939 like the land around Warsaw, and the Soviet Union had Bialystok in between.',
};

/** Regions with a part that is only reached by ship from the rest: it has neighbors on land, or the way is too long for a strait. */
const overseas: Readonly<Record<string, string>> = {
  ambon: 'The Dutch part of Timor borders on the Portuguese one.',
  halifax: 'The land north of the Gulf of St. Lawrence borders on Quebec.',
  luanda: 'Cabinda is on the far side of the mouth of the Congo.',
  quebec: 'The south of Baffin Island borders on the part that Winnipeg has.',
  salonika: 'The land at the Evros borders on Turkey, with what Bulgaria took in between.',
  sapporo: 'The south of Sakhalin borders on the Soviet part.',
  seoul: 'Port Arthur borders on Manchuria.',
  stjohns: 'Labrador borders on Quebec.',
  timor: 'Oecusse has the Dutch part of the island around it.',
  wake: 'Guam is 2400 km away over the ocean.',
  winnipeg: 'The north of Baffin Island borders on the part that Quebec has.',
};

type Point = Readonly<{ x: number; y: number }>;
/** Twice the area inside a ring, below zero if it goes the other way around. */
const turn = (ring: readonly Point[]): number => ring.reduce((sum, { x, y }, i) => sum + x * ring[(i + 1) % ring.length]!.y - ring[(i + 1) % ring.length]!.x * y, 0);
const isInside = (ring: readonly Point[], { x, y }: Point): boolean => ring.reduce((odd, a, i) => {
  const b = ring[(i + 1) % ring.length]!;
  return a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x ? !odd : odd;
}, false);

describe('the provinces of the world', () => {
  it('are neither too few nor too many, with the city of every region in one of them', () => {
    expect(ids.length).toBeGreaterThan(1500);
    expect(ids.length).toBeLessThan(2600);
    expect([...inRegion.keys()].toSorted()).toEqual(Object.keys(regionFacts).toSorted());
    for (const [region, own] of inRegion) expect(own, region).toContain(region);
  });

  it('divide a major country like Germany finely enough to wage a war in', () => {
    const german = ({ regions, provinces }: typeof world1939) =>
      Object.values(provinces).filter(({ region }) => (regions[region]!.holder ?? regions[region]!.home) === 'germany').length;
    // Without Austria and the Czech lands, and with them
    for (const count of [german(world1936), german(world1939)]) {
      expect(count).toBeGreaterThanOrEqual(40);
      expect(count).toBeLessThanOrEqual(70);
    }
  });

  it('have ground that the rules know', () => {
    for (const id of ids) expect(campaignRules.ground, id).toHaveProperty(provinceFacts[id]!.terrain);
  });

  it('are linked both ways, once and with the same length', () => {
    for (const id of ids) {
      const ways = provinceWays[id]!;
      expect(new Set(ways.map(({ to }) => to)).size, id).toBe(ways.length);
      for (const { to, ...way } of ways) {
        expect(to).not.toBe(id);
        expect(way.km, `${id} to ${to}`).toBeGreaterThan(0);
        expect(provinceWays[to], `${to} to ${id}`).toContainEqual({ to: id, ...way });
      }
    }
  });

  it('leave nobody stranded: over land, straits and sea lanes one gets everywhere', () => {
    const reached = reachable(ids[0]!);
    expect(ids.filter((id) => !reached.has(id))).toEqual([]);
  });

  it('hang together in every region, over land or a strait, and otherwise by ship', () => {
    const tornWithout = (isGood: (way: Way) => boolean): string[] => [...inRegion].filter(([region, own]) => {
      const reached = reachable(region, (way) => provinceFacts[way.to]!.region === region && isGood(way));
      return own.some((id) => !reached.has(id));
    }).map(([region]) => region).toSorted();
    expect(tornWithout(({ sea, strait }) => !sea || strait)).toEqual([...new Set([...Object.keys(divided), ...Object.keys(overseas)])].toSorted());
    expect(tornWithout(() => true)).toEqual(Object.keys(divided));
  });

  it('have no long strait to a part of a region with ways of its own over land', () => {
    const isLong = (id: string, { to, km, strait }: Way): boolean => {
      const { region } = provinceFacts[id]!;
      if (!strait || km <= 200 || provinceFacts[to]!.region !== region) return false;
      const part = reachable(id, (way) => !way.sea && provinceFacts[way.to]!.region === region);
      const isOnLand = [...part].some((own) => provinceWays[own]!.some((way) => !way.sea && provinceFacts[way.to]!.region !== region));
      // An island farther out needs its strait to this part.
      return isOnLand && !part.has(region) && reachable(to, (way) => (!way.sea || way.strait) && provinceFacts[way.to]!.region === region && !part.has(way.to)).has(region);
    };
    const long = ids.flatMap((id) => provinceWays[id]!.filter((way) => isLong(id, way)).map(({ to }) => `${id} to ${to}`));
    expect(long).toEqual([]);
  });

  it('give islands that lie close together a province, if they are large enough', () => {
    const osel = inRegion.get('tallinn')!.filter((id) => provinceFacts[id]!.at[0] < 23.4);
    expect(osel).toHaveLength(1);
    for (const id of [...osel, named('Labasa')]) expect(provinceWays[id]!.every(({ sea }) => sea), id).toBe(true);
    expect(provinceFacts[named('Labasa')]!.region).toBe('fiji');
  });

  it('count for something where there are towns, and most of all with the city of the region', () => {
    for (const id of ids) {
      const { region, points, name } = provinceFacts[id]!;
      if (id === region) expect(points, id).toBeGreaterThan(0);
      else {
        expect(points, id).toBeLessThan(provinceFacts[region]!.points);
        if (points > 0) expect(name, id).not.toBeNull();
      }
    }
  });

  it('have ways over a river where armies stood at it, also at the ones that are small on a map of the world', () => {
    const banks = [['lublin', 'Brest-Litovsk'], ['Dubno', 'lublin-2'], ['moldavia', 'kishinev'], ['moldavia', 'Beltsy'], ['Focșani', 'kishinev'], ['stalingrad', 'stalingrad-1'],
      // Here the border was drawn beside the river and not on it.
      ['Pitești', 'Vratsa'], ['Mogilev', 'Roslavl'], ['bern', 'Geneva']] as const;
    for (const [from, to] of banks) expect(wayBetween(from, to)?.river, `${from} to ${to}`).toBe(true);
  });

  it('have no river between them where one only runs beside the border or cuts off a corner of it', () => {
    // Each of these has a river along more than 40 percent of the border, though the road from town to town stays on one bank.
    const dry = [['warsaw', 'Lodz'], ['cracow', 'Katowice'], ['breslau', 'Grünberg'], ['munich', 'Regensburg'], ['nantes', 'Angers'], ['riga', 'Dvinsk'],
      ['smolensk', 'Yelnya'], ['kharkov', 'Izyum']] as const;
    expect(dry.filter(([from, to]) => wayBetween(from, to)?.river !== false)).toEqual([]);
    // Every new kind of river way makes this grow, and most of the world is not at a river.
    const byLand = ids.flatMap((id) => provinceWays[id]!.filter(({ sea }) => !sea));
    expect(byLand.filter(({ river }) => river).length / byLand.length).toBeLessThan(0.13);
  });

  it('are there for the towns that people look for, next to those that were there before', () => {
    const own = [['Kalinin', 'rzhev'], ['Grozny', 'stavropol'], ['Dunkirk', 'calais'], ['Antwerp', 'brussels'], ['Monte Cassino', 'naples'],
      ['El Alamein', 'alexandria'], ['Bir Hakeim', 'tobruk'], ['Nagasaki', 'fukuoka'], ['Guam', 'wake']] as const;
    for (const [town, region] of own) expect(provinceFacts[named(town)]?.region, town).toBe(region);
    for (const town of ['Vyazma', 'Mozdok', 'Arras', 'Dieppe', 'Ghent', 'Salerno', 'Mersa Matruh', 'Sollum', 'Kumamoto']) expect(named(town), town).toBeDefined();
  });

  it('have Kalinin on the south bank of the Volga, on the way from Rzhev to Moscow', () => {
    for (const other of ['Vyazma', 'Klin']) expect(wayBetween('Kalinin', other)?.river, other).toBe(false);
    for (const other of ['Vyshny Volochyok', 'Kimry']) expect(wayBetween('Kalinin', other)?.river, other).toBe(true);
    const [lon, lat] = provinceFacts[named('Kalinin')]!.at;
    expect(Math.hypot(lon - 35.9, lat - 56.86)).toBeLessThan(0.05);
  });

  it('do not reach over the Volga at Stalingrad', () => {
    const across = provinceWays.stalingrad!.filter(({ to }) => provinceFacts[to]!.at[0] > 44.6 && Math.abs(provinceFacts[to]!.at[1] - 48.8) < 0.3);
    expect(across.length).toBeGreaterThan(0);
    for (const { to, river } of across) expect(river, to).toBe(true);
  });

  it('have the city of a region on its own bank of a wide river', () => {
    const cities = [
      { city: 'belgrade', beside: ['Kragujevac', 'Čačak'], across: ['Zrenjanin'] },
      { city: 'rzhev', beside: ['Vyazma'], across: ['rzhev-1'] },
      { city: 'yaroslavl', beside: ['Ivanovo', 'Rybinsk'], across: ['yaroslavl-1'] },
      { city: 'dnepropetrovsk', beside: ['Krivoi Rog'], across: ['Zaporozhye'] },
      { city: 'chungking', beside: ['Wanhsien'], across: ['chungking-1'] },
      { city: 'gorky', beside: ['Kineshma'], across: ['gorky-2'] },
    ];
    for (const { city, beside, across } of cities) {
      for (const other of beside) expect(wayBetween(city, other)?.river, `${city} to ${other}`).toBe(false);
      for (const other of across) expect(wayBetween(city, other)?.river, `${city} to ${other}`).toBe(true);
    }
  });

  it('do not reach over the Yellow River at Sian, nor over the Mekong at Vientiane', () => {
    for (const [city, regions] of [['sian', ['taiyuan', 'chengchow']], ['Vientiane', ['bangkok']]] as const) {
      const over = provinceWays[named(city)]!.filter(({ to }) => (regions as readonly string[]).includes(provinceFacts[to]!.region));
      expect(over.filter(({ river }) => !river), city).toEqual([]);
    }
    expect(provinceWays.sian!.some(({ to, river }) => river && provinceFacts[to]!.at[0] > 110.2 && provinceFacts[to]!.at[1] > 34.6)).toBe(true);
  });

  it('go by a town only on its own bank of a wide river', () => {
    expect(provinceFacts[named('Ruse')]!.region).toBe('sofia');
    expect(wayBetween('Engels', 'saratov')?.river).toBe(true);
    // Both are south of the Yangtze, and Anking is north of it.
    const north = provinceWays[named('Anking')]!.filter(({ river }) => !river).map(({ to }) => provinceFacts[to]!.name);
    for (const town of ['Kiukiang', 'Hwangshihkang']) expect(north).not.toContain(town);
  });

  it('go by the biggest town with a name, and count only those that were there', () => {
    expect(provinceFacts[named('Kirov')]).toMatchObject({ region: 'kazan', points: 1 });
    expect(provinceFacts[named('Albany')]).toMatchObject({ region: 'newyork', points: 2 });
    const names = new Set(ids.map((id) => provinceFacts[id]!.name));
    for (const later of ['Volzhskiy', 'Zhuhai', 'Macau', 'Abuja', 'Kununurra', 'Wabush', 'Schefferville', 'Yezhovo-Cherkessk', 'Alba Lulia', 'Giza']) expect(names).not.toContain(later);
    // The source has the people of a town near Moscow at a village in Siberia.
    expect(provinceFacts[named('Noginsk-on-Tunguska')]!.points).toBe(0);
  });

  it('have names of their own', () => {
    for (const id of ids) expect(placeName(id), id).toMatch(/^\p{L}[^{}]*[\p{L}\d]$/u);
    expect(new Set(ids.map(placeName)).size).toBe(ids.length);
  });
});

describe('the drawing of the provinces', () => {
  it('has the spot for the armies of every province', () => {
    expect(decodeSteps(map!.middles)).toHaveLength(ids.length);
  });

  it('has every border between two that are there: provinces, land outside the game, or the sea', () => {
    const outside = -Math.min(...borders.flatMap(({ left, right }) => [left, right]));
    for (const [i, { left, right }] of borders.entries()) {
      expect(left, `border ${i}`).not.toBe(right);
      for (const side of [left, right]) {
        expect(side).toBeGreaterThanOrEqual(-outside);
        expect(side).toBeLessThanOrEqual(ids.length);
      }
    }
    // None is missing in between.
    for (let number = -outside; number <= ids.length; number++) expect(rings.has(number), String(number)).toBe(true);
  });

  it('goes along every border once on each side, so that there are no gaps', () => {
    const seen = borders.map((): [left: number, right: number] => [0, 0]);
    for (const [number, own] of rings) {
      for (const arc of own.flat()) {
        const [border, side] = arc < 0 ? [-1 - arc, 'right'] as const : [arc, 'left'] as const;
        expect(borders[border]![side], `border ${border}`).toBe(number);
        seen[border]![side === 'left' ? 0 : 1]++;
      }
    }
    expect(seen.every(([left, right]) => left === 1 && right === 1)).toBe(true);
  });

  it('closes every outline: each border starts where the one before it ends', () => {
    for (const [number, own] of rings) {
      for (const ring of own) {
        const lines = ring.map((arc) => (arc < 0 ? borders[-1 - arc]!.line.toReversed() : borders[arc]!.line));
        lines.forEach((line, i) => expect(line[0], String(number)).toEqual(lines.at(i - 1)!.at(-1)));
      }
    }
  });

  it('has the border behind every way over land at the piece of land where the armies stand', () => {
    const steps = decodeSteps(map!.middles);
    /** The borders of the piece that the armies of a province stand on, and those around what lies inside of it. */
    const around = ids.map((id, i) => {
      const [lon, lat] = provinceFacts[id]!.at;
      const [x, y] = project([lon < mapEdges.west ? lon + 360 : lon, lat]);
      const spot = { x: x + steps[i]!.x, y: y + steps[i]!.y };
      const outlines = rings.get(i + 1)!.map((ring) => ({ ring, line: ring.flatMap((arc) => (arc < 0 ? borders[-1 - arc]!.line.toReversed() : borders[arc]!.line)) }));
      const isOuter = turn(outlines.toSorted((a, b) => Math.abs(turn(b.line)) - Math.abs(turn(a.line)))[0]!.line) > 0;
      return new Set(outlines.filter(({ line }) => turn(line) > 0 !== isOuter || isInside(line, spot)).flatMap(({ ring }) => ring.map((arc) => (arc < 0 ? -1 - arc : arc))));
    });
    const torn = ids.flatMap((id, i) => provinceWays[id]!.filter(({ to, sea }) => {
      const other = ids.indexOf(to);
      return !sea && i < other && ![...around[i]!].some((border) => borders[border]!.dry && around[other]!.has(border));
    }).map(({ to }) => `${id} to ${to}`));
    expect(torn).toEqual([]);
  });

  it('gives a city or town on a wide river the land around it, and not just a strip of its bank', () => {
    const areaOf = (id: string): number => Math.abs(rings.get(ids.indexOf(id) + 1)!
      .reduce((sum, ring) => sum + turn(ring.flatMap((arc) => (arc < 0 ? borders[-1 - arc]!.line.toReversed() : borders[arc]!.line))), 0) / 2);
    // About 2000 km² around Rzhev, in the units of the map
    for (const id of ['rzhev', 'yaroslavl', 'belgrade', 'dnepropetrovsk', 'gorky', 'chungking', named('Kalinin')]) expect(areaOf(id), id).toBeGreaterThan(1000);
  });

  it('lets armies cross most borders on land: the others are too short, waterless or too high', () => {
    const land = new Set(borders.filter(({ left, right, dry }) => left > 0 && right > 0 && dry)
      .map(({ left, right }) => `${Math.min(left, right)} ${Math.max(left, right)}`));
    const open = [...land].filter((pair) => {
      const [one, other] = pair.split(' ').map((number) => ids[Number(number) - 1]!) as [string, string];
      return provinceWays[one]!.some(({ to, sea }) => to === other && !sea);
    });
    expect(open.length / land.size).toBeGreaterThan(0.9);
  });
});
