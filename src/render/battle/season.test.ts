import { describe, expect, it } from 'vitest';
import { loadMap } from '../../../data/map';
import { shapesOf } from '../../screens/shapes';
import { heightOf, liesInSnow, placeOn } from './season';

describe('snow on the battlefield', () => {
  it('lies in Russia in winter, and not in summer', () => {
    const moscow = [37.6, 55.7] as const;
    expect(liesInSnow('1941-12-05', moscow)).toBe(true);
    expect(liesInSnow('1941-11-20', moscow)).toBe(true);
    expect(liesInSnow('1942-01-31', moscow)).toBe(true);
    expect(liesInSnow('1942-04-20', moscow)).toBe(false);
    expect(liesInSnow('1941-06-22', moscow)).toBe(false);
  });

  it('comes earlier to the mountains', () => {
    const carpathians = [24, 48.5] as const;
    expect(liesInSnow('1942-11-20', carpathians, heightOf('mountains'))).toBe(true);
    expect(liesInSnow('1942-11-20', carpathians, heightOf('plains'))).toBe(false);
  });

  it('stays away from the south', () => {
    for (const [lon, lat] of [[32.9, 24], [12.5, 41.9], [2.2, 41.4], [103.8, 1.3], [151, -33.9]] as const) {
      expect(liesInSnow('1943-01-10', [lon, lat])).toBe(false);
    }
  });

  it('goes by the place on earth, also on a map that shows only a part of it', async () => {
    await loadMap();
    for (const id of ['overlord', 'barbarossa', 'grandCampaign', 'world1941']) {
      const shapes = shapesOf(id);
      const spot = shapes.place(2, 48);
      const [lon, lat] = placeOn(shapes.origin, spot);
      expect(lon, id).toBeCloseTo(2, 1);
      expect(lat, id).toBeCloseTo(48, 1);
      expect(liesInSnow('1944-06-06', placeOn(shapes.origin, spot)), id).toBe(false);
    }
  });
});
