import { companded, ground, plainVertex, program, sky, view } from './common';

/** The sea and the lakes: a color by the depth, with light on the bed of the sea and on the swell. */
export const waterProgram = () => program('water', plainVertex, `
in vec2 vAt;
uniform sampler2D uSea;
uniform sampler2D uCoast;
uniform sampler2D uRamp;
uniform sampler2D uTiles;
uniform float uShore;
uniform vec4 uWarm;
uniform vec2 uNorth;
uniform vec4 uNorthColor;
${view}${sky}${companded}${ground}
out vec4 color;
float swell(vec2 at) {
  return texture(uTiles, at / 610.0 + vec2(uTime * 0.0042, uTime * 0.0021)).a + texture(uTiles, at / 370.0 - vec2(uTime * 0.0031, -uTime * 0.0052)).a - 1.0;
}
void main() {
  vec2 spot = vAt + uOrigin;
  vec2 uv = clamp(spot / uMap, 0.001, 0.999);
  // The square root of the depth, as a share of 11000 meters
  float depth = texture(uSea, uv).r;
  // The palest color belongs to the beach. Farther out it would lie around all land like a halo.
  float away = max(-open1(texture(uCoast, uv).r, 24.0), 0.0);
  depth = max(depth, 0.0426 * smoothstep(0.0, uShore, away));
  float warm = smoothstep(uWarm.x, uWarm.y, spot.y) * (1.0 - smoothstep(uWarm.z, uWarm.w, spot.y));
  vec3 sea = texture(uRamp, vec2((depth * 63.0 + 0.5) / 64.0, 0.25 + 0.5 * warm)).rgb;
  sea = mix(sea, toLinear(uNorthColor.rgb), uNorthColor.a * (1.0 - smoothstep(uNorth.x, uNorth.y, spot.y)));
  // Ridges and trenches show through a little, as on a good atlas.
  vec2 texel = 1.0 / vec2(textureSize(uSea, 0));
  float bed = (texture(uSea, uv + texel * vec2(1.5)).r - texture(uSea, uv - texel * vec2(1.5)).r) * smoothstep(0.12, 0.4, depth);
  sea *= 1.0 + clamp(bed * 5.0, -0.3, 0.3);
  // Waves, until the clock of the light moves better ones
  float mid = (1.0 - smoothstep(2.0, 7.0, uPixel)) * uWater;
  if (mid > 0.0) {
    float wide = max(uPixel * 1.5, 1.6);
    float here = swell(vAt);
    vec2 slope = vec2(here - swell(vAt + vec2(wide, 0.0)), here - swell(vAt + vec2(0.0, wide))) * (7.0 / wide);
    float shine = dot(slope, vec2(0.6, 0.75));
    sea *= 1.0 + clamp(shine, -0.5, 0.6) * 0.5 * mid;
  }
  color = ground(sea, 1.0);
}
`);
