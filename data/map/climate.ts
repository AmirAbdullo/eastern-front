/*
 * Warmth, snow and mud for any place and day, for looks only: no rule knows about them. One set of numbers serves the shaders,
 * the script that paints `climate.webp`, the battle maps and the tests. (Package A, section 2.3 of docs/graphics-plan.md.
 * So far it is a mild day everywhere.)
 */

export interface Climate {
  /** Mean of the day, in °C. */
  readonly degrees: number;
  /** How much of the ground is covered, from 0 to 1, without the patches that the shader adds. */
  readonly snow: number;
  readonly mud: number;
}

/** `day` is the day of the year, from 1, and `meters` the height above the sea. */
export function climateAt(_lon: number, _lat: number, _meters: number, _day: number): Climate {
  return { degrees: 15, snow: 0, mud: 0 };
}

/**
 * The same for shaders. `climate` is what `uClimate` has for the spot: yearly mean, swing, readiness for mud, and how little
 * snow falls. The noises have waves of 60 and 9 map units, `north` is 1 on a slope that looks north, `conifer` is that weight.
 */
export const climateGlsl = `
float degreesAt(vec4 climate, float meters, float day) { return 15.0; }
float snowOn(float degrees, float n60, float n9, float north, float conifer, float thin) { return 0.0; }
float mudOn(float degrees, float snow, float mud) { return 0.0; }
`;
