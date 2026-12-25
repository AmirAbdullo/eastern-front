import { GlProgram } from 'pixi.js';

/* The programs that the graphics card runs. `uPixel` is always how many map units one pixel of the screen covers. */

const place = `
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
vec4 toScreen(vec2 at) { return vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(at, 1.0)).xy, 0.0, 1.0); }
`;

const areaVertex = `#version 300 es
in vec2 aPosition;
in float aValue;
out vec2 vAt;
flat out int vValue;
${place}
void main() { vAt = aPosition; vValue = int(aValue + 0.5); gl_Position = toScreen(aPosition); }
`;

const plainVertex = `#version 300 es
in vec2 aPosition;
out vec2 vAt;
${place}
void main() { vAt = aPosition; gl_Position = toScreen(aPosition); }
`;

const program = (name: string, vertex: string, fragment: string): GlProgram =>
  GlProgram.from({ name, vertex, fragment: `#version 300 es\nprecision highp float;\nprecision highp int;\n${fragment}`, preferredFragmentPrecision: 'highp' });

/** Everything in one color. As a mask the color does not matter. */
export const flatProgram = () => program('flat', plainVertex, `
uniform vec4 uColor4;
out vec4 color;
void main() { color = vec4(uColor4.rgb * uColor4.a, uColor4.a); }
`);

/** Which country has the land, as a number in red. Never seen, only read by the next one. */
export const ownerProgram = () => program('owner', areaVertex, `
flat in int vValue;
uniform sampler2D uRegions;
out vec4 color;
void main() { color = vec4(texelFetch(uRegions, ivec2(vValue, 0), 0).r, 0.0, 0.0, 1.0); }
`);

/**
 * How close borders and enemies are: looks around every pixel and counts whose land it sees. That gives a soft edge
 * along every border at any zoom, and it is right at once when a region changes hands.
 */
export const fieldProgram = () => program('field', plainVertex, `
in vec2 vAt;
uniform sampler2D uOwner;
uniform sampler2D uWars;
uniform vec2 uSize;
uniform float uReach;
out vec4 color;
void main() {
  int own = int(texture(uOwner, vAt).r * 255.0 + 0.5);
  float same = 0.0, all = 0.0, foe = 0.0, ours = 0.0;
  for (int i = 0; i < 44; i++) {
    float r = sqrt((float(i) + 0.5) / 44.0);
    float turn = float(i) * 2.39996;
    vec2 to = vAt + vec2(cos(turn), sin(turn)) * r * uReach / uSize;
    int other = int(texture(uOwner, to).r * 255.0 + 0.5);
    float weight = 1.15 - r;
    if (other == 255) continue;
    all += weight;
    if (other == own) { same += weight; continue; }
    float war = texelFetch(uWars, ivec2(own, other), 0).r;
    foe += weight * step(0.25, war);
    ours += weight * step(0.75, war);
  }
  all = max(all, 0.001);
  color = vec4(same / all, foe / all, ours / all, 1.0);
}
`);

const common = `
uniform vec2 uMap;
uniform vec2 uOrigin;
uniform float uPixel;
uniform float uTime;
float light(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
`;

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
${common}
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
  color = vec4(seen, 1.0);
}
`);

export const waterProgram = () => program('water', plainVertex, `
in vec2 vAt;
uniform sampler2D uSea;
uniform sampler2D uCoast;
uniform sampler2D uTiles;
uniform float uTurn;
${common}
out vec4 color;
float swell(vec2 at) {
  float t = uTime * uTurn;
  return texture(uTiles, at / 610.0 + vec2(t * 0.0042, t * 0.0021)).a + texture(uTiles, at / 370.0 - vec2(t * 0.0031, -t * 0.0052)).a - 1.0;
}
void main() {
  vec2 uv = clamp((vAt + uOrigin) / uMap, 0.001, 0.999);
  vec3 sea = texture(uSea, uv).rgb;
  // Map units from the coast, out to about 50
  float away = max((0.5 - texture(uCoast, uv).r) * 108.0, 0.0);
  float near = 1.0 - smoothstep(0.5, 2.6, uPixel);
  float mid = 1.0 - smoothstep(2.0, 7.0, uPixel);
  float step_ = max(uPixel * 1.5, 1.6);
  float here = swell(vAt);
  vec2 slope = vec2(here - swell(vAt + vec2(step_, 0.0)), here - swell(vAt + vec2(0.0, step_))) * (7.0 / step_);
  float shine = dot(slope, vec2(0.6, 0.75));
  sea *= 1.0 + clamp(shine, -0.5, 0.6) * 0.3 * mid;
  sea += vec3(0.75, 0.9, 0.95) * pow(max(shine, 0.0), 3.0) * 0.32 * mid;
  // Shallows, then lines of surf that run up to the beach
  sea = mix(sea, vec3(0.47, 0.66, 0.66), exp(-away * 0.085) * 0.55);
  float width = 5.5 + here * 3.0;
  float run = fract((away + uTime * uTurn * 1.5) / 15.0 + here * 0.5);
  float surf = smoothstep(0.0, 0.1, run) * (1.0 - smoothstep(0.1, 0.32, run)) * exp(-away * 0.07) * smoothstep(1.0, 3.0, away);
  float foam = 1.0 - smoothstep(width * 0.25, width, away);
  sea = mix(sea, vec3(0.86, 0.93, 0.92), clamp(surf * 0.42 * near + foam * 0.3 * mid, 0.0, 0.7));
  color = vec4(sea, 1.0);
}
`);

export const ribbonProgram = () => program('ribbon', `#version 300 es
in vec2 aPosition;
in vec2 aOffset;
in float aSide;
in float aAlong;
in float aValue;
out float vSide;
out float vHalf;
out float vAlong;
uniform float uWidth;
uniform float uLeast;
uniform float uFrom;
uniform float uPixel;
uniform vec2 uAppear;
out float vSeen;
${place}
void main() {
  // The value of a line is either its width, or how large the land beside it is: then it appears as that grows on the screen.
  bool sized = uAppear.y > 0.0;
  vSeen = sized ? smoothstep(uAppear.x, uAppear.y, aValue / uPixel) : 1.0;
  float halfWide = max(sized ? uWidth : uWidth * aValue, uLeast * uPixel) * 0.5;
  if (vSeen <= 0.0 || aValue < uFrom) halfWide = -10.0 * uPixel;
  float wide = max(halfWide + uPixel, 0.0);
  vSide = aSide * wide / uPixel;
  vHalf = halfWide / uPixel;
  vAlong = aAlong / uPixel;
  gl_Position = toScreen(aPosition + aOffset * aSide * wide);
}
`, `
in float vSide;
in float vHalf;
in float vAlong;
in float vSeen;
uniform vec4 uColor4;
uniform vec3 uDash;
uniform float uSoft;
uniform float uTime;
out vec4 color;
void main() {
  float cover = uSoft > 0.0 ? pow(max(1.0 - abs(vSide) / max(vHalf, 0.001), 0.0), uSoft) : clamp(vHalf - abs(vSide) + 0.5, 0.0, 1.0);
  if (uDash.x > 0.0) {
    float at = mod(vAlong - uTime * uDash.z, uDash.x);
    cover *= clamp(at + 0.5, 0.0, 1.0) * clamp(uDash.y - at + 0.5, 0.0, 1.0);
  }
  float a = uColor4.a * cover * vSeen;
  color = vec4(uColor4.rgb * a, a);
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
