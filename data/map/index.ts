/**
 * The map as scripts/map/build.mjs left it, all in map units. Lines are text that lines.ts reads. Provinces count from
 * 1 in the order they have here, lands that are not in the game from -1 down, and 0 is the open sea.
 */
export interface Drawing {
  /** Countries that are not in the game. */
  readonly others: readonly string[];
  /** The outlines of regions: borders by number, one after the other, all the way around. Backward ones count from -1 down. */
  readonly regions: Readonly<Record<string, readonly (readonly number[])[]>>;
  readonly provinces: Readonly<Record<string, {
    /** Where its armies stand, and where its town is. */
    readonly middle: readonly number[];
    readonly at: readonly number[];
    readonly rings: readonly (readonly number[])[];
  }>>;
  readonly rest: readonly (readonly (readonly number[])[])[];
  readonly borders: readonly (readonly [left: number, right: number, dry: number, line: string])[];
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
