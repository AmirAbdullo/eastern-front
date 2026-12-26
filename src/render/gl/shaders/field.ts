import { areaVertex, plainVertex, program } from './common';

/** Which country has the land, as a number in red, and which state it is a part of in green and blue. Never seen, only read by the next one. */
export const ownerProgram = () => program('owner', areaVertex, `
flat in int vValue;
uniform sampler2D uRegions;
out vec4 color;
void main() { color = vec4(texelFetch(uRegions, ivec2(vValue, 0), 0).r, texelFetch(uRegions, ivec2(vValue, 1), 0).rg, 1.0); }
`);

/**
 * How close borders and enemies are: looks around every pixel and counts whose land it sees. That gives a soft edge
 * along every border at any zoom, and it is right at once when a region changes hands. In alpha it does the same for states.
 */
export const fieldProgram = () => program('field', plainVertex, `
in vec2 vAt;
uniform sampler2D uOwner;
uniform sampler2D uWars;
uniform vec2 uSize;
uniform float uReach;
out vec4 color;
void main() {
  vec3 here = texture(uOwner, vAt).rgb;
  int own = int(here.r * 255.0 + 0.5);
  float same = 0.0, state = 0.0, all = 0.0, foe = 0.0, ours = 0.0;
  for (int i = 0; i < 44; i++) {
    float r = sqrt((float(i) + 0.5) / 44.0);
    float turn = float(i) * 2.39996;
    vec2 to = vAt + vec2(cos(turn), sin(turn)) * r * uReach / uSize;
    vec3 seen = texture(uOwner, to).rgb;
    int other = int(seen.r * 255.0 + 0.5);
    float weight = 1.15 - r;
    if (other == 255) continue;
    all += weight;
    state += weight * step(distance(here.gb, seen.gb), 0.002);
    if (other == own) { same += weight; continue; }
    float war = texelFetch(uWars, ivec2(own, other), 0).r;
    foe += weight * step(0.25, war);
    ours += weight * step(0.75, war);
  }
  all = max(all, 0.001);
  color = vec4(same / all, foe / all, ours / all, state / all);
}
`);

/** At most so many steps to each side, of SPAN pixels of the owners' picture. */
const MOST_STEPS = 48;
/** The pictures of the distances are this many times smaller than that of the owners. What they are for is wide and soft. */
export const SPAN = 2;

/**
 * How far it is to the next border of a country (red) and of a state (green), as a share of how far anybody looks. Counting
 * around each spot, as the field does, shows faint copies of the border when it has to reach far, and a true distance has none.
 * It takes two pictures: the first looks to the left and right, and the second up and down at what the first one has found.
 * A coast is no border here: across a strait nobody is a neighbor.
 */
const LOOK = `
uniform sampler2D uOwner;
uniform vec2 uSize;
uniform float uReach;
bool isSea(vec3 seen) { return seen.r > 0.999; }
/** 1 where a border of a country lies between two spots, and where one of a state does. */
vec2 parted(vec3 a, vec3 b) {
  if (isSea(a) || isSea(b)) return vec2(0.0);
  float country = step(0.002, abs(a.r - b.r));
  return vec2(country, max(country, step(0.002, distance(a.gb, b.gb))));
}
`;

export const acrossProgram = () => program('across', plainVertex, `
in vec2 vAt;
${LOOK}
out vec4 color;
void main() {
  vec3 here = texture(uOwner, vAt).rgb;
  vec2 found = vec2(uReach);
  vec3 left = here, right = here;
  for (int i = 1; i <= ${MOST_STEPS}; i++) {
    float away = float(i) * ${SPAN}.0;
    if (away - 1.0 > found.x) break;
    vec3 a = texture(uOwner, vAt - vec2(away / uSize.x, 0.0)).rgb, b = texture(uOwner, vAt + vec2(away / uSize.x, 0.0)).rgb;
    found = min(found, mix(vec2(uReach), vec2(away - 1.0), max(parted(left, a), parted(right, b))));
    left = a;
    right = b;
  }
  color = vec4(found / uReach, 0.0, 1.0);
}
`);

export const distanceProgram = () => program('distance', plainVertex, `
in vec2 vAt;
uniform sampler2D uAcross;
${LOOK}
out vec4 color;
void main() {
  vec3 up = texture(uOwner, vAt).rgb, down = up;
  vec2 found = texture(uAcross, vAt).rg * uReach;
  for (int i = 1; i <= ${MOST_STEPS}; i++) {
    float away = float(i) * ${SPAN}.0;
    if (away - 1.0 > found.x) break;
    vec2 to = vec2(0.0, away / uSize.y);
    vec3 a = texture(uOwner, vAt - to).rgb, b = texture(uOwner, vAt + to).rgb;
    found = min(found, mix(vec2(uReach), vec2(away - 1.0), max(parted(up, a), parted(down, b))));
    vec2 beside = min(texture(uAcross, vAt - to).rg, texture(uAcross, vAt + to).rg) * uReach;
    found = min(found, sqrt(beside * beside + away * away));
    up = a;
    down = b;
  }
  color = vec4(found / uReach, 0.0, 1.0);
}
`);
