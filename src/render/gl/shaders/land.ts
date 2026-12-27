import { bands, biomes, bytesOf, middleLight, mud, occupied, oklab, palette, patches, plainLand, rock, rockyDesert, snow, toLinear, turning, type Seasons } from '../../../../data/mapLook';
import { climateGlsl, snowThins } from '../../../../data/map/climate';
import { detailGlsl } from '../detail';
import { areaVertex, companded, ground, program, sky, view } from './common';

const f = (value: number): string => (Number.isInteger(value) ? `${value}.0` : String(value));
const vec3 = (parts: readonly number[]): string => `vec3(${parts.map((part) => part.toFixed(4)).join(', ')})`;
/** A color of the screen as linear light. */
const light = (color: string): string => vec3(bytesOf(color).map((part) => toLinear(part / 255)));
const [, plainA, plainB] = oklab(plainLand);
const { abroad, betweenTrees, coastal, onPale, red, redCoast, underCrowns } = bands;
const { underTrees, dry } = snowThins;

/* The colors never change while the game runs, so they are a part of the program and nobody has to hand them over. */

const year = ({ spring, summer, autumn, winter }: Seasons): string => `mat4x3(${[spring, summer, autumn, winter].map(light).join(', ')})`;
/** From the grass of winter to that of spring. */
const turned = ({ spring, winter }: Seasons): string => `(${light(spring)} - ${light(winter)})`;
const weights = ['a.x', 'a.y', 'a.z', 'a.w', 'b.x', 'b.y', 'b.z', 'b.w'];
const sumOf = (part: (name: (typeof biomes)[number]) => string): string => biomes.map((name, i) => `${weights[i]} * ${part(name)}`).join('\n    + ');

/**
 * Where exactly a wood ends, which the pictures are too coarse to say. The trees of shaders/scenery.ts ask the same, so they stand
 * on the dark ground and nowhere else. `at` is a place on the map of the whole world, and `texel` map units under a pixel.
 */
export const woodland = `
uniform sampler2D uNoise;
float woodOf(float woods, vec2 at, float texel) {
  float level = max(log2(texel * 512.0 / 260.0), 0.0);
  float spots = textureLod(uNoise, at / 260.0, level).r * 0.65 + textureLod(uNoise, at / 71.0 + 0.4, level + 1.87).r * 0.35;
  return smoothstep(0.34, 0.56, woods + (spots - 0.5) * 0.7);
}
`;

/** What grows there by itself: what \`palette\` says for the season, where \`a\` and \`b\` are how much of each biome there is. */
export const growth = `
/** The warmest day of the year at a spot, by how warm it is there today. */
float warmestAt(vec4 climate, float degrees, float day) {
  float swing = climate.g * 60.0 - 30.0;
  return degrees + swing * cos(6.2831853 * (day - 28.0) / 365.0) + abs(swing);
}
vec4 seasonsAt(vec4 climate, float degrees, float warmest, float day) {
  float rising = smoothstep(-0.3, 0.3, sin(6.2831853 * (day - 28.0) / 365.0) * sign(climate.g - 0.5));
  float full = min(${f(turning.summer)} + ${f(turning.late)} * (1.0 - rising), warmest - ${f(turning.below)});
  float summer = smoothstep(full - ${f(turning.steps)}, full, degrees);
  float coldest = warmest - 2.0 * abs(climate.g * 60.0 - 30.0);
  float bare = min(max(${f(turning.bare[0])}, coldest + ${f(turning.mild.near)}), ${f(turning.mild.most)});
  float winter = (1.0 - smoothstep(bare, max(${f(turning.bare[1])} - ${f(turning.early)} * rising, bare + ${f(turning.mild.green)}), degrees)) * (1.0 - summer);
  float rest = 1.0 - summer - winter;
  return vec4(rest * rising, summer, rest * (1.0 - rising), winter);
}
vec3 grown(vec4 a, vec4 b, vec4 season, float tropical) {
  vec3 leaves = mix(${year(palette.broadleaf)} * season, ${light(turning.rainforest)}, tropical);
  return ${sumOf((name) => (name === 'broadleaf' ? 'leaves' : `(${year(palette[name])} * season)`))};
}
vec3 snowed(vec4 a, vec4 b) {
  return ${sumOf((name) => light(palette[name].snow))};
}
`;

/**
 * The land: what grows there, and whose it is. The color of a country goes into the plain color of the land in OKLab, and light
 * falls on both afterward. So a shaded slope is the same country in the shade, and not a darker paint.
 */
export const landProgram = () => program('land', areaVertex, `
in vec2 vAt;
flat in int vValue;
uniform sampler2D uSlopes;
uniform sampler2D uHeights;
uniform sampler2D uBiomesA;
uniform sampler2D uBiomesB;
uniform sampler2D uClimate;
uniform sampler2D uHorizon;
uniform sampler2D uCoast;
uniform mediump sampler2DArray uDetail;
uniform sampler2D uInset;
uniform vec4 uInsetArea;
uniform sampler2D uField;
uniform sampler2D uDistance;
uniform sampler2D uRegions;
uniform sampler2D uCountries;
uniform vec4 uFieldArea;
uniform vec4 uTint;
uniform vec2 uEdge;
uniform vec3 uWash;
uniform float uPull;
uniform float uBand;
uniform float uRelief;
uniform vec4 uReady;
uniform float uLayers;
uniform vec4 uStripes;
/** What a map mode says: a color in OKLab and how much of it counts, for each province, and in the second row what it was before. */
uniform sampler2D uLenses;
/** 1 while there is one, and how far it has come up. */
uniform vec2 uLens;
/** How much of the wood stands there as trees. The crowns in the ground below make way for them. */
uniform float uTrees;
/** 1 for the land below all provinces and countries, which only shows where none of them reaches: at some coasts. */
uniform float uUnder;
uniform sampler2D uOwner;
${woodland}${view}${sky}${companded}${ground}${climateGlsl}${growth}${detailGlsl}
out vec4 color;
/**
 * Soft noise: a share x of the land is below x. Its largest spots are an eighth of \`across\`, and it goes down to the pixels. The picture
 * repeats after \`across\` map units, so each one that is read lies turned by another angle, and nobody finds the rows.
 */
float spots(float across, vec2 turn, vec2 off) {
  vec2 at = vAt + uOrigin;
  return textureLod(uNoise, vec2(at.x * turn.x - at.y * turn.y, at.x * turn.y + at.y * turn.x) / across + off, log2(uTexel * 512.0 / across)).r;
}
/**
 * Which of its smaller pictures to read, for one of the whole world. The card finds that out by itself as well, but not after a
 * return, and without that one all land would be worked out twice.
 */
float levelIn(sampler2D picture) { return log2(uTexel * float(textureSize(picture, 0).x) / uMap.x); }
/** Whether a province or a country lies over this spot and around it. */
bool isCovered() {
  vec2 at = (vAt - uFieldArea.xy) / uFieldArea.zw, one = 1.5 / vec2(textureSize(uOwner, 0));
  return max(max(textureLod(uOwner, at + one, 0.0).r, textureLod(uOwner, at - one, 0.0).r),
    max(textureLod(uOwner, at + vec2(one.x, -one.y), 0.0).r, textureLod(uOwner, at + vec2(-one.x, one.y), 0.0).r)) < 0.999;
}
/** Heights of ridges and gullies, made of noise. */
float gully(vec2 off) { return -abs(textureLod(uNoise, (vAt + uOrigin + off) / 143.0, log2(uTexel * 512.0 / 143.0)).r - 0.5); }
/** Which of the layers stand higher where two meet. Trees reach over a field, and all else only gives the line some teeth. */
float reach(int layer, float top) { return layer < 2 ? top : layer == 2 ? 0.4 : 0.3 + 0.2 * top; }
/** By how much a slope is made steeper. */
float raised(float slope) { return uRelief * pow(slope * slope + 0.000009, -0.15); }
/**
 * Red gets deeper instead of pink: from a certain light on, a red can only be pale if it is nearly gray, or turns to the color of clay. What it loses in color it
 * gives back by being darker. Oranges and all other hues stay as they are.
 */
vec3 noPink(vec3 lab) {
  float strong = max(length(lab.yz), 0.0001);
  float red = smoothstep(0.5, 0.8, lab.y / strong);
  float excess = max(strong - 0.028 + 0.016 * smoothstep(0.6, 0.78, lab.x) - 1.35 * max(0.575 - lab.x, 0.0), 0.0) * red;
  float cut = 0.85 * excess / strong;
  return vec3(lab.x - excess, lab.y * (1.0 - cut), lab.z * (1.0 - cut * (lab.z > 0.0 ? 0.4 : 1.0)));
}
/** The color of a map mode over the land. The land below only makes it a little lighter or darker, so that woods and fields still show. */
vec3 lensed(vec3 lab, vec3 soil, vec4 lens) {
  return mix(lab, vec3(lens.x + 0.3 * clamp(soil.x - 0.6, -0.25, 0.12), lens.yz + 0.12 * soil.yz), lens.a);
}
void main() {
  if (uUnder > 0.5 && isCovered()) { color = ground(vec3(0.05, 0.06, 0.04), 1.0); return; }
  vec2 uv = (vAt + uOrigin) / uMap;

  vec4 climate = textureLod(uClimate, uv, levelIn(uClimate));
  float root = textureLod(uHeights, uv, levelIn(uHeights)).r;
  float meters = root * root * 9000.0;
  float degrees = degreesAt(climate, meters, uDay);
  float warmest = warmestAt(climate, degrees, uDay);

  /* ---------- What grows there ---------- */

  float level = levelIn(uBiomesA);
  vec4 a = textureLod(uBiomesA, uv, level);
  vec4 b = textureLod(uBiomesB, uv, level);
  float coldest = (climate.r - abs(climate.g - 0.5)) * 60.0 - 30.0;
  // No plain is of one color: soil, dew and grass differ from place to place.
  float large = spots(2300.0, vec2(0.9553, 0.2955), vec2(0.13, 0.71));
  float small = clamp((spots(371.0, vec2(0.6216, -0.7833), vec2(0.37, 0.19)) + spots(227.0, vec2(0.8253, 0.5646), vec2(0.05, 0.83)) - 1.0) * 0.75 + 0.5, 0.0, 1.0);
  // Where grass turns into sand, the picture has a line as if drawn with a ruler. In life one reaches into the other for days of a march.
  if (coldest > 6.0 && b.x + b.y + a.w > 0.3) {
    vec2 lost = (vec2(large, spots(1130.0, vec2(-0.4161, 0.9093), vec2(0.6, 0.27))) - 0.5) * vec2(60.0, 130.0);
    vec2 to = uv + lost / uMap;
    float dry = smoothstep(0.3, 0.8, b.x + b.y + a.w);
    a = mix(a, textureLod(uBiomesA, to, level), dry);
    b = mix(b, textureLod(uBiomesB, to, level), dry);
  }
  float sum = max(dot(a, vec4(1.0)) + dot(b, vec4(1.0)), 0.01);
  a /= sum;
  b /= sum;
  float near = 1.0 - smoothstep(0.45, 1.6, uPixel);
  float woods = a.x + a.y;
  // High up it is too cold for trees, which the picture is too coarse to say. What stands there instead is as in the far north.
  float bare = woods * smoothstep(900.0, 1500.0, meters) * (1.0 - smoothstep(9.0, 12.5, warmest));
  a.xy *= 1.0 - bare / max(woods, 0.001);
  b.z += bare;
  woods -= bare;
  // Close up, one pixel of these pictures is as large as a town. There noise says where a wood ends.
  float fine = small;
  if (near > 0.0) {
    fine = mix(small, spots(97.0, vec2(-0.2272, 0.9738), vec2(0.4, 0.7)), 0.55 * near);
    float now = mix(woods, woodOf(woods, vAt + uOrigin, uTexel), near);
    float open = (1.0 - now) / max(1.0 - woods, 0.001);
    if (woods > 0.001) a.xy *= now / woods;
    if (woods < 0.999) { a.zw *= open; b *= open; }
    woods = now;
  }
  vec4 season = seasonsAt(climate, degrees, warmest, uDay);

  /* ---------- How it lies ---------- */

  // On plains the picture has more noise than hills, so there a smoother level of it counts.
  float hill = levelIn(uSlopes);
  vec2 rise = open2(textureLod(uSlopes, uv, hill + 2.0).rg, 0.06);
  rise = mix(rise * 0.45, open2(textureLod(uSlopes, uv, hill).rg, 0.06), smoothstep(0.01, 0.045, length(rise))) * uReady.x;
  float slant = length(rise);
  // Europe has ridges and valleys that water has worn, in a picture that is four times as fine. It only holds what they add, and
  // nothing at its rim, so nobody sees where it begins.
  float finer = 0.0;
  if (uReady.w > 0.0) {
    vec2 inset = (vAt + uOrigin - uInsetArea.xy) / uInsetArea.zw;
    finer = uReady.w * step(max(abs(inset.x - 0.5), abs(inset.y - 0.5)), 0.5);
    if (finer > 0.0) {
      float sharp = log2(uTexel * float(textureSize(uInset, 0).x) / uInsetArea.z);
      vec2 folds = open2(textureLod(uInset, inset, sharp).rg, 0.12);
      // Close up, the smallest folds are as strong as the ridges they lie on, like crumpled paper. So the large ones get more, and the small ones less.
      if (near > 0.0) folds = mix(folds, open2(textureLod(uInset, inset, max(sharp, 0.0) + 2.0).rg, 0.12) * 1.8, 0.3 * near);
      rise += folds * finer;
    }
  }
  // Elsewhere, close up, one pixel of the slopes is as wide as a valley. Ridges and gullies of noise go between, the more the steeper it is.
  if (near > 0.0 && slant > 0.012) {
    float here = gully(vec2(0.0));
    // The steppe has gullies of its own in the detail, and both together would only be noise.
    rise += vec2(gully(vec2(0.7, 0.0)) - here, gully(vec2(0.0, 0.7)) - here) * near * smoothstep(0.012, 0.09, slant) * 0.8 * (1.0 - 0.75 * finer) * (1.0 - 0.8 * a.w);
  }
  // Rock shows on whole mountainsides, and not only where one pixel is steep.
  float steep = length(rise);
  slant = mix(slant, steep, 0.5);
  vec4 around = mix(vec4(0.0, 0.0, 1.0, 0.5), textureLod(uHorizon, uv, levelIn(uHorizon)), uReady.y);
  float ridge = (around.a - 0.5) * 2.0;
  // Nothing covers the rock of dry mountains, so it begins on lower and gentler slopes.
  float arid = smoothstep(0.3, 0.8, b.x + b.y + 0.6 * a.w);
  float rocks = smoothstep(0.05 - 0.02 * arid, 0.15 - 0.04 * arid, slant + (small - 0.5) * 0.05 + max(ridge, 0.0) * 0.06)
    * smoothstep(500.0 - 300.0 * arid, 1700.0 - 700.0 * arid, meters + (large - 0.5) * 500.0);
  // High up a wood is thin, and the ridges stand out of it.
  float high = smoothstep(1300.0, 1800.0, meters);
  rocks *= 0.9 - woods * mix(0.7, 0.3, high);

  /* ---------- Close up: crowns of trees, plots of farms, dunes and crags ---------- */

  float close = uReady.z * (1.0 - smoothstep(0.6, 2.1, uPixel));
  // How well single trees can be seen
  float single = 1.0 - smoothstep(0.35, 0.8, uPixel);
  // Where the ground leans because of what is on it, how light that is, how high it stands, and what grows on a plot of farmland
  vec2 lean = vec2(0.0);
  float tone = 1.0, top = 0.4, plot = 0.4, hedge = 0.0;
  vec2 place = vec2(0.0);
  if (close > 0.0) {
    float share[9] = float[9](a.x, a.y, a.z, a.w, b.x, b.y, b.z, b.w, 0.0);
    // The three strongest
    ivec3 which = ivec3(8);
    vec3 most = vec3(rocks, -1.0, -1.0);
    for (int i = 0; i < 8; i++) {
      float much = share[i] * (1.0 - rocks);
      if (much > most.x) { most = vec3(much, most.xy); which = ivec3(i, which.xy); }
      else if (much > most.y) { most.yz = vec2(much, most.y); which.yz = ivec2(i, which.y); }
      else if (much > most.z) { most.z = much; which.z = i; }
      share[i] = 0.0;
    }
    // From higher up, where the detail is only a grain, one or two are enough. That saves a third of the work on what is on the screen most of the time.
    if (most.y < 0.05 + 0.15 * (1.0 - close)) most.y = -1.0;
    if (most.z < 0.08 + 0.4 * (1.0 - close) || uLayers < 3.0) most.z = -1.0;
    place = spotOf(uNoise, vAt + uOrigin);
    // A little sharper than the card would choose: from so high up everything is small.
    level = max(levelOf(uDetail, uTexel) - 0.4 * single, 0.0);
    vec4 first = detailOf(uDetail, vAt + uOrigin, float(which.x), place, level), second = first, third = first;
    if (most.y > 0.0) second = detailOf(uDetail, vAt + uOrigin, float(which.y), place, level);
    if (most.z > 0.0) third = detailOf(uDetail, vAt + uOrigin, float(which.z), place, level);
    // Where two meet, the higher one wins: at the edge of a wood there are single trees, and no fog of wood.
    vec3 score = most + 0.9 * vec3(reach(which.x, first.w), reach(which.y, second.w), reach(which.z, third.w)) * step(0.0, most);
    vec3 win = max(score - max(score.x, max(score.y, score.z)) + 0.16, 0.0) * step(0.0, most);
    win /= win.x + win.y + win.z;
    lean = first.xy * win.x + second.xy * win.y + third.xy * win.z;
    tone = first.z * win.x + second.z * win.y + third.z * win.z;
    top = first.w * win.x + second.w * win.y + third.w * win.z;
    float crop = which.x == 2 ? first.w : which.y == 2 ? second.w : which.z == 2 ? third.w : 0.52;
    hedge = smoothstep(0.68, 0.84, crop);
    // From here on in the order of how high it stands: plowed earth .08, meadows .4, ripe grain .68
    float grain = 1.0 - smoothstep(0.14, 0.22, crop);
    plot = 0.4 + 0.28 * grain - 0.32 * smoothstep(0.14, 0.22, crop) * (1.0 - smoothstep(0.36, 0.45, crop));
    float stones = which.x == 8 ? win.x : which.y == 8 ? win.y : which.z == 8 ? win.z : 0.0;
    share[min(which.x, 7)] += which.x < 8 ? win.x : 0.0;
    share[min(which.y, 7)] += which.y < 8 ? win.y : 0.0;
    share[min(which.z, 7)] += which.z < 8 ? win.z : 0.0;
    a = mix(a * (1.0 - rocks), vec4(share[0], share[1], share[2], share[3]), close);
    b = mix(b * (1.0 - rocks), vec4(share[4], share[5], share[6], share[7]), close);
    rocks = mix(rocks, stones, close);
    // Dunes lie on plains. On a slope they would hide the shape of the mountain, and from higher up they are only a breath.
    float calm = 1.0 - b.y * (1.0 - (1.0 - 0.8 * smoothstep(0.012, 0.05, steep)) * mix(0.3, 1.0, single));
    lean *= calm;
    tone = mix(1.0, tone, calm);
    // Rain cuts deep where land is steep. On the plain its gullies are only a breath.
    lean *= mix(1.0, 0.4 + smoothstep(0.003, 0.015, slant), a.w);
  } else {
    a *= 1.0 - rocks;
    b *= 1.0 - rocks;
  }
  woods = a.x + a.y;
  // Furrows are flat. Hedges throw a little shade, or they would be painted on the ground.
  lean *= 1.0 - (0.55 - 0.2 * hedge) * a.z;
  // Two kinds of crowns on top of each other would only be noise.
  float under = 0.65 * uTrees * woods;
  lean *= 1.0 - under;
  tone = mix(tone, 1.0, under);

  /* ---------- Its colors on this day ---------- */

  // In a mixed wood whole slopes turn yellow while others stay dark, and among the firs of the north stand birches and larches.
  float turned = min((small - 0.5) * 1.6 * min(a.x, a.y) + 0.45 * a.x * season.z * smoothstep(0.5, 0.95, small), a.x);
  vec3 base = grown(a + vec4(-turned, turned, 0.0, 0.0), b, season, smoothstep(${f(turning.tropical[0])}, ${f(turning.tropical[1])}, coldest));
  // In autumn the floor of a wood is dark, and only some of the crowns above it glow. From far away these are whole slopes.
  if (season.z * a.y > 0.0) {
    float glowing = smoothstep(0.42, 0.78, small) * mix(1.0, smoothstep(0.35, 0.75, top), single * close) * (1.0 - 0.7 * uTrees);
    base += (a.y + turned) * season.z * glowing * (${light(patches.glowing)} - ${light(palette.broadleaf.autumn)});
  }
  // In a third of the fields something stands high, and others lie bare: ripe grain in summer, young corn in spring, stubble in autumn.
  float farmed = close * a.z;
  // From a little higher up the plots melt into one land, or it would look like the coat of a soldier.
  float quilt = mix(0.26, 0.42, 1.0 - smoothstep(0.2, 0.36, uPixel));
  tone = mix(tone, 1.0, a.z * (1.0 - quilt * 1.7) * (1.0 - hedge));
  if (farmed > 0.0) {
    vec3 tall = (${light(patches.ripe)} * season.y + ${light(patches.young)} * season.x + ${light(patches.stubble)} * (season.z + season.w));
    vec3 lying = mix(${light(patches.ploughed)}, ${light(patches.meadow)}, 0.45 * season.y);
    base = mix(base, tall, quilt * farmed * smoothstep(0.5, 0.6, plot) * (1.0 - hedge));
    base = mix(base, lying, quilt * farmed * (1.0 - smoothstep(0.2, 0.3, plot)));
    // Winter grain comes up in October. It is the only fresh green then, so a few plots of it are enough.
    float sown = smoothstep(0.34, 0.37, plot) * (1.0 - smoothstep(0.42, 0.45, plot)) * season.z;
    base = mix(base, ${light(patches.sown)}, 1.5 * quilt * farmed * sown * (1.0 - hedge));
    // They have the color of leaves and not of the field, or they would be lumps of earth. The land takes a third of the green away again, so they get it before.
    base = mix(base, ${year(palette.broadleaf)} * season * (vec3(0.7, 1.3, 0.6) * (season.x + season.y) + vec3(1.0) * season.z + vec3(0.5, 0.64, 0.8) * season.w), (0.2 + 1.7 * quilt) * farmed * hedge);
  }
  // Rock of dry land is the color of clay and dust, and not the gray of the Alps.
  base += ${year(rock)} * season * rocks * mix(vec3(1.0), ${light(rockyDesert)} / ${light(rock.summer)}, arid);
  // Where winters are mild, grass stays green all year.
  base += (a.z * ${turned(palette.fields)} + a.w * ${turned(palette.steppe)}) * season.w * 0.6 * smoothstep(2.0, 8.0, coldest);
  base *= 1.0 + (large - 0.5) * 0.26 + (small - 0.5) * 0.2;

  /* ---------- Mud and snow ---------- */

  float north = clamp(rise.y * 10.0, 0.0, 1.0);
  // Trees hide some of it, but from the air a wood in January is a wood in frost, and not one of June.
  float most = (1.0 - ${f(underTrees)} * a.x * 0.3) * (1.0 - ${f(dry)} * climate.a);
  float white = snowOn(degrees, large, fine, north, a.x * 0.3, climate.a);
  // Where it melts it lies in patches, longest in hollows and furrows. A thin veil of it would only look like a pale stain.
  // From far away the patches are smaller than a pixel, and only then it is a veil.
  if (white > 0.001 && white < 0.999 * most) {
    float patchy = (spots(151.0, vec2(0.3624, 0.9320), vec2(0.21, 0.47)) * 0.55 + spots(47.0, vec2(-0.7986, 0.6018), vec2(0.77, 0.09)) * 0.45 - 0.5) * 1.5 + 0.5;
    // Clods stand out of it first, dark plots before pale ones, and what leans to the south before the rest.
    float stands = mix(top, max(plot, 0.95 * hedge), a.z);
    patchy += close * ((stands - 0.4) * 0.9 + (0.4 - plot) * 0.7 * a.z - lean.y * 0.35) + ridge * 0.12 + rise.y * -2.0;
    float soft = mix(0.16, 0.5, smoothstep(1.8, 5.0, uPixel));
    white = most * smoothstep(-soft, soft, white / most * (1.0 + 2.0 * soft) - soft - patchy);
  }
  // Where it never gets warm, high up, some of it lies all summer.
  float summit = smoothstep(700.0, 1600.0, meters);
  white = max(white, (1.0 - smoothstep(3.5 * summit - 1.0, 7.0 * summit, warmest + (fine - 0.5) * 7.0 - north * 1.5))
    * mix(0.9, 0.7 * smoothstep(0.5, 0.75, fine * 0.7 + steep * 3.0), climate.a));
  float wet = mudOn(degrees, white, climate.b) * smoothstep(0.25, 0.75, small * 0.6 + large * 0.4 + 0.12);
  vec3 earth = (a.z * ${light(mud.fields!)} + (a.w + b.w) * ${light(mud.steppe!)} + a.y * ${light(mud.broadleaf!)}) / max(a.z + a.w + b.w + a.y, 0.001);
  base = mix(base, earth, min(wet, 1.0) * 0.7 * (1.0 - a.x));
  // Where it melts, the ground is dark and wet between the patches.
  base = mix(base, ${light(snow.wetEdge)}, 0.35 * smoothstep(0.02, 0.3, white) * (1.0 - smoothstep(0.3, 0.75, white)));
  vec3 crag = mix(${light(snow.peak)}, ${light(rock.snow)}, smoothstep(0.12, 0.3, steep));
  vec3 cover = mix(snowed(a, b) + crag * rocks, crag, smoothstep(1800.0, 2800.0, meters));
  if (close > 0.0 && white > 0.01) {
    // It lies between the trees first, and their tops, hedges and the edges of rocks stay darker.
    float crown = smoothstep(0.15, 0.4, top);
    vec3 dusted = mix(${light(snow.crown)}, ${light(palette.fields.snow)}, 0.5 * smoothstep(0.55, 0.9, top));
    cover = mix(cover, mix(${light(palette.fields.snow)} * 0.85, dusted, crown) * (woods + rocks * 0.8) + cover * max(1.0 - woods - rocks, 0.0), close * single * woods);
    white *= 1.0 - close * max(max(single * woods * crown * mix(0.6, 0.15, white), 1.05 * quilt * hedge * a.z), rocks * 0.45 * smoothstep(0.5, 0.85, top));
    // The wind has packed it into drifts. What is below them shows a little: the furrows of a field, and whose plot it is.
    float drifts = white * (1.0 - woods) * (1.0 - 0.5 * rocks);
    if (drifts > 0.1) {
      vec4 drift = detailOf(uDetail, vAt + uOrigin, 9.0, place, level);
      lean = mix(lean, lean * 0.25 + drift.xy * 0.5, drifts);
      tone = mix(tone, 1.0 + (tone - 1.0) * 0.3 + (drift.z - 1.0) * 0.7, drifts);
      cover *= 1.0 + (smoothstep(0.15, 0.6, plot) - 0.5) * 0.09 * close * a.z;
    }
    tone = mix(tone, 1.0, mix(0.7, 0.2, single) * white * woods);
  }
  // Woods in frost are darker where firs stand closest, or half of Russia would be one gray plain.
  cover *= 1.0 - woods * (0.12 + 0.42 * (large - 0.5) + 0.6 * (small - 0.5));
  // Clearings and the crowns with the most snow on them are as white as fields, so that a wood in January is not one slab. From
  // farther away they are only a breath without an edge, or half of Russia would wear the coat of a soldier.
  cover = mix(cover, ${light(palette.fields.snow)} * 0.92, mix(0.34, 0.7, near) * woods * smoothstep(mix(0.3, 0.55, near), mix(1.05, 0.85, near), small * 0.65 + fine * 0.35));
  base = mix(base, cover * mix(1.0, 0.86 + 0.28 * small, 0.7), white);

  /* ---------- Whose it is ---------- */

  vec3 lab = toOklab(base), soil = lab;
  vec4 region = texelFetch(uRegions, ivec2(vValue, 0), 0);
  vec4 country = texelFetch(uCountries, ivec2(int(region.r * 255.0 + 0.5), 0), 0);
  vec2 there = (vAt - uFieldArea.xy) / uFieldArea.zw;
  vec4 field = textureLod(uField, there, 0.0);
  vec2 away = textureLod(uDistance, there, 0.0).rg * uWash.x;
  // The strong band: 1 on a border. The same along the coast, as in old atlases: an island has no other border that could say
  // whose it is.
  float inland = open1(textureLod(uCoast, uv, levelIn(uCoast)).r, 24.0) / uPixel;
  float border = 1.0 - smoothstep(0.6, 0.99, field.r);
  float edge = max(border, 0.75 * (1.0 - smoothstep(0.0, uBand * 0.7, inland)));
  // A little red turns green land to leather and snow to candy, so of red they take less than of other colors.
  float reddish = smoothstep(0.5, 0.8, country.y / max(length(country.yz), 0.0001));
  // A desert stays a desert, whoever has it.
  float desert = min(b.y + rocks * arid, 1.0) * (1.0 - white);
  // The soft one behind it, wider at borders than at coasts
  float narrow = mix(1.0, 0.7, white);
  float soft = max(1.0 - smoothstep(0.0, narrow, away.x / uWash.x), 0.85 * (1.0 - smoothstep(0.0, 0.6 * narrow, inland / uWash.x)) * mix(1.0, ${f(redCoast)} * (1.0 - 0.6 * desert), reddish * (1.0 - white)));
  // Wine makes brown out of green. Only from far away, where nobody sees single fields, it may show in all of its land.
  float plum = reddish * smoothstep(0.02, -0.01, country.z);
  float wine = plum * mix(0.12, 0.6, smoothstep(1.4, 3.5, uPixel));
  soft *= 1.0 - 1.25 * (plum * 0.6 - wine) * (1.0 - white);
  float rim = 1.0 - smoothstep(0.0, uWash.z, away.y);
  // From here on the land itself has to say what it is, and a country shows in its bands: all fields of Germany would be ice.
  float nearer = 1.0 - smoothstep(0.35, 1.0, uPixel);
  // Bare rock high up is gray, whoever has it, except right at a border.
  float crags = rocks * high * (1.0 - white);
  // The borders of states are inked on snow, so nobody has to look far for whose it is, and in a red country always, because its land
  // shows so little of it. On white not much of it is enough: more would be a net that is stronger than the front.
  float inked = mix(max(0.36 * (reddish - 0.8 * plum + wine), 0.5 * nearer) * (1.0 - 0.4 * desert), mix(0.26, 0.42, nearer), white);
  float hold = max(border, max(max(edge, soft * uWash.y), inked * rim * rim) * (1.0 - 0.75 * crags));
  // Inside, the land has its own color, only that the kinds of land differ a little less. Snow stays white: there the country is
  // in its bands and lines.
  const vec2 plain = vec2(${f(plainA)}, ${f(plainB)});
  // What they have in common is the green of summer. In autumn and winter there is none of it, so there the land keeps its own.
  vec2 shown = mix(uTint.zw, vec2(0.95), 0.9 * (season.z + season.w));
  vec2 own = mix(plain * shown.y + (lab.yz - plain) * shown.x, lab.yz, max(white, desert));
  float pale = smoothstep(0.5, 0.68, lab.x);
  // A wood in frost is gray and half dark, so it can take more of a color than the white fields around it.
  float dye = (uTint.x + uEdge.y * rim) * (1.0 - 0.25 * woods) * (1.0 - 0.2 * pale) * (1.0 - mix(0.28, 0.5, reddish) * white * (1.0 - 0.8 * woods * reddish)) * (1.0 - 0.8 * crags);
  dye *= (1.0 - reddish * (0.1 + 0.16 * pale + 0.2 * woods * (1.0 - white))) * (1.0 - 0.8 * desert) * (1.0 - 0.45 * reddish * white * woods);
  // A dark blue needs more of itself to be seen on a green meadow.
  dye *= 1.0 + 0.6 * (1.0 - 0.6 * nearer) * smoothstep(0.0, 0.05, -country.z) * smoothstep(0.5, 0.38, country.x) * (1.0 - 0.7 * white);
  // Blue over young green would be the color of a lagoon.
  dye *= 1.0 + 0.35 * (1.0 - 0.6 * nearer) * smoothstep(0.02, 0.06, -lab.y) * smoothstep(0.0, 0.04, -country.z) * (1.0 - white);
  // Red over green is only mud, and over straw it is brick. So red keeps to its bands, and the land has the color of its season.
  dye *= 1.0 - (reddish - wine) * (1.0 - white) * min(dot(season, vec4(${red.map(f).join(', ')})) + 0.2 * woods + 0.4 * desert, 0.95);
  // The breath of a red on snow is ivory, because a paler red is only pink. A wood in frost gets the same, and looks like bare twigs.
  // Over fields and steppe it is the red of clay: brick on gold would be salmon.
  float clay = reddish * mix(smoothstep(0.0, 0.03, country.z), 0.6, white);
  vec2 breath = mix(country.yz * mix(vec2(1.0), vec2(0.8, 1.2), clay), length(country.yz) * vec2(0.38, 0.92), reddish * white);
  // Fields of snow deep inside a red country would say nothing of whose they are.
  float ivory = reddish * white * (1.0 - 0.6 * woods);
  dye = max(dye, 0.17 * ivory);
  // Along a coast it takes the hue of its country, but hardly gets darker, because the sea beside it is dark.
  // Only a red does, or it would be pink.
  float shore = (1.0 - smoothstep(0.0, 0.6 * uWash.x, inland)) * (1.0 - border) * (1.0 - 0.6 * reddish);
  vec3 deep = vec3(lab.x + (country.x - ${f(middleLight)}) * uTint.y * (1.0 - ${f(coastal.keeps)} * shore) * (1.0 + 0.9 * wine) * (1.0 - 0.9 * white) * (1.0 - 0.6 * desert) * (1.0 - 0.35 * arid) * (1.0 - 0.8 * crags) - 0.012 * ivory, own * (1.0 - dye) + breath * dye);
  // Yellow land of a yellow country would shine like mustard.
  deep.yz /= 1.0 + 6.0 * max(length(deep.yz) - 0.062, 0.0);
  // Color on white or on sand would be pastel, so there the bands are as deep as ink.
  vec3 rimmed = vec3(mix(lab.x, country.x, mix(uPull * (1.0 - ${f(coastal.keeps)} * shore), ${f(onPale)}, max(white, desert))), own * 0.2 + country.yz * uEdge.x * (1.0 + ${f(betweenTrees - 1)} * uTrees * woods * (1.0 - white)));
  // On snow the color ends sooner than the shade, or there would be pink between red and white.
  vec3 whose = vec3(mix(deep.x, rimmed.x, pow(hold, mix(0.7 - 0.2 * reddish, 1.0, white))), mix(deep.yz, rimmed.yz, pow(hold, 1.0 + 0.6 * white)));
  // Between trees one sees the floor of the wood, which is dark. Bright red under green crowns would only flicker.
  whose *= 1.0 - vec3(${f(underCrowns[0])}, ${f(underCrowns[1])}, ${f(underCrowns[1])}) * uTrees * woods * hold * (1.0 - white);
  // Land outside the war steps back, but it is no less alive.
  lab = mix(vec3(lab.x - 0.02, lab.yz * ${f(abroad)}), whose, country.a);
  // Sun on the last few steps before the water
  lab.x += max(${f(coastal.light)} - lab.x, 0.0) * ${f(coastal.share)} * (1.0 - smoothstep(0.25 * ${f(coastal.wide)}, ${f(coastal.wide)}, inland)) * (1.0 - white) * (1.0 - 0.35 * reddish);
  // Occupied land: stripes in the color of the country it belongs to. They keep their size on the screen, and stay on the land
  // while the map moves. When zooming in makes too much room between them, new ones come up in the middle.
  int home = int(region.b * 255.0 + 0.5);
  // They fade out toward the next country, where the color of the owner has to be clear.
  if (home > 0) {
    float zoom = log2(uStripes.x * uPixel);
    float apart = exp2(floor(zoom) + 1.0);
    float across = (vAt.x + vAt.y) * 0.7071 / apart;
    vec2 off = abs(fract(vec2(across + 0.5, across)) - 0.5) * apart / uPixel;
    // On snow they are thin and dark, as if they were engraved. Wide pale ones would be pink.
    float thick = uStripes.y * mix(0.5, 0.22, white);
    vec2 stripe = 1.0 - smoothstep(vec2(thick - 0.7), vec2(thick + 0.7), off);
    vec3 theirs = texelFetch(uCountries, ivec2(home, 0), 0).xyz;
    float lies = max(stripe.x, stripe.y * (1.0 - smoothstep(0.35, 0.95, fract(zoom)))) * region.a * (1.0 - ${f(occupied.clear)} * border);
    lab.x = mix(lab.x - uStripes.w * lies, theirs.x, 0.45 * lies * white);
    lab.yz = mix(lab.yz, own * 0.5 + theirs.yz * max(uTint.x, 0.6), lies * uStripes.z);
  }
  if (uLens.x > 0.0) {
    ivec2 at = ivec2(vValue, 0);
    lab = mix(lensed(lab, soil, texelFetch(uLenses, at + ivec2(0, 1), 0)), lensed(lab, soil, texelFetch(uLenses, at, 0)), uLens.y);
  }
  // The grain of the land goes on top of the colors of countries, so it is as crisp along a border as inside.
  base = max(fromOklab(noPink(lab)), vec3(0.0)) * mix(1.0, tone, close);

  /* ---------- Light ---------- */

  // Hills are hardly to be seen from so high above, so gentle slopes are made much steeper, and steep ones less so.
  // Dry mountains have no woods, snow or meadows that would show their shape, so there the light has to say all of it.
  float barren = min(b.x + b.y + 0.6 * a.w + rocks, 1.0) * (1.0 - white) * smoothstep(150.0, 700.0, meters);
  base *= 1.0 - 0.3 * barren * smoothstep(0.03, 0.14, steep);
  // Ridges are paler and valleys deeper, so that one sees at once which of two slopes goes up.
  base *= 1.0 + clamp(ridge * 2.0, -0.38, 0.3) * near * smoothstep(0.02, 0.07, slant) * (1.0 - 0.6 * white);
  vec3 normal = normalize(vec3(-rise * raised(steep) * (1.0 + 1.5 * barren) + lean * close * 0.85, 1.0));
  float wall = mix(around.r, around.g, uBearing);
  wall *= wall * 0.5;
  // Shadows reach farther than such mountains would throw them, or there would be none before the evening. From high above, a
  // range is only as wide as a finger, so there they reach farther still. Hills keep theirs, or half of all plains would be dark.
  float above = smoothstep(0.55, 1.1, uPixel) * (1.0 - smoothstep(2.2, 4.0, uPixel));
  wall *= raised(wall) * 1.6 * (1.0 + 1.5 * above * smoothstep(0.012, 0.04, wall));
  float shade = smoothstep(-0.32, 0.32, uSunTan - wall);
  float sun = max(dot(normal, uSun), 0.0) / uSun.z * mix(1.0, shade, uShadows * uReady.y * mix(0.85 * (1.0 - 0.35 * finer), 0.95, above));
  vec3 lit = base * (uSunColor * sun + uSkyColor * mix(0.5, 1.0, around.b) * (1.0 + 0.5 * ridge));

  /* ---------- What the war adds ---------- */

  // Along a front the land is scorched and trodden, so its bright line has something dark to stand on. The fire itself is not of
  // the ground, and lies above it.
  float heat = smoothstep(0.0, 0.5, field.g);
  lit *= 1.0 - mix(0.42, 0.46, white) * heat * heat;
  // The picked province, the one under the cursor, and the rest of their states
  lit = mix(lit, lit * 1.28 + vec3(0.05, 0.04, 0.015), region.g);
  color = ground(lit, 1.0);
}
`);
