import { GlProgram } from 'pixi.js';
import { lights } from '../sky';

/*
 * What the programs of the graphics card share. A program picks the parts it needs. All of them are handed the same groups of
 * uniforms (`view`, `sky`), and one that a program does not name is skipped.
 */

/** From the coordinates of a mesh to the target. */
export const place = `
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
vec4 toScreen(vec2 at) { return vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(at, 1.0)).xy, 0.0, 1.0); }
`;

/** Areas with a number, such as that of a province. */
export const areaVertex = `#version 300 es
in vec2 aPosition;
in float aValue;
out vec2 vAt;
flat out int vValue;
${place}
void main() { vAt = aPosition; vValue = int(aValue + 0.5); gl_Position = toScreen(aPosition); }
`;

export const plainVertex = `#version 300 es
in vec2 aPosition;
out vec2 vAt;
${place}
void main() { vAt = aPosition; gl_Position = toScreen(aPosition); }
`;

export const program = (name: string, vertex: string, fragment: string): GlProgram =>
  GlProgram.from({ name, vertex, fragment: `#version 300 es\nprecision highp float;\nprecision highp int;\n${fragment}`, preferredFragmentPrecision: 'highp' });

/**
 * What a program draws into. `surface` gets light, clouds and night, `drawing` lies over it as it is, and `glow` is added.
 * Colors for `drawing` and `glow` are written as those of the screen (sRGB). What goes into `surface` ends with `ground`.
 */
export type Target = 'surface' | 'drawing' | 'glow';

/**
 * How large things are. `uPixel`: map units under one CSS pixel, for everything whose size the eye judges, such as the least
 * width of a line, dashes, stripes, and what fades with the zoom. `uTexel`: map units under one pixel of the target that is
 * drawn into, only for edges that have to be one such pixel soft.
 */
export const scales = `
uniform float uPixel;
uniform float uTexel;
`;

/** Where a spot lies in the pictures of the whole world: `(vAt + uOrigin) / uMap`. */
export const view = `
uniform vec2 uMap;
uniform vec2 uOrigin;
${scales}`;

/** Time and light, the same for everything on the map. What each one means is in gl/sky.ts. */
export const sky = `
uniform float uDay;
uniform float uPhase;
uniform float uHome;
uniform float uNight;
uniform vec3 uSun;
uniform float uSunTan;
uniform float uBearing;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec4 uFlow;
uniform vec4 uFlow2;
uniform vec4 uWind;
uniform float uTime;
uniform float uShadows;
uniform float uWater;
uniform float uClouds;
`;

const triple = (color: readonly number[]): string => `vec3(${color.map((part) => part.toFixed(3)).join(', ')})`;

/**
 * The time of the day at a place, for programs that have `sky`. `across` is where it lies, as a share of the width of the world:
 * `(vAt.x + uOrigin.x) / uMap.x`. The world is cut once, so its whole width is one day. `nightAt` is 0 by day and 1 in the
 * darkest night. `daylight` is the light that dusk and night leave. Only the composite uses it, for all of the ground at once.
 */
export const daylight = `
float noonAt(float across) { return -cos(6.2831853 * (uPhase + across - uHome)); }
float nightAt(float across) { return uNight * (1.0 - smoothstep(-0.55, 0.12, noonAt(across))); }
vec3 daylight(float across) {
  float low = uNight * (1.0 - smoothstep(0.1, 0.62, noonAt(across)));
  return mix(mix(vec3(1.0), ${triple(lights.dusk)}, low), ${triple(lights.night)}, nightAt(across));
}
`;

/** Between the colors of the screen, linear light, and OKLab, where distances are as large as they look. */
export const colorSpace = `
vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((max(c, vec3(0.0)) + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 toOklab(vec3 c) {
  vec3 lms = mat3(0.4122214708, 0.2119034982, 0.0883024619, 0.5363325363, 0.6806995451, 0.2817188376, 0.0514459929, 0.1073969566, 0.6299787005) * c;
  return mat3(0.2104542553, 1.9779984951, 0.0259040371, 0.7936177850, -2.4285922050, 0.7827717662, -0.0040720468, 0.4505937099, -0.8086757660) * pow(max(lms, vec3(0.0)), vec3(1.0 / 3.0));
}
vec3 fromOklab(vec3 lab) {
  vec3 lms = mat3(1.0, 1.0, 1.0, 0.3963377774, -0.1055613458, -0.0894841775, 0.2158037573, -0.0638541728, -1.2914855480) * lab;
  return mat3(4.0767416621, -1.2684380046, -0.0041960863, -3.3077115913, 2.6097574011, -0.7034186147, 0.2309699292, -0.3413193965, 1.7076147010) * (lms * lms * lms);
}
`;

/** Whether the target of `surface` holds linear light. This is the only place that decides it, and gl/frame.ts relies on it. */
const LINEAR = true;

/**
 * The last step of every program that draws into `surface`: takes linear light, and gives what the target wants, multiplied
 * with `alpha`. Brings `colorSpace` with it, so take only one of the two.
 */
export const ground = `
${colorSpace}
vec4 ground(vec3 lit, float alpha) { return vec4(${LINEAR ? 'lit' : 'toSrgb(lit)'} * alpha, alpha); }
`;

/** Slopes and distances from the coast are stored so that small values stay exact: `v = 128 + 127 * s / (abs(s) + k)`. This reads them. */
export const companded = `
vec2 open2(vec2 v, float k) { vec2 t = (v * 255.0 - 128.0) / 127.0; return k * t / (1.0 - min(abs(t), 0.985)); }
float open1(float v, float k) { return open2(vec2(v), k).x; }
`;
