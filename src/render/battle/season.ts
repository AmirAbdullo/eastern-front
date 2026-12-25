import type { LonLat } from '../../../data/map/projection';

/** Whether snow lies on a battlefield: a rough picture of European and Asian winters. It only changes how the ground looks. */
export function liesInSnow(day: string, [lon, lat]: LonLat): boolean {
  const month = Number(day.slice(5, 7));
  if (month === 11 || month === 3) return lat >= 62 || (lat >= 54 && lon >= 26);
  if (month !== 12 && month > 2) return false;
  return lat >= 58 || (lat >= 48.5 && lon >= 5) || (lat >= 45 && lon >= 21) || (lat >= 42 && lon >= 85);
}
