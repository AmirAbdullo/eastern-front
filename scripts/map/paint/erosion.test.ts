import { describe, expect, it } from 'vitest';
import { erode, soften } from './erosion';

/* A small island, so that one can see what the water does. The finished pictures have their own test beside this one. */

const size = { width: 96, height: 96 };
const count = size.width * size.height;
const distance = (i: number): number => Math.hypot((i % size.width) - 47.5, Math.floor(i / size.width) - 47.5);
/** A dome of 1500 meters in the sea, a little uneven. */
const base = Float32Array.from({ length: count }, (_, i) => Math.max(1500 * (1 - distance(i) / 44), 0));
const wet = Uint8Array.from(base, (height) => (height === 0 ? 1 : 0));
const settings = { rounds: 20, cut: 0.075, power: 0.45, hold: 8, lift: 0.4, creep: 0.1, seed: 11 };
const run = (): Float32Array => {
  const heights = base.map((height, i) => (wet[i] ? 0 : height + Math.sin(i * 12.9898) * 25));
  return erode({ heights, base, wet, ...size, across: new Float64Array(96).fill(800), down: new Float64Array(96).fill(800) }, settings);
};

describe('water that wears mountains down', () => {
  it('comes to the same every time', () => {
    expect(run()).toEqual(run());
  });

  it('cuts valleys, but leaves the land as high as it is and the sea as it was', () => {
    const heights = run();
    expect(heights.every(Number.isFinite)).toBe(true);
    expect(heights.every((height, i) => !wet[i] || height === 0)).toBe(true);
    const change = heights.map((height, i) => height - base[i]!);
    const inland = [...change].filter((_, i) => distance(i) < 34);
    expect(Math.max(...inland) - Math.min(...inland)).toBeGreaterThan(150);
    // Seen from further away, hardly anything has changed.
    const wide = [...soften(change.slice(), size, 8)].filter((_, i) => distance(i) < 30);
    expect(Math.max(...wide.map(Math.abs))).toBeLessThan(60);
  });

  it('leaves no hollows: from nearly every spot there is a way down', () => {
    const heights = run();
    const holes = [...heights].filter((height, i) => !wet[i] && [1, -1, 96, -96, 97, -97, 95, -95].every((way) => heights[i + way]! >= height));
    expect(holes.length).toBeLessThan(count * 0.004);
  });
});

describe('the mean of what is around', () => {
  it('keeps what is even as it is, and the sum of the rest', () => {
    expect(soften(new Float32Array(400).fill(3), { width: 20, height: 20 }, 2).every((value) => Math.abs(value - 3) < 1e-5)).toBe(true);
    const dot = new Float32Array(1600);
    dot[20 * 40 + 20] = 100;
    soften(dot, { width: 40, height: 40 }, 2);
    expect(dot.reduce((sum, value) => sum + value, 0)).toBeCloseTo(100, 3);
    expect(dot[20 * 40 + 20]).toBe(Math.max(...dot));
    expect(dot[20 * 40 + 17]).toBeCloseTo(dot[17 * 40 + 20]!, 5);
  });
});
