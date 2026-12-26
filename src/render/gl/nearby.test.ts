import { describe, expect, it } from 'vitest';
import type { Point } from '../../core/hex';
import { createNearby, drawNear, type Way } from './nearby';

/** Does all steps at once. */
function finish<T>(steps: Generator<void, T>): T {
  let next = steps.next();
  while (!next.done) next = steps.next();
  return next.value;
}
const at = (x: number, y: number): Point => ({ x, y });

describe('what is close to a spot', () => {
  const nearby = finish(createNearby([{ points: [at(0, 0), at(100, 0)], half: 2 }, { points: [at(0, 10), at(100, 10)], half: 1 }]));

  it('finds the closest line and where it is closest', () => {
    expect(nearby.closest(at(50, 3), 20)).toMatchObject({ far: 3, at: { x: 50, y: 0 }, half: 2 });
    expect(nearby.closest(at(50, 8), 20)).toMatchObject({ far: 2, half: 1 });
    expect(nearby.closest(at(-3, -4), 20)?.far).toBe(5);
  });

  it('finds nothing beyond its reach', () => {
    expect(nearby.closest(at(50, -25), 20)).toBeNull();
    expect(nearby.closest(at(5000, 5000), 32)).toBeNull();
  });

  it('knows land from water, also at sharp corners', () => {
    // A narrow bay that reaches down into the land from above
    const coast: Way = { points: [at(0, 0), at(40, 0), at(50, 30), at(60, 0), at(100, 0), at(100, 80), at(0, 80), at(0, 0)], half: 0, land: 1 };
    const shore = finish(createNearby([coast]));
    for (const spot of [at(50, 32), at(44, 31), at(56, 31), at(20, 5), at(99, 79)]) expect(shore.closest(spot, 32)?.isDry, `${spot.x}, ${spot.y}`).toBe(true);
    for (const spot of [at(50, 5), at(50, 25), at(20, -3), at(-2, -2), at(103, 82)]) expect(shore.closest(spot, 32)?.isDry, `${spot.x}, ${spot.y}`).toBe(false);
  });
});

describe('the pictures of it', () => {
  const river: Way = { points: [at(0, 20), at(160, 20)], half: 2 };
  const { width, height, lines, towns } = finish(drawNear({ width: 160, height: 80 }, 8, 16, 32, [river], [], [{ at: at(100, 60), reach: 20 }]));
  /** The way that is written, in map units. */
  const wayOf = (from: Uint8Array, column: number, row: number, channel: number): number[] => [0, 1].map((i) => ((from[(row * width + column) * 4 + channel + i]! - 128) / 127) * (from === towns ? 32 : 16));

  it('have the way from the middle of each square', () => {
    expect([width, height]).toEqual([20, 10]);
    // The middle of the first square is at 4, 4, and the river 16 below it.
    expect(wayOf(lines, 5, 1, 0)[0]).toBeCloseTo(0, 1);
    expect(wayOf(lines, 5, 1, 0)[1]).toBeCloseTo(8, 0);
    expect((towns[(1 * width + 5) * 4 + 3]! / 255) * 5).toBeCloseTo(4, 1);
  });

  it('say that nothing is near', () => {
    expect(wayOf(lines, 5, 8, 0)[0]).toBe(16);
    expect(wayOf(lines, 5, 1, 2)[0]).toBe(16);
    expect(wayOf(towns, 2, 7, 0)[0]).toBe(32);
  });

  it('have towns with their size', () => {
    // The middle of this square is at 100, 60.
    expect(wayOf(towns, 12, 7, 0)).toEqual([0, 0]);
    expect((towns[(7 * width + 12) * 4 + 2]! / 255) * 32).toBeCloseTo(20, 0);
    // The outer streets of a large city know it as well: this one is 24 to the left of its middle.
    expect(wayOf(towns, 9, 7, 0)[0]).toBeCloseTo(24, 0);
  });
});
