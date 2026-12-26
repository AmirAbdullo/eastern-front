import { climateAt } from '../../../data/map/climate';
import { locate, type LonLat } from '../../../data/map/projection';
import type { Point } from '../../core/hex';

/** Most of the plains that the war is fought on are about as high as this. */
const PLAINS = 150;
/** And about as high as this are the battlefields in hills and mountains, where snow comes earlier and stays longer. */
const HEIGHTS: Readonly<Record<string, number>> = { hills: 450, mountains: 1200 };

export const heightOf = (terrain: string): number => HEIGHTS[terrain] ?? PLAINS;

/** Where on earth a spot is. Most campaigns show only a part of the world, and count from the corner of that part. */
export const placeOn = (origin: Point, at: Point): LonLat => locate(origin.x + at.x, origin.y + at.y);

/** Whether snow lies on a battlefield, by the same climate as on the map. It only changes how the ground looks. */
export function liesInSnow(day: string, [lon, lat]: LonLat, meters = PLAINS): boolean {
  const date = new Date(`${day}T00:00:00Z`);
  const dayOfYear = (date.getTime() - Date.UTC(date.getUTCFullYear(), 0, 1)) / 86_400_000 + 1;
  return climateAt(lon, lat, meters, dayOfYear).snow > 0.5;
}
