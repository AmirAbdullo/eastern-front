/**
 * Hex math for a pointy-top grid in axial coordinates (q, r).
 * Maps are written as rows and columns ("odd-r" offset: odd rows sit half a hex to the right).
 */

export interface Hex {
  readonly q: number;
  readonly r: number;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface GridSize {
  readonly cols: number;
  readonly rows: number;
}

/** A hex as a string, for use in Maps and Sets. */
export type HexKey = string;

/** Clockwise from east. Direction i crosses the edge between corners i and i + 1 of hexCorners(). */
export const DIRECTIONS: readonly Hex[] = [
  { q: 1, r: 0 }, // E
  { q: 0, r: 1 }, // SE
  { q: -1, r: 1 }, // SW
  { q: -1, r: 0 }, // W
  { q: 0, r: -1 }, // NW
  { q: 1, r: -1 }, // NE
];

const SQRT3 = Math.sqrt(3);

export function hexKey(hex: Hex): HexKey {
  return `${hex.q},${hex.r}`;
}

export function sameHex(a: Hex, b: Hex): boolean {
  return a.q === b.q && a.r === b.r;
}

export function neighbors(hex: Hex): Hex[] {
  return DIRECTIONS.map((d) => ({ q: hex.q + d.q, r: hex.r + d.r }));
}

export function hexDistance(a: Hex, b: Hex): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
}

export function fromOffset(col: number, row: number): Hex {
  return { q: col - (row - (row & 1)) / 2, r: row };
}

export function toOffset(hex: Hex): { col: number; row: number } {
  return { col: hex.q + (hex.r - (hex.r & 1)) / 2, row: hex.r };
}

export function inGrid(grid: GridSize, hex: Hex): boolean {
  const { col, row } = toOffset(hex);
  return col >= 0 && col < grid.cols && row >= 0 && row < grid.rows;
}

/** Position of a hex in a row-by-row list of the grid. Only valid when inGrid() is true. */
export function gridIndex(grid: GridSize, hex: Hex): number {
  const { col, row } = toOffset(hex);
  return row * grid.cols + col;
}

export function allHexes(grid: GridSize): Hex[] {
  const hexes: Hex[] = [];
  for (let row = 0; row < grid.rows; row++) {
    for (let col = 0; col < grid.cols; col++) hexes.push(fromOffset(col, row));
  }
  return hexes;
}

/** Center of a hex. `size` is the distance from center to corner; hex (0, 0) is centered on (0, 0). */
export function hexToPoint(hex: Hex, size: number): Point {
  return { x: size * SQRT3 * (hex.q + hex.r / 2), y: size * 1.5 * hex.r };
}

export function pointToHex(point: Point, size: number): Hex {
  const r = point.y / (size * 1.5);
  const q = point.x / (size * SQRT3) - r / 2;
  return roundHex(q, r);
}

/** Rounds fractional axial coordinates to the hex that contains them. */
export function roundHex(q: number, r: number): Hex {
  const s = -q - r;
  let rq = Math.round(q);
  let rr = Math.round(r);
  const rs = Math.round(s);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs - s);
  // The coordinate that moved most is the least reliable, so rebuild it from the other two.
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  // "+ 0" turns -0 into 0, so equal hexes also compare equal.
  return { q: rq + 0, r: rr + 0 };
}

/** The six corners around `center`, clockwise on screen from the upper right. */
export function hexCorners(center: Point, size: number): Point[] {
  return DIRECTIONS.map((_, i) => {
    const angle = (Math.PI / 180) * (60 * i - 30);
    return { x: center.x + size * Math.cos(angle), y: center.y + size * Math.sin(angle) };
  });
}
