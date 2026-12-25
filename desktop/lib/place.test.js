import { describe, expect, it } from 'vitest';
import { fit, fullscreenIn, readPlace, SMALLEST } from './place.js';

const laptop = { x: 0, y: 0, width: 1536, height: 824 };
const second = { x: 1536, y: -200, width: 2560, height: 1400 };

describe('where the window opens', () => {
  it('fills the screen the first time, whatever the file says', () => {
    for (const kept of [null, undefined, 5, 'x', {}, { box: 'x' }, { box: { x: 1, y: 2, width: 'a', height: 4 } }, { box: { x: 1e9, y: 0, width: 1, height: 1 } }]) {
      expect(readPlace(kept)).toEqual({ box: null, maximized: true, fullscreen: false });
    }
  });

  it('comes back to where it was, also on the second monitor', () => {
    const box = { x: 1800, y: -100, width: 1500, height: 900 };
    expect(readPlace({ box, maximized: false, fullscreen: true })).toEqual({ box, maximized: false, fullscreen: true });
    expect(fit(box, [laptop, second]).box).toEqual(box);
  });

  it('comes back to the main screen when that monitor is gone', () => {
    const { box } = fit({ x: 1800, y: -100, width: 1500, height: 900 }, [laptop]);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(laptop.width);
    expect(box.y + box.height).toBeLessThanOrEqual(laptop.height);
  });

  it('never leaves the title bar out of reach', () => {
    expect(fit({ x: 200, y: -300, width: 1100, height: 700 }, [laptop]).box.y).toBeGreaterThanOrEqual(0);
    expect(fit({ x: 200, y: 820, width: 1100, height: 700 }, [laptop]).box.y).toBeLessThan(200);
    expect(fit({ x: 1500, y: 10, width: 1100, height: 700 }, [laptop]).box.x).toBeLessThan(400);
  });

  it('keeps to the smallest size, but never gets larger than the screen', () => {
    expect(fit({ x: 0, y: 0, width: 300, height: 200 }, [laptop]).box).toMatchObject(SMALLEST);
    const small = { x: 0, y: 0, width: 910, height: 480 };
    expect(fit(null, [small])).toMatchObject({ box: { width: 910, height: 480 }, smallest: { width: 910, height: 480 } });
  });
});

it('reads the wish for full screen from the command line', () => {
  expect(fullscreenIn(['game.exe'])).toBeNull();
  expect(fullscreenIn(['game.exe', '--fullscreen'])).toBe(true);
  expect(fullscreenIn(['game.exe', '--fullscreen', '--windowed'])).toBe(false);
  expect(fullscreenIn(['game.exe', 'fullscreen'])).toBeNull();
});
