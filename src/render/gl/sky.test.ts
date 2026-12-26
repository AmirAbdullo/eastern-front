import { describe, expect, it } from 'vitest';
import { waves } from '../../../data/mapLook';
import settings from '../../../data/settings.json' with { type: 'json' };
import { campaignRules } from '../../../data/campaigns/campaignRules';
import type { Quality } from '../graphics';
import type { When } from '../when';
import { createSky, lights, sunAt } from './sky';

const all = { shadows: true, water: true, clouds: true, post: true } as Quality;
/** Days of the campaign in a second at each speed. */
const speeds = settings.ticksPerSecond.map((ticks) => (ticks * campaignRules.hoursPerTick) / 24);

/** A map that shows, frame by frame. */
function open({ still = false, graphics = all, hour }: { still?: boolean; graphics?: Quality; hour?: number } = {}) {
  const sky = createSky();
  let [days, now] = [0, 0];
  const show = (passed: number, more = 0, how: Partial<When> = {}, middle = 0.5) => {
    [days, now] = [days + more, now + passed];
    sky.update({ day: 197, days, running: more > 0, hour, ...how }, { time: still ? null : now / 1000, passed, still, graphics }, middle);
    return { ...sky.group.uniforms, uSun: [...(sky.group.uniforms.uSun as Float32Array)] } as Record<string, number> & { uSun: number[] };
  };
  show(16);
  return { sky, show };
}

const TEN = 10 / 24;
/** How far the clock of the light has gone from one time to another. */
const gone = (from: number, to: number): number => (to - from + 1) % 1;

describe('the clock of the light', () => {
  it('takes half a minute or more for a day at every speed of the campaign, and never jumps', () => {
    for (const daysPerSecond of speeds) {
      const { show } = open();
      let [before, way] = [TEN, 0];
      const seconds = 60;
      for (let i = 0; i < seconds * 60; i++) {
        const { uPhase } = show(1000 / 60, daysPerSecond / 60);
        const step = gone(before, uPhase!);
        expect(step).toBeLessThanOrEqual(1000 / 60 / 24_000 + 1e-9);
        [before, way] = [uPhase!, way + step];
      }
      const cycle = seconds / way;
      expect(cycle).toBeGreaterThanOrEqual(24);
      expect(cycle).toBeLessThan(60);
    }
  });

  it('stays gentle when frames are missing, and when the speed changes', () => {
    const { show } = open();
    let before = TEN;
    const step = (passed: number, days: number) => {
      const { uPhase } = show(passed, days);
      const far = gone(before, uPhase!);
      before = uPhase!;
      return far;
    };
    // The clock of the campaign makes up for 250 ms, while a frame counts for 100 ms at most.
    for (let i = 0; i < 40; i++) expect(step(100, speeds.at(-1)! * 0.25)).toBeLessThanOrEqual(100 / 24_000 + 1e-9);
    for (let i = 0; i < 240; i++) step(16, speeds[0]! * 0.016);
    // Slow again: the light does not creep along as if days still raced by.
    expect(step(16, speeds[0]! * 0.016)).toBeGreaterThan(16 / 60_000);
  });

  it('begins at ten in the morning where the player looks, and holds while the campaign does', () => {
    const { show } = open();
    expect(show(16).uPhase).toBeCloseTo(TEN);
    for (let i = 0; i < 300; i++) show(16, 0.02);
    const { uPhase } = show(16);
    expect(uPhase).not.toBeCloseTo(TEN);
    expect(show(5000).uPhase).toBe(uPhase);
    // The clock goes back by a part of a day when it is paused: that is no other campaign.
    expect(show(16, -0.2).uPhase).toBe(uPhase);
    // The start screen, and then a campaign on the other side of the world
    expect(show(16, 0, { hour: 16.5 }).uPhase).toBeCloseTo(16.5 / 24);
    const next = show(16, 0, {}, 0.86);
    expect(next.uPhase).toBeCloseTo(TEN);
    expect(next.uHome).toBe(0.86);
    for (let i = 0; i < 300; i++) show(16, 0.02);
    expect(show(16, 400).uPhase).toBeCloseTo(TEN);
  });

  it('stands still for people who want no motion, and without the night', () => {
    for (const how of [{ still: true }, { graphics: { ...all, post: false } }]) {
      const { show } = open(how);
      for (let i = 0; i < 100; i++) show(16, 0.05);
      const now = show(16, 0.05);
      expect(now.uPhase).toBeCloseTo(TEN);
      expect(now.uNight).toBe(0);
    }
    const title = open({ still: true, hour: 16.5 });
    expect(title.show(16).uPhase).toBeCloseTo(16.5 / 24);
  });

  it('moves the season on twice a month for people who want no motion', () => {
    const { sky, show } = open({ still: true });
    const seen = new Set(Array.from({ length: 365 }, (_, i) => {
      show(16, 1, { day: i + 1 });
      expect(Math.abs(sky.day - (i + 1))).toBeLessThan(8.7);
      return sky.day;
    }));
    expect(seen.size).toBe(24);
    const moving = open();
    moving.show(16, 1, { day: 41.25 });
    expect(moving.sky.day).toBe(41.25);
  });
});

describe('the sun', () => {
  const hours = Array.from({ length: 24 * 12 + 1 }, (_, i) => i / (24 * 12));

  it('stands in the northwest at any time, between 24 and 50 degrees high', () => {
    const { show } = open();
    for (const phase of hours) {
      const { uSun: [right, down, up], uSunTan, uBearing } = show(16, 0, { hour: phase * 24 });
      expect(Math.hypot(right!, down!, up!)).toBeCloseTo(1, 5);
      // Never from the south, nor from the east
      expect(down).toBeLessThan(-0.1);
      expect(right).toBeLessThan(-0.1);
      expect(up).toBeGreaterThanOrEqual(Math.sin((24 * Math.PI) / 180) - 1e-6);
      expect(up).toBeLessThanOrEqual(Math.sin((50 * Math.PI) / 180) + 1e-6);
      expect(uSunTan).toBeCloseTo(up! / Math.hypot(right!, down!), 4);
      const azimuth = 360 + (Math.atan2(right!, -down!) * 180) / Math.PI;
      expect(azimuth).toBeCloseTo(285 + 60 * uBearing!, 3);
    }
  });

  it('is at ten where the pictures of the land expect it', () => {
    const { uSun, uSunTan, uBearing } = open().show(16);
    expect(uBearing).toBeCloseTo(0.5);
    [-0.5255, -0.5255, 0.6691].forEach((part, i) => expect(uSun[i]).toBeCloseTo(part, 3));
    expect(uSunTan).toBeCloseTo(0.9004, 2);
  });

  it('moves and changes its color without a jump, over midnight as well', () => {
    for (let i = 1; i < hours.length; i++) {
      const [a, b] = [sunAt(hours[i - 1]!), sunAt(hours[i]!)];
      // Five minutes of a day: at the fastest, that is five frames.
      expect(Math.abs(a.bearing - b.bearing) * 60).toBeLessThan(1);
      expect(Math.abs(a.height - b.height)).toBeLessThan(1);
      a.direct.forEach((part, k) => expect(Math.abs(part - b.direct[k]!)).toBeLessThan(0.015));
    }
    const [first, end] = [sunAt(0), sunAt(1)];
    expect(first.height).toBeCloseTo(end.height);
    expect(first.bearing).toBeCloseTo(end.bearing);
  });

  it('is white together with the sky, golden when it is low, and leaves a blue shade', () => {
    const { sky, show } = open();
    for (const phase of hours) {
      show(16, 0, { hour: phase * 24 });
      const [sun, rest] = [sky.group.uniforms.uSunColor, sky.group.uniforms.uSkyColor] as [Float32Array, Float32Array];
      sun.forEach((part, i) => {
        expect(part + rest[i]!).toBeCloseTo(1, 5);
        expect(rest[i]).toBeGreaterThan(0.15);
      });
    }
    const [red, , blue] = sunAt(0.75).direct;
    expect(red / blue).toBeGreaterThan(1.5);
  });
});

describe('the night', () => {
  /** Lightness from 0 to 100 (CIE L*), and back to linear light. */
  const lightness = (y: number): number => 116 * Math.cbrt(y) - 16;
  const lit = (l: number): number => ((l + 16) / 116) ** 3;

  it('leaves at least 78% of the lightness of land', () => {
    const share = lights.night[0] * 0.2126 + lights.night[1] * 0.7152 + lights.night[2] * 0.0722;
    // From woods to snow. The deep sea is darker than any of it, and loses a little more.
    for (const l of [36, 50, 65, 85]) expect(lightness(lit(l) * share) / l).toBeGreaterThan(0.78);
  });
});

describe('what drifts', () => {
  it('goes on for as long as the map lives, and a share of its size at a time', () => {
    const { sky, show } = open();
    const flow = () => [...(sky.group.uniforms.uFlow as Float32Array)];
    const before = flow();
    for (let i = 0; i < 60; i++) show(1000 / 60);
    const [wave] = waves;
    expect(flow()[0]! - before[0]!).toBeCloseTo((wave.speed * Math.cos((wave.toward * Math.PI) / 180)) / wave.across, 5);
    for (let i = 0; i < 60_000; i++) show(100);
    for (const part of [...flow(), ...(sky.group.uniforms.uFlow2 as Float32Array), ...(sky.group.uniforms.uWind as Float32Array)]) {
      expect(part).toBeGreaterThanOrEqual(0);
      expect(part).toBeLessThanOrEqual(1);
    }
    const calm = open({ still: true });
    calm.show(5000);
    expect([...(calm.sky.group.uniforms.uFlow as Float32Array)]).toEqual([0, 0, 0, 0]);
  });
});

describe('how dark it is at a place', () => {
  it('is nothing at noon and all of it at midnight, on the other side of the world', () => {
    const { sky, show } = open({ hour: 12 });
    const { uHome, uNight } = show(16);
    expect(uNight).toBeGreaterThan(0);
    expect(sky.night(uHome!)).toBe(0);
    expect(sky.night(uHome! + 0.5)).toBeCloseTo(uNight!, 5);
  });

  it('is nothing anywhere for those who want less motion', () => {
    const { sky } = open({ still: true });
    for (const across of [0, 0.25, 0.5, 0.75]) expect(sky.night(across)).toBe(0);
  });
});
