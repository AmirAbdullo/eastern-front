/** Longitude and latitude, in degrees. */
export type LonLat = readonly [lon: number, lat: number];

/** The part of the world that a campaign shows, in degrees. */
export interface Edges {
  readonly west: number;
  readonly east: number;
  readonly south: number;
  readonly north: number;
}

/** The map is cut in the Pacific, where there is hardly any land. Past its east edge it goes on at its west edge. */
export const mapEdges: Edges = { west: -170, east: 190, south: -56, north: 73.5 };

/** Map units per degree of longitude. */
export const UNIT = 45;

/**
 * A relative of Miller's projection. Like his, it is Mercator's with the latitudes pulled toward the equator first and
 * the result stretched back: with a factor of 1 it would be Mercator's, with his factor of 0.8 Europe looks squat. At 0.9
 * countries keep their shapes, and the far north does not fill the map. North is up everywhere, and both sides fit together.
 */
const PULL = 0.9;
const up = (lat: number): number =>
  (Math.log(Math.tan(Math.PI / 4 + (lat * PULL * Math.PI) / 360)) / PULL) * (180 / Math.PI);

/** From coordinates to the map. Its top left corner is 0, 0. */
export function project([lon, lat]: LonLat): readonly [x: number, y: number] {
  return [(lon - mapEdges.west) * UNIT, (up(mapEdges.north) - up(lat)) * UNIT];
}

/** From the map to coordinates. */
export function locate(x: number, y: number): LonLat {
  const height = ((up(mapEdges.north) - y / UNIT) * Math.PI) / 180;
  return [x / UNIT + mapEdges.west, ((Math.atan(Math.exp(height * PULL)) - Math.PI / 4) * 360) / Math.PI / PULL];
}
