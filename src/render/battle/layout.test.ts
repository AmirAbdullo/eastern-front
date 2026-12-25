import { describe, expect, it } from 'vitest';
import { riverCrossing } from '../../../data/battles/riverCrossing';
import { ruleset } from '../../../data/ruleset';
import { createBattle, terrainAt } from '../../core/battle';
import { pointToHex } from '../../core/hex';
import { HEX_SIZE } from '../camera';
import { fieldsOf, sample } from './ground';
import { groundArea, layoutOf } from './layout';

const battle = createBattle(riverCrossing, ruleset, 1);
const layout = layoutOf(battle);
const terrain = (x: number, y: number) => terrainAt(battle, pointToHex({ x, y }, HEX_SIZE));

describe('layout of a battlefield', () => {
  it('is the same every time', () => {
    expect(layoutOf(battle)).toEqual(layout);
  });

  it('lets the river run from one edge of the ground to the other', () => {
    expect(layout.rivers).toHaveLength(1);
    const { y, height } = groundArea(battle.map);
    const ys = layout.rivers[0]!.map((point) => point.y);
    expect(Math.min(...ys)).toBeLessThanOrEqual(y + 1);
    expect(Math.max(...ys)).toBeGreaterThanOrEqual(y + height - 1);
  });

  it('builds bridges only where the rules let units cross', () => {
    expect(layout.bridges.length).toBeGreaterThan(0);
    for (const { at } of layout.bridges) expect(terrain(at.x, at.y)).toBe('city');
  });

  it('keeps roads out of the water', () => {
    for (const road of layout.roads) for (const { x, y } of road) expect(terrain(x, y)).not.toBe('river');
  });

  it('puts woods and hills where the rules have them', () => {
    const fields = fieldsOf(battle, layout);
    const mean = (field: Float32Array, id: string) => {
      const found = [];
      for (let q = -10; q < 25; q++) {
        for (let r = 0; r < 20; r++) {
          const at = { x: Math.sqrt(3) * HEX_SIZE * (q + r / 2), y: 1.5 * HEX_SIZE * r };
          if (terrain(at.x, at.y) === id) found.push(sample(fields, field, at));
        }
      }
      return found.reduce((sum, value) => sum + value, 0) / found.length;
    };
    expect(mean(fields.forest, 'forest')).toBeGreaterThan(0.6);
    expect(mean(fields.forest, 'plains')).toBeLessThan(0.2);
    expect(mean(fields.hills, 'hills')).toBeGreaterThan(mean(fields.hills, 'plains') + 0.3);
  });
});
