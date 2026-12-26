import { describe, expect, it } from 'vitest';
import { loadMap } from '../../../data/map';
import { shapesOf } from '../../screens/shapes';
import { heightOf, placeOn, seasonKey, seasonOn, SUMMER, tintIn } from './season';

const liesInSnow = (...of: Parameters<typeof seasonOn>): boolean => seasonOn(...of).snow > 0.5;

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

describe('the season of a battlefield', () => {
  const nelidovo = [32.8, 56.2] as const;
  const pinsk = [26.1, 52.1] as const;

  it('is plain summer in July, with nothing of the other seasons', () => {
    for (const place of [nelidovo, pinsk]) expect(seasonOn('1942-07-15', place)).toEqual(SUMMER);
  });

  it('turns the leaves in October, before they fall', () => {
    const october = seasonOn('1941-10-28', pinsk);
    expect(october.autumn).toBeGreaterThan(0.7);
    expect(october.spring).toBe(0);
    expect(seasonOn('1941-11-25', pinsk).winter).toBeGreaterThan(october.winter);
  });

  it('has mud in Russia in October and in April, and none in July', () => {
    expect(seasonOn('1941-10-28', nelidovo).mud).toBeGreaterThan(0.2);
    expect(seasonOn('1942-04-15', pinsk).mud).toBeGreaterThan(0.2);
    expect(seasonOn('1942-07-15', nelidovo).mud).toBe(0);
  });

  it('is green in April, or has at least buds where it is still cold', () => {
    expect(seasonOn('1942-04-15', pinsk).spring).toBeGreaterThan(0.7);
    expect(seasonOn('1942-04-15', nelidovo).buds).toBeGreaterThan(0.2);
    expect(seasonOn('1941-11-14', nelidovo).buds).toBe(0);
  });

  it('freezes rivers in January where it is cold, and never in summer', () => {
    expect(seasonOn('1942-01-15', nelidovo).ice).toBeGreaterThan(0.9);
    expect(seasonOn('1942-01-15', [2.2, 48.9]).ice).toBe(0);
    expect(seasonOn('1942-07-15', nelidovo).ice).toBe(0);
  });

  it('keeps its leaves where it never gets cold, and turns around south of the equator', () => {
    for (const day of ['1942-01-15', '1942-04-15', '1942-07-15', '1942-10-28']) expect(seasonOn(day, [103.8, 1.3]), day).toEqual(SUMMER);
    const [january, july] = ['1942-01-15', '1942-07-15'].map((day) => seasonOn(day, [170.5, -45.9]));
    expect(july!.winter).toBeGreaterThan(january!.winter);
  });

  it('adds up to one year', () => {
    for (let month = 1; month <= 12; month++) {
      const season = seasonOn(`1942-${String(month).padStart(2, '0')}-10`, nelidovo);
      expect(season.spring + season.autumn + season.winter, String(month)).toBeLessThanOrEqual(1.05);
    }
  });

  it('is found again by its key, and mixes colors', () => {
    expect(seasonKey({ ...SUMMER })).toBe(seasonKey(SUMMER));
    expect(seasonKey(seasonOn('1941-10-28', nelidovo))).not.toBe(seasonKey(SUMMER));
    const year = { summer: [10, 20, 30], spring: [0, 0, 0], autumn: [110, 120, 130], winter: [0, 0, 0] } as const;
    expect(tintIn(SUMMER, year)).toEqual([10, 20, 30]);
    expect(tintIn({ ...SUMMER, autumn: 0.5 }, year)).toEqual([60, 70, 80]);
  });
});
