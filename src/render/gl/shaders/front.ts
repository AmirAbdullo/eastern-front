import { climateGlsl } from '../../../../data/map/climate';
import { place, program, scales } from './common';

/*
 * Lines that have to know whether there is snow below them: the front, and the borders of states. On white land the front needs a
 * wider dark rim and a deeper color to be found, and a border that is right on grass would be the strongest thing on the map.
 * The snow is that of the climate without its patches, asked once for each corner, so a pixel costs no look at a picture.
 */

/**
 * On the ribbons of gl/geometry.ts, with the same names as in shaders/ribbon.ts. From its middle outward a line has a core
 * (`uCore`: as wide as this, in CSS pixels, on grass and on snow), then `uColor4` as far as its width goes, and then a shade
 * that fades out over `uShade` pixels. Without a core or a shade these are 0. `uWhite` is how much wider all of the line is on snow,
 * and how much of its alpha is left there.
 */
export const frontProgram = () => program('front line', `#version 300 es
in vec2 aPosition;
in vec2 aOffset;
in float aSide;
in float aValue;
out float vSide;
out float vHalf;
out float vSnow;
uniform sampler2D uHeights;
uniform sampler2D uClimate;
uniform vec2 uMap;
uniform vec2 uOrigin;
uniform float uDay;
uniform float uWidth;
uniform float uLeast;
uniform float uShade;
uniform vec2 uWhite;
${scales}${place}${climateGlsl}
void main() {
  vec2 uv = (aPosition + uOrigin) / uMap;
  float root = textureLod(uHeights, uv, 0.0).r;
  vec4 climate = textureLod(uClimate, uv, 0.0);
  vSnow = snowOn(degreesAt(climate, root * root * 9000.0, uDay), 0.5, 0.5, 0.0, 0.0, climate.a);
  // In CSS pixels from here on
  vHalf = max(uWidth / uPixel, uLeast) * 0.5 * mix(1.0, uWhite.x, vSnow);
  float wide = vHalf + uShade + uTexel / uPixel;
  vSide = aSide * wide;
  gl_Position = toScreen(aPosition + aOffset * aSide * wide * uPixel);
}
`, `
in float vSide;
in float vHalf;
in float vSnow;
uniform vec4 uColor4;
uniform vec2 uCore;
uniform float uShade;
uniform vec2 uWhite;
${scales}
out vec4 color;
void main() {
  float off = abs(vSide);
  // Pixels of the target for each CSS pixel: every edge is one of them soft.
  float sharp = uPixel / uTexel;
  float a = clamp((vHalf - off) * sharp + 0.5, 0.0, 1.0);
  if (uShade > 0.0) {
    float shade = clamp(1.0 - (off - vHalf) / uShade, 0.0, 1.0);
    a = max(a, shade * shade * mix(0.34, 0.5, vSnow));
  }
  a *= uColor4.a * mix(1.0, uWhite.y, vSnow);
  color = vec4(uColor4.rgb * a, a);
  float core = mix(uCore.x, uCore.y, vSnow) * 0.5;
  if (core > 0.0) {
    // Pale and hot in the middle. On snow it is orange all through, because white on white is nothing.
    float heart = clamp(1.0 - off / core, 0.0, 1.0);
    vec3 hot = mix(mix(vec3(1.0, 0.76, 0.42), vec3(1.0, 0.92, 0.72), heart), mix(vec3(0.98, 0.49, 0.08), vec3(1.0, 0.74, 0.3), heart), vSnow);
    color = mix(color, vec4(hot, 1.0), clamp((core - off) * sharp + 0.5, 0.0, 1.0));
  }
}
`);
