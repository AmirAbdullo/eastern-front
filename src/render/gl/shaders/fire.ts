import { daylight, place as flat, program, scales, sky, view } from './common';
import { bend } from './post';

/*
 * Everything that burns or shines by itself: fronts, fires, their smoke, and the lights of towns. (Package C, with gl/fire.ts.)
 *
 * All but the smoke is drawn twice. Once onto the finished picture with every pixel of the screen, as flames with an edge that
 * cover the ground, so they have their color on snow as well. And once soft and wide into `glow`, where `uSoft` is 1, and the
 * halo comes from there.
 */

/** Flames are drawn onto the finished picture, in which the world may be bent. `uHalf` is half the size of the view in CSS pixels. */
const place = `
${flat}${bend}
uniform vec2 uHalf;
vec4 onGlobe(vec2 at) {
  vec4 spot = toScreen(at);
  if (uBend > 0.0) spot.xy = bent(spot.xy * uHalf) / uHalf;
  return spot;
}
`;
/**
 * The colors of a flame from its rim to its heart: 0 is nothing and 1 the hottest. Not even that is white, or it would be a lamp.
 * The rim is a dark red, which sets the flame off from snow.
 */
const burning = `
vec4 burning(float heat) {
  vec3 c = mix(vec3(0.5, 0.06, 0.01), vec3(0.98, 0.33, 0.04), smoothstep(0.05, 0.4, heat));
  c = mix(c, vec3(1.0, 0.7, 0.2), smoothstep(0.35, 0.7, heat));
  c = mix(c, vec3(1.0, 0.93, 0.66), smoothstep(0.7, 1.0, heat));
  return vec4(c, 1.0) * smoothstep(0.0, 0.32, heat);
}
`;
/** 1 on land and 0 on water, for places on the map. The borders of provinces run out into the sea, and nothing burns there. */
const land = `
uniform sampler2D uCoast;
float inland(vec2 at) { return step(0.5, textureLod(uCoast, (at + uOrigin) / uMap, 0.0).r); }
`;
/** What goes into `glow`, where it is added. */
const halo = 'vec3(1.0, 0.42, 0.1)';

/** How bright a fire is, 15% up and down about once a second, and never twice the same. `seed` is from 0 to 1. */
const breath = `
float breath(float seed) { return 1.0 + 0.09 * sin(uTime * (4.1 + 3.0 * seed) + seed * 40.0) + 0.06 * sin(uTime * (7.3 + 2.0 * seed) + seed * 71.0); }
`;

/**
 * The front itself: a thin, hot line, with flames that lick out of it where there is a battle. Elsewhere only some of it glows.
 * `aValue` is how hot it is, from 0 to 1. `uWide` is how far it reaches to each side, in CSS pixels, and `uSize`
 * grows a little as the map comes closer.
 */
export const fireLineProgram = () => program('burning line', `#version 300 es
in vec2 aPosition;
in vec2 aOffset;
in float aSide;
in float aValue;
out vec2 vSpot;
out vec2 vAway;
out float vHeat;
uniform float uWide;
${scales}${place}
void main() {
  vAway = aOffset * aSide * uWide;
  vSpot = aPosition + vAway * uPixel;
  vHeat = aValue;
  gl_Position = onGlobe(vSpot);
}
`, `
in vec2 vSpot;
in vec2 vAway;
in float vHeat;
uniform sampler2D uNoise;
uniform float uSoft;
uniform float uSize;
uniform float uWide;
uniform float uShine;
${view}${land}${sky}${burning}
out vec4 color;
/** Noise whose spots keep their size on the screen. As the map comes closer, finer ones take over from those that got too large. */
float spots(float across, vec2 off) {
  float level = log2(uPixel);
  float size = across * exp2(floor(level));
  return mix(texture(uNoise, vSpot / size + off).r, texture(uNoise, vSpot / (size * 2.0) + off).r, fract(level));
}
void main() {
  if (inland(vSpot) < 0.5) discard;
  float far = length(vAway);
  float slow = spots(210.0, vec2(uTime * 0.012, uTime * 0.021));
  if (uSoft > 0.0) {
    float strong = mix(0.35 * smoothstep(0.55, 0.9, slow), 0.5 + 0.5 * slow, vHeat);
    float edge = clamp(1.0 - far / uWide, 0.0, 1.0);
    color = vec4(${halo} * strong * edge * edge * uShine, 0.0);
    return;
  }
  far /= sqrt(uSize);
  float quick = spots(95.0, vec2(-uTime * 0.03, uTime * 0.055));
  // Flames rise, so they reach farther up than down.
  float up = -vAway.y / max(length(vAway), 0.001);
  float reach = 1.0 + vHeat * (0.5 + 4.6 * slow * quick) * (1.0 + 0.5 * up);
  float tongue = (1.0 - far / reach) * (0.62 + 0.5 * quick) * smoothstep(0.0, 0.25, vHeat);
  float line = exp(-far * far / 1.3) * mix(smoothstep(0.56, 0.86, slow) * 0.75, 0.9 + 0.4 * quick, vHeat);
  color = burning(clamp(max(line, tongue), 0.0, 1.0));
}
`);

/**
 * Single fires, each a patch of burning ground around `aPosition` with tongues that rise from it. `aLook.x` is its rank from 0
 * to 1: from far away there is only room for the first ones. `aLook.y` is how much larger than others it is, and `aLook.z` a
 * number that makes it different from its neighbors. Nothing burns on water.
 */
export const flameProgram = () => program('flame', `#version 300 es
in vec2 aPosition;
in vec2 aCorner;
in vec3 aLook;
out vec2 vCorner;
out float vSeed;
uniform float uSoft;
uniform float uSize;
uniform float uShare;
${view}${land}${place}
void main() {
  // It grows out of nothing as soon as there is room, so nothing pops up.
  float room = clamp((uShare * 1.15 - aLook.x) / 0.15, 0.0, 1.0) * step(0.5, inland(aPosition));
  float size = 6.0 * uSize * aLook.y * room;
  vCorner = aCorner;
  vSeed = aLook.z;
  // On the picture it is a little wider than high, with its foot a quarter above the lower edge.
  vec2 to = uSoft > 0.0 ? aCorner * max(size * 1.4, step(0.001, size) * uTexel / uPixel * 2.4) : vec2(aCorner.x * 1.25, aCorner.y - 0.5) * size;
  gl_Position = onGlobe(aPosition + to * uPixel);
}
`, `
in vec2 vCorner;
in float vSeed;
uniform sampler2D uNoise;
uniform float uSoft;
uniform float uShine;
${sky}${burning}${breath}
out vec4 color;
void main() {
  if (uSoft > 0.0) {
    float near = max(1.0 - length(vCorner), 0.0);
    color = vec4(${halo} * near * near * breath(vSeed) * 1.2 * uShine, 0.0);
    return;
  }
  // Upward from the ground, 0 to 1.5, in halves of the size of the fire
  vec2 at = vec2(vCorner.x, 0.5 - vCorner.y);
  float t = uTime * (0.8 + 0.4 * vSeed) + vSeed * 50.0;
  // Tongues of different heights that come and go, with gaps between them. The wind bends them.
  float lean = at.x - at.y * (0.22 + 0.16 * sin(t * 1.9));
  float tongues = texture(uNoise, vec2(lean * 0.17 + vSeed * 7.0, t * 0.05 - at.y * 0.03)).r;
  float torn = texture(uNoise, vec2(lean * 0.4 + vSeed * 3.0, t * 0.13 + at.y * 0.16)).r;
  float high = (0.32 + 1.25 * smoothstep(0.2, 0.95, tongues)) * (1.0 - 1.35 * lean * lean) * breath(vSeed);
  float inside = 1.0 - at.y / max(high, 0.01);
  // Its foot is round, as a patch on the ground is.
  float foot = 1.0 - length(vec2(at.x * 1.15, min(at.y - 0.06, 0.0) * 3.6));
  float heat = clamp(min(inside, foot * 1.9) * (0.62 + 0.62 * torn), 0.0, 1.0) * step(0.02, high);
  vec4 flame = burning(heat);
  // The ground around it is black.
  float burnt = 0.5 * smoothstep(0.0, 0.5, 1.0 - length(vec2(vCorner.x, (vCorner.y - 0.5) * 2.1)));
  color = flame + vec4(0.03, 0.02, 0.015, 1.0) * burnt * (1.0 - flame.a);
}
`);

/** Smoke over a battle: a plume that leaves the ground at `aPosition` and goes with the wind. It is thin, and the map shows through. */
export const smokeProgram = () => program('smoke', `#version 300 es
in vec2 aPosition;
in vec2 aCorner;
in vec3 aLook;
out vec2 vCorner;
out float vSeed;
uniform float uSize;
${scales}${place}
void main() {
  vCorner = vec2(aCorner.x, aCorner.y * 0.5 + 0.5);
  vSeed = aLook.z;
  vec2 way = normalize(vec2(0.84, -0.54 + (aLook.z - 0.5) * 0.3));
  vec2 to = way * vCorner.y * 7.0 + vec2(-way.y, way.x) * aCorner.x * 1.7;
  gl_Position = onGlobe(aPosition + to * 9.5 * uSize * aLook.y * uPixel);
}
`, `
in vec2 vCorner;
in float vSeed;
uniform sampler2D uNoise;
uniform float uThick;
${sky}
out vec4 color;
void main() {
  float along = vCorner.y;
  // Narrow where it rises, and wide and torn where it ends
  float bend = (texture(uNoise, vec2(vSeed * 7.0, along * 0.12 - uTime * 0.014)).r - 0.5) * 0.9 * along;
  float wide = mix(0.13, 0.75, pow(along, 0.8));
  float across = (vCorner.x - bend) / wide;
  float body = 1.0 - smoothstep(0.1, 1.0, abs(across));
  vec2 at = vec2(vCorner.x * 0.11 + vSeed * 5.0, along * 0.42 - uTime * 0.035);
  float puffs = texture(uNoise, at).r * 0.65 + texture(uNoise, at * 2.7 + 0.3).r * 0.35;
  float a = body * smoothstep(0.25, 0.75, puffs + (1.0 - along) * 0.35) * smoothstep(0.0, 0.06, along) * (1.0 - smoothstep(0.35, 1.0, along)) * uThick;
  vec3 c = mix(vec3(0.2, 0.18, 0.165), vec3(0.6, 0.57, 0.54), clamp(along * 0.9 + puffs * 0.4, 0.0, 1.0));
  color = vec4(c * a, a);
}
`);

/**
 * The lights of towns, each as a warm dot of a pixel or two. They go on one after the other when it gets dark where they are.
 * `aLook.x` is the scale from which there is room for one, and `aLook.y` how bright it is.
 */
export const lightProgram = () => program('town light', `#version 300 es
in vec2 aPosition;
in vec2 aCorner;
in vec3 aLook;
out vec2 vCorner;
out vec4 vLight;
uniform float uSoft;
uniform float uSize;
${view}${sky}${daylight}${place}
void main() {
  float night = nightAt((aPosition.x + uOrigin.x) / uMap.x);
  float shown = smoothstep(aLook.z * 0.6 + 0.1, aLook.z * 0.6 + 0.35, night) * smoothstep(aLook.x * 0.75, aLook.x, 1.0 / uPixel);
  vCorner = aCorner;
  vLight = vec4(mix(vec3(1.0, 0.62, 0.26), vec3(1.0, 0.84, 0.56), fract(aLook.z * 7.3)), aLook.y * shown);
  float wide = uSoft > 0.0 ? uTexel / uPixel * 2.0 : (0.8 + 0.6 * sqrt(uSize)) * (0.75 + 0.5 * aLook.y);
  // What does not shine takes no pixels.
  gl_Position = onGlobe(aPosition + aCorner * wide * step(0.004, shown) * uPixel);
}
`, `
in vec2 vCorner;
in vec4 vLight;
uniform float uSoft;
out vec4 color;
void main() {
  float near = max(1.0 - length(vCorner), 0.0);
  float a = vLight.a * (uSoft > 0.0 ? near * near * 0.5 : min(near * 1.8, 1.0));
  color = vec4(vLight.rgb * a, uSoft > 0.0 ? 0.0 : a * 0.6);
}
`);
