import { bands, bytesOf, river, sea, toLinear, waves } from '../../../../data/mapLook';
import { climateGlsl } from '../../../../data/map/climate';
import { companded, ground, plainVertex, program, sky, view } from './common';

const f = (value: number): string => value.toFixed(5);
const { coastal } = bands;
/** A color of the screen as linear light. */
export const light = (color: string): string => `vec3(${bytesOf(color).map((part) => f(toLinear(part / 255))).join(', ')})`;

/** Pixels on a side of the picture of the noise and the waves. */
const PIXELS = 512;

/**
 * What the sea and the rivers share. `uNoise` has soft noise in red, and in blue and alpha the normal of waves. All reads name
 * the level they want, so they may stand inside of an `if`.
 */
export const swell = `
/** Which of its smaller pictures to read when it lies over so many map units. */
float levelFor(float across) { return max(log2(uTexel * ${PIXELS.toFixed(1)} / across), 0.0); }
/** The normal of the waves, as how far it leans to the right and down. */
vec2 leanOf(vec2 v) { return (v * 255.0 - 128.0) / 127.0; }
vec2 sheetOf(sampler2D noise, vec2 at, mat2 turn, float across, vec2 flow) {
  return leanOf(textureLod(noise, turn * at / across - flow, levelFor(across)).ba) * turn;
}
float cloudOf(sampler2D noise, vec2 at, float across, float least) { return textureLod(noise, at / across, max(levelFor(across), least)).r; }
`;

/** One of `waves` at a place, as a call of `sheetOf`. */
export const sheet = (i: 0 | 1 | 2 | 3, at: string): string => {
  const { across, turn } = waves[i];
  const [c, s] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
  return `sheetOf(uNoise, ${at}, mat2(${[c, s, -s, c].map(f).join(', ')}), ${f(across)}, ${['uFlow.xy', 'uFlow.zw', 'uFlow2.xy', 'uFlow2.zw'][i]})`;
};

/**
 * The sea and the lakes: a color by the depth, waves in two sizes with the light of the sun on them, foam along the coasts, and
 * ice in winter. `uLake` is 1 for lakes, which have no depth in the pictures and freeze sooner.
 */
export const waterProgram = () => program('water', plainVertex, `
in vec2 vAt;
uniform sampler2D uSea;
uniform sampler2D uCoast;
uniform sampler2D uHeights;
uniform sampler2D uClimate;
uniform sampler2D uRamp;
uniform sampler2D uNoise;
uniform float uLake;
uniform float uShore;
uniform vec4 uWarm;
uniform vec2 uNorth;
uniform vec4 uNorthColor;
uniform vec4 uOpen;
uniform vec2 uOpenNorth;
uniform vec2 uOpenWest;
${view}${sky}${companded}${ground}${climateGlsl}${swell}
out vec4 color;
void main() {
  vec2 spot = vAt + uOrigin;
  vec2 uv = clamp(spot / uMap, 0.001, 0.999);
  // Map units to the coast
  float shore = -open1(textureLod(uCoast, uv, 0.0).r, 24.0);
  // Land covers this. Nobody sees it, so nobody has to work it out.
  if (uLake < 0.5 && shore < -8.0) { color = ground(vec3(0.05, 0.06, 0.04), 1.0); return; }
  float away = max(shore, 0.0);

  /* ---------- How deep it is ---------- */

  // The square root of the depth, as a share of 11000 meters. A lake gets deeper from its banks on.
  float depth = max(textureLod(uSea, uv, 0.0).r, uLake * sqrt(min(6.0 + away * 3.0, 110.0) / 11000.0));
  // The palest color belongs to the beach. Farther out it would lie around all land like a halo.
  depth = max(depth, 0.0426 * smoothstep(0.0, uShore, away));
  float warm = smoothstep(uWarm.x, uWarm.y, spot.y) * (1.0 - smoothstep(uWarm.z, uWarm.w, spot.y));
  vec3 sea = textureLod(uRamp, vec2((depth * 63.0 + 0.5) / 64.0, 0.25 + 0.5 * warm), 0.0).rgb;
  sea = mix(sea, toLinear(uNorthColor.rgb), uNorthColor.a * (1.0 - smoothstep(uNorth.x, uNorth.y, spot.y)));
  // Land throws a soft shade on the water beside it, so that dark coasts step as well. It is wider than the foam.
  sea *= 1.0 - ${f(coastal.shade)} * (1.0 - smoothstep(0.0, ${f(coastal.shadeWide)}, away / uPixel));
  // Ridges and trenches show through a little, as on a good atlas.
  vec2 texel = 1.5 / vec2(textureSize(uSea, 0));
  float bed = (textureLod(uSea, uv + texel, 0.0).r - textureLod(uSea, uv - texel, 0.0).r) * smoothstep(0.12, 0.4, depth);
  sea *= 1.0 + clamp(bed * 5.0, -0.3, 0.3);

  /* ---------- Ice ---------- */

  // The sea is coldest weeks after the land, and shallow water freezes long before the deep.
  float root = textureLod(uHeights, uv, 0.0).r;
  float degrees = degreesAt(textureLod(uClimate, uv, 0.0), uLake * root * root * 9000.0, uDay - mix(24.0, 8.0, uLake));
  float limit = mix(mix(${f(sea.freezes.shallow)}, ${f(sea.freezes.deep)}, smoothstep(0.06, 0.17, depth)), ${f(river.freezes)}, uLake);
  // The warm current past Norway keeps the sea open as far as Murmansk.
  float current = smoothstep(uOpen.x, uOpen.y, spot.x) * (1.0 - smoothstep(uOpen.z, uOpen.w, spot.x))
    * max(1.0 - smoothstep(uOpenNorth.x, uOpenNorth.y, spot.y), 1.0 - smoothstep(uOpenWest.x, uOpenWest.y, spot.x));
  float frost = (limit - degrees) / 5.0 + 0.5 - 5.0 * current * (1.0 - uLake);
  float ice = 0.0;
  if (frost > -0.2) {
    // A share x of the noise is below x, so as much of the water has floes on it as the frost says.
    float floes = cloudOf(uNoise, spot, 610.0, 0.0) * 0.45 + cloudOf(uNoise, spot.yx + 71.0, 133.0, 0.0) * 0.35 + cloudOf(uNoise, spot, 37.0, 0.0) * 0.2;
    float soft = clamp(0.012 * uPixel, 0.02, 0.2);
    float more = frost * 1.3 - 0.15 - floes;
    // Around the thick ice lies thin ice, through which the water shows.
    ice = smoothstep(-soft, soft, more) * 0.72 + smoothstep(-soft, soft, more + 0.12) * 0.28;
    // Where it is closed there are still cracks.
    float crack = abs(cloudOf(uNoise, spot.yx * vec2(1.0, -1.0), 470.0, 0.0) - 0.5);
    ice *= mix(1.0, smoothstep(0.004, 0.012 + 0.006 * uPixel, crack), 0.5) * (0.85 + 0.15 * smoothstep(0.2, 0.9, more));
  }

  /* ---------- Waves ---------- */

  vec3 lit = sea;
  if (uWater > 0.0 && ice < 0.99) {
    // Where the wind blows harder. It also bends the rows of waves, so that nobody sees how the picture repeats.
    vec2 wind = vec2(cloudOf(uNoise, spot, 3100.0, 3.5), cloudOf(uNoise, vec2(spot.y, -spot.x) + 900.0, 4300.0, 3.5));
    vec2 at = spot + (wind - 0.5) * 48.0;
    float open = mix(0.35, 1.0, smoothstep(1.0, 26.0, away)) * (1.0 - ice);
    float far = (1.0 - smoothstep(1.7, 4.6, uPixel)) * (0.55 + 0.7 * wind.y);
    float near = (1.0 - smoothstep(0.42, 1.15, uPixel)) * (0.4 + 1.1 * wind.x);
    vec2 large = vec2(0.0);
    vec2 small = vec2(0.0);
    if (far > 0.0) large = (${sheet(0, 'at')} * 0.75 + ${sheet(1, 'at')} * 0.6) * far * open;
    float finest = 1.0 - smoothstep(0.24, 0.5, uPixel);
    if (near > 0.0) small = (${sheet(2, 'at')} * 0.65 + ${sheet(3, 'at')} * 0.55) * near * open;
    if (finest > 0.0) small += ${sheet(2, 'at.yx * 2.7')}.yx * 0.5 * finest * near * open;
    vec2 lean = large * mix(1.0, 0.7, near) + small;
    vec3 normal = normalize(vec3(lean * 0.55, 1.0));
    float sun = dot(normal, uSun) / uSun.z;
    // Water takes only a part of the color of a low sun. All of it would be brown spots on the blue.
    vec3 beam = mix(vec3(dot(uSunColor, vec3(0.3, 0.59, 0.11))), uSunColor, 0.25);
    lit *= 1.0 + (sun - 1.0) * beam * 1.5;
    // Slopes that lean away from the sun show the sky, less of it over the dark deep sea, where it would look like dust.
    vec2 west = normalize(uSun.xy);
    float pale = smoothstep(0.02, 0.16, dot(sea, vec3(0.3, 0.59, 0.11)));
    lit += mix(vec3(0.004, 0.02, 0.034), vec3(0.04, 0.075, 0.09), pale) * dot(uSkyColor, vec3(0.3, 0.59, 0.11)) * smoothstep(0.0, 0.7, -dot(lean, west));
    // Close up some of the small ones glint, on the bright side of the long ones, where the wind blows and not in the shelter of the
    // coast. From farther away they would be white spots as large as islands.
    float glint = smoothstep(0.37, 0.58, dot(small, west)) * smoothstep(-0.1, 0.15, dot(large, west)) * smoothstep(0.1, 0.6, wind.x) * smoothstep(8.0, 60.0, away);
    lit += ${light(sea.glint)} * glint * 0.18;

    /* ---------- Foam ---------- */

    float surf = (1.0 - smoothstep(1.4, 2.5, uPixel)) * (1.0 - ice);
    // As far out as it ever gets
    float reach = max(5.5, uPixel * 5.0);
    if (surf > 0.0 && away < reach * 1.3) {
      // Between two banks that are close, the lines of both would meet and close to a loop. So look out to the sea twice as far
      // as they reach: where the other bank is nearer than that, they stay on the first half of the way to the middle.
      vec2 side = 1.5 / vec2(textureSize(uCoast, 0));
      vec2 inland = shore + vec2(open1(textureLod(uCoast, uv + vec2(side.x, 0.0), 0.0).r, 24.0), open1(textureLod(uCoast, uv + vec2(0.0, side.y), 0.0).r, 24.0));
      float beyond = -open1(textureLod(uCoast, uv - inland / max(length(inland), 0.0001) * reach * 2.0 / uMap, 0.0).r, 24.0);
      float room = min(reach, 0.5 * max((away + beyond) * 0.5 + reach, away));
      float wideOpen = smoothstep(0.3, 0.8, room / reach);
      // Two lines that come in one after the other, not everywhere at the same time
      float when = cloudOf(uNoise, spot, 760.0, 3.0) * 3.0;
      float ragged = (cloudOf(uNoise, spot.yx, 90.0, 2.0) - 0.5) * 0.4;
      float broken = cloudOf(uNoise, spot + 33.0, 120.0, 0.0) * 0.65 + cloudOf(uNoise, spot.yx, 29.0, 0.0) * 0.35;
      float foam = 0.0;
      for (int i = 0; i < 2; i++) {
        float part = fract(uTime * 0.045 + when + float(i) * 0.5);
        // Sharp toward the land, and trailing off toward the sea
        float behind = away - room * (1.05 - part + ragged * (1.0 - part));
        float wide = max(0.5, uPixel * 0.9) * (0.5 + part);
        // Where one of them is whole the other one has a gap, so they never run side by side for long.
        float here = i == 0 ? smoothstep(0.46, 0.72, broken) : smoothstep(0.52, 0.3, broken) * 0.8;
        foam = max(foam, here * smoothstep(-0.5 * max(uPixel, 0.3), 0.0, behind) * (1.0 - smoothstep(0.0, wide * 2.0, behind)) * smoothstep(0.0, 0.25, part) * (1.0 - smoothstep(0.86, 1.0, part)));
      }
      lit = mix(lit, ${light(sea.foam)}, foam * surf * wideOpen * mix(0.6, 0.25, uLake));
    }
  }
  if (ice > 0.0) {
    // Snow lies on it in drifts, with a bright and a dark side.
    float drift = cloudOf(uNoise, spot, 170.0, 0.0);
    float side = drift - cloudOf(uNoise, spot + normalize(uSun.xy) * max(1.2, uPixel * 1.5), 170.0, 0.0);
    lit = mix(lit, ${light(sea.ice)} * (0.8 + 0.3 * drift + clamp(side * 1.3, -0.12, 0.12) * (1.0 - 0.75 * smoothstep(0.8, 3.0, uPixel))), ice * 0.88);
  }
  color = ground(lit, 1.0);
}
`);
