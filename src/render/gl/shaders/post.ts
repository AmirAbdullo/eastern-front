import { colorSpace, daylight, plainVertex, program, sky } from './common';

/* The step that makes one picture of the targets. */

/**
 * Puts the targets together on the canvas. Dusk and night fall on the ground, which then becomes colors of the screen. The
 * drawing lies over it and stays as it is, so names and borders are as clear at night as by day, and fire comes last.
 *
 * `drawing` always has the pixels of the canvas, and so does `surface` as long as `uSharpen` is 0. A smaller ground is made
 * larger, and gets back some of the sharpness that this takes. It never gets brighter or darker than what is around, or every
 * coast would have a halo.
 *
 * `uAcross` says which part of the world shows from left to right: where it begins and how wide it is, as shares of its width.
 */
export const compositeProgram = () => program('composite', plainVertex, `
in vec2 vAt;
uniform sampler2D uSurface;
uniform sampler2D uDrawing;
uniform sampler2D uGlow;
uniform float uSharpen;
uniform float uPost;
uniform vec2 uAcross;
${sky}${colorSpace}${daylight}
out vec4 color;
vec4 pixelOf(sampler2D picture) { return texelFetch(picture, ivec2(vAt * vec2(textureSize(picture, 0))), 0); }
/** Fire on what is seen. It makes dark ground bright, and gives pale ground its color: added to snow, it would only be white. */
vec3 inFire(vec3 seen, vec3 fire) {
  float most = max(max(fire.r, fire.g), fire.b);
  vec3 hue = fire / max(most, 0.001);
  return seen * mix(vec3(1.0), hue, min(most, 1.0) * 0.55 * smoothstep(0.3, 0.9, dot(seen, vec3(0.3333)))) + fire * (1.0 - 0.75 * clamp(seen, 0.0, 1.0));
}
// What is brighter than .8 comes ever closer to white and never gets there. All three parts shrink alike, so the hue stays.
vec3 shoulder(vec3 c) {
  float most = max(max(c.r, c.g), max(c.b, 0.8));
  return c * ((1.0 - 0.2 * exp((0.8 - most) / 0.2)) / most);
}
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
  float across = uAcross.x + vAt.x * uAcross.y;
  // Eyes see less color in the dark. Not much less, or nobody could tell the countries apart.
  lit = mix(lit, vec3(dot(lit, vec3(0.2126, 0.7152, 0.0722))), 0.12 * nightAt(across));
  lit = shoulder(lit * daylight(across));
  vec4 drawn = pixelOf(uDrawing);
  vec3 seen = inFire(toSrgb(lit) * (1.0 - drawn.a) + drawn.rgb, textureLod(uGlow, vAt, 0.0).rgb * uPost);
  // The corners get 18% less light. To the eye that is 8%: enough to lead it to the middle, and nothing gets lost there.
  vec2 away = vAt * 2.0 - 1.0;
  seen *= pow(1.0 - 0.18 * uPost * smoothstep(0.35, 1.0, dot(away, away) * 0.5), 1.0 / 2.4);
  // Half a step up or down, always the same for a pixel. Without it, dusk and the deep sea would show steps.
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  color = vec4(seen + grain / 255.0, 1.0);
}
`);
