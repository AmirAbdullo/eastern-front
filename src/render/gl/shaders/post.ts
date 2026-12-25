import { plainVertex, program } from './common';

/* What lies over the whole picture. The composite and the glow of fires join it when gl/frame.ts gets its targets. */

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
