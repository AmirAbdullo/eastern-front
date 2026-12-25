import { UniformGroup } from 'pixi.js';
import type { When } from '../when';
import type { FrameInfo } from './frame';

/*
 * Time and light, the same for land, water, rivers, trees and the finished picture. All of them get this one group of
 * uniforms (`sky` in shaders/common.ts). (Package C. So far the light stands still at ten in the morning, which by definition
 * changes nothing: flat land shows exactly its own color.)
 */

export interface Sky {
  readonly group: UniformGroup;
  /**
   * The day whose season shows, as `uDay`. Whoever mixes colors by season on the processor takes this one and not `when.day`:
   * for people who want no motion it only moves on twice a month.
   */
  readonly day: number;
  /** Once for each frame that shows, before the layers. */
  update(when: When, frame: FrameInfo): void;
}

const f32 = (value: number) => ({ value, type: 'f32' as const });
const vec3 = (...value: [number, number, number]) => ({ value: new Float32Array(value), type: 'vec3<f32>' as const });
const vec4 = () => ({ value: new Float32Array(4), type: 'vec4<f32>' as const });

export function createSky(): Sky {
  const group = new UniformGroup({
    /** Day of the year with its fraction, as in `When`. */
    uDay: f32(197),
    /** The clock of the light, which is slower than that of the campaign: 0 is midnight, 0.5 is noon. */
    uPhase: f32(10 / 24),
    /** How much night there may be at all, from 0 to 1. Where it is night depends on the longitude. */
    uNight: f32(0),
    /** Toward the sun: right, down and up, of length 1. It always stands in the northwest, or mountains would look like pits. */
    uSun: vec3(-0.5255, -0.5255, 0.6691),
    /** The tangent of its height, to compare with that of the horizon. */
    uSunTan: f32(0.9004),
    /** Where it is between its two bearings: 0 for 285 degrees, 1 for 345. */
    uBearing: f32(0.5),
    /** Linear light. On flat, open land, both together are white at ten in the morning. */
    uSunColor: vec3(1, 1, 1),
    uSkyColor: vec3(0, 0, 0),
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
  return {
    group,
    get day() { return group.uniforms.uDay as number; },
    update({ day }, { time, graphics: { shadows, water, clouds } }) {
      const { uniforms } = group;
      uniforms.uDay = day;
      uniforms.uTime = time ?? 0;
      [uniforms.uShadows, uniforms.uWater, uniforms.uClouds] = [shadows, water, clouds].map(Number) as [number, number, number];
    },
  };
}
