import type { LonLat } from './projection';

/** Hexes of a piece of real ground for a battle: as many as the largest battle map has. */
export const COLUMNS = 19;
export const LINES = 13;

/** What is on them, by the number that stands for it in the file. */
export const battleTerrain = ['sea', 'plains', 'forest', 'hills', 'city', 'river'] as const;

export type Way = 'west' | 'north' | 'east' | 'south';

/**
 * Which way an attack from one city on another comes, of four. West and north are on the left side of the map, so that it lies as
 * maps do, or on its side with north to the left, but is never seen in a mirror.
 */
export function wayOf([lonA, latA]: LonLat, [lonB, latB]: LonLat): Way {
  // The short way around the world
  const east = ((((lonB - lonA + 180) % 360) + 360) % 360 - 180) * Math.cos(((latA + latB) / 2 / 180) * Math.PI);
  const south = latA - latB;
  if (Math.abs(east) >= Math.abs(south)) return east > 0 ? 'west' : 'east';
  return south > 0 ? 'north' : 'south';
}
