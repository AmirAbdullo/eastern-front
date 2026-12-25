import { provinceFacts } from '../../data/map/provinces';
import { regionFacts } from '../../data/map/regions';
import { t } from '../text';

/* What provinces are called. The one with the city of its state has the state's name, most others that of a town. */

const DIRECTIONS = ['east', 'northeast', 'north', 'northwest', 'west', 'southwest', 'south', 'southeast'] as const;

let names: ReadonlyMap<string, string> | null = null;

export function placeName(id: string): string {
  return (names ??= nameAll()).get(id)!;
}

/** All at once, because no two may have the same name. */
function nameAll(): ReadonlyMap<string, string> {
  const found = new Map(Object.keys(regionFacts).map((region) => [region, t(`region.${region}`)]));
  const cities = new Set(found.values());
  // Empty land goes by where it is, as seen from the city: "Stettin North". So does a town that shares its name with a city.
  const empty = new Map<string, { id: string; far: number }[]>();
  for (const [id, { region, name, at: [lon, lat] }] of Object.entries(provinceFacts)) {
    if (id === region) continue;
    if (name && !cities.has(name)) {
      found.set(id, name);
      continue;
    }
    const city = regionFacts[region]!.city;
    let east = lon - city[0];
    if (Math.abs(east) > 180) east -= Math.sign(east) * 360;
    const x = east * Math.cos((city[1] * Math.PI) / 180);
    const y = lat - city[1];
    const way = DIRECTIONS[(Math.round((Math.atan2(y, x) * 4) / Math.PI) + 8) % 8]!;
    const text = t(`province.${way}`, { state: found.get(region)! });
    const same = empty.get(text);
    if (same) same.push({ id, far: Math.hypot(x, y) });
    else empty.set(text, [{ id, far: Math.hypot(x, y) }]);
  }
  // Two in the same direction: the closest has the plain name, the next one is "Stettin North 2".
  for (const [text, places] of empty) {
    places.sort((a, b) => a.far - b.far).forEach(({ id }, i) => found.set(id, i === 0 ? text : `${text} ${i + 1}`));
  }
  return found;
}

/** "Orel", "Orel and Tula", or "Orel, Tula and 5 more" */
export function placeList(ids: readonly string[], most = 3): string {
  return shortList(ids.map(placeName), most);
}

/** Some names, and how many more there are. */
export function shortList(names: readonly string[], most: number): string {
  const all = names.length > most ? [...names.slice(0, most - 1), t('campaignReport.others', { count: names.length - most + 1 })] : names;
  return new Intl.ListFormat('en-GB').format(all);
}
