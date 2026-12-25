import { ground, plainVertex, program, sky, view } from './common';

/** The sea and the lakes. */
export const waterProgram = () => program('water', plainVertex, `
in vec2 vAt;
uniform sampler2D uSea;
uniform sampler2D uCoast;
uniform sampler2D uTiles;
uniform float uTurn;
${view}${sky}${ground}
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
  color = ground(toLinear(sea), 1.0);
}
`);
