/** Six bits to a letter, all of them safe in JSON. */
const LETTERS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
/** Parts of a map unit that coordinates are kept in. */
const FINE = 2;

export type Pair = readonly [x: number, y: number];

/** A whole number as text, five bits to a letter, so that those close to 0 take one letter. */
function encodeNumber(value: number): string {
  let text = '';
  let rest = value < 0 ? -value * 2 - 1 : value * 2;
  for (; rest > 31; rest = Math.floor(rest / 32)) text += LETTERS[32 + (rest % 32)];
  return text + LETTERS[rest];
}

export const encodeNumbers = (values: readonly number[]): string => values.map(encodeNumber).join('');

/** The six bits of each letter, by its character code. Millions of letters are read at the start. */
const CODES = new Uint8Array(128);
for (const [code, letter] of [...LETTERS].entries()) CODES[letter.charCodeAt(0)] = code;

export function decodeNumbers(text: string): number[] {
  const values: number[] = [];
  let [value, size] = [0, 1];
  for (let i = 0; i < text.length; i++) {
    const code = CODES[text.charCodeAt(i)]!;
    value += (code % 32) * size;
    size *= 32;
    if (code > 31) continue;
    values.push(value % 2 ? -(value + 1) / 2 : value / 2);
    [value, size] = [0, 1];
  }
  return values;
}

const finely = ([x, y]: Pair): Pair => [Math.round(x * FINE), Math.round(y * FINE)];

/** Ways to somewhere, each on its own. Short ones take fewer letters. */
export const encodeSteps = (steps: readonly Pair[]): string => steps.flatMap(finely).map(encodeNumber).join('');

export function decodeSteps(text: string): { x: number; y: number }[] {
  const values = decodeNumbers(text);
  return Array.from({ length: values.length / 2 }, (_, i) => ({ x: values[i * 2]! / FINE, y: values[i * 2 + 1]! / FINE }));
}

/** A line as text: the way from each point to the next. */
export function encodeLine(line: readonly Pair[]): string {
  const points = line.map(finely);
  return points.map(([x, y], i) => encodeNumber(x - (points[i - 1]?.[0] ?? 0)) + encodeNumber(y - (points[i - 1]?.[1] ?? 0))).join('');
}

export function decodeLine(text: string): { x: number; y: number }[] {
  const at = { x: 0, y: 0 };
  return decodeSteps(text).map(({ x, y }) => ({ x: at.x += x, y: at.y += y }));
}

/** A stretch of border between two provinces, with their numbers. Others than provinces have 0 or less. */
export interface Arc<P> {
  readonly left: number;
  readonly right: number;
  /** Whether any of it is on land. */
  readonly dry: boolean;
  readonly line: readonly P[];
}

/**
 * All borders as one text. Each starts where the one before it ended, as far as there is one that does, and only says what is
 * different, because what it is made of is mostly the same: that saves a third of the letters.
 */
export function encodeArcs(arcs: readonly Arc<Pair>[]): string {
  const all = arcs.map((arc) => ({ ...arc, line: arc.line.map(finely) }));
  const from = new Map<string, Set<(typeof all)[number]>>();
  for (const arc of all) for (const end of [arc.line[0]!, arc.line.at(-1)!]) from.set(String(end), (from.get(String(end)) ?? new Set()).add(arc));
  const left = new Set(all);
  let [text, x, y, a, b] = ['', 0, 0, 0, 0];
  while (left.size > 0) {
    const near = [...(from.get(String([x, y])) ?? [])];
    const next = near.find((arc) => arc.left === a || arc.right === b) ?? near[0] ?? left.values().next().value!;
    left.delete(next);
    for (const end of [next.line[0]!, next.line.at(-1)!]) from.get(String(end))!.delete(next);
    const turned = String(next.line[0]) !== String([x, y]) && String(next.line.at(-1)) === String([x, y]);
    const line = turned ? next.line.toReversed() : next.line;
    const [one, other] = turned ? [next.right, next.left] : [next.left, next.right];
    text += encodeNumber(one - a) + encodeNumber(other - b) + encodeNumber(next.dry ? line.length : -line.length);
    for (const [px, py] of line) {
      text += encodeNumber(px - x) + encodeNumber(py - y);
      [x, y] = [px, py];
    }
    [a, b] = [one, other];
  }
  return text;
}

export function decodeArcs(text: string): Arc<{ x: number; y: number }>[] {
  const values = decodeNumbers(text);
  const arcs: Arc<{ x: number; y: number }>[] = [];
  let [at, x, y, left, right] = [0, 0, 0, 0, 0];
  while (at < values.length) {
    left += values[at]!;
    right += values[at + 1]!;
    const count = values[at + 2]!;
    at += 3;
    const line = Array.from({ length: Math.abs(count) }, () => {
      x += values[at++]!;
      y += values[at++]!;
      return { x: x / FINE, y: y / FINE };
    });
    arcs.push({ left, right, dry: count > 0, line });
  }
  return arcs;
}

/**
 * The outlines that borders make, by number: closed rings of borders in order, those that are followed backward counted from -1
 * down. What `sideOf` gives the same number is one piece of land, without the borders inside of it.
 */
export function ringsOf(arcs: readonly Arc<{ x: number; y: number }>[], sideOf: (number: number) => number = (number) => number): Map<number, number[][]> {
  const outlines = new Map<number, Map<number, { arc: number; end: number }[]>>();
  const spot = ({ x, y }: { x: number; y: number }) => (y * FINE + 1e4) * 1e6 + x * FINE;
  const add = (side: number, start: number, end: number, arc: number) => {
    let open = outlines.get(side);
    if (!open) outlines.set(side, (open = new Map()));
    const ways = open.get(start);
    if (ways) ways.push({ arc, end });
    else open.set(start, [{ arc, end }]);
  };
  arcs.forEach(({ left, right, line }, i) => {
    const [a, b] = [sideOf(left), sideOf(right)];
    if (a === b) return;
    const [start, end] = [spot(line[0]!), spot(line.at(-1)!)];
    add(a, start, end, i);
    add(b, end, start, -1 - i);
  });
  return new Map([...outlines].map(([side, open]) => {
    const rings: number[][] = [];
    for (const [start, ways] of open) {
      if (ways.length === 0) continue;
      // Where two parts touch in one point they become one ring, since holes that touch their outline are hard to fill. So a ring
      // that is closed goes on wherever some of its corners have borders left.
      const ring: number[] = [];
      const stack = [{ arc: 0, end: start }];
      while (stack.length > 0) {
        const next = open.get(stack.at(-1)!.end)!.pop();
        if (next) stack.push(next);
        else ring.push(stack.pop()!.arc);
      }
      rings.push(ring.toReversed().slice(1));
    }
    return [side, rings];
  }));
}

/** Small numbers one after the other, with how often each repeats. */
export function encodeRuns(values: ArrayLike<number>): string {
  let text = '';
  for (let i = 0; i < values.length;) {
    let count = 1;
    while (i + count < values.length && values[i + count] === values[i]) count++;
    i += count;
    // Up to 7 fits in the letter itself, the rest follows in steps of five bits.
    text += LETTERS[values[i - 1]! * 8 + Math.min(count, 8) - 1];
    if (count < 8) continue;
    let rest = count - 8;
    for (; rest > 31; rest = Math.floor(rest / 32)) text += LETTERS[32 + (rest % 32)];
    text += LETTERS[rest];
  }
  return text;
}

export function decodeRuns(text: string, length: number): Uint8Array {
  const values = new Uint8Array(length);
  let at = 0;
  for (let i = 0; i < text.length;) {
    const code = LETTERS.indexOf(text[i++]!);
    let count = (code % 8) + 1;
    if (count === 8) {
      for (let size = 1, more = true; more; size *= 32) {
        const next = LETTERS.indexOf(text[i++]!);
        count += (next % 32) * size;
        more = next > 31;
      }
    }
    values.fill(code >> 3, at, at + count);
    at += count;
  }
  return values;
}
