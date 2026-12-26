import { describe, expect, it, vi } from 'vitest';
import { loadMap } from '../../data/map';
import { createCampaign } from '../core/campaign/world';
import { shapesOf } from '../screens/shapes';
import { worldOf } from '../screens/worlds';
import { buildAt, figuresOf, formationOf, partsOf, placesOf } from './formations';
import { standsOf } from './stands';

vi.mock('./models/sprites', () => ({ spriteOf: () => null }));
vi.mock('./flags', () => ({ drawFlag: () => {} }));

const world = worldOf('world1939');
await loadMap();
const [stand] = standsOf(createCampaign(world, 1), world, shapesOf('world1939'));
const unit = stand!.units[0]!;
const army = (types: Readonly<Record<string, number>>) =>
  ({ units: Object.entries(types).flatMap(([type, count]) => Array.from({ length: count }, () => ({ ...unit, type }))) });

describe('formations', () => {
  it('have 1, 3, 5, 7 or 9 models, and the first one stands where the army is', () => {
    expect([1, 2, 4, 5, 9, 10, 16, 17, 60].map((units) => formationOf(units).spots.length)).toEqual([1, 3, 3, 5, 5, 7, 7, 9, 9]);
    for (const units of [1, 3, 8, 12, 30]) expect(formationOf(units).spots[0]).toEqual({ x: 0, y: 0 });
  });

  it('show as many of each kind as it has a share in the army, but every kind there is room for', () => {
    const models = (types: Readonly<Record<string, number>>, main: string) =>
      figuresOf(world, army(types), { model: main, nation: 'germany' }).map(({ model }) => model);
    expect(models({ infantry: 1 }, 'infantry')).toEqual(['infantry']);
    const mixed = models({ infantry: 9, tank: 2, artillery: 1 }, 'tank');
    expect(mixed[0]).toBe('tank');
    expect(mixed).toHaveLength(7);
    expect(mixed).toContain('artillery');
    expect(mixed.filter((model) => model === 'infantry').length).toBeGreaterThan(3);
    // Planes fly beside the others, and never stand among them.
    expect(models({ infantry: 3, air: 4 }, 'infantry')).not.toContain('air');
    expect(models({ air: 3 }, 'air')).toEqual(['air', 'air', 'air']);
    expect(models({ infantry: 3 }, 'ship')).toEqual(['ship', 'ship', 'ship']);
  });

  it('come out from behind the first model as the map gets closer, and only where the settings want them', () => {
    expect(placesOf(9, buildAt(1.5, true)).spots).toHaveLength(1);
    expect(placesOf(9, buildAt(3, true)).spots).toHaveLength(5);
    expect(placesOf(9, buildAt(3, false)).spots).toHaveLength(1);
    const widths = [1.7, 1.9, 2.1, 3].map((scale) => Math.max(...placesOf(9, buildAt(scale, true)).spots.map(({ x }) => x)));
    expect(widths).toEqual(widths.toSorted((a, b) => a - b));
    expect(widths[0]).toBeLessThan(widths[1]!);
  });

  it('have a sign that is 15% smaller up close', () => {
    expect(partsOf(5, buildAt(3, true))[0]!.width / partsOf(5, buildAt(1, true))[0]!.width).toBeCloseTo(0.85);
  });
});
