import { clouds } from '../../../../data/mapLook';
import { colorSpace, daylight, plainVertex, program, sky } from './common';

/* The steps that make one picture of the targets: first the air, small and soft, and then all of it together. */

const float = (value: number): string => value.toFixed(1);

/**
 * Half as large and softer: the way down of a dual Kawase blur. The first step (`uFirst` is 1) turns the colors of the screen,
 * in which fires are drawn, into linear light, because their halo falls on the ground like light.
 */
export const hazeProgram = () => program('haze', plainVertex, `
in vec2 vAt;
uniform sampler2D uSource;
uniform vec2 uFar;
uniform float uFirst;
${colorSpace}
out vec4 color;
vec3 from(vec2 away) {
  vec3 c = textureLod(uSource, vAt + away * uFar, 0.0).rgb;
  return uFirst > 0.0 ? toLinear(c) : c;
}
void main() {
  color = vec4((from(vec2(0.0)) * 4.0 + from(vec2(-0.5)) + from(vec2(0.5)) + from(vec2(0.5, -0.5)) + from(vec2(-0.5, 0.5))) / 8.0, 1.0);
}
`);

/**
 * What hangs in the air over the ground, at an eighth of the size of the screen: the halo of all fires as linear light, and in
 * alpha how much the clouds cover. Nobody can see that both are this small, because both are soft, and the full picture only
 * needs a single look at them.
 *
 * Two sheets of clouds go their own ways, and the larger one is bent a little by a third, so nobody sees that they repeat. The
 * second one is turned as well. What they are made of is soft, with some of the wisps of real clouds in it.
 */
export const airProgram = () => program('air', plainVertex, `
in vec2 vAt;
uniform sampler2D uNear;
uniform sampler2D uWide;
uniform sampler2D uNoise;
uniform vec2 uFar;
uniform vec2 uHalo;
uniform float uCover;
uniform vec4 uArea;
${sky}
out vec4 color;
vec3 wide(vec2 away) { return textureLod(uWide, vAt + away * uFar, 0.0).rgb; }
void main() {
  vec3 halo = vec3(0.0);
  if (uHalo.x + uHalo.y > 0.0) {
    vec3 soft = wide(vec2(-1.0, 0.0)) + wide(vec2(1.0, 0.0)) + wide(vec2(0.0, -1.0)) + wide(vec2(0.0, 1.0))
      + 2.0 * (wide(vec2(-0.5)) + wide(vec2(0.5)) + wide(vec2(0.5, -0.5)) + wide(vec2(-0.5, 0.5)));
    halo = textureLod(uNear, vAt, 0.0).rgb * uHalo.x + soft / 12.0 * uHalo.y;
  }
  float cover = 0.0;
  if (uCover > 0.0) {
    vec2 at = uArea.xy + vAt * uArea.zw;
    vec2 bend = vec2(textureLod(uNoise, at / 7100.0, 2.0).r, textureLod(uNoise, at / 7100.0 + vec2(0.37, 0.61), 2.0).r) - 0.5;
    float large = textureLod(uNoise, at / ${float(clouds[0].across)} + bend * 0.1 - uWind.xy, 1.0).r;
    float small = textureLod(uNoise, mat2(0.91, 0.41, -0.41, 0.91) * at / ${float(clouds[1].across)} - uWind.zw, 1.0).r;
    float wisps = textureLod(uNoise, mat2(0.8, -0.6, 0.6, 0.8) * at / 2600.0 - uWind.zw, 2.0).g;
    // Some parts of the world have more clouds than others, so from far away they are weather and not an even pattern.
    float weather = bend.x * 0.55;
    cover = smoothstep(0.47, 0.98, large * 0.58 + small * 0.27 + wisps * 0.15 + weather) * uCover;
  }
  color = vec4(halo, cover);
}
`);

/** The light that the thickest cloud takes away: most of all that of the sun, which is warm. 14% at most, or it would look like dirt. */
const shade = 'vec3(0.14, 0.133, 0.105)';

/**
 * Puts the targets together on the canvas. The shadows of clouds, dusk and night fall on the ground, and the halo of fires lights
 * it up again. Then it becomes colors of the screen. The drawing lies over it and stays as it is, so names and borders are as
 * clear at night and beside a fire as they are by day.
 *
 * `drawing` always has the pixels of the canvas, and so does `surface` as long as `uSharpen` is 0. A smaller ground is made
 * larger, and gets back some of the sharpness that this takes. It never gets brighter or darker than what is around, or every
 * coast would have a halo.
 *
 * `uAcross` says which part of the world shows from left to right: where it begins and how wide it is, as shares of its width.
 * `uAir` is 1 when there is something in the picture of the air.
 */
export const compositeProgram = () => program('composite', plainVertex, `
in vec2 vAt;
uniform sampler2D uSurface;
uniform sampler2D uDrawing;
uniform sampler2D uHaze;
uniform float uAir;
uniform float uSharpen;
uniform float uPost;
uniform vec2 uAcross;
${sky}${colorSpace}${daylight}
out vec4 color;
vec4 pixelOf(sampler2D picture) { return texelFetch(picture, ivec2(vAt * vec2(textureSize(picture, 0))), 0); }
/** The light of fires on the ground. It makes dark ground bright, and gives pale ground its color: added to snow, it would only be white. */
vec3 inFire(vec3 seen, vec3 fire) {
  float most = max(max(fire.r, fire.g), fire.b);
  vec3 hue = fire / max(most, 0.001);
  return seen * mix(vec3(1.0), hue, min(most, 1.0) * 0.8 * smoothstep(0.05, 0.6, dot(seen, vec3(0.3333)))) + fire * (1.0 - 0.8 * clamp(seen, 0.0, 1.0));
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
  float night = nightAt(across);
  // Eyes see less color in the dark. Not much less, or nobody could tell the countries apart.
  lit = mix(lit, vec3(dot(lit, vec3(0.2126, 0.7152, 0.0722))), 0.12 * night);
  vec4 air = uAir > 0.0 ? textureLod(uHaze, vAt, 0.0) : vec4(0.0);
  // The moon throws hardly any shadows, but fires reach farther in the dark.
  lit *= daylight(across) * (1.0 - air.a * (1.0 - 0.55 * night) * ${shade});
  lit = shoulder(inFire(lit, air.rgb * mix(0.35, 0.55, night)));
  vec4 drawn = pixelOf(uDrawing);
  vec3 seen = toSrgb(lit) * (1.0 - drawn.a) + drawn.rgb;
  // The corners get 18% less light. To the eye that is 8%: enough to lead it to the middle, and nothing gets lost there.
  vec2 away = vAt * 2.0 - 1.0;
  seen *= pow(1.0 - 0.18 * uPost * smoothstep(0.35, 1.0, dot(away, away) * 0.5), 1.0 / 2.4);
  // Half a step up or down, always the same for a pixel. Without it, dusk and the deep sea would show steps.
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  color = vec4(seen + grain / 255.0, 1.0);
}
`);
