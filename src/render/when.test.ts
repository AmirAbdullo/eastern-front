import { describe, expect, it } from 'vitest';
import { testWorld } from '../core/campaign/testWorld';
import { whenOf } from './when';

describe('the time on the map', () => {
  // Starts on 1 January 1941, and a tick is 6 hours.
  const world = testWorld({});

  it('counts days with their fraction', () => {
    expect(whenOf(world, 0)).toEqual({ day: 1, days: 0, running: false });
    expect(whenOf(world, 31 * 4 + 2)).toMatchObject({ day: 32.5, days: 31.5 });
    expect(whenOf(world, 2, 0.5, true)).toEqual({ day: 1.625, days: 0.625, running: true });
  });

  it('starts over with the year, but not the days since the start', () => {
    expect(whenOf(world, 365 * 4 - 1)).toMatchObject({ day: 365.75, days: 364.75 });
    expect(whenOf(world, 365 * 4)).toMatchObject({ day: 1, days: 365 });
  });
});
