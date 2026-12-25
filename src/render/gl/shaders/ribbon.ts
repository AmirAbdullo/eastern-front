import { place, plainVertex, program, scales } from './common';

/**
 * Lines as ribbons. `uWidth` is in map units and `uLeast` in CSS pixels, and the wider one counts. `uAppear` and `uDash` are
 * in CSS pixels, too. A dash is how far it is to the next one, how long it is, and how fast it runs.
 */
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
uniform vec2 uAppear;
${scales}
out float vSeen;
${place}
void main() {
  // The value of a line is either its width, or how large the land beside it is: then it appears as that grows on the screen.
  bool sized = uAppear.y > 0.0;
  vSeen = sized ? smoothstep(uAppear.x, uAppear.y, aValue / uPixel) : 1.0;
  float halfWide = max(sized ? uWidth : uWidth * aValue, uLeast * uPixel) * 0.5;
  if (vSeen <= 0.0 || aValue < uFrom) halfWide = -10.0 * uPixel;
  float wide = max(halfWide + uTexel, 0.0);
  vSide = aSide * wide / uTexel;
  vHalf = halfWide / uTexel;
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
${scales}
out vec4 color;
void main() {
  float cover = uSoft > 0.0 ? pow(max(1.0 - abs(vSide) / max(vHalf, 0.001), 0.0), uSoft) : clamp(vHalf - abs(vSide) + 0.5, 0.0, 1.0);
  if (uDash.x > 0.0) {
    float at = mod(vAlong - uTime * uDash.z, uDash.x);
    float sharp = uPixel / uTexel;
    cover *= clamp(at * sharp + 0.5, 0.0, 1.0) * clamp((uDash.y - at) * sharp + 0.5, 0.0, 1.0);
  }
  float a = uColor4.a * cover * vSeen;
  color = vec4(uColor4.rgb * a, a);
}
`);

/** Everything in one color. As a mask the color does not matter. */
export const flatProgram = () => program('flat', plainVertex, `
uniform vec4 uColor4;
out vec4 color;
void main() { color = vec4(uColor4.rgb * uColor4.a, uColor4.a); }
`);
