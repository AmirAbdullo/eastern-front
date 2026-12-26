import { describe, expect, it } from 'vitest';
import { climateAt, climateGlsl, CLIMATE_OFFSET, CLIMATE_RANGE, yearlyAt } from './climate';

type Place = readonly [lon: number, lat: number, meters: number];

const moscow: Place = [37.6, 55.75, 155];
const [leningrad, minsk, kiev, stalingrad, warsaw]: readonly Place[] = [[30.3, 59.9, 5], [27.6, 53.9, 220], [30.5, 50.45, 150], [44.5, 48.7, 60], [21, 52.2, 105]];

/** Day of a year without a leap day, from 1. */
const day = (text: string): number => (Date.parse(`1941-${text}T00:00:00Z`) - Date.UTC(1941, 0, 1)) / 86_400_000 + 1;
/** The days from July to the next June on which something is over a half. */
const daysWith = (what: 'snow' | 'mud', [lon, lat, meters]: Place): number[] =>
  Array.from({ length: 365 }, (_, i) => i + 182).filter((date) => climateAt(lon, lat, meters, ((date - 1) % 365) + 1)[what] > 0.5);
const isNear = (date: number, text: string): void => {
  const away = Math.abs(((date - 1) % 365) + 1 - day(text));
  expect(Math.min(away, 365 - away), `day ${date} and ${text}`).toBeLessThanOrEqual(12);
};

describe('the climate', () => {
  it.each<[name: string, place: Place, from: string, to: string]>([
    ['Leningrad', leningrad!, '11-13', '04-15'], ['Moscow', moscow, '11-19', '04-09'], ['Minsk', minsk!, '11-30', '03-29'],
    ['Kiev', kiev!, '12-07', '03-22'], ['Stalingrad', stalingrad!, '12-16', '03-13'], ['Warsaw', warsaw!, '12-21', '03-08'],
  ])('has snow in %s from about the day it should to the day it goes', (_, place, from, to) => {
    const days = daysWith('snow', place);
    isNear(days[0]!, from);
    isNear(days.at(-1)!, to);
    // One winter, without gaps
    expect(days.at(-1)! - days[0]!).toBe(days.length - 1);
  });

  it.each<[name: string, place: Place, from: string, to: string]>([
    ['Moscow', moscow, '10-19', '11-08'], ['Minsk', minsk!, '10-28', '11-16'], ['Kiev', kiev!, '11-06', '11-27'],
    ['Stalingrad', stalingrad!, '11-12', '12-04'], ['Warsaw', warsaw!, '11-11', '12-03'],
  ])('has the mud of autumn in %s when the armies sank into it', (_, place, from, to) => {
    const days = daysWith('mud', place).filter((date) => date < 366);
    isNear(days[0]!, from);
    isNear(days.at(-1)!, to);
  });

  it('has mud at Leningrad as well, before the snow comes', () => {
    const autumn = daysWith('mud', leningrad!).filter((date) => date < 366);
    expect(autumn.length).toBeGreaterThan(14);
    expect(autumn.at(-1)!).toBeLessThan(daysWith('snow', leningrad!)[0]!);
  });

  it('has no more than patches in Berlin and Vienna, and none in the west and south', () => {
    const most = ([lon, lat, meters]: Place): number => Math.max(...Array.from({ length: 365 }, (_, i) => climateAt(lon, lat, meters, i + 1).snow));
    for (const place of [[13.4, 52.5, 40], [16.4, 48.2, 180]] as const) {
      expect(most(place)).toBeGreaterThan(0.1);
      expect(most(place)).toBeLessThan(0.5);
    }
    for (const place of [[0, 51.5, 20], [2.3, 48.9, 40], [12.5, 41.9, 30], [31.2, 30, 30]] as const) expect(most(place)).toBe(0);
  });

  it('has a long winter in Sapporo, a short one in Aomori, and none in Tokyo', () => {
    const [sapporo, aomori, tokyo] = ([[141.35, 43.06, 20], [140.7, 40.8, 10], [139.7, 35.7, 20]] as const).map((place) => daysWith('snow', place));
    isNear(sapporo![0]!, '12-07');
    isNear(sapporo!.at(-1)!, '03-25');
    expect(aomori!.length).toBeGreaterThan(14);
    expect(aomori!.length).toBeLessThan(sapporo!.length - 30);
    expect(tokyo).toEqual([]);
  });

  it('turns the seasons around south of the equator, and is the same on both edges of the map', () => {
    expect(climateAt(151, -33.9, 0, day('01-20')).degrees).toBeGreaterThan(climateAt(151, -33.9, 0, day('07-20')).degrees + 8);
    expect(yearlyAt([-170, 65])).toEqual(yearlyAt([190, 65]));
  });

  it('says the same to shaders', () => {
    // Its few functions read as JavaScript once the types are gone.
    const code = climateGlsl.replace(/^float (\w+)\((.*)\) \{$/gm, (_, name: string, list: string) => `function ${name}(${list.replace(/(vec4|float) /g, '')}) {`).replace(/float (\w+ =)/g, 'const $1');
    const smoothstep = (a: number, b: number, x: number): number => {
      expect(a).toBeLessThan(b);
      const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
      return t * t * (3 - 2 * t);
    };
    const { degreesAt, snowOn, mudOn } = new Function('smoothstep', 'cos', 'exp', `${code}; return { degreesAt, snowOn, mudOn };`)(smoothstep, Math.cos, Math.exp) as Record<string, (...values: unknown[]) => number>;
    for (const [lon, lat, meters] of [moscow, leningrad!, kiev!, [-70, -40, 900], [86.9, 28, 6000]] as const) {
      const { mean, swing, mud } = yearlyAt([lon, lat]);
      const climate = { r: (mean + CLIMATE_OFFSET) / CLIMATE_RANGE, g: (swing + CLIMATE_OFFSET) / CLIMATE_RANGE };
      for (let date = 1; date < 366; date += 9) {
        const own = climateAt(lon, lat, meters, date);
        const degrees = degreesAt!(climate, meters, date);
        expect(degrees).toBeCloseTo(own.degrees, 4);
        const snow = snowOn!(degrees, 0.5, 0.5, 0, 0, 0);
        expect(snow).toBeCloseTo(own.snow, 4);
        expect(mudOn!(degrees, snow, mud)).toBeCloseTo(own.mud, 4);
        // Less below trees and where it is dry, more on a slope that looks north
        expect(snowOn!(degrees, 0.5, 0.5, 0, 1, 0)).toBeCloseTo(snow * 0.55, 6);
        expect(snowOn!(degrees, 0.5, 0.5, 0, 0, 1)).toBeCloseTo(snow * 0.25, 6);
        expect(snowOn!(degrees, 0.5, 0.5, 1, 0, 0)).toBeGreaterThanOrEqual(snow);
      }
    }
  });
});
