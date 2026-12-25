import { describe, expect, it } from 'vitest';
import { placeName } from '../../src/render/placeNames';
import { campaignRules } from '../campaigns/campaignRules';
import { world1936, world1939 } from '../campaigns/worldWar';
import { loadMap, map } from './index';
import { decodeArcs, decodeSteps, ringsOf } from './lines';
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

/** Regions in two parts, with somebody else's land in between. */
const divided: Readonly<Record<string, string>> = {
  belgrade: 'The land around Bitola stayed with Yugoslavia on the map of 1941, when Bulgaria had taken Skopje.',
  sudetenland: 'Germany took the edges of Bohemia and of Moravia, which do not touch.',
};

/** Towns that share their name with a more famous one. */
const namesakes: Readonly<Record<string, string>> = {
  Odessa: 'In Texas', Rostov: 'The old town near Yaroslavl', Birmingham: 'In Alabama', Tripoli: 'In Greece', Hyderabad: 'On the Indus',
};

describe('the provinces of the world', () => {
  it('are neither too few nor too many, with the city of every region in one of them', () => {
    expect(ids.length).toBeGreaterThan(1500);
    expect(ids.length).toBeLessThan(4000);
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

  it('hang together in every region, over land or a strait', () => {
    const torn = [...inRegion].filter(([region, own]) => {
      const reached = reachable(region, ({ to, sea, strait }) => provinceFacts[to]!.region === region && (!sea || strait));
      return own.some((id) => !reached.has(id));
    }).map(([region]) => region);
    expect(torn.toSorted()).toEqual(Object.keys(divided));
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

  it('have names, and only share them for a reason', () => {
    for (const id of ids) expect(placeName(id), id).toMatch(/^\p{L}[^{}]*\p{L}$/u);
    const shared = [...Map.groupBy(ids, placeName)].filter(([, own]) => own.length > 1);
    // Empty land in the same direction from the same city goes by one name.
    const isEmptyLand = (own: readonly string[]) =>
      own.every((id) => id !== provinceFacts[id]!.region && provinceFacts[id]!.name === null && provinceFacts[id]!.region === provinceFacts[own[0]!]!.region);
    expect(shared.filter(([, own]) => !isEmptyLand(own)).map(([name]) => name).toSorted()).toEqual(Object.keys(namesakes).toSorted());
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
