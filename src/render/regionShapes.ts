import { provinceFacts } from '../../data/map/provinces';
import { regionFacts } from '../../data/map/regions';
import { GROUND_SIZE, grounds, map, type Ground } from '../../data/map';
import { flowOf } from '../../data/map/flows';
import { decodeArcs, decodeLine, decodeRuns, decodeSteps, ringsOf, type Arc } from '../../data/map/lines';
import { locate, mapEdges, project, type Edges } from '../../data/map/projection';
import { towns } from '../../data/map/towns';
import { t } from '../text';
import type { Point } from '../core/hex';

/** One stretch of border, from the point before to the point after a neighbor's side. */
export interface Border {
  /** The province on the other side, or null for the open sea and land outside the war. */
  readonly to: string | null;
  readonly line: readonly Point[];
  /** Whether any of it is on land. */
  readonly dry: boolean;
}

export interface ProvinceShape {
  /** The region it is a part of. */
  readonly region: string;
  /** Where its armies stand. */
  readonly center: Point;
  /** Where its town is. */
  readonly town: Point;
  readonly borders: readonly Border[];
  /** All borders in closed lines: one for each part of the province. They go some way out to sea, and the water covers that. */
  readonly outline: readonly (readonly Point[])[];
}

export interface RegionShape {
  /** The middle of the province with its city. */
  readonly center: Point;
  readonly city: Point;
  /** Closed lines around all of its provinces together. */
  readonly outline: readonly (readonly Point[])[];
}

/** Shapes that cover what is below them. */
export interface Layer {
  readonly is: 'land' | 'water';
  readonly shapes: readonly (readonly Point[])[];
}

export interface River {
  /** Smaller numbers are bigger rivers. */
  readonly rank: number;
  /** The way the water flows. */
  readonly line: readonly Point[];
  /** Whether it begins at its source, and not where another line ends. */
  readonly source: boolean;
}

export interface Town {
  readonly name: string;
  readonly at: Point;
  /** Whether it counts for something in the war, or for people who look for it on the map. */
  readonly important: boolean;
}

export interface WorldShapes {
  /** Where its top left corner is on the map of the whole world. */
  readonly origin: Point;
  /** Size of the part that shows. Land outside it has coordinates below 0 or beyond this. */
  readonly width: number;
  readonly height: number;
  readonly provinces: ReadonlyMap<string, ProvinceShape>;
  readonly regions: ReadonlyMap<string, RegionShape>;
  /** Lands that are not in the war, and the borders of their countries. */
  readonly outside: readonly (readonly (readonly Point[])[])[];
  readonly outsideBorders: readonly (readonly Point[])[];
  /** Where to write the names of these countries, and of places without a region. */
  readonly abroad: readonly { readonly country: string; readonly at: Point }[];
  /** Everything smaller than the cities of the regions: the towns that provinces are called after, and others that are known. The important ones first. */
  readonly towns: readonly Town[];
  /** From the bottom up. Below them all is water. */
  readonly layers: readonly Layer[];
  readonly rivers: readonly River[];
  /** What the land is like at a spot, whoever has it. */
  readonly groundAt: (spot: Point) => Ground;
  /** From coordinates to this map. */
  readonly place: (lon: number, lat: number) => Point;
  /** How far it is once around the map, when lines may leave it on one side and come back on the other. */
  readonly around: number | null;
}

/** Cuts the corners off a line twice, which makes it a curve. Its ends stay where they are. */
function round(line: readonly Point[], times = 2): readonly Point[] {
  if (times === 0 || line.length < 3) return line;
  const curve = [line[0]!];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    if (i > 1) curve.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
    if (i < line.length - 1) curve.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
  }
  return round([...curve, line.at(-1)!], times - 1);
}

/** All provinces in the order of their numbers, which count from 1, and all regions the same way. */
const ids = Object.keys(provinceFacts);
const regionIds = Object.keys(regionFacts);
const regionNumbers = new Map(regionIds.map((id, i) => [id, i + 1]));
const regionNumberOf = (number: number): number => (number > 0 ? regionNumbers.get(provinceFacts[ids[number - 1]!]!.region)! : number);

interface Whole {
  readonly borders: readonly Arc<Point>[];
  /** The borders around each province, and around each region or land outside the game. */
  readonly provinceRings: ReadonlyMap<number, readonly (readonly number[])[]>;
  readonly regionRings: ReadonlyMap<number, readonly (readonly number[])[]>;
  /** Where the armies of each province stand, seen from its town. */
  readonly middles: readonly Point[];
  readonly land: readonly (readonly Point[])[];
  readonly lakes: readonly (readonly Point[])[];
  readonly rivers: readonly River[];
  readonly ground: Uint8Array;
}

const GROUND_COLS = (mapEdges.east - mapEdges.west) / GROUND_SIZE;
const GROUND_ROWS = (mapEdges.north - mapEdges.south) / GROUND_SIZE;

const inProvinces = Object.values(provinceFacts).flatMap(({ name, at, points }) => (name === null ? [] : [{ name, at, important: points > 0 }]));
const townsOfTheWorld = [
  ...inProvinces,
  ...Object.entries(towns).map(([id, at]) => ({ name: t(`town.${id}`), at, important: true })).filter(({ name }) => inProvinces.every((town) => town.name !== name)),
].toSorted((a, b) => Number(b.important) - Number(a.important));

let whole: Whole | null = null;
/** Reads the world as points, once. That takes a moment, so there is room for others in between. */
export function* readWorld(): Generator<void, Whole> {
  if (!map) throw new Error('The map is not loaded');
  if (whole) return whole;
  const arcs = decodeArcs(map.borders);
  yield;
  const borders = arcs.map((arc) => (arc.dry ? { ...arc, line: round(arc.line) } : arc));
  const provinceRings = ringsOf(borders);
  yield;
  const regionRings = ringsOf(borders, regionNumberOf);
  yield;
  return (whole = {
    borders,
    provinceRings,
    regionRings,
    middles: decodeSteps(map.middles),
    land: map.land.map(decodeLine),
    lakes: map.lakes.map(decodeLine),
    rivers: map.rivers.map(([rank, text], i) => {
      const [line, { source, backward }] = [round(decodeLine(text)), flowOf(i)];
      return { rank, line: backward ? line.toReversed() : line, source };
    }),
    ground: decodeRuns(map.ground, GROUND_COLS * GROUND_ROWS),
  });
}

/** One spot for each country: the middle of a region of it, the closest to the middle of them all. */
function namesAbroad(places: readonly { readonly country: string; readonly at: Point }[]): { country: string; at: Point }[] {
  return [...new Set(places.map(({ country }) => country))].map((country) => {
    const spots = places.filter((place) => place.country === country).map(({ at }) => at);
    const mean = { x: spots.reduce((sum, { x }) => sum + x, 0) / spots.length, y: spots.reduce((sum, { y }) => sum + y, 0) / spots.length };
    const far = (at: Point) => Math.hypot(at.x - mean.x, at.y - mean.y);
    return { country, at: spots.reduce((best, at) => (far(at) < far(best) ? at : best)) };
  });
}

/**
 * The map of a campaign: the part of the world in `view`, with the provinces that take part. The rest is land outside the
 * war, so a province has the same borders in every campaign.
 */
export function buildShapes(view: Edges = mapEdges, played: (id: string) => boolean = () => true): WorldShapes {
  const reading = readWorld();
  let step = reading.next();
  while (!step.done) step = reading.next();
  const world = step.value;
  const [left, top] = project([view.west, view.north]);
  const [right, bottom] = project([view.east, view.south]);
  const [width, height] = [right - left, bottom - top];
  const isWhole = left === 0 && view.east === mapEdges.east;
  const move = ({ x, y }: Point): Point => ({ x: x - left, y: y - top });
  const isNear = (line: readonly Point[]): boolean => {
    const { x, y, width: wide, height: high } = boundsOf(line);
    return x < width + 60 && x + wide > -60 && y < height + 60 && y + high > -60;
  };
  /** Only what is near the part that shows, and in its place. */
  const near = (lines: readonly (readonly Point[])[]) => lines.map((line) => line.map(move)).filter(isNear);

  const townOf = (id: string): Point => {
    const [lon, lat] = provinceFacts[id]!.at;
    const [x, y] = project([lon < mapEdges.west ? lon + 360 : lon, lat]);
    return { x, y };
  };
  const middleOf = (i: number): Point => {
    const [town, step] = [townOf(ids[i]!), world.middles[i]!];
    return { x: town.x + step.x, y: town.y + step.y };
  };
  const ringsAround = (region: string) => world.regionRings.get(regionNumbers.get(region)!) ?? [];
  const idOf = (number: number) => (number > 0 && played(ids[number - 1]!) ? ids[number - 1]! : null);
  const borders = world.borders.map(({ line }) => line.map(move));
  const ringOf = (ring: readonly number[]) => ring.flatMap((arc) => {
    const line = borders[arc < 0 ? -1 - arc : arc]!;
    return (arc < 0 ? line.toReversed() : line).slice(0, -1);
  });
  const countryOf = (number: number) => (number > 0 ? regionFacts[provinceFacts[ids[number - 1]!]!.region]!.owners.split(' ')[0] : number);
  const provinces = new Map(ids.flatMap((id, i): [string, ProvinceShape][] => {
    if (!played(id)) return [];
    const own = (world.provinceRings.get(i + 1) ?? []).map((ring) => ring.map((arc): Border => {
      const { left: a, right: b, dry } = world.borders[arc < 0 ? -1 - arc : arc]!;
      const line = borders[arc < 0 ? -1 - arc : arc]!;
      return arc < 0 ? { to: idOf(a), line: line.toReversed(), dry } : { to: idOf(b), line, dry };
    }));
    return [[id, {
      region: provinceFacts[id]!.region,
      center: move(middleOf(i)),
      town: move(townOf(id)),
      borders: own.flat(),
      outline: own.map((ring) => ring.flatMap(({ line }) => line.slice(0, -1))),
    }]];
  }));
  const regions = new Map(regionIds.filter(played).map((id): [string, RegionShape] => {
    const { center, town } = provinces.get(id)!;
    return [id, { center, city: town, outline: ringsAround(id).map(ringOf) }];
  }));
  const place = (lon: number, lat: number): Point => {
    const [x, y] = project([lon < view.west && isWhole ? lon + 360 : lon, lat]);
    return move({ x, y });
  };
  const shows = ({ x, y }: Point): boolean => x > 0 && x < width && y > 0 && y < height;
  return {
    origin: { x: left, y: top }, width, height, provinces, regions,
    abroad: namesAbroad(regionIds.filter((id) => !played(id)).map((id) => (
      { country: regionFacts[id]!.owners.split(' ').at(-1)!, at: move(middleOf(ids.indexOf(id))) }
    )).filter(({ at }) => shows(at))),
    towns: townsOfTheWorld.map(({ at: [lon, lat], ...town }) => ({ ...town, at: place(lon, lat) })).filter(({ at }) => shows(at)),
    // Whole regions, and provinces that are left out of one that takes part
    outside: [
      ...[...world.regionRings].filter(([number]) => number < 0).map(([, rings]) => rings),
      ...regionIds.filter((id) => !played(id)).map(ringsAround),
      ...ids.flatMap((id, i) => (!played(id) && played(provinceFacts[id]!.region) ? [world.provinceRings.get(i + 1) ?? []] : [])),
    ]
      .map((rings) => rings.map(ringOf)).filter((rings) => rings.some(isNear)),
    outsideBorders: borders.filter((line, i) => {
      const { left: a, right: b, dry } = world.borders[i]!;
      return dry && idOf(a) === null && idOf(b) === null && countryOf(a) !== countryOf(b) && isNear(line);
    }),
    layers: [{ is: 'land', shapes: near(world.land) }, { is: 'water', shapes: near(world.lakes) }],
    rivers: world.rivers.flatMap(({ rank, line, source }) => near([line]).map((seen) => ({ rank, line: seen, source }))),
    groundAt: ({ x, y }) => {
      const [lon, lat] = locate(x + left, y + top);
      const [col, row] = [Math.floor((lon - mapEdges.west) / GROUND_SIZE), Math.floor((mapEdges.north - lat) / GROUND_SIZE)];
      return grounds[(col >= 0 && col < GROUND_COLS ? world.ground[row * GROUND_COLS + col] : 0) ?? 0]!;
    },
    place,
    around: isWhole ? width : null,
  };
}

/** Whether a point is inside of closed lines. Inside of two of them is outside again. */
export function isInside(rings: readonly (readonly Point[])[], { x, y }: Point): boolean {
  let inside = false;
  for (const ring of rings) {
    const box = boundsOf(ring);
    if (y < box.y || y > box.y + box.height || x > box.x + box.width) continue;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[i + 1] ?? ring[0]!;
      if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
  }
  return inside;
}

export function isWater({ layers }: WorldShapes, point: Point): boolean {
  return layers.findLast(({ shapes }) => shapes.some((shape) => isInside([shape], point)))?.is !== 'land';
}

/** Where a point is as seen from another one: on a map that goes around, that may be past its edge. */
export function seenFrom({ around }: WorldShapes, from: Point, to: Point): Point {
  if (around === null || Math.abs(to.x - from.x) <= around / 2) return to;
  return { x: to.x + (to.x < from.x ? around : -around), y: to.y };
}

/** The middles of some provinces one after the other, each as seen from the one before. */
export function wayThrough(shapes: WorldShapes, ids: readonly string[], start?: Point): Point[] {
  const points = start ? [start] : [];
  for (const id of ids) {
    const { center } = shapes.provinces.get(id)!;
    const before = points.at(-1);
    points.push(before ? seenFrom(shapes, before, center) : center);
  }
  return points;
}

interface Box extends Point {
  readonly width: number;
  readonly height: number;
}

const boxes = new WeakMap<object, Box>();

/** The rectangle around some points. */
export function boundsOf(points: readonly Point[]): Box {
  let box = boxes.get(points);
  if (!box) {
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const { x, y } of points) {
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
    boxes.set(points, (box = { x: left, y: top, width: right - left, height: bottom - top }));
  }
  return box;
}

/** The rectangle around a province or a region. */
export function boxOf(shape: ProvinceShape | RegionShape): Box {
  let box = boxes.get(shape);
  if (!box) boxes.set(shape, (box = boundsOf(shape.outline.flat())));
  return box;
}
