import { UniformGroup } from 'pixi.js';
import { clouds, waves, type Drift } from '../../../data/mapLook';
import type { When } from '../when';
import type { FrameInfo } from './frame';

/*
 * Time and light, the same for land, water, rivers, trees and the finished picture. All of them get this one group of
 * uniforms (`sky` in shaders/common.ts). (Package C.)
 *
 * The light has a clock of its own. A day of the campaign takes from four seconds down to a tenth of one, and nobody wants to
 * see the sun go up and down that often. So the light only takes every so many-th part of a day, and a day of its own always
 * lasts for half a minute or more.
 */

export interface Sky {
  readonly group: UniformGroup;
  /**
   * The day whose season shows, as `uDay`. Whoever mixes colors by season on the processor takes this one and not `when.day`:
   * for people who want no motion it only moves on twice a month.
   */
  readonly day: number;
  /** How dark it is at a place, from 0 by day to 1 in the darkest night: `nightAt` of shaders/common.ts. `across` is a share of the width of the world. */
  night(across: number): number;
  /** Once for each frame that shows, before the layers. `middle` is where the middle of the view lies, as a share of the width of the world. */
  update(when: When, frame: Pick<FrameInfo, 'time' | 'passed' | 'still' | 'graphics'>, middle: number): void;
}

/** When a campaign opens, and always for people who want no motion. By definition its light changes nothing: flat land shows its own color. */
const TEN = 10 / 24;
/** A day of the light takes at least this long, in milliseconds, however fast the campaign runs. */
const SHORTEST = 24_000;
/** So quickly the light follows another speed of the campaign, in milliseconds. */
const SETTLE = 400;
/** More days than these between two frames are another campaign, and not a fast one. */
const JUMP = 30;
/** For people who want no motion the season moves on twice a month. */
const HALF_MONTH = 365.25 / 24;

/**
 * What falls on flat, open land at dusk and in the darkest night, as linear light. At ten in the morning it is white. The night
 * is that of the movies, blue and only a little darker, so that everything can still be read.
 */
export const lights = { dusk: [1.06, 0.93, 0.82], night: [0.52, 0.62, 0.86] } as const;

/**
 * How much of that comes straight from the sun, or the moon. The rest comes from the whole sky and also reaches the shade. So
 * slopes toward a low sun are golden, and the shade is blue.
 */
const direct = { day: [0.76, 0.72, 0.65], dusk: [0.8, 0.65, 0.46], night: [0.5, 0.52, 0.56] } as const;

const f32 = (value: number) => ({ value, type: 'f32' as const });
const vec3 = (...value: [number, number, number]) => ({ value: new Float32Array(value), type: 'vec3<f32>' as const });
const vec4 = () => ({ value: new Float32Array(4), type: 'vec4<f32>' as const });

const smooth = (from: number, to: number, at: number): number => {
  const share = Math.min(Math.max((at - from) / (to - from), 0), 1);
  return share * share * (3 - 2 * share);
};
const mix = (a: number, b: number, share: number): number => a + (b - a) * share;
const part = (value: number): number => value - Math.floor(value);
const RAD = Math.PI / 180;

/** Where the sun or the moon stands at a time of the day (0 is midnight, 0.5 noon), and how much of the light comes from there. */
export function sunAt(phase: number): { readonly bearing: number; readonly height: number; readonly direct: readonly [number, number, number] } {
  // It wanders over to the north while it is day, and back at night. It never leaves the northwest, or mountains would look like pits.
  const bearing = 0.5 + 0.5 * Math.sin(2 * Math.PI * (phase - TEN));
  // 1 at noon, 0 at six, -1 at midnight. The power makes it 42 degrees at ten.
  const noon = -Math.cos(2 * Math.PI * phase);
  const height = 24 + (noon > 0 ? 26 : 14) * Math.abs(noon) ** 2.56;
  const [low, dark] = [1 - smooth(0.1, 0.62, noon), 1 - smooth(-0.55, 0.12, noon)];
  const share = (i: 0 | 1 | 2): number => mix(mix(direct.day[i], direct.dusk[i], low), direct.night[i], dark);
  return { bearing, height, direct: [share(0), share(1), share(2)] };
}

/** Lets something drift on for some seconds. `at` has its two places in `flow`. */
function drift(flow: Float32Array, at: number, { across, toward, speed }: Drift, seconds: number): void {
  const far = (speed * seconds) / across;
  flow[at] = part(flow[at]! + far * Math.cos(toward * RAD));
  flow[at + 1] = part(flow[at + 1]! + far * Math.sin(toward * RAD));
}

export function createSky(): Sky {
  const group = new UniformGroup({
    /** Day of the year with its fraction, as in `When`. */
    uDay: f32(197),
    /** The clock of the light, which is slower than that of the campaign: 0 is midnight, 0.5 is noon. It is that time at `uHome`. */
    uPhase: f32(TEN),
    /** The place that this clock is from, as a share of the width of the world. East of it, it is later. See `daylight` in shaders/common.ts. */
    uHome: f32(0.5),
    /** How much dusk and night there may be at all, from 0 to 1. Where it is night depends on the longitude. */
    uNight: f32(0),
    /** Toward the sun: right, down and up, of length 1. It always stands in the northwest, or mountains would look like pits. */
    uSun: vec3(-0.5255, -0.5255, 0.6691),
    /** The tangent of its height, to compare with that of the horizon. */
    uSunTan: f32(0.9004),
    /** Where it is between its two bearings: 0 for 285 degrees, 1 for 345. */
    uBearing: f32(0.5),
    /**
     * Linear light. On flat, open land both together are white at any time: they only say how the light is shared out between
     * the sunny side and the shade. How bright it is, and dusk and night, come later, with the composite.
     */
    uSunColor: vec3(...direct.day),
    uSkyColor: vec3(1 - direct.day[0], 1 - direct.day[1], 1 - direct.day[2]),
    /** How far each of `waves` in data/mapLook.ts has drifted, two to a vector, as a share of its `across`, and the same for `clouds`. */
    uFlow: vec4(),
    uFlow2: vec4(),
    uWind: vec4(),
    /** Seconds, for everything that flickers or runs. Stands still for people who want no motion. */
    uTime: f32(0),
    /** What the settings turn off, as factors. */
    uShadows: f32(1),
    uWater: f32(1),
    uClouds: f32(1),
  });
  const { uniforms } = group;

  /** The clock of the light, and the place it is from. */
  let [phase, home] = [TEN, 0.5];
  /** The day of the campaign that showed last, or null when none did. */
  let last: number | null = null;
  /** How many days of the campaign pass in a millisecond, and how many of them make one day of the light. */
  let [rate, slowed] = [0, 1];

  /** Lets the light follow the campaign by so many days, which took so many milliseconds. */
  function follow(days: number, passed: number): void {
    if (days <= 0 || passed <= 0) return;
    const now = days / passed;
    rate = rate === 0 ? now : mix(now, rate, Math.exp(-passed / SETTLE));
    while (rate * SHORTEST > slowed) slowed *= 2;
    // Only well below, or it would go back and forth between two of them.
    while (slowed > 1 && rate * SHORTEST * 1.25 < slowed / 2) slowed /= 2;
    // After a hiccup or a change of speed the days come faster than that. The light never does.
    phase = part(phase + Math.min(days / slowed, passed / SHORTEST));
  }

  return {
    group,
    get day() { return uniforms.uDay as number; },
    night: (across) => (uniforms.uNight as number) * (1 - smooth(-0.55, 0.12, -Math.cos(2 * Math.PI * ((uniforms.uPhase as number) + across - (uniforms.uHome as number))))),
    update({ day, days, hour }, { time, passed, still, graphics: { shadows, water, clouds: cloudy, post } }, middle) {
      if (hour !== undefined) last = null;
      else {
        // Whoever opens a campaign sees it in the morning, wherever in the world that is.
        if (last === null || days < last - 1 || days > last + JUMP) [phase, home, rate, slowed] = [TEN, middle, 0, 1];
        else if (!still && post) follow(days - last, passed);
        last = days;
      }
      // Without its night, the light stands still as well.
      const now = hour !== undefined ? hour / 24 : still || !post ? TEN : phase;
      uniforms.uPhase = now;
      uniforms.uHome = hour !== undefined ? middle : home;
      uniforms.uNight = Number(post && (hour !== undefined || !still));

      const { bearing, height, direct: share } = sunAt(now);
      const [azimuth, flat] = [(285 + 60 * bearing) * RAD, Math.cos(height * RAD)];
      (uniforms.uSun as Float32Array).set([Math.sin(azimuth) * flat, -Math.cos(azimuth) * flat, Math.sin(height * RAD)]);
      uniforms.uSunTan = Math.tan(height * RAD);
      uniforms.uBearing = bearing;
      (uniforms.uSunColor as Float32Array).set(share);
      (uniforms.uSkyColor as Float32Array).set(share.map((one) => 1 - one));

      uniforms.uDay = still ? (Math.floor((day - 1) / HALF_MONTH) + 0.5) * HALF_MONTH + 1 : day;
      uniforms.uTime = time ?? 0;
      if (!still) {
        waves.forEach((wave, i) => drift((i < 2 ? uniforms.uFlow : uniforms.uFlow2) as Float32Array, (i % 2) * 2, wave, passed / 1000));
        clouds.forEach((sheet, i) => drift(uniforms.uWind as Float32Array, i * 2, sheet, passed / 1000));
      }
      [uniforms.uShadows, uniforms.uWater, uniforms.uClouds] = [shadows, water, cloudy].map(Number) as [number, number, number];
    },
  };
}
