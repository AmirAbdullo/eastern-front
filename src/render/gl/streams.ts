import type { River } from '../regionShapes';

/*
 * How wide each river is, from its source to its mouth. The map has a river in pieces that end where another one joins, and only
 * says how important each piece is. Drawn like that, every piece would be a band of one width, and a river would get wider in
 * steps. So the widths are worked out for the places where pieces meet, and each piece goes from one to the next.
 */

export interface Stream {
  /** Width at the first and at the last point, in the units of the ribbons: from about 0.3 to 6. */
  readonly from: number;
  readonly to: number;
}

/** The bigger a river, the wider. */
const wideAs = (rank: number): number => Math.max(5.4 - rank * 0.55, 1);
/** After so many map units, also counting all that flow into it, a river is as wide as its rank allows. */
const LONG = 2600;
/** How wide a river is where it begins, as a share of that. */
const SPRING = 0.22;

const keyOf = ({ x, y }: { x: number; y: number }): string => `${x} ${y}`;

const lengthOf = ({ line }: River): number => {
  let long = 0;
  for (let i = 1; i < line.length; i++) long += Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y);
  return long;
};

/** For each of the rivers, in their order. */
export function streamsOf(rivers: readonly River[]): readonly Stream[] {
  const ends = rivers.map(({ line }) => ({ from: keyOf(line[0]!), to: keyOf(line.at(-1)!) }));
  const lengths = rivers.map(lengthOf);
  const into = new Map<string, number[]>();
  ends.forEach(({ to }, i) => into.set(to, [...(into.get(to) ?? []), i]));

  /** How much river lies above the end of a piece, with the piece itself. */
  const drain = (last: number): number => {
    // Not a function that calls itself: some rivers have a hundred pieces. Two that run in a circle are only counted once.
    const seen = new Set([last]);
    let sum = 0;
    for (const i of seen) {
      sum += lengths[i]!;
      for (const above of into.get(ends[i]!.from) ?? []) seen.add(above);
    }
    return sum;
  };
  const full = rivers.map(({ rank }, i) => wideAs(rank) * (0.62 + 0.45 * Math.min(Math.sqrt(drain(i) / LONG), 1)));
  return rivers.map(({ source }, i) => {
    const to = full[i]!;
    // It goes on from the widest that ends where it begins. An arm of a delta is not wider than its own rank allows.
    const above = into.get(ends[i]!.from) ?? [];
    if (above.length === 0) return { from: source ? to * SPRING : to * 0.8, to };
    return { from: Math.min(Math.max(...above.map((other) => full[other]!)), to), to };
  });
}

/** Both widths in one number, because a corner of a ribbon only has room for one. `streamGlsl` takes them apart again. */
export const packed = ({ from, to }: Stream): number => Math.floor(to * 64) + from / 8;
export const streamGlsl = `
vec2 streamOf(float value) { return vec2(fract(value) * 8.0, floor(value) / 64.0); }
`;
