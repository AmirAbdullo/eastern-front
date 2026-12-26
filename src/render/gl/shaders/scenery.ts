import { bands, palette, patches, turning } from '../../../../data/mapLook';
import { climateGlsl } from '../../../../data/map/climate';
import { ATLAS, boxes, fills, FOOT, LOOK_DOWN, type Kind } from '../sceneryAtlas';
import { companded, ground, place, program, scales, sky, view } from './common';
import { growth, woodland } from './land';
import { light } from './water';

/* What stands on the land: rails, the ground plans of towns, trees, houses and factories. */

const f = (value: number): string => (Number.isInteger(value) ? `${value}.0` : String(value));

/* ---------- What several of them need ---------- */

/** Map units that a square of the two pictures below is wide, and how far they know what is near. */
export const NEAR_SQUARE = 8;
export const NEAR_REACH = 16;
/** The same for towns, as the largest cities reach 20 map units from their middle. */
export const TOWN_REACH = 32;

/**
 * What is close to a spot. Each square of `uNear` knows the way from its middle to the closest river (r, g) and to the closest rail
 * (b, a), and that of `uTowns` the way to the closest town (r, g), its size (b), and how wide that river is (a). A river is a line
 * across that way, so whoever asks the four squares around a spot knows exactly how far away it is, though they are coarse.
 */
const near = `
uniform sampler2D uNear;
uniform sampler2D uTowns;
const float NEAR = ${f(NEAR_REACH)};
const float NEAR_TOWN = ${f(TOWN_REACH)};
/** How far a line is that comes closest to a square way from its middle, seen from from its middle. */
float beside(vec2 way, vec2 from) {
  float away = length(way);
  if (away > NEAR - 0.6) return NEAR;
  return away < 0.4 ? length(from - way) : abs(dot(from - way, way / away));
}
vec2 wayOf(vec2 stored) { return (stored * 255.0 - 128.0) / 127.0 * NEAR; }
`;

/** The snow of a place, without the patches that are smaller than a house. */
const climate = `
uniform sampler2D uClimate;
uniform sampler2D uHeights;
${climateGlsl}
`;

/* ---------- Pictures of things ---------- */

const share = (value: number, of: number): string => f(Number((value / of).toFixed(6)));
/** For the shader: where the first picture of a kind is, how many map units each is wide, and how many there are. All trees have boxes of the same size. */
const treeBox = (kind: keyof typeof fills): string => {
  const [{ x, y, wide }] = boxes[kind] as readonly [(typeof boxes)[Kind][number]];
  return `vec4(${share(x, ATLAS.width)}, ${share(y, ATLAS.height * 2)}, ${f(wide)}, ${f(boxes[kind].length)})`;
};
/** The part of its box that a tree fills. */
const treeFill = (kind: keyof typeof fills): string => `vec4(${fills[kind].map(f).join(', ')})`;
const [TREE] = boxes.spruce as readonly [(typeof boxes)[Kind][number]];

/**
 * Puts a picture on the map with its foot at `at`. As a shadow, it lies on the ground, away from the sun: a pixel that stands so
 * high on the picture throws its shadow so far. `uShade` is 1 for the pictures that are shadows.
 */
const stand = `
uniform float uShade;
out vec2 vSpot;
out float vAlpha;
/** corner goes from 0 to 1, from and size are where the picture is in the atlas. */
void standAt(vec2 at, vec2 corner, vec4 where, float wide, float alpha) {
  // What lies in front of the foot is on the ground and throws no shadow of its own.
  corner.y = mix(corner.y, min(corner.y, ${f(FOOT)} + 0.04), uShade);
  vSpot = where.xy + corner * where.zw;
  float high = (${f(FOOT)} - corner.y) * wide;
  vec2 standing = vec2((corner.x - 0.5) * wide, -high);
  vec2 lying = vec2((corner.x - 0.5) * wide, 0.0) - uSun.xy / uSun.z * high * ${f(Number((1 / Math.cos((LOOK_DOWN * Math.PI) / 180)).toFixed(4)))} * 0.8;
  // What is only a few pixels large would flicker while the map moves.
  vAlpha = alpha * smoothstep(1.5, 5.0, wide / uPixel);
  gl_Position = toScreen(at + mix(standing, lying, uShade));
}
`;

const pictureFragment = (name: string, vertex: string) => program(name, vertex, `
in vec2 vSpot;
in float vAlpha;
flat in vec3 vMain;
flat in vec3 vOther;
/** How much of the ground a thing hides. */
flat in float vClear;
flat in float vSnow;
uniform sampler2D uAtlas;
uniform float uShade;
${sky}${ground}
out vec4 color;
void main() {
  vec3 b = texture(uAtlas, vSpot + vec2(0.0, 0.5), mix(-0.5, 1.6, uShade)).rgb;
  if (uShade > 0.5) {
    // The sky still lights the shade, so it is blue and never black.
    color = ground(vec3(0.004, 0.008, 0.02), b.r * vAlpha);
    return;
  }
  vec3 a = texture(uAtlas, vSpot, -0.5).rgb;
  float cover = clamp((b.r - 0.5) * 1.35 + 0.5, 0.0, 1.0) * vAlpha * vClear;
  if (cover < 0.004) discard;
  vec2 lean = a.rg * 2.0 - 1.0;
  vec3 normal = vec3(lean, sqrt(max(1.0 - dot(lean, lean), 0.0)));
  vec3 base = mix(vOther, vMain, b.b) * a.b * 2.0;
  base = mix(base, vec3(0.76, 0.81, 0.88) * mix(0.75, 1.0, a.b * 2.0), smoothstep(0.12, 0.5, b.g * vSnow));
  // As bright as the ground when it lies flat. A side in the shade still gets light from the land around it.
  float sun = max(dot(normal, uSun) / uSun.z * 0.8 + 0.2, 0.0);
  vec3 lit = base * (uSunColor * sun + uSkyColor * mix(0.75, 1.15, normal.z));
  color = ground(lit, cover);
}
`);

/* ---------- Trees ---------- */

/** Trees in one go of the card: many small goes would be slower. */
export const BATCH = 128;
/** Map units between the first trees that come up. Between them come others at half of it, and then again. */
export const APART = 6;
export const LEVELS = 3;

/**
 * Trees stand on a grid that covers the view, row by row from north to south, so those in front cover those behind them. Nobody
 * keeps a list: each finds out by itself where it stands, whether there is a wood, and of what kind. `uGrid` is the first column and
 * row, how many columns there are, and which level is the finest one. Each second place of a level is one of the level above, so
 * the trees that are there stay when more come between them.
 */
export const treesProgram = () => pictureFragment('trees', `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 aCorner;
in float aNumber;
uniform vec4 uGrid;
uniform vec2 uCount;
uniform vec4 uGrow;
uniform float uDense;
uniform float uDark;
uniform sampler2D uBiomesA;
uniform sampler2D uBiomesB;
uniform sampler2D uCoast;
flat out vec3 vMain;
flat out vec3 vOther;
flat out float vClear;
flat out float vSnow;
${view}${sky}${place}${companded}${climate}${growth}${woodland}${near}${stand}
uvec3 mixed(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 chance(ivec3 v) { return vec3(mixed(uvec3(v + 4096)) >> 8u) / 16777216.0; }
void none() { gl_Position = vec4(-2.0, -2.0, 0.0, 1.0); vSpot = vec2(0.0); vAlpha = 0.0; vMain = vOther = vec3(0.0); vClear = vSnow = 0.0; }
void main() {
  int number = gl_InstanceID * ${BATCH} + int(aNumber);
  int columns = int(uGrid.z);
  ivec2 cell = ivec2(number % columns, number / columns);
  if (cell.y >= int(uCount.x)) { none(); return; }
  cell += ivec2(uGrid.xy);
  int level = int(uGrid.w);
  while (level > 0 && (cell.x & 1) == 0 && (cell.y & 1) == 0) { cell >>= 1; level--; }
  float apart = ${f(APART)} / float(1 << level);
  vec3 luck = chance(ivec3(cell, level * 2));
  vec3 more = chance(ivec3(cell, level * 2 + 1));
  // One after the other, each in its own time
  float come = smoothstep(more.x * 0.6, more.x * 0.6 + 0.4, uGrow[level]);
  if (come <= 0.0) { none(); return; }
  // Rows that are not quite straight. More than this up or down, and one would stand in front that belongs behind.
  vec2 at = (vec2(cell) + vec2(0.5 * float(cell.y & 1), 0.0) + (luck.xy - 0.5) * vec2(0.95, 0.8)) * apart;

  /* ---------- What grows there ---------- */

  vec2 uv = (at + uOrigin) / uMap;
  vec4 a = textureLod(uBiomesA, uv, 0.0);
  vec4 b = textureLod(uBiomesB, uv, 0.0);
  float sum = max(dot(a, vec4(1.0)) + dot(b, vec4(1.0)), 0.01);
  a /= sum;
  b /= sum;
  float root = textureLod(uHeights, uv, 0.0).r;
  float meters = root * root * 9000.0;
  vec4 climate = textureLod(uClimate, uv, 0.0);
  float degrees = degreesAt(climate, meters, uDay);
  float warmest = warmestAt(climate, degrees, uDay);
  float woods = (a.x + a.y) * (1.0 - smoothstep(900.0, 1500.0, meters) * (1.0 - smoothstep(9.0, 12.5, warmest)));
  float wood = woodOf(woods, at + uOrigin, uTexel);
  // Outside of the woods there is a tree here and there, by a field or a stream.
  float alone = 0.05 * a.z + 0.012 * a.w + 0.10 * b.x + 0.12 * b.w + 0.03 * b.z + 0.10 * woods;
  bool isAlone = luck.z > wood;
  if (isAlone && (level == 0 || luck.z - wood > alone * (1.0 - wood))) { none(); return; }
  // Close up there is room between them, so that one still sees on whose land they stand.
  if (level == 2 && more.y > uDense) { none(); return; }
  // In the middle of a wood, hardly any shadow would show between the other trees. Without most of them the wood costs half as much.
  if (uShade > 0.5 && wood > 0.8 && more.y > 0.2) { none(); return; }

  /* ---------- What is in its way ---------- */

  // The last strip before the water belongs to the beach, or a dark wood would end in a dark sea.
  if (open1(textureLod(uCoast, uv, 0.0).r, 24.0) < 2.0 + 2.5 * luck.y) { none(); return; }
  // High up, where it is steep, ridges stand out of the wood.
  if (meters > 1200.0) {
    vec2 texel = 1.0 / vec2(textureSize(uHeights, 0));
    vec2 beyond = vec2(textureLod(uHeights, uv + vec2(texel.x, 0.0), 0.0).r, textureLod(uHeights, uv + vec2(0.0, texel.y), 0.0).r);
    float steep = length(beyond * beyond * 9000.0 - meters);
    if (more.z < smoothstep(1200.0, 1700.0, meters) * smoothstep(60.0, 260.0, steep) * 0.85) { none(); return; }
  }
  ivec2 first = ivec2(floor(at / ${f(NEAR_SQUARE)} - 0.5));
  ivec2 most = textureSize(uNear, 0) - 1;
  for (int i = 0; i < 4; i++) {
    ivec2 square = clamp(first + ivec2(i & 1, i >> 1), ivec2(0), most);
    vec2 from = at - (vec2(square) + 0.5) * ${f(NEAR_SQUARE)};
    vec4 lines = texelFetch(uNear, square, 0);
    vec4 town = texelFetch(uTowns, square, 0);
    if (beside(wayOf(lines.rg), from) < town.a * 5.0 * 0.5 + 0.9 || beside(wayOf(lines.ba), from) < 1.5) { none(); return; }
    vec2 way = wayOf(town.rg) * (NEAR_TOWN / NEAR);
    if (length(way) < NEAR_TOWN - 0.6 && length(from - way) < town.b * 32.0 + 1.0) { none(); return; }
  }

  /* ---------- Which tree it is ---------- */

  vec4 season = seasonsAt(climate, degrees, warmest, uDay);
  float coldest = (climate.r - abs(climate.g - 0.5)) * 60.0 - 30.0;
  float tropical = smoothstep(${f(turning.tropical[0])}, ${f(turning.tropical[1])}, coldest);
  float needles = (a.x + 0.3 * b.z) / max(a.x + a.y + 0.3 * b.z, 0.001);
  bool isSpruce = more.z < smoothstep(0.2, 0.8, needles);
  bool isBare = !isSpruce && fract(more.z * 7.3) < season.w * 1.15 - 0.05;
  // Where there is not much rain only bushes grow.
  bool isBush = isAlone && !isSpruce && fract(more.y * 5.1) < b.x + a.w * 0.6;
  bool isGroup = !isAlone && level < 2 && fract(more.x * 9.7) < (level == 0 ? 0.92 : 0.45);
  vec4 box = isSpruce ? (isGroup ? ${treeBox('spruces')} : ${treeBox('spruce')})
    : isBush ? ${treeBox('bush')}
    : isBare ? (isGroup ? ${treeBox('bares')} : ${treeBox('bare')})
    : tropical > 0.5 && isAlone ? ${treeBox('palm')}
    : isGroup ? ${treeBox('leaves')} : ${treeBox('leafy')};
  vec4 fill = isSpruce ? (isGroup ? ${treeFill('spruces')} : ${treeFill('spruce')})
    : isBush ? ${treeFill('bush')}
    : isBare ? (isGroup ? ${treeFill('bares')} : ${treeFill('bare')})
    : tropical > 0.5 && isAlone ? ${treeFill('palm')}
    : isGroup ? ${treeFill('leaves')} : ${treeFill('leafy')};
  box.x += floor(luck.x * box.w) * ${share(TREE.size, ATLAS.width)};

  // Each has a color of its own, and in autumn some are still green while others are red already.
  vec4 only = vec4(0.0);
  vec4 nothing = vec4(0.0);
  only[isSpruce ? 0 : 1] = 1.0;
  float tone = fract(luck.y * 17.0);
  float other = fract(luck.y * 91.0);
  vec4 own = season;
  if (!isSpruce) {
    float late = season.z * step(0.62, other) * 0.75;
    own.z -= late;
    own.y += late;
  }
  vec3 leaves = grown(only, nothing, own, isSpruce ? 0.0 : tropical);
  leaves *= isSpruce ? vec3(1.12, 1.18, 1.1) : vec3(1.2, 1.2, 1.1);
  leaves *= mix(0.78, 1.22, tone);
  // The floor of the wood is dark then, and only the crowns glow.
  if (!isSpruce) leaves *= mix(vec3(1.0), ${light(patches.glowing)} / ${light(palette.broadleaf.autumn)} * mix(vec3(1.0, 0.72, 0.75), vec3(0.98, 1.12, 0.95), other), own.z);
  // Whose land it is shows through a little.
  vClear = ${(1 - bands.through).toFixed(3)};
  vMain = leaves;
  vOther = vec3(0.10, 0.075, 0.05);
  // Not as much as on roofs: a wood in winter is still darker than the fields around it.
  vSnow = snowOn(degrees, 0.5, 0.5, 0.0, 0.0, climate.a) * mix(0.4, 1.0, tone);
  float size = mix(0.82, 1.12, other) * (level == 2 ? 0.8 : 1.0) * (isAlone ? 0.85 : mix(0.75, 1.0, wood));
  // From farther away they are larger than in life, so that a wood is a wood and not a scatter of dots.
  size *= 1.0 + (level == 0 ? 0.4 : 0.15) * smoothstep(0.3, 0.7, uPixel);
  // It comes out of the ground, and is there before it has all of its size.
  standAt(at, mix(fill.xy, fill.zw, aCorner), vec4(box.xy, ${share(TREE.size, ATLAS.width)}, ${share(TREE.size, ATLAS.height * 2)}), box.z * size * mix(0.35, 1.0, come), smoothstep(0.0, 0.6, come) * mix(1.0, uDark, uShade));
}
`);

/* ---------- Houses, churches, factories and harbors ---------- */

/** From a list, sorted from north to south. `aLook` is how large the picture is in map units, when it comes up from 0 to 1, and 1 for industry. */
export const buildingsProgram = () => pictureFragment('buildings', `#version 300 es
precision highp float;
precision highp int;
in vec2 aCorner;
in vec2 aAt;
in vec4 aBox;
in vec3 aLook;
in vec4 aRoof;
in vec4 aWall;
uniform vec4 uGrow;
flat out vec3 vMain;
flat out vec3 vOther;
flat out float vClear;
flat out float vSnow;
${view}${sky}${place}${climate}${stand}
void main() {
  float shown = aLook.z > 0.5 ? uGrow.y : uGrow.x;
  float grown = smoothstep(aLook.y * 0.6, aLook.y * 0.6 + 0.4, shown);
  vec2 uv = (aAt + uOrigin) / uMap;
  float root = textureLod(uHeights, uv, 0.0).r;
  vec4 climate = textureLod(uClimate, uv, 0.0);
  vClear = 1.0;
  vMain = aRoof.rgb * aRoof.rgb;
  vOther = aWall.rgb * aWall.rgb;
  vSnow = snowOn(degreesAt(climate, root * root * 9000.0, uDay), 0.5, 0.5, 0.0, 0.0, climate.a);
  standAt(aAt, aCorner, aBox, aLook.x * mix(0.4, 1.0, grown), smoothstep(0.0, 0.6, grown) * mix(1.0, 0.6, uShade));
  if (grown <= 0.0) gl_Position = vec4(-2.0, -2.0, 0.0, 1.0);
}
`);

/* ---------- Ground plans of towns ---------- */

/** Map units from one house to the next: along the main street, and from row to row. The same as in gl/towns.ts. */
export const LOT = { along: 2.1, across: 2 } as const;
/** So many houses stand between two side streets. */
export const HOUSES = 3;
/** A town is longer along its rail or river than across. */
export const LONGER = 1.22;

/** How far a town reaches, as a share of its size, by the angle to its main street. gl/towns.ts has the same. */
const outline = `
float outlineAt(vec2 spot, float seed) {
  float turn = atan(spot.y, spot.x / ${f(LONGER)});
  return 1.0 + 0.17 * sin(2.0 * turn + seed) + 0.11 * sin(3.0 * turn + seed * 2.3) + 0.08 * sin(5.0 * turn + seed * 4.1);
}
`;

/** `aTown` is its size in map units, its turn in radians, its seed, and how much of it shows from far away. */
const townVertex = `#version 300 es
precision highp float;
precision highp int;
in vec2 aCorner;
in vec2 aAt;
in vec4 aTown;
in vec4 aRoof;
uniform float uReach;
out vec2 vAt;
out vec2 vSpot;
flat out vec4 vTown;
flat out vec3 vRoof;
flat out float vSnow;
${view}${sky}${place}${climate}
void main() {
  vec2 corner = (aCorner * 2.0 - 1.0) * aTown.x * uReach;
  vec2 along = vec2(cos(aTown.y), sin(aTown.y));
  vSpot = vec2(dot(corner, along), dot(corner, vec2(-along.y, along.x)));
  vAt = aAt + corner;
  vTown = aTown;
  vRoof = aRoof.rgb * aRoof.rgb;
  vec2 uv = (aAt + uOrigin) / uMap;
  float root = textureLod(uHeights, uv, 0.0).r;
  vec4 climate = textureLod(uClimate, uv, 0.0);
  vSnow = snowOn(degreesAt(climate, root * root * 9000.0, uDay), 0.5, 0.5, 0.0, 0.0, climate.a);
  gl_Position = aTown.w > 0.0 ? toScreen(vAt) : vec4(-2.0, -2.0, 0.0, 1.0);
}
`;

/** From above: streets, yards and roofs. From far away only a patch of the color of all of it. */
export const planProgram = () => program('town', townVertex, `
in vec2 vAt;
in vec2 vSpot;
flat in vec4 vTown;
flat in vec3 vRoof;
flat in float vSnow;
uniform vec4 uGrow;
uniform sampler2D uCoast;
${view}${sky}${companded}${ground}${near}${outline}
out vec4 color;
float chance(vec2 at) { return fract(sin(dot(at + vTown.z, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  // How much of a town shows, by how large it is on the screen
  float shown = uGrow.z * smoothstep(3.0, 8.0, vTown.x / uPixel);
  if (shown <= 0.0) discard;
  vec2 lots = vec2(${f(LOT.along)}, ${f(LOT.across)});
  vec2 lot = floor(vSpot / lots);
  vec2 middle = (lot + 0.5) * lots;
  float size = vTown.x;
  // Close up it ends with a house, and from far away softly.
  float fine = 1.0 - smoothstep(0.5, 1.3, uPixel);
  vec2 judged = mix(vSpot, middle, fine * 0.75);
  float inside = 1.0 - length(judged / vec2(${f(LONGER)}, 1.0)) / (size * outlineAt(judged, vTown.z));
  float fringe = uPixel / size;
  float cover = smoothstep(-0.6 * fringe, 0.6 * fringe, inside);

  // Water runs through it, and keeps its banks.
  vec2 uv = (vAt + uOrigin) / uMap;
  cover *= smoothstep(0.2, 0.2 + max(uPixel, 0.4), open1(texture(uCoast, uv).r, 24.0));
  ivec2 first = ivec2(floor(vAt / ${f(NEAR_SQUARE)} - 0.5));
  ivec2 most = textureSize(uNear, 0) - 1;
  float river = NEAR;
  for (int i = 0; i < 4; i++) {
    ivec2 square = clamp(first + ivec2(i & 1, i >> 1), ivec2(0), most);
    river = min(river, beside(wayOf(texelFetch(uNear, square, 0).rg), vAt - (vec2(square) + 0.5) * ${f(NEAR_SQUARE)}) - texelFetch(uTowns, square, 0).a * 5.0 * 0.5 * uGrow.w);
  }
  cover *= smoothstep(0.1, 0.1 + max(uPixel, 0.25), river);
  if (cover <= 0.004) discard;

  /* ---------- What is there ---------- */

  vec2 from = vSpot - middle;
  // Streets run between the blocks, and lanes between two rows of yards.
  float block = floor(lot.x / ${f(HOUSES)});
  float side = min(fract(vSpot.x / (lots.x * ${f(HOUSES)})), 1.0 - fract(vSpot.x / (lots.x * ${f(HOUSES)}))) * lots.x * ${f(HOUSES)};
  float main = min(fract(vSpot.y / (lots.y * 2.0)), 1.0 - fract(vSpot.y / (lots.y * 2.0))) * lots.y * 2.0;
  float soft = max(uPixel * 0.7, 0.08);
  float street = max(1.0 - smoothstep(0.22, 0.22 + soft, side), 1.0 - smoothstep(0.26, 0.26 + soft, main));
  float luck = chance(lot);
  // Roofs as one sees them from above, until the houses stand there
  vec2 roof = vec2(0.86, 0.5) * mix(0.8, 1.05, chance(lot + 7.0));
  float roofs = (1.0 - smoothstep(-soft, soft, max(abs(from.x) - roof.x, abs(from.y) - roof.y))) * step(0.08, luck);
  float ridge = clamp(from.y / 0.5, -1.0, 1.0);
  vec3 tiles = vRoof * mix(0.75, 1.3, chance(lot + 3.0)) * (1.0 - 0.3 * ridge);
  tiles = mix(tiles, vec3(0.62, 0.68, 0.76) * (1.0 - 0.15 * ridge), vSnow * 0.85);
  float green = step(0.55, chance(vec2(block, lot.y) + 11.0));
  vec3 yard = mix(vec3(0.25, 0.215, 0.165), vec3(0.12, 0.15, 0.065), green * 0.8) * mix(0.85, 1.15, luck);
  yard = mix(yard, vec3(0.55, 0.61, 0.70), vSnow * 0.8);
  vec3 paved = mix(vec3(0.34, 0.325, 0.28), vec3(0.45, 0.47, 0.50), vSnow * 0.7);
  vec3 close = mix(mix(yard, tiles, roofs * (1.0 - uGrow.x)), paved, street * 0.8);
  vec3 far = mix(mix(vRoof, vec3(0.34, 0.32, 0.28), 0.86), vec3(0.46, 0.50, 0.56), vSnow * 0.45);
  // Only the blocks and the streets between them can be told apart. In the middle the houses stand closest, so it is darkest there.
  far *= mix(1.0, 0.7, smoothstep(0.0, 0.7, inside)) * mix(0.85, 1.12, chance(vec2(block, floor(lot.y / 2.0)) + 5.0));
  float lane = max(1.0 - smoothstep(0.0, 1.0, side / uPixel - 0.1), 1.0 - smoothstep(0.0, 1.0, main / uPixel - 0.1));
  far = mix(far, paved * 1.1, lane * 0.55 * smoothstep(1.3, 0.9, uPixel));
  vec3 base = mix(far, close, smoothstep(0.95, 0.42, uPixel));
  // A dark rim, so that the shape of a town reads on any land
  base *= mix(0.3, 1.0, smoothstep(0.4 * fringe, max(0.08, 2.2 * fringe), inside));
  float alpha = cover * shown * 0.88;
  color = ground(base, alpha);
}
`);

/* ---------- Rails ---------- */

/** Map units from one tie to the next. More than in life, or nobody would see them. */
const TIES = 1;

/**
 * On ribbons, whose value is their rank. From afar a rail is a fine dark line with a light edge, as on a good map. Close up it is a
 * bed of gravel with ties and two rails. `uLines`: how much of the main lines shows, of all others, and of the ties, and by how
 * much they get slimmer close up. `uWide`: how wide they are in map units, and at least in CSS pixels.
 */
export const railProgram = () => program('rail', `#version 300 es
precision highp float;
in vec2 aPosition;
in vec2 aOffset;
in float aSide;
in float aAlong;
in float aValue;
uniform vec4 uLines;
uniform vec2 uWide;
out float vSide;
out float vAlong;
flat out float vHalf;
flat out float vShown;
flat out float vSnow;
${view}${sky}${place}${climate}
void main() {
  bool isMain = aValue < 1.5;
  vShown = isMain ? uLines.x : uLines.y;
  vHalf = max(uWide.x * uLines.w, uWide.y * uPixel) * (isMain ? 0.5 : 0.41);
  float wide = vShown > 0.0 ? vHalf + uTexel : -1.0;
  vSide = aSide * wide;
  vAlong = aAlong;
  vec2 uv = (aPosition + uOrigin) / uMap;
  float root = textureLod(uHeights, uv, 0.0).r;
  vec4 climate = textureLod(uClimate, uv, 0.0);
  vSnow = snowOn(degreesAt(climate, root * root * 9000.0, uDay), 0.5, 0.5, 0.0, 0.0, climate.a);
  gl_Position = vShown > 0.0 ? toScreen(aPosition + aOffset * aSide * wide) : vec4(-2.0, -2.0, 0.0, 1.0);
}
`, `
in float vSide;
in float vAlong;
flat in float vHalf;
flat in float vShown;
flat in float vSnow;
uniform vec4 uLines;
${scales}${ground}
out vec4 color;
void main() {
  float away = abs(vSide);
  float edge = clamp((vHalf - away) / uTexel + 0.5, 0.0, 1.0);
  float at = away / vHalf;
  float soft = uTexel / vHalf;
  vec3 bed = mix(vec3(0.40, 0.35, 0.27), vec3(0.62, 0.67, 0.74), vSnow * 0.75);
  vec3 dark = vec3(0.028, 0.024, 0.02);
  // From afar
  float core = 1.0 - smoothstep(0.46 - soft * 0.5, 0.46 + soft * 0.5, at);
  vec4 line = vec4(mix(bed, dark, core), mix(0.42, 0.85, core));
  // Close up
  float ties = uLines.z;
  if (ties > 0.0) {
    const float every = ${f(TIES)};
    float tie = abs(fract(vAlong / every) - 0.5) * every;
    float sleeper = (1.0 - smoothstep(every * 0.24 - uTexel * 0.5, every * 0.24 + uTexel * 0.5, tie)) * (1.0 - smoothstep(0.80, 0.80 + soft, at));
    float rail = 1.0 - smoothstep(0.10, 0.10 + soft, abs(at - 0.5));
    vec3 near = mix(bed, mix(vec3(0.085, 0.058, 0.036), bed, vSnow * 0.35), sleeper * 0.92);
    near = mix(near, vec3(0.055, 0.052, 0.05), rail);
    line = mix(line, vec4(near, 0.95), ties);
  }
  color = ground(line.rgb, line.a * edge * vShown);
}
`);
