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
  readonly waters: readonly (readonly LonLat[])[];
  readonly islands: readonly (readonly LonLat[])[];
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
  readonly waters: readonly (readonly Point[])[];
  readonly islands: readonly (readonly Point[])[];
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
  const project = ([lon, lat]: LonLat): Point => ({
    x: (lon - view.west) * SQUEEZE * SCALE,
    y: (view.north - lat) * SCALE,
  });
  const { x: width, y: height } = project([view.east, view.south]);

  const entries = Object.entries(geo.regionCenters);
  const ids = entries.map(([id]) => (played(id) ? id : null));
  const centers = [...entries.map(([, center]) => center), ...geo.outsideCenters].map(project);
  const { west, east, south, north } = geo.mapEdges;
  const frame = ([[west, north], [east, north], [east, south], [west, south]] as const)
    .map((corner): Corner => ({ ...project(corner), side: -1 }));
  const cells = centers.map((center, i) =>
    centers.reduce((cell, other, j) => (i === j ? cell : cutCloserTo(cell, center, other, j)), frame),
  );

  const regions = new Map<string, RegionShape>();
  const outside: Point[][] = [];
  cells.forEach((cell, i) => {
    const borders = cell.map((from, n): Border => {
      const to = cell[(n + 1) % cell.length]!;
      return { to: ids[from.side] ?? null, line: from.side < 0 ? [from, to] : roughen(from, to) };
    });
    const outline = borders.flatMap(({ line }) => line.slice(0, -1));
    const id = ids[i];
    if (id) regions.set(id, { center: centers[i]!, borders, outline });
    else outside.push(outline);
  });
  const projectAll = (shapes: readonly (readonly LonLat[])[]) => shapes.map((s) => s.map(project));
  return {
    width, height, regions, outside,
    waters: projectAll(geo.waters),
    islands: projectAll(geo.islands),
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

export function isWater(shapes: WorldShapes, point: Point): boolean {
  return shapes.waters.some((w) => isInside(w, point)) && !shapes.islands.some((i) => isInside(i, point));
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
