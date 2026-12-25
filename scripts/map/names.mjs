// What provinces are called: after the most important town in them, by the name it had then.
import { cellAt, read, unwrap } from './grid.mjs';
import { thenCalled } from './thenCalled.ts';
import textEnglish from '../../data/textEnglish.json' with { type: 'json' };

/** Towns with at least this many people today count for something in a war. */
const TOWN = 150_000;

/** Gives each province its `name`, null without a town, `points` for what is there, and moves its place to the town. */
export function nameProvinces(facts, { province, regions, towns }) {
  const found = facts.map(() => []);
  const provinceAt = (at) => facts[province[cellAt(at)] - 1];
  const add = (at, name, weight, known) => {
    const number = province[cellAt(at)];
    // A town on the coast may be a cell out at sea, which belongs to its province as well.
    if (number > 0) found[number - 1].push({ at: [unwrap(at[0]), at[1]], name, weight, known });
  };
  for (const { geometry, properties } of read('ne_10m_populated_places_simple.json').features) {
    const name = properties.nameascii ?? properties.name;
    const own = regions[provinceAt(geometry.coordinates)?.region]?.id;
    add(geometry.coordinates, thenCalled[`${own} ${name}`] ?? thenCalled[properties.name] ?? thenCalled[name] ?? properties.name, properties.pop_max, false);
  }
  for (const [id, at] of Object.entries(towns)) add(at, textEnglish[`town.${id}`], 0, true);
  const taken = new Set(Object.keys(towns).map((id) => textEnglish[`town.${id}`]));
  return facts.map((fact, i) => {
    const { isMain, region } = fact;
    if (isMain) return { ...fact, name: null, points: fact.terrain === 'city' ? 10 : 5 };
    const best = found[i].filter(({ name, known }) => known || !taken.has(name)).sort((a, b) => b.known - a.known || b.weight - a.weight)[0];
    if (best) taken.add(best.name);
    if (!best) return { ...fact, name: null, points: 0 };
    const city = regions[region].city;
    // Right at the edge of the big city it is a part of it.
    if (Math.hypot(best.at[0] - unwrap(city[0]), best.at[1] - city[1]) < 0.05) return { ...fact, name: null, points: 0 };
    return { ...fact, at: best.at, name: best.name, points: best.known || best.weight >= TOWN * 4 ? 2 : best.weight >= TOWN ? 1 : 0 };
  });
}
