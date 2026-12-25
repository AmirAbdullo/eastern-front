import { colorSpace, plainVertex, program } from './common';

/* The steps that make one picture of the targets, and what lies over the whole of it. */

/**
 * Puts the targets together on the canvas: the ground becomes colors of the screen, the drawing lies over it, and fire is added.
 * `drawing` always has the pixels of the canvas, and so does `surface` as long as `uSharpen` is 0. A smaller ground is made
 * larger, and gets back some of the sharpness that this takes. It never gets brighter or darker than what is around, or every
 * coast would have a halo.
 */
export const compositeProgram = () => program('composite', plainVertex, `
in vec2 vAt;
uniform sampler2D uSurface;
uniform sampler2D uDrawing;
uniform sampler2D uGlow;
uniform float uSharpen;
uniform float uFire;
${colorSpace}
out vec4 color;
vec4 pixelOf(sampler2D picture) { return texelFetch(picture, ivec2(vAt * vec2(textureSize(picture, 0))), 0); }
void main() {
  vec3 lit;
  if (uSharpen > 0.0) {
    vec2 one = 1.0 / vec2(textureSize(uSurface, 0));
    lit = textureLod(uSurface, vAt, 0.0).rgb;
    vec3 a = textureLod(uSurface, vAt - vec2(one.x, 0.0), 0.0).rgb;
    vec3 b = textureLod(uSurface, vAt + vec2(one.x, 0.0), 0.0).rgb;
    vec3 c = textureLod(uSurface, vAt - vec2(0.0, one.y), 0.0).rgb;
    vec3 d = textureLod(uSurface, vAt + vec2(0.0, one.y), 0.0).rgb;
    lit = clamp(lit + (lit * 4.0 - a - b - c - d) * uSharpen, min(min(a, b), min(c, d)), max(max(a, b), max(c, d)));
  } else lit = pixelOf(uSurface).rgb;
  vec4 drawn = pixelOf(uDrawing);
  color = vec4(toSrgb(min(lit, vec3(1.0))) * (1.0 - drawn.a) + drawn.rgb + textureLod(uGlow, vAt, 0.0).rgb * uFire, 1.0);
}
`);

/** The corners of the table are out of the light of the lamp. */
export const lampProgram = () => program('lamp', plainVertex, `
in vec2 vAt;
out vec4 color;
void main() {
  vec2 away = (vAt - vec2(0.48, 0.42)) * vec2(1.0, 0.92);
  float dark = smoothstep(0.34, 0.86, length(away));
  color = vec4(vec3(0.03, 0.028, 0.02) * dark * 0.62, dark * 0.62);
}
`);
