/*
 * How numbers become the grey of a picture, and back. The scripts write with these, the tests read with them, and the shaders
 * have the same formulas (`companded` in src/render/gl/shaders/common.ts).
 */

const clamp = (x: number, low: number, high: number): number => Math.min(Math.max(x, low), high);

/** Small values stay exact and large ones still fit: with `k` it takes half of the way to the end. 0 is 128. */
export const compand = (value: number, k: number): number => Math.round(128 + (127 * value) / (Math.abs(value) + k));

/** The largest that comes back is 66 times `k`, as in the shaders. */
export function expand(byte: number, k: number): number {
  const t = (byte - 128) / 127;
  return (k * t) / (1 - Math.min(Math.abs(t), 0.985));
}

/** Meters of height for each meter of the way. */
export const SLOPE = 0.06;
/** Map units to the coast. */
export const COAST = 24;
/** What the inset of Europe adds to slopes, which is steeper and needs to be less exact. */
export const INSET = 0.12;
/** The highest and the deepest there is, a little rounded up, in meters. */
export const HIGHEST = 9000;
export const DEEPEST = 11_000;

/** The root gives more of the grey to lowlands and to shallow water. */
export const rootOf = (meters: number, most: number): number => Math.round(255 * Math.sqrt(clamp(meters / most, 0, 1)));
export const metersOf = (byte: number, most: number): number => most * (byte / 255) ** 2;

/** The planes of `biomes-*.webp`, as in data/mapLook.ts, which scripts cannot read. */
export const biomes = ['conifer', 'broadleaf', 'fields', 'steppe', 'scrub', 'sand', 'tundra', 'marsh'] as const;
export const shareOf = (value: number): number => Math.round(255 * clamp(value, 0, 1));

/** Pixels of the pictures. Those that are cut in two have halves of 4096 pixels, because many programs cannot read wider ones.
 * Those with several planes are as many times higher. */
export const sizes = {
  slopes: { width: 8192, height: 3733 },
  coast: { width: 8192, height: 3733 },
  heights: { width: 4096, height: 1866 },
  depth: { width: 2048, height: 933 },
  biomes: { width: 4096, height: 1866 },
  climate: { width: 512, height: 233 },
  /** Two for each map unit of `insetArea`, cut into strips from left to right. */
  inset: { width: 6568, height: 5160, parts: 4 },
} as const;
