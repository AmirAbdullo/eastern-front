import type { Point } from '../core/hex';

export type LonLat = readonly [lon: number, lat: number];

export interface Edges {
  readonly west: number;
  readonly east: number;
  readonly south: number;
  readonly north: number;
}

export interface Geography {
  readonly mapEdges: Edges;
  readonly regionCenters: Readonly<Record<string, LonLat>>;
  readonly outsideCenters: readonly LonLat[];
  /** What is there before the first layer, and the layers from the bottom up. */
  readonly base: 'land' | 'water';
  readonly layers: readonly Layer[];
  /** From coordinates to the map, where it is not simply flat. */
  readonly project?: (at: LonLat) => readonly [x: number, y: number];
  /** Whether the left edge and the right edge are the same place. */
  readonly wraps?: boolean;
}

/** Shapes that cover what is below them. */
export interface Layer {
  readonly is: 'land' | 'water';
  readonly shapes: readonly (readonly LonLat[])[];
}

/** One stretch of border, from the point before to the point after a neighbor's side. */
export interface Border {
  /** The region on the other side, or null for the map's edge and land outside the war. */
  readonly to: string | null;
  readonly line: readonly Point[];
}

export interface RegionShape {
  readonly center: Point;
  readonly borders: readonly Border[];
  /** All borders in one closed line. */
  readonly outline: readonly Point[];
}

export interface WorldShapes {
  /** Size of the part that shows. Land outside it has coordinates below 0 or beyond this. */
  readonly width: number;
  readonly height: number;
  readonly regions: ReadonlyMap<string, RegionShape>;
  readonly outside: readonly (readonly Point[])[];
  readonly base: 'land' | 'water';
  readonly layers: readonly { readonly is: 'land' | 'water'; readonly shapes: readonly (readonly Point[])[] }[];
  /** How far it is once around the map, when lines may leave it on one side and come back on the other. */
  readonly around: number | null;
}

/** Map units per degree of latitude. */
const SCALE = 60;
/** How much narrower a degree of longitude is, for the middle of Europe. The same on every map. */
const SQUEEZE = Math.cos((50 * Math.PI) / 180);

interface Corner extends Point {
  /** Index of the center behind the side that starts here; -1 for the map's edge. */
  readonly side: number;
}

/**
 * Turns coordinates into region outlines: every spot belongs to the closest region center.
 * `view` is the part of the map that shows, and `played` says which regions take part. The rest
 * is land outside the war, so a region has the same borders in every campaign.
 */
export function buildShapes(
  geo: Geography,
  view: Edges = geo.mapEdges,
  played: (id: string) => boolean = () => true,
): WorldShapes {
  const flat = ([lon, lat]: LonLat): Point => ({ x: (lon - view.west) * SQUEEZE * SCALE, y: (view.north - lat) * SCALE });
  /** From the flat map, on which distances are compared, to the one that shows. */
  const bend = geo.project && ((at: Point): Point => {
    const [x, y] = geo.project!([at.x / SQUEEZE / SCALE + view.west, view.north - at.y / SCALE]);
    const [left, top] = geo.project!([view.west, view.north]);
    return { x: x - left, y: y - top };
  });
  const project = (at: LonLat): Point => (bend ? bend(flat(at)) : flat(at));
  const { x: width, y: height } = project([view.east, view.south]);

  const entries = Object.entries(geo.regionCenters);
  const ids = entries.map(([id]) => (played(id) ? id : null));
  const centers = [...entries.map(([, center]) => center), ...geo.outsideCenters].map(flat);
  const { west, east, south, north } = geo.mapEdges;
  const frame = ([[west, north], [east, north], [east, south], [west, south]] as const)
    .map((corner): Corner => ({ ...flat(corner), side: -1 }));
  const cells = centers.map((center, i) =>
    centers.reduce((cell, other, j) => (i === j ? cell : cutCloserTo(cell, center, other, j)), frame),
  );

  const regions = new Map<string, RegionShape>();
  const outside: Point[][] = [];
  cells.forEach((cell, i) => {
    if (bend) cell = cell.map((corner) => ({ ...bend(corner), side: corner.side }));
    const borders = cell.map((from, n): Border => {
      const to = cell[(n + 1) % cell.length]!;
      return { to: ids[from.side] ?? null, line: from.side < 0 ? [from, to] : roughen(from, to) };
    });
    const outline = borders.flatMap(({ line }) => line.slice(0, -1));
    const id = ids[i];
    if (id) regions.set(id, { center: bend ? bend(centers[i]!) : centers[i]!, borders, outline });
    else outside.push(outline);
  });
  return {
    width, height, regions, outside,
    base: geo.base,
    layers: geo.layers.map(({ is, shapes }) => ({ is, shapes: shapes.map((shape) => shape.map(project)) })),
    around: geo.wraps ? width : null,
  };
}

/** Cuts off the part of a cell that is closer to `other` than to its own center. */
function cutCloserTo(cell: readonly Corner[], own: Point, other: Point, side: number): Corner[] {
  const nx = other.x - own.x;
  const ny = other.y - own.y;
  const limit = (other.x ** 2 + other.y ** 2 - own.x ** 2 - own.y ** 2) / 2;
  const over = (p: Point) => p.x * nx + p.y * ny - limit;
  const result: Corner[] = [];
  cell.forEach((a, i) => {
    const b = cell[(i + 1) % cell.length]!;
    const da = over(a);
    const db = over(b);
    const crossing = () => {
      const t = da / (da - db);
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    };
    if (da <= 0) result.push(a);
    if (da <= 0 && db > 0) result.push({ ...crossing(), side });
    if (da > 0 && db <= 0) result.push({ ...crossing(), side: a.side });
  });
  return result;
}

/** Bends a straight border a little. Both regions get the same line, whichever end they start at. */
function roughen(from: Point, to: Point): Point[] {
  const flip = from.x > to.x || (from.x === to.x && from.y > to.y);
  const [a, b] = flip ? [to, from] : [from, to];
  const bend = (p: Point, q: Point, depth: number): Point[] => {
    const length = Math.hypot(q.x - p.x, q.y - p.y);
    if (depth === 0 || length < 12) return [p];
    const wave = Math.sin(Math.round(p.x + q.x) * 12.9898 + Math.round(p.y + q.y) * 78.233) * 43758.5453;
    const shift = (wave - Math.floor(wave) - 0.5) * 0.28;
    const middle = {
      x: (p.x + q.x) / 2 - (q.y - p.y) * shift,
      y: (p.y + q.y) / 2 + (q.x - p.x) * shift,
    };
    return [...bend(p, middle, depth - 1), ...bend(middle, q, depth - 1)];
  };
  const line = [...bend(a, b, 3), b];
  return flip ? line.reverse() : line;
}

export function isInside(shape: readonly Point[], { x, y }: Point): boolean {
  let inside = false;
  shape.forEach((a, i) => {
    const b = shape[(i + 1) % shape.length]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  });
  return inside;
}

export function isWater({ base, layers }: WorldShapes, point: Point): boolean {
  const top = layers.findLast(({ shapes }) => shapes.some((shape) => isInside(shape, point)));
  return (top?.is ?? base) === 'water';
}

/** Where a point is as seen from another one: on a map that goes around, that may be past its edge. */
export function seenFrom({ around }: WorldShapes, from: Point, to: Point): Point {
  if (around === null || Math.abs(to.x - from.x) <= around / 2) return to;
  return { x: to.x + (to.x < from.x ? around : -around), y: to.y };
}

/** The middles of some regions one after the other, each as seen from the one before. */
export function wayThrough(shapes: WorldShapes, ids: readonly string[], start?: Point): Point[] {
  const points = start ? [start] : [];
  for (const id of ids) {
    const { center } = shapes.regions.get(id)!;
    const before = points.at(-1);
    points.push(before ? seenFrom(shapes, before, center) : center);
  }
  return points;
}

const boxes = new WeakMap<RegionShape, { x: number; y: number; width: number; height: number }>();

/** The rectangle around a region. */
export function boxOf(shape: RegionShape): { x: number; y: number; width: number; height: number } {
  let box = boxes.get(shape);
  if (!box) {
    const xs = shape.outline.map(({ x }) => x);
    const ys = shape.outline.map(({ y }) => y);
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    boxes.set(shape, (box = { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }));
  }
  return box;
}

/** Pairs of regions that share enough dry border to march across. */
export function landNeighbors(shapes: WorldShapes): Map<string, string[]> {
  const SAMPLES = 40;
  /** Shorter crossings look like corners on the map, not like borders. */
  const MIN_LENGTH = 14;
  return new Map(
    [...shapes.regions].map(([id, { borders }]) => {
      const near = borders.filter(({ to, line }) => {
        if (to === null) return false;
        const a = line[0]!;
        const b = line.at(-1)!;
        let dry = 0;
        for (let i = 0; i < SAMPLES; i++) {
          const t = (i + 0.5) / SAMPLES;
          if (!isWater(shapes, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })) dry++;
        }
        return (dry / SAMPLES) * Math.hypot(b.x - a.x, b.y - a.y) >= MIN_LENGTH;
      });
      return [id, near.map(({ to }) => to!).sort()];
    }),
  );
}
