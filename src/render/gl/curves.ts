import type { Point } from '../../core/hex';

/* Lines from the map without their corners. Close up, a line that was drawn for a whole continent is a chain of straight pieces. */

/** The same way with points at even distances of about `step`. Both of its ends stay where they are. */
export function evenly(line: readonly Point[], step: number): Point[] {
  let long = 0;
  for (let i = 1; i < line.length; i++) long += Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y);
  const count = Math.max(Math.round(long / step), 1);
  const [apart, points] = [long / count, [line[0]!]];
  let [i, before, piece] = [1, 0, Math.hypot(line[1]!.x - line[0]!.x, line[1]!.y - line[0]!.y)];
  for (let k = 1; k < count; k++) {
    const at = k * apart;
    while (i < line.length - 1 && before + piece < at) {
      before += piece;
      i++;
      piece = Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y);
    }
    const [a, b, share] = [line[i - 1]!, line[i]!, piece > 0 ? (at - before) / piece : 0];
    points.push({ x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share });
  }
  points.push(line.at(-1)!);
  return points;
}

/**
 * Each point in the middle of those around it, the closer ones more: so corners become curves as wide as `reach` points on both
 * sides. For points at even distances. `before` and `after` are how the line goes on at its ends. Where nothing is known, it goes
 * straight through its end, and the end stays where it is.
 */
export function softened(points: readonly Point[], reach: number, before: readonly Point[] = [], after: readonly Point[] = []): Point[] {
  const last = points.length - 1;
  const [start, end] = [points[0]!, points[last]!];
  const at = (i: number): Point => {
    if (i >= 0 && i <= last) return points[i]!;
    const known = i < 0 ? before.at(i) : after[i - last - 1];
    if (known) return known;
    const [middle, other] = i < 0 ? [start, points[Math.min(-i, last)]!] : [end, points[Math.max(2 * last - i, 0)]!];
    return { x: 2 * middle.x - other.x, y: 2 * middle.y - other.y };
  };
  const all = (reach + 1) ** 2;
  return points.map((point, i) => {
    let [x, y] = [point.x * (reach + 1), point.y * (reach + 1)];
    for (let k = 1; k <= reach; k++) {
      const [a, b, weight] = [at(i - k), at(i + k), reach + 1 - k];
      x += (a.x + b.x) * weight;
      y += (a.y + b.y) * weight;
    }
    return { x: x / all, y: y / all };
  });
}

/** How far apart the points of a front are, in map units, and over how many of them a corner is rounded. */
const [APART, REACH] = [1.1, 3];

/** A line without hard corners, never farther from where it was than about one map unit. One that ends where it begins is round there as well. */
export function rounded(line: readonly Point[]): Point[] {
  if (line.length < 3) return [...line];
  const points = evenly(line, APART);
  const isRing = points.length > 2 * REACH + 2 && points[0]!.x === points.at(-1)!.x && points[0]!.y === points.at(-1)!.y;
  return isRing ? softened(points, REACH, points.slice(-REACH - 1, -1), points.slice(1, REACH + 1)) : softened(points, REACH);
}
