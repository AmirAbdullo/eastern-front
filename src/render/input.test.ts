import { describe, expect, it } from 'vitest';
import { edgePush, isSteeringKey, wheelZoom } from './input';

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
    expect(turn(-100).factor).toBeCloseTo(1.246, 3);
    expect(turn(-100, true)).toEqual(turn(-100));
  });

  it('counts lines as pixels', () => {
    expect(turn(3, false, 1).factor).toBeCloseTo(turn(90).factor);
    expect(turn(1, true, 1).direct).toBe(false);
  });
});

describe('the edge of the screen', () => {
  it('pushes only from the last two pixels, and from two sides in a corner', () => {
    expect(edgePush({ x: 0, y: 700 }, 2560, 1440)).toEqual({ x: -1, y: 0 });
    expect(edgePush({ x: 2559, y: 1439 }, 2560, 1440)).toEqual({ x: 1, y: 1 });
    expect(edgePush({ x: 4, y: 1430 }, 2560, 1440)).toEqual({ x: 0, y: 0 });
  });
});

describe('the keys that steer', () => {
  it('go by their place, so that whatever letter is on them is no shortcut', () => {
    // On a Dvorak keyboard, the one right of A types an "o".
    expect(['KeyW', 'KeyA', 'KeyS', 'KeyD'].map((code) => isSteeringKey({ code }))).toEqual([true, true, true, true]);
    expect(['KeyO', 'KeyN', 'Semicolon', 'ArrowUp', ''].map((code) => isSteeringKey({ code }))).toEqual([false, false, false, false, false]);
  });
});
