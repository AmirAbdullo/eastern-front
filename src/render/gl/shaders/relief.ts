import { plainVertex, program } from './common';

/**
 * Paints the picture that gl/relief.ts keeps: how high the horizon is toward the two bearings of the sun (r, g), how much of
 * the sky a spot sees (b), and how it lies above the land around it (a). In life: whoever reads it makes mountains higher.
 *
 * One strip of the world at a time. `uStrip` says where it begins and how high it is, as shares of the height of the map, and
 * `uMeters` how many meters a map unit is at its upper and its lower edge, across and down.
 */
export const reliefProgram = () => program('relief', plainVertex, `
in vec2 vAt;
uniform sampler2D uHeights;
uniform vec2 uMap;
uniform vec2 uStrip;
uniform vec4 uMeters;
out vec4 color;
float heightAt(vec2 at) {
  float root = textureLod(uHeights, at / uMap, 0.0).r;
  return root * root * 9000.0;
}
/** The steepest look up at what stands in one direction. \`first\` is the nearest place that counts, in map units, and each next one is \`grow\` times as far. */
float horizon(vec2 at, float here, vec2 toward, vec2 meters, float first, float grow) {
  float each = 1.0 / length(toward * meters);
  float most = 0.0;
  float far = first;
  for (int i = 0; i < 16; i++) {
    most = max(most, (heightAt(at + toward * far) - here) * each / far);
    far *= grow;
  }
  return most;
}
void main() {
  vec2 at = vec2(vAt.x, uStrip.x + vAt.y * uStrip.y) * uMap;
  vec2 meters = mix(uMeters.xy, uMeters.zw, vAt.y);
  float here = heightAt(at);
  // To the right and down, for 285 and 345 degrees
  float west = horizon(at, here, vec2(-0.9659, -0.2588), meters, 2.5, 1.23);
  float north = horizon(at, here, vec2(-0.2588, -0.9659), meters, 2.5, 1.23);
  // Valleys see less of the sky than ridges do.
  float closed = 0.0, around = 0.0;
  for (int i = 0; i < 8; i++) {
    vec2 toward = vec2(cos(float(i) * 0.7854 + 0.39), sin(float(i) * 0.7854 + 0.39));
    float each = 1.0 / length(toward * meters);
    float most = 0.0;
    float far = 4.0;
    for (int k = 0; k < 4; k++) {
      float height = heightAt(at + toward * far);
      most = max(most, (height - here) * each / far);
      around += height;
      far *= 2.0;
    }
    // As with mountains eight times as high, which is about how they are drawn
    most *= 8.0;
    closed += most / sqrt(1.0 + most * most);
  }
  color = vec4(sqrt(min(vec2(west, north), 0.5) / 0.5), 1.0 - closed / 8.0, clamp(0.5 + (here - around / 32.0) / 1600.0, 0.0, 1.0));
}
`);
