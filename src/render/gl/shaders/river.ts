import { river } from '../../../../data/mapLook';
import { climateGlsl } from '../../../../data/map/climate';
import { streamGlsl } from '../streams';
import { ground, place, program, scales, sky } from './common';
import { light, sheet, swell } from './water';

const f = (value: number): string => value.toFixed(4);

/**
 * Rivers, on the same ribbons as lines. They are drawn twice. First come the banks (`uBank` is 1): they only make the land darker
 * or lighter, so they go with every country and with snow, and the light falls into them as into a valley. Then comes the water,
 * so that the bank of a stream never lies across the river that it joins.
 */
export const riverProgram = () => program('river', `#version 300 es
in vec2 aPosition;
in vec2 aOffset;
in float aSide;
in float aValue;
in float aShare;
out vec2 vAt;
out vec2 vOut;
out float vSide;
out float vHalf;
out float vWater;
out float vShown;
out float vDegrees;
uniform sampler2D uHeights;
uniform sampler2D uClimate;
uniform float uWidth;
uniform float uLeast;
uniform float uBank;
uniform vec2 uMap;
uniform vec2 uOrigin;
uniform float uDay;
${scales}${place}${streamGlsl}${climateGlsl}
void main() {
  vec2 ends = streamOf(aValue);
  float natural = mix(ends.x, ends.y, pow(aShare, 0.7)) * uWidth;
  // From far away only the large ones show. Each piece of a river goes by the width at its own place, so none ends at a seam.
  vShown = smoothstep(0.35, 0.9, natural / uPixel);
  float reach = max(natural, uLeast * uPixel) * 0.5;
  vWater = reach / uTexel;
  reach += uBank * (0.7 * reach + 1.2 * min(uPixel, 1.0));
  if (vShown <= 0.0) reach = -10.0 * uPixel;
  float wide = max(reach + uTexel, 0.0);
  vSide = aSide * wide / uTexel;
  vHalf = reach / uTexel;
  vOut = aOffset;
  vec2 at = aPosition + aOffset * aSide * wide;
  vAt = at + uOrigin;
  vec2 uv = (aPosition + uOrigin) / uMap;
  float root = textureLod(uHeights, uv, 0.0).r;
  // Running water freezes some days later than the land.
  vDegrees = degreesAt(textureLod(uClimate, uv, 0.0), root * root * 9000.0, uDay - 8.0);
  gl_Position = toScreen(at);
}
`, `
in vec2 vAt;
in vec2 vOut;
in float vSide;
in float vHalf;
in float vWater;
in float vShown;
in float vDegrees;
uniform sampler2D uNoise;
uniform float uBank;
uniform float uAlpha;
${scales}${sky}${ground}${swell}
out vec4 color;
void main() {
  float off = abs(vSide);
  float cover = clamp(vHalf - off + 0.5, 0.0, 1.0) * vShown * uAlpha;
  // Away from the middle of the river, to the bank on this side
  vec2 aside = normalize(vOut) * (vSide < 0.0 ? -1.0 : 1.0);
  vec2 sun = normalize(uSun.xy);
  // 1 on the side where the sun stands: that bank lies in its own shade, and the one across is lit.
  float shaded = dot(aside, sun);
  if (uBank > 0.0) {
    float slope = 1.0 - smoothstep(vWater, max(vHalf, vWater + 0.5), off);
    float dark = slope * (0.36 + 0.24 * shaded);
    float pale = slope * max(-shaded, 0.0) * 0.1;
    color = vec4(vec3(1.0, 0.95, 0.82) * pale, max(dark, 0.0) * (1.0 - pale) + pale) * cover;
    return;
  }
  // 0 in the middle, 1 at the bank
  float across = clamp(off / max(vWater, 0.5), 0.0, 1.0);
  // How well it can be made out: from afar it is a line, close up it has a bed and waves.
  float close = smoothstep(1.5, 5.0, vWater * uTexel / uPixel);
  vec3 water = ${light(river.color)};
  water *= mix(1.0, mix(0.72, 1.3, across * across), close);
  // The bank toward the sun throws its shadow on the water.
  water *= 1.0 - 0.45 * close * smoothstep(0.25, 1.0, across) * max(shaded, 0.0);
  if (uWater > 0.0) {
    float near = close * (1.0 - smoothstep(0.42, 1.15, uPixel));
    vec2 lean = vec2(0.0);
    if (near > 0.0) lean = (${sheet(2, 'vAt * 2.0')} * 0.6 + ${sheet(3, 'vAt * 2.0')} * 0.5) * near;
    water *= 1.0 + dot(lean, sun) * 0.5;
    // Where a stretch runs toward the sun, it shines all along its middle.
    vec2 along = vec2(-aside.y, aside.x);
    float facing = pow(abs(dot(along, sun)), 10.0);
    float patches = smoothstep(0.35, 0.8, cloudOf(uNoise, vAt, 330.0, 0.0));
    float glint = facing * patches * (1.0 - smoothstep(0.1, 0.9, across)) * mix(0.5, 1.0, close);
    water += vec3(1.0, 0.88, 0.7) * uSunColor * glint * 0.34;
  }
  float grain = cloudOf(uNoise, vAt, 190.0, 0.0);
  float ice = 1.0 - smoothstep(${f(river.freezes - 2)}, ${f(river.freezes + 1.5)}, vDegrees + (grain - 0.5) * 3.0);
  // Ice is darker along the banks, or a frozen river would be lost in the snow.
  water = mix(water, ${light(river.ice)} * mix(1.0, 0.62, smoothstep(0.55, 1.0, across)) * (0.86 + 0.24 * grain), ice * 0.92);
  color = ground(water, cover);
}
`);
