import { biomes, bytesOf, middleLight, mud, oklab, palette, patches, plainLand, rock, snow, toLinear, turning, type Seasons } from '../../../../data/mapLook';
import { climateGlsl } from '../../../../data/map/climate';
import { areaVertex, companded, ground, program, sky, view } from './common';

const f = (value: number): string => (Number.isInteger(value) ? `${value}.0` : String(value));
const vec3 = (parts: readonly number[]): string => `vec3(${parts.map((part) => part.toFixed(4)).join(', ')})`;
/** A color of the screen as linear light. */
const light = (color: string): string => vec3(bytesOf(color).map((part) => toLinear(part / 255)));
const [, plainA, plainB] = oklab(plainLand);

/* The colors never change while the game runs, so they are a part of the program and nobody has to hand them over. */

const year = ({ spring, summer, autumn, winter }: Seasons): string => `mat4x3(${[spring, summer, autumn, winter].map(light).join(', ')})`;
const weights = ['a.x', 'a.y', 'a.z', 'a.w', 'b.x', 'b.y', 'b.z', 'b.w'];
const sumOf = (part: (name: (typeof biomes)[number]) => string): string => biomes.map((name, i) => `${weights[i]} * ${part(name)}`).join('\n    + ');

/** What grows there by itself: what \`palette\` says for the season, where \`a\` and \`b\` are how much of each biome there is. */
export const growth = `
/** The warmest day of the year at a spot, by how warm it is there today. */
float warmestAt(vec4 climate, float degrees, float day) {
  float swing = climate.g * 60.0 - 30.0;
  return degrees + swing * cos(6.2831853 * (day - 28.0) / 365.0) + abs(swing);
}
vec4 seasonsAt(vec4 climate, float degrees, float warmest, float day) {
  float full = min(${f(turning.summer)}, warmest - ${f(turning.below)});
  float rising = smoothstep(-0.3, 0.3, sin(6.2831853 * (day - 28.0) / 365.0) * sign(climate.g - 0.5));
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
uniform sampler2D uTiles;
uniform sampler2D uField;
uniform sampler2D uRegions;
uniform sampler2D uCountries;
uniform vec4 uFieldArea;
uniform vec4 uTint;
uniform vec2 uEdge;
uniform float uPull;
uniform float uBand;
uniform float uRelief;
uniform vec2 uReady;
uniform float uPulse;
uniform vec4 uStripes;
${view}${sky}${companded}${ground}${climateGlsl}${growth}
out vec4 color;
/** Clouds of noise around .5, from 0 to 1. Its largest ones are a fifth of \`across\`. */
float cloud(float across, vec2 off) { return clamp((texture(uTiles, vAt / across + off).a - 0.5) * 1.9 + 0.5, 0.0, 1.0); }
/** Heights of ridges and gullies, made of noise. */
float gully(vec2 at) {
  vec2 two = vec2(texture(uTiles, at / 97.0).a, texture(uTiles, at / 41.0 + 0.3).a);
  vec2 sharp = abs(two - 0.5);
  return -sharp.x - sharp.y * 0.45;
}
/** By how much a slope is made steeper. */
float raised(float slope) { return uRelief * pow(slope * slope + 0.000009, -0.15); }
void main() {
  vec2 uv = (vAt + uOrigin) / uMap;

  vec4 climate = texture(uClimate, uv);
  float root = texture(uHeights, uv).r;
  float meters = root * root * 9000.0;
  float degrees = degreesAt(climate, meters, uDay);
  float warmest = warmestAt(climate, degrees, uDay);

  /* ---------- What grows there ---------- */

  vec4 a = texture(uBiomesA, uv);
  vec4 b = texture(uBiomesB, uv);
  float sum = max(dot(a, vec4(1.0)) + dot(b, vec4(1.0)), 0.01);
  a /= sum;
  b /= sum;
  // Close up, one pixel of these pictures is as large as a town. There noise says where a wood ends.
  float near = 1.0 - smoothstep(0.45, 1.6, uPixel);
  vec2 bend = (texture(uTiles, vAt / 900.0).aa - 0.5) * 26.0;
  float woods = a.x + a.y;
  // High up it is too cold for trees, which the picture is too coarse to say. What stands there instead is as in the far north.
  float bare = woods * smoothstep(900.0, 1500.0, meters) * (1.0 - smoothstep(9.0, 12.5, warmest));
  a.xy *= 1.0 - bare / max(woods, 0.001);
  b.z += bare;
  woods -= bare;
  if (near > 0.0) {
    float spots = cloud(64.0, vec2(0.0)) * 0.6 + cloud(17.0, vec2(0.4)) * 0.4;
    float now = mix(woods, smoothstep(0.3, 0.7, woods + (spots - 0.5) * 0.9), near);
    float open = (1.0 - now) / max(1.0 - woods, 0.001);
    if (woods > 0.001) a.xy *= now / woods;
    if (woods < 0.999) { a.zw *= open; b *= open; }
    woods = now;
  }
  vec4 season = seasonsAt(climate, degrees, warmest, uDay);
  float coldest = (climate.r - abs(climate.g - 0.5)) * 60.0 - 30.0;
  vec3 base = grown(a, b, season, smoothstep(${f(turning.tropical[0])}, ${f(turning.tropical[1])}, coldest));

  // No plain is of one color: soil, dew and grass differ from place to place.
  // Seen from afar, larger clouds take the place of these, or everybody would see how they repeat.
  float far = smoothstep(1.4, 3.6, uPixel);
  float large = mix(cloud(300.0, vec2(0.13, 0.71)), cloud(2300.0, vec2(0.6, 0.27)), far);
  float small = mix(cloud(45.0, vec2(0.37, 0.19)), cloud(410.0, vec2(0.05, 0.83)), far);
  base *= 1.0 + (large - 0.5) * 0.26 + (small - 0.5) * 0.16;

  /* ---------- How it lies ---------- */

  // On plains the picture has more noise than hills, so there a smoother level of it counts.
  vec2 rise = open2(texture(uSlopes, uv, 2.0).rg, 0.06);
  rise = mix(rise * 0.45, open2(texture(uSlopes, uv).rg, 0.06), smoothstep(0.01, 0.045, length(rise))) * uReady.x;
  // Close up, one pixel of that picture is as wide as a valley. Ridges and gullies of noise go between, the more the steeper it is.
  if (near > 0.0) {
    float here = gully(vAt);
    rise += vec2(gully(vAt + vec2(0.7, 0.0)) - here, gully(vAt + vec2(0.0, 0.7)) - here) * near * smoothstep(0.012, 0.09, length(rise)) * 1.7;
  }
  float steep = length(rise);
  vec4 around = mix(vec4(0.0, 0.0, 1.0, 0.5), texture(uHorizon, uv), uReady.y);
  float ridge = (around.a - 0.5) * 2.0;
  vec3 stone = ${year(rock)} * season;
  float rocks = smoothstep(0.05, 0.15, steep + (small - 0.5) * 0.05 + max(ridge, 0.0) * 0.06) * smoothstep(500.0, 1700.0, meters + (large - 0.5) * 500.0);
  rocks *= 1.0 - woods * 0.75;
  base = mix(base, stone, rocks * 0.85);

  /* ---------- Close up: crowns of trees, rocks and fields ---------- */

  float fields = a.z;
  // How much a spot shows its own color and not that of its country. Red over green would only be brown, so close up they lie side
  // by side: woods, rocks and some of the fields are as in life, and the open land between them says whose it is.
  float nearest = 1.0 - smoothstep(0.3, 0.62, uPixel);
  float close = mix(0.15, 1.0, nearest) * (1.0 - smoothstep(1.3, 2.6, uPixel));
  float wild = max(woods * 0.65, rocks * 0.5);
  if (near > 0.0) {
    float farm = clamp((texture(uTiles, (vAt + bend) / 84.0).b - 0.4) * 5.0, -0.35, 1.0);
    float crowns = texture(uTiles, vAt / 118.0).r;
    float crags = texture(uTiles, vAt / 210.0 + 0.3).g;
    // In a third of them something stands high, and another third lies low: ripe grain and meadows in summer, young corn and plowed
    // earth in spring, stubble and plowed earth in autumn. In winter only what was plowed looks different.
    float high = smoothstep(0.6, 0.66, farm) * (1.0 - season.w);
    float low = 1.0 - smoothstep(0.3, 0.36, farm);
    vec3 tall = (${light(patches.ripe)} * season.y + ${light(patches.young)} * season.x + ${light(patches.stubble)} * season.z) / max(1.0 - season.w, 0.001);
    vec3 lying = mix(${light(patches.ploughed)}, ${light(patches.meadow)}, season.x + season.y);
    float farmed = near * fields * (1.0 - rocks);
    base = mix(mix(base, tall, 0.55 * farmed * high), lying, 0.55 * farmed * low);
    // Meadows and grain keep some of the country, or the land would look like the coat of a soldier.
    wild = max(wild, farmed * max(high * 0.6, low * 0.35));
    float tone = mix(1.0, 0.87 + farm * 0.33, clamp(fields + 0.4 * (a.w + b.x), 0.0, 1.0) * (1.0 - rocks));
    tone *= mix(1.0, 0.62 + crowns * 0.66, woods * 0.8);
    tone *= mix(1.0, 0.55 + crags * 0.9, rocks);
    base *= mix(1.0, tone, near);
  }

  /* ---------- Mud and snow ---------- */

  float north = clamp(rise.y * 10.0, 0.0, 1.0);
  float fine = mix(small, clamp(small * 0.6 + cloud(13.0, vec2(0.7)) * 0.4, 0.0, 1.0), near);
  float white = snowOn(degrees, large, fine, north, a.x, climate.a);
  // Close up it lies in patches. A thin veil of it would only look like a pale stain.
  white = mix(white, smoothstep(0.3, 0.62, white + (fine - 0.5) * 0.5) * max(white, 0.75), near * step(0.001, white) * (1.0 - smoothstep(0.7, 0.95, white)));
  // Where it never gets warm, high up, some of it lies all summer.
  float summit = smoothstep(700.0, 1600.0, meters);
  white = max(white, (1.0 - smoothstep(3.5 * summit - 1.0, 7.0 * summit, warmest + (fine - 0.5) * 7.0 - north * 1.5)) * (1.0 - 0.75 * climate.a) * 0.9);
  float wet = mudOn(degrees, white, climate.b) * smoothstep(0.25, 0.75, small * 0.6 + large * 0.4 + 0.12);
  vec3 earth = (a.z * ${light(mud.fields!)} + (a.w + b.w) * ${light(mud.steppe!)} + a.y * ${light(mud.broadleaf!)}) / max(a.z + a.w + b.w + a.y, 0.001);
  base = mix(base, earth, min(wet, 1.0) * mix(0.7, 0.45, near) * (1.0 - a.x));
  // Where it melts, the ground is dark and wet between the patches.
  base = mix(base, ${light(snow.wetEdge)}, 0.35 * smoothstep(0.02, 0.3, white) * (1.0 - smoothstep(0.3, 0.75, white)));
  vec3 cover = mix(snowed(a, b), mix(${light(snow.peak)}, ${light(rock.snow)}, smoothstep(0.12, 0.3, steep)), clamp(rocks + smoothstep(1800.0, 2800.0, meters), 0.0, 1.0));
  base = mix(base, cover * mix(1.0, 0.86 + 0.28 * small, 0.7), white);

  /* ---------- Whose it is ---------- */

  vec3 lab = toOklab(base);
  vec4 region = texelFetch(uRegions, ivec2(vValue, 0), 0);
  vec4 country = texelFetch(uCountries, ivec2(int(region.r * 255.0 + 0.5), 0), 0);
  vec4 field = texture(uField, (vAt - uFieldArea.xy) / uFieldArea.zw);
  // 1 on a border, 0 deep inside
  float edge = 1.0 - smoothstep(0.5, 0.99, field.r);
  float rim = 1.0 - smoothstep(0.5, 0.9, field.a);
  // The same along the coast, as in old atlases: an island has no other border that could say whose it is.
  float inland = open1(texture(uCoast, uv).r, 24.0) / uPixel;
  edge = max(edge, 0.7 * (1.0 - smoothstep(0.0, uBand * 0.6, inland)));
  // The land has its own light and the hue of its country. Of its own color only that part stays by which it differs from other land.
  // Snow hides the fields, but woods stand out of it.
  wild = close * mix(wild, woods * 0.7, white);
  vec2 own = (lab.yz - vec2(${f(plainA)}, ${f(plainB)}) * uTint.w * (1.0 - max(white, wild))) * mix(uTint.z, 1.0, wild);
  // Pale land and snow take less of it, as paper does, or they would look like candy.
  vec2 dye = country.yz * mix(1.0, mix(0.52, 0.4, nearest), smoothstep(0.55, 0.9, lab.x)) * (1.0 - 0.3 * wild);
  vec3 deep = vec3(lab.x + (country.x - ${f(middleLight)}) * uTint.y * (1.0 - wild), own + dye * (uTint.x + uEdge.y * rim));
  vec3 rimmed = vec3(mix(lab.x, country.x, uPull), own * 0.4 + country.yz * uEdge.x);
  vec3 whose = mix(deep, rimmed, edge);
  // Land outside the war steps back.
  lab = mix(vec3(lab.x - 0.04, lab.yz * 0.55), whose, country.a);
  // Occupied land: stripes in the color of the country it belongs to. They keep their size on the screen, and stay on the land
  // while the map moves. When zooming in makes too much room between them, new ones come up in the middle.
  int home = int(region.b * 255.0 + 0.5);
  if (home > 0) {
    float level = log2(uStripes.x * uPixel);
    float apart = exp2(floor(level) + 1.0);
    float across = (vAt.x + vAt.y) * 0.7071 / apart;
    vec2 away = abs(fract(vec2(across + 0.5, across)) - 0.5) * apart / uPixel;
    vec2 stripe = 1.0 - smoothstep(vec2(uStripes.y * 0.5 - 0.7), vec2(uStripes.y * 0.5 + 0.7), away);
    vec3 theirs = texelFetch(uCountries, ivec2(home, 0), 0).xyz;
    float there = max(stripe.x, stripe.y * (1.0 - smoothstep(0.35, 0.95, fract(level)))) * region.a;
    lab.x -= uStripes.w * there;
    lab.yz = mix(lab.yz, own * 0.5 + theirs.yz * max(uTint.x, 0.6), there * uStripes.z);
  }
  base = max(fromOklab(lab), vec3(0.0));

  /* ---------- Light ---------- */

  // Hills are hardly to be seen from so high above, so gentle slopes are made much steeper, and steep ones less so.
  vec3 normal = normalize(vec3(-rise * raised(steep), 1.0));
  float wall = mix(around.r, around.g, uBearing);
  wall *= wall * 0.5;
  // Shadows reach farther than such mountains would throw them, or there would be none before the evening.
  wall *= raised(wall) * 1.6;
  float sun = max(dot(normal, uSun), 0.0) / uSun.z * mix(1.0, smoothstep(-0.32, 0.32, uSunTan - wall), 0.85 * uShadows * uReady.y);
  vec3 lit = base * (uSunColor * sun + uSkyColor * mix(0.5, 1.0, around.b) * (1.0 + 0.5 * ridge));

  /* ---------- What the war adds ---------- */

  // Along a front the land glows like embers, more where the player's own troops stand.
  float heat = smoothstep(0.0, 0.5, field.g);
  float ours = smoothstep(0.0, 0.5, field.b);
  float breath = 0.82 + 0.18 * sin(uTime * 1.7 + (vAt.x + vAt.y) * 0.012) * uPulse;
  lit += vec3(1.0, 0.15, 0.015) * heat * heat * (0.12 + 0.24 * ours) * breath;
  // The picked province, the one under the cursor, and the rest of their states
  lit = mix(lit, lit * 1.28 + vec3(0.05, 0.04, 0.015), region.g);
  color = ground(lit, 1.0);
}
`);
