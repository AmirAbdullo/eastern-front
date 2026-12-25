import { plainVertex, program } from './common';

/**
 * Paints the picture that gl/relief.ts keeps: how high the horizon is toward the two bearings of the sun (r, g), how much of
 * the sky a spot sees (b), and how it lies above the land around it (a). So far it says that all land is open and level.
 */
export const reliefProgram = () => program('relief', plainVertex, `
in vec2 vAt;
out vec4 color;
void main() { color = vec4(0.0, 0.0, 1.0, 0.5); }
`);
