import { daylight, place as flat, program, scales, sky, view } from './common';
import { bend } from './post';

/*
 * Everything that burns or shines by itself: fronts, fires, their smoke, and the lights of towns. (Package C, with gl/fire.ts.)
 *
 * All but the smoke is drawn twice. Once onto the finished picture with every pixel of the screen, as flames with an edge that
 * cover the ground, so they have their color on snow as well. And once soft and wide into `glow`, where `uSoft` is 1, and the
 * halo comes from there.
 */

/** Seconds until a fire has caught, and until one that nobody feeds any more is gone. In a fast war, battles would flash without it. */
export const [CATCH, DIE] = [0.4, 0.8];
const float = (value: number): string => value.toFixed(2);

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
 * The rim is a dark red that fades out like paint, so a flame has no outline of its own.
 */
const burning = `
vec4 burning(float heat) {
  vec3 c = mix(vec3(0.36, 0.05, 0.02), vec3(0.86, 0.24, 0.03), smoothstep(0.03, 0.22, heat));
  c = mix(c, vec3(1.0, 0.5, 0.1), smoothstep(0.18, 0.44, heat));
  c = mix(c, vec3(1.0, 0.77, 0.33), smoothstep(0.4, 0.7, heat));
  c = mix(c, vec3(1.0, 0.94, 0.72), smoothstep(0.68, 0.95, heat));
  return vec4(c, 1.0) * smoothstep(0.0, 0.36, heat);
}
`;
/**
 * Seconds. `uClock` is for what flickers and drifts, and stands still while the clock of the campaign does. `uNow` runs on: a
 * fire takes a moment to catch, and burns down when its battle is over, also right after somebody has paused.
 */
const clocks = `
uniform float uClock;
uniform float uNow;
`;
/** How much of a fire there is, from 0 to 1. `lit` is when it began and when it went out, in the time of `uNow`. */
const strength = `
float strength(vec2 lit) {
  float rise = clamp((uNow - lit.x) / ${float(CATCH)}, 0.0, 1.0);
  float fall = clamp(1.0 - (uNow - lit.y) / ${float(DIE)}, 0.0, 1.0);
  return rise * rise * (3.0 - 2.0 * rise) * fall * fall * (3.0 - 2.0 * fall);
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
float breath(float seed) { return 1.0 + 0.09 * sin(uClock * (4.1 + 3.0 * seed) + seed * 40.0) + 0.06 * sin(uClock * (7.3 + 2.0 * seed) + seed * 71.0); }
`;

/**
 * The front itself: a thin, hot line, with flames that lick out of it where there is a battle. Elsewhere only some of it glows.
 * `aValue` is how hot it is, from 0 to 1, and `aShare` how hot it was `uWarm` seconds ago. `uWide` is how far it reaches to each side, in CSS pixels, and `uSize`
 * grows a little as the map comes closer.
 */
export const fireLineProgram = () => program('burning line', `#version 300 es
in vec2 aPosition;
in vec2 aOffset;
in float aSide;
in float aValue;
in float aShare;
out vec2 vSpot;
out vec2 vAway;
out float vHeat;
uniform float uWide;
uniform float uWarm;
${scales}${place}
void main() {
  vAway = aOffset * aSide * uWide;
  vSpot = aPosition + vAway * uPixel;
  vHeat = mix(aShare, aValue, clamp(uWarm / (aShare < aValue ? ${float(CATCH)} : ${float(DIE)}), 0.0, 1.0));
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
uniform float uFar;
${view}${land}${clocks}${burning}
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
  float slow = spots(210.0, vec2(uClock * 0.012, uClock * 0.021));
  if (uSoft > 0.0) {
    // With the whole world to see, all of a front glows a little, or nobody would find it between so many counters.
    float strong = mix(mix(0.35 * smoothstep(0.55, 0.9, slow), 0.4, uFar), 0.55 + 0.6 * slow, vHeat);
    float edge = clamp(1.0 - far / uWide, 0.0, 1.0);
    color = vec4(${halo} * strong * edge * edge * mix(uShine, 0.38, uFar), 0.0);
    return;
  }
  far /= sqrt(uSize);
  float quick = spots(95.0, vec2(-uClock * 0.03, uClock * 0.055));
  // Flames rise, so they reach farther up than down.
  float up = -vAway.y / max(length(vAway), 0.001);
  float reach = 1.0 + vHeat * (0.4 + 5.4 * slow * slow * quick) * (1.0 + 0.7 * up);
  float tongue = (1.0 - far / reach) * (0.5 + 0.55 * quick) * smoothstep(0.0, 0.25, vHeat);
  float line = exp(-far * far / 1.3) * mix(smoothstep(0.56, 0.86, slow) * 0.75, 0.9 + 0.4 * quick, vHeat);
  color = burning(clamp(max(line, tongue), 0.0, 1.0));
}
`);

/**
 * Single fires. `aLook` is the rank from 0 to 1 (from far away there is only room for the first ones), how much larger than
 * others it is, a number that makes it different from its neighbors, and which of `KINDS` in gl/fire.ts it is: a pyre, a line of
 * burning grass, a burning house, embers, or the flash of a gun. `aLit` goes to `strength`. Nothing burns on water.
 */
export const flameProgram = () => program('flame', `#version 300 es
in vec2 aPosition;
in vec2 aCorner;
in vec4 aLook;
in vec2 aLit;
out vec2 vCorner;
out float vSeed;
out float vStrong;
flat out int vKind;
uniform float uSoft;
uniform float uSize;
uniform float uShare;
uniform float uGuns;
${view}${land}${clocks}${strength}${place}
void main() {
  vKind = int(aLook.w + 0.5);
  vSeed = aLook.z;
  vStrong = strength(aLit);
  // It grows out of nothing as soon as there is room, so nothing pops up.
  float room = clamp((uShare * 1.15 - aLook.x) / 0.15, 0.0, 1.0) * step(0.5, inland(aPosition));
  vec2 at = aPosition;
  if (vKind == 4) {
    // Each gun fires every few seconds, and never twice from the same spot. The flash comes and goes softly within a quarter of a second.
    float pause = 2.6 + 3.8 * fract(aLook.z * 17.0);
    float turn = uClock / pause + aLook.z * 9.0;
    float q = fract(turn) * pause / 0.26;
    vStrong *= smoothstep(0.0, 0.3, q) * (1.0 - smoothstep(0.3, 1.0, q)) * uGuns * (1.0 - uSoft);
    float other = fract(sin(floor(turn) * 12.9898 + aLook.z * 78.233) * 43758.5453);
    at += (vec2(other, fract(other * 57.0)) - 0.5) * 9.0;
    room *= step(0.01, vStrong);
  }
  float size = 9.5 * uSize * aLook.y * room * (vKind == 4 ? 1.0 : mix(0.55, 1.0, vStrong)) * step(0.001, vStrong);
  vCorner = aCorner;
  // On the picture its foot is a little above the lower edge.
  vec2 to = uSoft > 0.0 ? aCorner * max(size * 1.25, step(0.001, size) * uTexel / uPixel * 2.4) : vec2(aCorner.x * 1.3, aCorner.y * 1.1 - 0.62) * size;
  gl_Position = onGlobe(at + to * uPixel);
}
`, `
in vec2 vCorner;
in float vSeed;
in float vStrong;
flat in int vKind;
uniform sampler2D uNoise;
uniform float uSoft;
uniform float uShine;
uniform float uSize;
${clocks}${burning}${breath}
out vec4 color;
float hill(float x, float at, float wide) { float d = (x - at) / wide; return exp(-d * d); }
void main() {
  if (uSoft > 0.0) {
    float near = max(1.0 - length(vCorner), 0.0);
    color = vec4(${halo} * near * near * breath(vSeed) * (vKind == 3 ? 0.5 : 1.1) * uShine * vStrong, 0.0);
    return;
  }
  // The foot is at 0, and up is positive.
  vec2 at = vec2(vCorner.x * 1.3, 0.62 - vCorner.y * 1.1);
  if (vKind == 4) {
    // Wider than high, with no edge at all
    float near = max(1.0 - length(vec2(vCorner.x, (vCorner.y - 0.1) * 1.5)), 0.0);
    float a = near * near * vStrong;
    color = vec4(mix(vec3(1.0, 0.62, 0.24), vec3(1.0, 0.95, 0.78), near) * a, a * 0.7);
    return;
  }
  float t = uClock * (0.7 + 0.4 * vSeed) + vSeed * 50.0;
  // Hot air rises and pushes the flames aside, the more the higher they are.
  float slow = texture(uNoise, vec2(at.x * 0.15 + vSeed * 7.0, at.y * 0.12 - t * 0.07)).r - 0.5;
  float torn = texture(uNoise, vec2(at.x * 0.45 + vSeed * 3.0, at.y * 0.26 - t * 0.15)).r - 0.5;
  float high = smoothstep(0.0, 1.0, at.y);
  float side = vSeed < 0.5 ? -1.0 : 1.0;
  float x = (at.x - at.y * 0.2 + (slow * 1.3 + torn * 0.4) * high + torn * 0.22) * side * 1.2;
  // How high it burns from left to right, and where its foot is: a patch on the ground, so its near side is round.
  float top, foot = 0.2 * x * x - 0.08 + torn * 0.14;
  if (vKind == 0) top = 1.35 * hill(x, -0.05, 0.36) + 0.42 * hill(x, 0.52, 0.2);
  else if (vKind == 1) {
    foot = 0.12 * sin(x * 2.6 + vSeed * 30.0) + torn * 0.16;
    top = (0.16 + 0.72 * smoothstep(0.25, 0.9, texture(uNoise, vec2(x * 0.24 + vSeed * 9.0, t * 0.03)).r)) * (1.0 - smoothstep(0.7, 1.2, abs(x)));
  } else if (vKind == 2) top = max(max(0.72 * hill(x, -0.5, 0.26), 1.08 * hill(x, 0.02, 0.3)), 0.6 * hill(x, 0.52, 0.24));
  else top = 0.4 * hill(x, 0.34, 0.17) + 0.28 * hill(x, -0.36, 0.14);
  top *= breath(vSeed) * (0.4 + 0.6 * vStrong);
  float up = at.y - foot;
  float inside = 1.0 - up / max(top, 0.01);
  // Hottest in the middle, a little above the ground
  float heat = (inside * (0.66 + 0.42 * min(top, 1.0)) + torn * (0.35 + 0.9 * high) + 0.04) * smoothstep(-0.06, 0.26, up) * smoothstep(0.04, 0.24, top);
  vec4 flame = burning(clamp(heat, 0.0, 1.0)) * smoothstep(0.0, 0.5, vStrong);
  // The ground around it is black and still glows here and there.
  vec2 on = vec2(at.x / 1.24, (at.y + 0.02) / 0.46);
  float grain = texture(uNoise, at * 0.31 + vSeed * 11.0).r;
  float burnt = (vKind == 3 ? 0.8 : 0.7) * mix(0.6, 1.0, smoothstep(0.8, 1.8, uSize)) * (1.0 - smoothstep(0.45, 1.0, length(on) + (grain - 0.5) * 0.6)) * vStrong;
  float embers = smoothstep(0.66, 0.9, texture(uNoise, at * 0.9 + vSeed * 5.0).r) * burnt * (vKind == 3 ? 1.0 : 0.6);
  vec4 ground = vec4(mix(vec3(0.045, 0.032, 0.026), vec3(0.86, 0.27, 0.05), embers) * burnt, burnt);
  color = flame + ground * (1.0 - flame.a);
}
`);

/**
 * Smoke over a battle: a plume that leaves the ground at `aPosition` and goes with the wind, dark where it rises and pale and thin
 * where it ends. The light falls on it from the upper left, as on everything else.
 */
export const smokeProgram = () => program('smoke', `#version 300 es
in vec2 aPosition;
in vec2 aCorner;
in vec4 aLook;
in vec2 aLit;
out vec2 vCorner;
out float vSeed;
out float vStrong;
uniform float uSize;
uniform float uShare;
${view}${land}${clocks}${strength}${place}
void main() {
  vCorner = vec2(aCorner.x, aCorner.y * 0.5 + 0.5);
  vSeed = aLook.z;
  vStrong = strength(aLit) * clamp((uShare * 1.15 - aLook.x) / 0.15, 0.0, 1.0) * step(0.5, inland(aPosition));
  vec2 way = normalize(vec2(0.84, -0.6 + (aLook.z - 0.5) * 0.3));
  vec2 to = way * (vCorner.y * 7.4 + 0.25) + vec2(-way.y, way.x) * aCorner.x * 2.2;
  gl_Position = onGlobe(aPosition + to * 10.0 * uSize * aLook.y * step(0.001, vStrong) * uPixel);
}
`, `
in vec2 vCorner;
in float vSeed;
in float vStrong;
uniform sampler2D uNoise;
uniform float uThick;
${clocks}
out vec4 color;
void main() {
  float along = vCorner.y;
  // Narrow where it rises, and wide and torn where it ends
  float bend = (texture(uNoise, vec2(vSeed * 7.0, along * 0.12 - uClock * 0.012)).r - 0.5) * 0.9 * along;
  float wide = mix(0.1, 0.78, pow(along, 0.75));
  float across = (vCorner.x - bend) / wide;
  vec2 at = vec2(vCorner.x * 0.12 + vSeed * 5.0, along * 0.4 - uClock * 0.03);
  float large = texture(uNoise, at).r;
  float small = texture(uNoise, at * 2.7 + 0.3).r;
  float puffs = large * 0.6 + small * 0.4;
  // Rolls of smoke bulge out of the plume, so it has no straight side.
  float body = 1.0 - smoothstep(0.25, 1.0, abs(across) + (0.5 - puffs) * 0.8);
  float a = body * smoothstep(0.2, 0.7, puffs + (1.0 - along) * 0.4) * smoothstep(0.0, 0.07, along) * (1.0 - smoothstep(0.3, 1.0, along)) * uThick * vStrong;
  // The side toward the light, and the thick middle in its own shade
  float lit = clamp(0.5 - across * 0.35 + (puffs - 0.5) * 0.9, 0.0, 1.0);
  vec3 c = mix(vec3(0.1, 0.09, 0.085), vec3(0.47, 0.445, 0.42), clamp(along * 0.95 + lit * 0.45 - 0.12, 0.0, 1.0));
  // The fire below shines into it.
  c += vec3(0.42, 0.15, 0.03) * (1.0 - smoothstep(0.0, 0.17, along)) * lit;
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
in vec4 aLook;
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
