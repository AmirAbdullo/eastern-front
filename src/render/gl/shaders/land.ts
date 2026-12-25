import { areaVertex, companded, ground, program, sky, view } from './common';

/**
 * The land: what grows there, and whose it is. The color of a country is mixed in OKLab into the plain color of the land, and
 * light falls on both afterward. So a shaded slope is the same country in the shade, and not a darker paint.
 */
export const landProgram = () => program('land', areaVertex, `
in vec2 vAt;
flat in int vValue;
uniform sampler2D uLand;
uniform sampler2D uCover;
uniform sampler2D uCoast;
uniform sampler2D uTiles;
uniform sampler2D uField;
uniform sampler2D uRegions;
uniform sampler2D uCountries;
uniform vec4 uFieldArea;
uniform float uInside;
uniform vec2 uEdge;
uniform vec2 uPull;
uniform float uBand;
uniform float uPulse;
${view}${sky}${companded}${ground}
out vec4 color;
void main() {
  vec2 uv = (vAt + uOrigin) / uMap;
  vec3 land = texture(uLand, uv).rgb;
  vec3 cover = texture(uCover, uv).rgb;
  // Close up, what the picture is too coarse for: crowns of trees, rocks and fields.
  float near = 1.0 - smoothstep(0.55, 2.1, uPixel);
  if (near > 0.0) {
    vec2 bend = (texture(uTiles, vAt / 900.0).aa - 0.5) * 26.0;
    float wood = texture(uTiles, vAt / 118.0).r;
    float rock = texture(uTiles, vAt / 210.0 + 0.3).g;
    float field = texture(uTiles, (vAt + bend) / 240.0).b;
    float spots = texture(uTiles, vAt / 120.0).a;
    float woods = smoothstep(0.38, 0.62, cover.r + (spots - 0.5) * 0.7);
    float rocks = smoothstep(0.15, 0.8, cover.g);
    vec3 fine = land * mix(1.0, 0.62 + field * 0.76, 0.55 * (1.0 - rocks) * (1.0 - cover.b * 0.8));
    fine = mix(fine, land * vec3(0.86, 0.95, 0.8) * (0.56 + wood * 0.72), woods * 0.85);
    fine *= mix(1.0, 0.5 + rock, rocks * (1.0 - woods * 0.6) * 0.8);
    land = mix(land, fine, near);
  }
  // The picture is painted with its light. What is lighter or darker here than around it counts as light, and the rest as the
  // plain color of the land. In OKLab, light scales all three parts alike.
  vec3 lab = toOklab(toLinear(land));
  float around = toOklab(toLinear(textureLod(uLand, uv, 5.0).rgb)).x;
  // From far away single slopes are smaller than a pixel, and what is left of them needs help.
  float lit = clamp(pow(lab.x / max(around, 0.05), 1.0 + 0.6 * smoothstep(1.2, 5.0, uPixel)), 0.55, 1.45);
  lab.x = around;
  lab.yz /= lit;
  // The picture was painted pale, for the countries to lie over all of it.
  lab.yz = lab.yz * 1.18 - vec2(0.018 * (1.0 - cover.b), 0.0);

  vec4 region = texelFetch(uRegions, ivec2(vValue, 0), 0);
  int owner = int(region.r * 255.0 + 0.5);
  vec4 country = texelFetch(uCountries, ivec2(owner, 0), 0);
  vec4 field = texture(uField, (vAt - uFieldArea.xy) / uFieldArea.zw);
  // 1 on a border, 0 deep inside
  float edge = 1.0 - smoothstep(0.5, 0.99, field.r);
  float rim = 1.0 - smoothstep(0.5, 0.9, field.a);
  // The same along the coast, as in old atlases: an island has no other border that could say whose it is.
  float inland = open1(texture(uCoast, uv).r, 24.0) / uPixel;
  rim = max(rim, 0.85 * (1.0 - smoothstep(0.0, uBand * 0.55, inland)));
  float share = mix(mix(uInside, uEdge.y, rim), uEdge.x, edge) * country.a;
  lab.x = mix(lab.x, country.x, share * mix(uPull.x, uPull.y, max(edge, rim * 0.7)));
  lab.yz = mix(lab.yz, country.yz, share);
  // Occupied land: stripes in the color of the country it belongs to. They keep their size on the screen, and stay on the land
  // while the map moves. When zooming in makes too much room between them, new ones come up in the middle.
  int home = int(region.b * 255.0 + 0.5);
  if (home > 0) {
    float level = log2(12.0 * uPixel);
    float apart = exp2(floor(level) + 1.0);
    float across = (vAt.x + vAt.y) * 0.7071 / apart;
    vec2 away = abs(fract(vec2(across + 0.5, across)) - 0.5) * apart / uPixel;
    vec2 stripe = clamp(vec2(2.4) - away, 0.0, 1.0);
    vec3 theirs = texelFetch(uCountries, ivec2(home, 0), 0).xyz;
    float there = max(stripe.x, stripe.y * (1.0 - smoothstep(0.35, 0.95, fract(level)))) * region.a;
    lab.yz = mix(lab.yz, theirs.yz, there * 0.62);
  }
  // Land outside the war steps back.
  lab = mix(vec3(lab.x - 0.04, lab.yz * 0.55), lab, country.a);
  lab *= lit;
  // Snow and salt stay below the white of the names.
  lab.x -= max(lab.x - 0.84, 0.0) * 0.6;
  vec3 seen = fromOklab(lab);
  // Along a front the land glows like embers, more where the player's own troops stand.
  float heat = smoothstep(0.0, 0.5, field.g);
  float own = smoothstep(0.0, 0.5, field.b);
  float breath = 0.82 + 0.18 * sin(uTime * 1.7 + (vAt.x + vAt.y) * 0.012) * uPulse;
  seen += vec3(1.0, 0.15, 0.015) * heat * heat * (0.12 + 0.24 * own) * breath;
  // The picked province, the one under the cursor, and the rest of their states
  seen = mix(seen, seen * 1.28 + vec3(0.05, 0.04, 0.015), region.g);
  color = ground(max(seen, vec3(0.0)), 1.0);
}
`);
