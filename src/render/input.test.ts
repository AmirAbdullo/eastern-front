import { describe, expect, it } from 'vitest';
import { wheelZoom } from './input';

const turn = (deltaY: number, ctrlKey = false, deltaMode = 0) => wheelZoom({ deltaY, ctrlKey, deltaMode });

describe('the wheel over the map', () => {
  it('follows fingers that pinch on a touchpad one to one', () => {
    // What Chrome sent for a pinch to twice the size: many small steps, 69.5 in all
    const steps = Array.from({ length: 91 }, () => turn(-69.5 / 91, true));
    expect(steps.every(({ direct }) => direct)).toBe(true);
    expect(steps.reduce((all, { factor }) => all * factor, 1)).toBeCloseTo(2, 1);
  });

  it('glides after a wheel, with Ctrl held down or not', () => {
    expect(turn(-100).direct).toBe(false);
    expect(turn(-100).factor).toBeCloseTo(1.16, 2);
    expect(turn(-100, true)).toEqual(turn(-100));
  });

  it('counts lines as pixels', () => {
    expect(turn(3, false, 1).factor).toBeCloseTo(turn(90).factor);
    expect(turn(1, true, 1).direct).toBe(false);
  });
});
