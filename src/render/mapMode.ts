import { storage } from '../storage';

/** What the colors of the land say. STYLE.md, "Map modes", has the whole table. */
export const mapModes = ['political', 'terrain', 'supply', 'air', 'naval'] as const;

export type MapMode = (typeof mapModes)[number];

/** The one that comes `by` steps after another. After the last one the first comes again. */
export function nextMode(mode: MapMode, by = 1): MapMode {
  const { length } = mapModes;
  return mapModes[(mapModes.indexOf(mode) + by + length) % length]!;
}

const KEY = 'eastern-front.mapMode';

/** The one from the last visit. */
export function keptMode(): MapMode {
  try {
    return mapModes.find((mode) => mode === storage.getItem(KEY)) ?? 'political';
  } catch {
    return 'political';
  }
}

export function keepMode(mode: MapMode): void {
  try {
    storage.setItem(KEY, mode);
  } catch {
    // Then it holds until the page closes.
  }
}
