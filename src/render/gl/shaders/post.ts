import { bytesOf, clouds, haze, toLinear } from '../../../../data/mapLook';
import { colorSpace, daylight, plainVertex, program, sky } from './common';

/* The steps that make one picture of the targets: first the air, small and soft, and then all of it together. */

const float = (value: number): string => value.toFixed(1);
/** A color of the screen as linear light. */
const light = (color: string): string => `vec3(${bytesOf(color).map((part) => toLinear(part / 255).toFixed(4)).join(', ')})`;

/**
 * The bend of the world, as in render/camera.ts: `uBend` is 1 / the radius of the ball in CSS pixels, or 0 for a flat map. Both
 * take pixels from the middle of the view. Only for spots that show, because behind the horizon the camera does it in another way.
 * Graphics cards know asin and sin only roughly. Divided by a tiny angle, as just before the world is flat, that would tear the map,
 * so small angles take the first parts of the series.
 */
export const bend = `
uniform float uBend;
vec2 flatten(vec2 at) {
  float far = length(at) * uBend;
  float square = far * far;
  return at * (far > 0.1 ? asin(min(far, 1.0)) / far : 1.0 + square * (1.0 / 6.0 + square * 0.075));
}
vec2 bent(vec2 at) {
  float far = length(at) * uBend;
  float square = far * far;
  return at * (far > 0.1 ? sin(min(far, 1.5708)) / far : 1.0 - square * (1.0 / 6.0 - square / 120.0));
}
`;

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
 * second one is turned as well.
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
    // Nothing finer than a pixel of this small picture, or its edges would have steps and flicker on their way. \`uFar\` is two of them.
    float finest = max(log2(uArea.z * uFar.x * 512.0 / ${float(clouds[1].across)}), 0.0);
    float heaps = textureLod(uNoise, mat2(0.91, 0.41, -0.41, 0.91) * at / ${float(clouds[1].across)} - uWind.zw, finest).g;
    // Some parts of the world have more clouds than others, so from far away they are weather and not an even pattern.
    float weather = bend.x * 0.5;
    // The large sheet says where they gather, and the heaps give them their round, firm edges. In the middle they are thickest.
    float thick = large * 0.52 + heaps * 0.48 + weather;
    cover = (0.8 * smoothstep(0.53, 0.64, thick) + 0.2 * smoothstep(0.62, 0.85, thick)) * uCover;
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
 * `uArea` says which part of the world is on the targets: where it begins and how large it is, as shares of the whole world.
 * `uAir` is 1 when there is something in the picture of the air.
 *
 * From far away the world is bent here, and everything that is drawn on it with it. Then the targets are a little larger than the
 * view: `uView` and `uSheet` are the sizes of both in CSS pixels. A bent picture has its pixels between those of the targets, and
 * a plain look at them would be blurred, so it takes five of them that together are as sharp (Catmull-Rom). `uRim` is how much of
 * the haze around the world there is, and `uWorld` the size of the whole world in CSS pixels.
 */
export const compositeProgram = () => program('composite', plainVertex, `
in vec2 vAt;
uniform sampler2D uSurface;
uniform sampler2D uDrawing;
uniform sampler2D uHaze;
uniform float uAir;
uniform float uSharpen;
uniform float uPost;
uniform vec4 uArea;
uniform vec2 uView;
uniform vec2 uSheet;
uniform vec2 uWorld;
uniform float uRim;
${sky}${colorSpace}${daylight}${bend}
out vec4 color;
vec4 pixelOf(sampler2D picture, vec2 at) {
  vec2 size = vec2(textureSize(picture, 0));
  if (uBend == 0.0) return texelFetch(picture, ivec2(at * size), 0);
  vec2 spot = at * size;
  vec2 middle = floor(spot - 0.5) + 0.5;
  vec2 f = spot - middle;
  vec2 before = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 one = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 two = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 after = f * f * (-0.5 + 0.5 * f);
  vec2 both = one + two;
  // The card mixes the two in the middle by itself. The corners count so little that they are left out.
  vec2 a = (middle - 1.0) / size, b = (middle + two / both) / size, c = (middle + 2.0) / size;
  vec4 core = textureLod(picture, b, 0.0);
  vec4 sum = core * both.x * both.y
    + textureLod(picture, vec2(b.x, a.y), 0.0) * both.x * before.y + textureLod(picture, vec2(b.x, c.y), 0.0) * both.x * after.y
    + textureLod(picture, vec2(a.x, b.y), 0.0) * before.x * both.y + textureLod(picture, vec2(c.x, b.y), 0.0) * after.x * both.y;
  return max(sum / (both.x * both.y + both.x * (before.y + after.y) + both.y * (before.x + after.x)), vec4(0.0));
}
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
/** The haze around the world and over its rim. "at" is a place as a share of the world, and "off" how far the spot is from the middle of the view, 1 in the corners. */
vec3 inHaze(vec3 seen, vec2 at, float off) {
  // Pixels from the rim of the world, and below 0 inside of it
  vec2 over = max(-at, at - 1.0) * uWorld;
  float beyond = max(over.x, over.y);
  vec3 air = mix(${light(haze.rim)}, ${light(haze.color)}, 1.0 - exp(-abs(beyond) / ${float(haze.thin)}));
  air = mix(air, ${light(haze.deep)}, 1.0 - exp(-max(beyond, 0.0) / ${float(haze.fades)}));
  // Closer up it draws back to the rim, so nothing of it is left on a flat map.
  float thick = beyond > 0.0 ? 1.0 : mix(exp(beyond / (${float(haze.over)} * uRim)), exp(beyond / (${float(haze.wide)} * uRim)), ${haze.veil.toFixed(2)});
  thick = max(thick, ${haze.far.toFixed(2)} * uRim * smoothstep(0.3, 1.0, off));
  return mix(seen, toSrgb(air * daylight(at.x)), thick);
}
void main() {
  vec2 off = (vAt - 0.5) * uView;
  // Where the spot is on the targets
  vec2 on = 0.5 + flatten(off) / uSheet;
  vec3 lit;
  if (uSharpen > 0.0) {
    vec2 one = 1.0 / vec2(textureSize(uSurface, 0));
    lit = textureLod(uSurface, on, 0.0).rgb;
    vec3 a = textureLod(uSurface, on - vec2(one.x, 0.0), 0.0).rgb;
    vec3 b = textureLod(uSurface, on + vec2(one.x, 0.0), 0.0).rgb;
    vec3 c = textureLod(uSurface, on - vec2(0.0, one.y), 0.0).rgb;
    vec3 d = textureLod(uSurface, on + vec2(0.0, one.y), 0.0).rgb;
    lit = clamp(lit + (lit * 4.0 - a - b - c - d) * uSharpen, min(min(a, b), min(c, d)), max(max(a, b), max(c, d)));
  } else lit = pixelOf(uSurface, on).rgb;
  vec2 at = uArea.xy + on * uArea.zw;
  float across = at.x;
  float night = nightAt(across);
  // Eyes see less color in the dark. Not much less, or nobody could tell the countries apart.
  lit = mix(lit, vec3(dot(lit, vec3(0.2126, 0.7152, 0.0722))), 0.12 * night);
  vec4 air = uAir > 0.0 ? textureLod(uHaze, on, 0.0) : vec4(0.0);
  // The moon throws hardly any shadows, but fires reach farther in the dark.
  lit *= daylight(across) * (1.0 - air.a * (1.0 - 0.55 * night) * ${shade});
  lit = shoulder(inFire(lit, air.rgb * mix(0.35, 0.55, night)));
  vec4 drawn = pixelOf(uDrawing, on);
  vec3 seen = toSrgb(lit) * (1.0 - min(drawn.a, 1.0)) + drawn.rgb;
  if (uRim > 0.0) seen = inHaze(seen, at, length(off) / (0.5 * length(uView)));
  // The corners get 18% less light. To the eye that is 8%: enough to lead it to the middle, and nothing gets lost there.
  vec2 away = vAt * 2.0 - 1.0;
  seen *= pow(1.0 - 0.18 * uPost * smoothstep(0.35, 1.0, dot(away, away) * 0.5), 1.0 / 2.4);
  // Half a step up or down, always the same for a pixel. Without it, dusk and the deep sea would show steps.
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  color = vec4(seen + grain / 255.0, 1.0);
}
`);
