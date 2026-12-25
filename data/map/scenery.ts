/*
 * Rails and towns, which only look good and never count for the rules. (Package A writes rails.json and places.json and fills
 * in `loadScenery`. Package D draws them. So far there are none.)
 */

interface Spot {
  readonly x: number;
  readonly y: number;
}

/** rails.json. Lines are texts of `encodeLine`, in map units of the whole world, and end at a town or where they meet others. */
export interface RailsFile {
  readonly lines: readonly (readonly [rank: Rail['rank'], line: string])[];
}

/** places.json: for each town where it is (map units of the whole world, to a tenth), its size and its turn. */
export interface PlacesFile {
  readonly places: readonly (readonly [x: number, y: number, size: Place['size'], turn: number])[];
}

export interface Rail {
  /** 1 is on the shortest way between two cities of states (`mainRails`), 2 is every other one (`rails`). */
  readonly rank: 1 | 2;
  readonly line: readonly Spot[];
}

export interface Place {
  readonly at: Spot;
  /** By how many people live there today: from 20,000, 50,000, 150,000, 500,000 and 1.5 million, and 5 is for `bigCities`. Above 3 only cities of states. */
  readonly size: 0 | 1 | 2 | 3 | 4 | 5;
  /** Along which rail or river it is built: degrees from 0 to 179, where 0 is to the right and 90 down. */
  readonly turn: number;
}

export interface Scenery {
  readonly rails: readonly Rail[];
  /** The larger ones first. */
  readonly places: readonly Place[];
}

/** Only for a map that somebody plays on, and never for the title. A layer takes `WorldShapes.origin` off to get to its own map. */
export async function loadScenery(): Promise<Scenery> {
  // import('./rails.json') and import('./places.json') go here, so that each is a file of its own that loads late.
  return { rails: [], places: [] };
}
