import { describe, expect, it } from 'vitest';
import { share, type LodName } from './lod';

describe('what shows at which zoom', () => {
  // The names of towns fade by themselves, in names.ts.
  const names: readonly LodName[] = [
    'stateBorders', 'provinceBorders', 'rivers', 'lanes', 'mainRails', 'rails', 'ties', 'footprints', 'houses', 'detail', 'trees', 'singleTrees', 'youngTrees', 'treeShadows', 'industry', 'marches', 'counterBase', 'formations', 'cityNames', 'ports', 'portsAtSea', 'forts', 'fortsOnGround', 'convoys', 'ships', 'always',
  ];
  /** Scales in steps that are as small as those of a slow zoom. */
  const scales = Array.from({ length: 1200 }, (_, i) => 0.1 * 1.0033 ** i);

  it('comes and goes little by little', () => {
    for (const name of names) {
      const shares = scales.map((scale) => share(name, scale));
      const most = Math.max(...shares.map((now, i) => (i ? Math.abs(now - shares[i - 1]!) : 0)));
      expect(most, name).toBeLessThan(0.08);
    }
  });

  it('brings names of cities one after the other, before the towns', () => {
    expect(share('cityNames', 0.4)).toBe(0);
    expect(share('cityNames', 0.5)).toBeLessThan(0.5);
    expect(share('cityNames', 0.65)).toBe(1);
    expect(share('mainTowns', 0.65)).toBe(0);
  });

  it('names the cities that decide the campaign on every screen but the smallest', () => {
    expect([0.086, 0.1, 0.11, 0.13].map((scale) => share('goalCities', scale))).toEqual([0, 0, 1, 1]);
  });

  it('lets trees come as groups first and young ones last', () => {
    const [groups, single, young] = (['trees', 'singleTrees', 'youngTrees'] as const).map((name) => scales.find((scale) => share(name, scale) > 0.5)!) as [number, number, number];
    expect(groups).toBeLessThan(single);
    expect(single).toBeLessThan(young);
  });
});
