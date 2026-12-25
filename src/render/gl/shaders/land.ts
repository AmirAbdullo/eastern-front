import { areaVertex, ground, program, sky, view } from './common';

/** The land: what grows there, and whose it is. */
export const landProgram = () => program('land', areaVertex, `
in vec2 vAt;
flat in int vValue;
uniform sampler2D uLand;
uniform sampler2D uCover;
uniform sampler2D uTiles;
uniform sampler2D uField;
uniform sampler2D uRegions;
uniform sampler2D uCountries;
uniform vec4 uFieldArea;
uniform float uPolitics;
uniform float uPulse;
${view}${sky}${ground}
float light(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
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
  vec4 region = texelFetch(uRegions, ivec2(vValue, 0), 0);
  int owner = int(region.r * 255.0 + 0.5);
  vec4 country = texelFetch(uCountries, ivec2(owner, 0), 0);
  vec2 there = (vAt - uFieldArea.xy) / uFieldArea.zw;
  vec3 field = texture(uField, there).rgb;
  // 1 on a border, 0 deep inside
  float edge = 1.0 - smoothstep(0.5, 0.99, field.r);
  float lit = light(land);
  vec3 tint = country.rgb * (0.42 + lit * 1.32);
  tint = mix(tint, country.rgb * country.rgb * (0.75 + lit * 0.9), edge * 0.75);
  float strength = country.a * mix(uPolitics, min(uPolitics + 0.42, 0.97), edge);
  vec3 seen = mix(land, tint, strength);
  // Occupied land: stripes in the color of the country it belongs to. They keep their size on the screen, and stay on the land
  // while the map moves. When zooming in makes too much room between them, new ones come up in the middle.
  int home = int(region.b * 255.0 + 0.5);
  if (home > 0) {
    float level = log2(10.0 * uPixel);
    float apart = exp2(floor(level) + 1.0);
    float across = (vAt.x + vAt.y) * 0.7071 / apart;
    vec2 away = abs(fract(vec2(across + 0.5, across)) - 0.5) * apart / uPixel;
    vec2 stripe = clamp(vec2(2.4) - away, 0.0, 1.0);
    vec3 theirs = texelFetch(uCountries, ivec2(home, 0), 0).rgb;
    vec3 deep = mix(theirs, theirs * theirs, 0.45) * (0.4 + lit * 1.25);
    seen = mix(seen, deep, max(stripe.x, stripe.y * (1.0 - smoothstep(0.35, 0.95, fract(level)))) * region.a);
  }
  // Land outside the war steps back.
  seen = mix(seen, vec3(lit) * vec3(0.84, 0.8, 0.7) * 0.86, (1.0 - country.a) * 0.62);
  // Along a front the land glows like embers, more where the player's own troops stand.
  float heat = smoothstep(0.0, 0.5, field.g);
  float own = smoothstep(0.0, 0.5, field.b);
  float breath = 0.82 + 0.18 * sin(uTime * 1.7 + (vAt.x + vAt.y) * 0.012) * uPulse;
  seen += vec3(1.0, 0.42, 0.13) * heat * heat * (0.22 + 0.36 * own) * breath;
  // The picked province, the one under the cursor, and the rest of their states
  seen = mix(seen, seen * 1.12 + vec3(0.1, 0.085, 0.04), region.g);
  color = ground(toLinear(seen), 1.0);
}
`);
