import { describe, expect, it } from 'vitest';
import { riverCrossing } from '../../../data/battles/riverCrossing';
import { ruleset } from '../../../data/ruleset';
import { createBattle } from '../../core/battle';
import { farmed, fieldsOf, paintGround, pictureSize, sample } from './ground';
import { layoutOf, RIVER } from './layout';
import { SUMMER, type Season } from './season';

const state = createBattle(riverCrossing, ruleset, 1);
const layout = layoutOf(state);
const fields = fieldsOf(state, layout);
const PIXELS = 0.5;
const [width] = pictureSize(fields.area, PIXELS);

const autumn: Season = { ...SUMMER, autumn: 1, mud: 0.6 };
const winter: Season = { ...SUMMER, winter: 1, snow: 1, ice: 1 };
const spring: Season = { ...SUMMER, spring: 1 };

type Place = 'river' | 'fields' | 'woods';
/** The mean color of all pixels of a kind of ground. */
function look(season: Season): Record<Place, { r: number; g: number; b: number }> {
  const sums = { river: [0, 0, 0, 0], fields: [0, 0, 0, 0], woods: [0, 0, 0, 0] };
  for (const { top, height, data } of paintGround(fields, layout.seed, PIXELS, season)) {
    for (let i = 0; i < width * height; i++) {
      const at = { x: fields.area.x + ((i % width) + 0.5) / PIXELS, y: fields.area.y + (top + Math.floor(i / width) + 0.5) / PIXELS };
      const place: Place | null = sample(fields, fields.river, at) < RIVER * 0.8 ? 'river' : sample(fields, fields.forest, at) > 0.7 ? 'woods' : farmed(fields, at) > 0.95 ? 'fields' : null;
      if (!place) continue;
      const sum = sums[place];
      for (let k = 0; k < 3; k++) sum[k]! += data[i * 4 + k]!;
      sum[3]!++;
    }
  }
  return Object.fromEntries(Object.entries(sums).map(([place, [r, g, b, n]]) => [place, { r: r! / n!, g: g! / n!, b: b! / n! }])) as ReturnType<typeof look>;
}

describe('the ground through the year', () => {
  const [july, october, january, april] = [look(SUMMER), look(autumn), look(winter), look(spring)];

  it('is painted as in summer when nobody says what season it is', () => {
    const first = (season?: Season) => paintGround(fields, layout.seed, PIXELS, season).next().value!.data;
    expect(first()).toEqual(first(SUMMER));
  });

  it('has brown fields and woods in autumn', () => {
    for (const place of ['fields', 'woods'] as const) expect(october[place].r - october[place].g, place).toBeGreaterThan(july[place].r - july[place].g + 8);
    expect(october.fields.g).toBeLessThan(july.fields.g);
  });

  it('is greener in spring than in summer', () => {
    expect(april.fields.g - april.fields.r).toBeGreaterThan(july.fields.g - july.fields.r + 5);
  });

  it('has a pale river in January that still stands out from the snow', () => {
    expect(january.river.r).toBeGreaterThan(july.river.r + 40);
    expect(january.fields.r).toBeGreaterThan(january.river.r + 30);
    expect(january.river.b).toBeGreaterThan(january.river.r);
  });
});
