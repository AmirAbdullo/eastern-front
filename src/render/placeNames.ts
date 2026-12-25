import { provinceFacts } from '../../data/map/provinces';
import { regionFacts } from '../../data/map/regions';
import { t } from '../text';

/* What provinces are called. The one with the city of its region has the region's name, most others that of a town. */

const DIRECTIONS = ['east', 'northeast', 'north', 'northwest', 'west', 'southwest', 'south', 'southeast'] as const;

const names = new Map<string, string>();

export function placeName(id: string): string {
  let name = names.get(id);
  if (name === undefined) names.set(id, (name = nameOf(id)));
  return name;
}

function nameOf(id: string): string {
  const { region, name, at } = provinceFacts[id]!;
  const city = t(`region.${region}`);
  if (id === region) return city;
  if (name) return name;
  // Empty land goes by where it is, as seen from the city.
  const [lon, lat] = regionFacts[region]!.city;
  let east = at[0] - lon;
  if (Math.abs(east) > 180) east -= Math.sign(east) * 360;
  const turn = Math.atan2(at[1] - lat, east * Math.cos((lat * Math.PI) / 180));
  return t(`province.${DIRECTIONS[(Math.round((turn * 4) / Math.PI) + 8) % 8]!}`, { region: city });
}

/** "Orel", or "Orel and Tula" */
export function placeList(ids: readonly string[]): string {
  return new Intl.ListFormat('en-GB').format(ids.map(placeName));
}
