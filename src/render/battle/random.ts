/* Numbers that look random but come out the same every time, so a battlefield is the same each time it is seen. */

/** From 0 to 1 for two whole numbers. `n` gives another one for the same place. */
export function hash(x: number, y: number, n = 0): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(n, 2147483629)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 1911520717);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const wrap = (v: number, period: number): number => ((v % period) + period) % period;
const fade = (t: number): number => t * t * (3 - 2 * t);

/** Soft hills from 0 to 1, one for each unit of distance. With `period` the pattern repeats after so many. */
export function valueNoise(x: number, y: number, n = 0, period = 0): number {
  // Runs millions of times for one battlefield, so it makes no lists and no functions.
  let x0 = Math.floor(x);
  let y0 = Math.floor(y);
  const fx = fade(x - x0);
  const fy = fade(y - y0);
  let x1 = x0 + 1;
  let y1 = y0 + 1;
  if (period) {
    x0 = wrap(x0, period);
    x1 = wrap(x1, period);
    y0 = wrap(y0, period);
    y1 = wrap(y1, period);
  }
  const a = hash(x0, y0, n);
  const b = hash(x1, y0, n);
  const c = hash(x0, y1, n);
  const d = hash(x1, y1, n);
  return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
}

/** A few layers of it, each finer than the one before. From 0 to 1. */
export function layeredNoise(x: number, y: number, layers: number, n = 0, period = 0): number {
  let sum = 0;
  let size = 1;
  let all = 0;
  let times = 1;
  for (let i = 0; i < layers; i++) {
    sum += valueNoise(x * times, y * times, n + i * 17, period * times) * size;
    all += size;
    size *= 0.5;
    times *= 2;
  }
  return sum / all;
}

/** 0 below `from`, 1 above `to`, and a soft way between them. */
export function smoothstep(from: number, to: number, value: number): number {
  return fade(Math.min(Math.max((value - from) / (to - from), 0), 1));
}

export const mix = (a: number, b: number, part: number): number => a + (b - a) * part;

/** One number for a text, to start from. */
export function seedOf(text: string): number {
  let h = 17;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) | 0;
  return h;
}
