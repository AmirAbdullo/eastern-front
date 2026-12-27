/** What the colors of the land say. STYLE.md, "Map modes", has the whole table. */
export const mapModes = ['political', 'terrain', 'supply', 'air', 'naval'] as const;

export type MapMode = (typeof mapModes)[number];

/** The one that comes `by` steps after another. After the last one the first comes again. */
export function nextMode(mode: MapMode, by = 1): MapMode {
  const { length } = mapModes;
  return mapModes[(mapModes.indexOf(mode) + by + length) % length]!;
}
