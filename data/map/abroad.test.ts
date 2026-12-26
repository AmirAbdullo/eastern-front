import { describe, expect, it } from 'vitest';
import { loadMap } from '.';
import { isInside } from '../../src/render/regionShapes';
import { shapesOf } from '../../src/screens/shapes';
import text from '../textEnglish.json';
import { abroad, pale } from './abroad';

await loadMap();
const { outside, place } = shapesOf('world1939');

describe('countries outside the war', () => {
  it.each(Object.entries(abroad))('%s has a name that lies on land outside the war', (id, [lon, lat]) => {
    expect(text).toHaveProperty([`abroad.${id}`]);
    const at = place(lon, lat);
    expect(outside.some((ring) => isInside(ring, at))).toBe(true);
  });

  it('are known when their ground is pale', () => {
    for (const id of pale) expect(abroad).toHaveProperty(id);
  });
});
