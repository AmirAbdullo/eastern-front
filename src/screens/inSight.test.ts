import { expect, it } from 'vitest';
import { inSight } from './inSight';

/** The map of a phone with 390 x 660 pixels: the card over all of its top, and the buttons of the map below that. */
const phone = { width: 390, height: 360 };
const [wide, column] = [{ x: 8, y: 8, width: 374, height: 150 }, { x: 8, y: 200, width: 44, height: 150 }];
/** The same on a computer. */
const desk = { width: 1100, height: 830 };
const [card, buttons] = [{ x: 14, y: 14, width: 360, height: 220 }, { x: 14, y: 660, width: 44, height: 150 }];

it('a goal that can be seen and reached stays where it is', () => {
  expect(inSight({ x: 700, y: 400 }, desk, 70, card, buttons)).toEqual({ x: 700, y: 400 });
  expect(inSight({ x: 200, y: 260 }, phone, 30, wide, column)).toEqual({ x: 200, y: 260 });
});

it('one beyond the rim comes to the middle, and one under the card next to it, or below it on a phone', () => {
  expect(inSight({ x: -40, y: 400 }, desk, 70, card, buttons)).toEqual({ x: 550, y: 415 });
  expect(inSight({ x: 200, y: 100 }, desk, 70, card, buttons)).toEqual({ x: 434, y: 100 });
  expect(inSight({ x: 200, y: 100 }, phone, 30, wide, column)).toEqual({ x: 200, y: 259 });
});

it('one under the buttons of the map comes out to their right', () => {
  expect(inSight({ x: 49, y: 300 }, phone, 30, wide, column)).toEqual({ x: 82, y: 300 });
  expect(inSight({ x: 75, y: 700 }, desk, 70, card, buttons)).toEqual({ x: 88, y: 700 });
});
