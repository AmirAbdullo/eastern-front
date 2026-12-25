import { areaVertex, plainVertex, program } from './common';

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
