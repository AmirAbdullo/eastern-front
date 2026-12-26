import type { Graphics, GraphicsContext } from 'pixi.js';
import type { Point } from '../../core/hex';

/* Arrows and lines of orders, as polygons that look inked onto the map: they swell from the tail to the head. */

/** A smooth line through all points, as many short ones. */
export function smoothLine(points: readonly Point[], steps = 12): Point[] {
  if (points.length < 3) return [...points];
  const line: Point[] = [points[0]!];
  for (let i = 1; i < points.length; i++) {
    const [a, b, c, d] = [points[Math.max(i - 2, 0)]!, points[i - 1]!, points[i]!, points[Math.min(i + 1, points.length - 1)]!];
    for (let k = 1; k <= steps; k++) {
      const s = k / steps;
      const curve = (p: number, q: number, r: number, o: number) =>
        0.5 * (2 * q + (r - p) * s + (2 * p - 5 * q + 4 * r - o) * s * s + (3 * q - p - 3 * r + o) * s ** 3);
      line.push({ x: curve(a.x, b.x, c.x, d.x), y: curve(a.y, b.y, c.y, d.y) });
    }
  }
  return line;
}

/** A light bend for a straight way, so that arrows look drawn by hand. */
export function bow(from: Point, to: Point, share = 0.09): Point[] {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const middle = { x: from.x + dx / 2 - dy * share, y: from.y + dy / 2 + dx * share };
  return smoothLine([from, middle, to], 8);
}

const lengthOf = (line: readonly Point[]): number => line.reduce((sum, { x, y }, i) => (i === 0 ? 0 : sum + Math.hypot(x - line[i - 1]!.x, y - line[i - 1]!.y)), 0);

/** How long each stretch of a line is. Whoever asks for many points along it would add them up again for each. */
const stretches = new WeakMap<readonly Point[], Float64Array>();
function stretchesOf(line: readonly Point[]): Float64Array {
  let longs = stretches.get(line);
  if (!longs) stretches.set(line, (longs = Float64Array.from(line, ({ x, y }, i) => (i === 0 ? 0 : Math.hypot(x - line[i - 1]!.x, y - line[i - 1]!.y)))));
  return longs;
}

/** The point at a distance along a line, and the way it goes there. */
function along(line: readonly Point[], far: number): { at: Point; dx: number; dy: number } {
  const longs = stretchesOf(line);
  let left = far;
  for (let i = 1; i < line.length; i++) {
    const long = longs[i]!;
    if (left <= long || i === line.length - 1) {
      const [a, b] = [line[i - 1]!, line[i]!];
      const [dx, dy] = long === 0 ? [1, 0] : [(b.x - a.x) / long, (b.y - a.y) / long];
      const go = Math.min(left, long);
      return { at: { x: a.x + dx * go, y: a.y + dy * go }, dx, dy };
    }
    left -= long;
  }
  return { at: line[0]!, dx: 1, dy: 0 };
}

export interface ArrowLook {
  /** Width at the neck, in map units. */
  readonly width: number;
  readonly color: string;
  readonly alpha?: number;
  readonly rim?: string;
  readonly rimWidth?: number;
  /** How much of the head end stays free, for the piece that stands there. */
  readonly gap?: number;
  /** Whether it is only a plan: hollow inside. */
  readonly hollow?: boolean;
}

export function drawInkArrow(ink: Graphics, line: readonly Point[], { width, color, alpha = 1, rim = '#f6ecd2', rimWidth = width * 0.16, gap = 0, hollow = false }: ArrowLook): void {
  const total = lengthOf(line) - gap;
  if (total < width) return;
  const head = Math.min(width * 1.9, total * 0.55);
  const neck = total - head;
  const steps = Math.max(Math.ceil(neck / Math.max(width * 0.7, 6)), 3);
  const [left, right]: [Point[], Point[]] = [[], []];
  for (let i = 0; i <= steps; i++) {
    const part = i / steps;
    const { at, dx, dy } = along(line, neck * part);
    const half = (width / 2) * (0.38 + 0.62 * part ** 0.8);
    left.push({ x: at.x - dy * half, y: at.y + dx * half });
    right.push({ x: at.x + dy * half, y: at.y - dx * half });
  }
  const base = along(line, neck);
  const tip = along(line, total).at;
  const wing = width * 1.12;
  const shape = [
    ...left, { x: base.at.x - base.dy * wing - base.dx * head * 0.12, y: base.at.y + base.dx * wing - base.dy * head * 0.12 }, tip,
    { x: base.at.x + base.dy * wing - base.dx * head * 0.12, y: base.at.y - base.dx * wing - base.dy * head * 0.12 }, ...right.toReversed(),
  ];
  const drop = width * 0.22;
  ink.poly(shape.map(({ x, y }) => ({ x: x + drop, y: y + drop * 1.3 }))).fill({ color: '#0c0d08', alpha: 0.32 * alpha });
  ink.poly(shape).fill({ color, alpha: alpha * (hollow ? 0.34 : 0.94) });
  if (!hollow) {
    // The side toward the lamp is lighter.
    const inner = (points: readonly Point[], share: number) => points.map((point, i) => {
      const other = right[i]!;
      return { x: point.x + (other.x - point.x) * share, y: point.y + (other.y - point.y) * share };
    });
    ink.poly([...right, ...inner(left, 0.55).toReversed()]).fill({ color: '#ffffff', alpha: 0.16 * alpha });
  }
  ink.poly(shape).stroke({ color: rim, width: rimWidth, alpha: alpha * 0.95, join: 'round' });
}

/** A small wedge that points to the right, as large as a march of size 1 has them. It is drawn once for each color and then only moved. */
export function drawWedge(ink: Graphics | GraphicsContext, color: string): void {
  for (const [grow, fill, strong] of [[1.5, '#f6ecd2', 0.9], [1, color, 1]] as const) {
    const s = 0.5 * grow;
    ink.poly([{ x: s, y: 0 }, { x: -s * 0.9, y: s }, { x: -s * 0.35, y: 0 }, { x: -s * 0.9, y: -s }]).fill({ color: fill, alpha: strong });
  }
}

/** Where a wedge is, which way it points, how large it is next to others, and how much of it shows. */
export interface Wedge {
  readonly at: Point;
  readonly turn: number;
  readonly large: number;
  readonly alpha: number;
}

/** The way of a march, measured once, so that its wedges can run along it in every frame. */
export interface Trail {
  /** The wedges when they have run so far, from 0 to 1 for the room between two of them. Like the line below them they are pale far from the head, unless somebody has picked the march. A line that joins another one has none at its end. */
  wedges(shift: number, head: boolean, picked?: boolean): Generator<Wedge>;
}

export function trailOf(line: readonly Point[], size: number): Trail {
  const ends = [0];
  for (let i = 1; i < line.length; i++) ends.push(ends[i - 1]! + Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y));
  const total = ends.at(-1)!;
  const apart = size * 6;
  return {
    * wedges(shift, head, picked = false) {
      if (total < size) return;
      // They come in their order, so nobody has to look for the right piece of the line from its start each time.
      let i = 1;
      const wedge = (far: number, large: number, alpha: number): Wedge => {
        while (i < line.length - 1 && far > ends[i]!) i++;
        const [a, b] = [line[i - 1]!, line[i]!];
        const part = (far - ends[i - 1]!) / (ends[i]! - ends[i - 1]! || 1);
        return { at: { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part }, turn: Math.atan2(b.y - a.y, b.x - a.x), large, alpha };
      };
      for (let far = apart * (shift % 1); far < total; far += apart) yield wedge(far, 0.8, Math.min(far / apart, (total - far) / apart, 1) * (picked ? 1 : nearHead(far / total)));
      if (head) yield wedge(total, 1.3, 1);
    },
  };
}

/** How much of a march shows at a place along it, from 0 at its tail to 1 at its head: only the last stretch says where it goes. */
export const nearHead = (part: number): number => 0.3 + 0.7 * Math.min(Math.max((part - 0.45) / 0.5, 0), 1) ** 1.5;

/** Pieces of a line that fades, each with an alpha of its own. So many are enough that nobody sees them. */
const PIECES = 24;

/**
 * The thin line of a march, on which its wedges run. One that somebody has picked is strong all along. The others are calm, or they
 * would pull the eye away from the front, and only strong toward their heads. `snowAt` says how white the land is, from the tail (0) to
 * the head (1): there the dark stroke is the one to be seen, because cream on white is nothing.
 */
export function drawTrail(ink: Graphics, line: readonly Point[], size: number, picked = false, snowAt: (part: number) => number = () => 0): void {
  const total = lengthOf(line);
  if (total < size) return;
  // All of the dark stroke first, or each piece would lie on the pale one of the piece before.
  for (const kind of ['dark', 'pale'] as const) {
    let [at, before] = [1, 0];
    for (let piece = 0; piece < (picked ? 1 : PIECES); piece++) {
      const [start, end] = picked ? [0, total] : [(total * piece) / PIECES, (total * (piece + 1)) / PIECES];
      const part = (start + end) / 2 / total;
      const [snow, strong] = [snowAt(part), picked ? 1 : nearHead(part)];
      const first = along(line, start).at;
      ink.moveTo(first.x, first.y);
      const longs = stretchesOf(line);
      while (at < line.length - 1 && before + longs[at]! < end) {
        ink.lineTo(line[at]!.x, line[at]!.y);
        before += longs[at]!;
        at++;
      }
      const last = along(line, end).at;
      ink.lineTo(last.x, last.y);
      const [color, width, alpha] = kind === 'dark' ? ['#0c0d08', 0.42 - 0.12 * snow, 0.26 + 0.34 * snow] as const : ['#f6ecd2', 0.2, picked ? 0.8 : 0.56 * (1 - 0.6 * snow)] as const;
      // Pieces with round ends would lie on each other and show as dots.
      ink.stroke({ color, width: size * width, alpha: alpha * strong, cap: picked ? 'round' : 'butt', join: 'round' });
    }
  }
}

/** A line to be reached or held, with teeth toward the enemy as on staff maps. */
export function drawStaffLine(ink: Graphics, points: readonly Point[], color: string, width: number, solid: boolean, away: Point | null): void {
  const line = points.length > 1 ? smoothLine(points) : [{ x: points[0]!.x, y: points[0]!.y - width * 4 }, { x: points[0]!.x, y: points[0]!.y + width * 4 }];
  const total = lengthOf(line);
  const path = (stroke: string, wide: number, alpha: number) => {
    line.forEach(({ x, y }, i) => (i === 0 ? ink.moveTo(x, y) : ink.lineTo(x, y)));
    ink.stroke({ color: stroke, width: wide, alpha, cap: 'round', join: 'round' });
  };
  path('#0c0d08', width * 2, 0.28);
  path('#f6ecd2', width * 1.55, solid ? 0.95 : 0.7);
  path(color, width, solid ? 1 : 0.75);
  const apart = width * 4.4;
  for (let far = apart / 2; far < total; far += apart) {
    const { at, dx, dy } = along(line, far);
    const side = away !== null && (at.x - away.x) * -dy + (at.y - away.y) * dx < 0 ? -1 : 1;
    const s = width * 1.25;
    ink.poly([
      { x: at.x - dx * s, y: at.y - dy * s }, { x: at.x - dy * s * 1.7 * side, y: at.y + dx * s * 1.7 * side }, { x: at.x + dx * s, y: at.y + dy * s },
    ]).fill({ color }).stroke({ color: '#f6ecd2', width: width * 0.22 });
  }
}
