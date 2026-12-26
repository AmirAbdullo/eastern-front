/*
 * Rails and towns, which only look good and never count for the rules. scripts/map/rails.mjs writes both files, and
 * gl/scenery.ts and gl/towns.ts draw them.
 */
import { decodeLine } from './lines';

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
  /**
   * 1 is a main line (`mainRails`): on the shortest way between many cities of states, or a trunk line that everybody knew. 2 is
   * every other one (`rails`). Lines of both ranks can cross without a junction.
   */
  readonly rank: 1 | 2;
  readonly line: readonly Spot[];
}

export interface Place {
  readonly at: Spot;
  /**
   * By how many people live there today: from 20,000, 50,000, 150,000, 500,000 and 1.5 million, and 5 is for `bigCities`. Above 3
   * only cities of states. A few of size 0 are smaller: where a line ends, where a famous battle was, and cities of small states.
   */
  readonly size: 0 | 1 | 2 | 3 | 4 | 5;
  /** Along which rail or river it is built: degrees from 0 to 179, where 0 is to the right and 90 down. */
  readonly turn: number;
}

export interface Scenery {
  readonly rails: readonly Rail[];
  /** The larger ones first. */
  readonly places: readonly Place[];
}

/**
 * Only for a map that somebody plays on, and never for the title: each file is one of its own that loads late. A layer takes
 * `WorldShapes.origin` off to get to its own map.
 */
export async function loadScenery(): Promise<Scenery> {
  const [rails, places] = await Promise.all([import('./rails.json'), import('./places.json')]);
  // A JSON file has no types as narrow as these. rails.test.ts checks that they are true.
  const { lines } = rails.default as unknown as RailsFile;
  const { places: list } = places.default as unknown as PlacesFile;
  return {
    rails: lines.map(([rank, line]) => ({ rank, line: decodeLine(line) })),
    places: list.map(([x, y, size, turn]) => ({ at: { x, y }, size, turn })),
  };
}
