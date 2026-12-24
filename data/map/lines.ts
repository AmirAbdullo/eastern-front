/** Six bits to a letter, all of them safe in JSON. */
const LETTERS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
/** Parts of a map unit that coordinates are kept in. */
const FINE = 2;

export type Pair = readonly [x: number, y: number];

/** A line as text: the way from each point to the next, five bits to a letter and small steps in one letter. */
export function encodeLine(line: readonly Pair[]): string {
  let text = '';
  let before = [0, 0];
  for (const point of line) {
    const now = point.map((value) => Math.round(value * FINE));
    now.forEach((value, i) => {
      const step = value - before[i]!;
      let rest = step < 0 ? -step * 2 - 1 : step * 2;
      for (; rest > 31; rest = Math.floor(rest / 32)) text += LETTERS[32 + (rest % 32)];
      text += LETTERS[rest];
    });
    before = now;
  }
  return text;
}

export function decodeLine(text: string): { x: number; y: number }[] {
  const values: number[] = [];
  let [value, size] = [0, 1];
  for (const letter of text) {
    const code = LETTERS.indexOf(letter);
    value += (code % 32) * size;
    size *= 32;
    if (code > 31) continue;
    values.push((value % 2 ? -(value + 1) / 2 : value / 2) + (values.at(-2) ?? 0));
    [value, size] = [0, 1];
  }
  return Array.from({ length: values.length / 2 }, (_, i) => ({ x: values[i * 2]! / FINE, y: values[i * 2 + 1]! / FINE }));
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
