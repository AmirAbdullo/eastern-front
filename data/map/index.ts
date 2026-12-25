/** The map as scripts/map/build.mjs left it, all in map units. It is text that lines.ts reads. */
export interface Drawing {
  /** Where the armies of each province stand, seen from its town, in the order of provinces.json. */
  readonly middles: string;
  /** Provinces count from 1 in the same order, lands that are not in the game from -1 down, and 0 is the open sea. */
  readonly borders: string;
  readonly land: readonly string[];
  readonly lakes: readonly string[];
  /** Smaller numbers are bigger rivers. */
  readonly rivers: readonly (readonly [rank: number, line: string])[];
  /** What most of each square of half a degree is, by its place in `grounds`, row by row from the north. */
  readonly ground: string;
}

/** Nothing until `loadMap` is done. */
export let map: Drawing | undefined;

/** Fetches the map. It is most of the game's size, so the title shows before it is there. */
export async function loadMap(): Promise<void> {
  map ??= (await import('./drawing.json')).default as unknown as Drawing;
}

export const grounds = ['water', 'plains', 'forest', 'hills', 'mountains', 'desert', 'marsh'] as const;
export type Ground = (typeof grounds)[number];
/** Degrees across a square of `ground`. */
export const GROUND_SIZE = 0.5;
