import { describe, expect, it, vi } from 'vitest';
import { loadMap } from '.';
import { isInside } from '../../src/render/regionShapes';
import { shapesOf } from '../../src/screens/shapes';
import text from '../textEnglish.json';
import { seas } from './seas';

vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({}) }) });
vi.stubGlobal('devicePixelRatio', 1);
const { iceAt } = await import('../../src/render/gl/labels');
await loadMap();
const { regions, place } = shapesOf('world1939');

describe('seas', () => {
  it.each(Object.entries(seas))('%s has a name that lies on the water', (id, [lon, lat]) => {
    expect(text).toHaveProperty([`sea.${id}`]);
    const at = place(lon, lat);
    expect([...regions.values()].some(({ outline }) => isInside(outline, at) && shapesOf('world1939').groundAt(at) !== 'water')).toBe(false);
  });

  it('freeze in winter where that is known, and never in summer', () => {
    const ice = (id: string, day: number): number => {
      const [lon, lat, , , depth] = seas[id]!;
      return iceAt(lon, lat, depth!, day);
    };
    for (const id of ['white', 'hudson', 'bothnia']) {
      expect(ice(id, 15), id).toBeGreaterThan(0.4);
      expect(ice(id, 196), id).toBe(0);
    }
    for (const id of ['baltic', 'arctic', 'japan']) expect(ice(id, 15), id).toBe(0);
  });
});
