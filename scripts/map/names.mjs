// What provinces are called: after the most important town in them, by the name it had then.
import { read, unwrap } from './grid.mjs';
import { notThen, thenCalled } from './thenCalled.ts';
import textEnglish from '../../data/textEnglish.json' with { type: 'json' };

/** Towns with at least this many people today count for something in a war. */
const TOWN = 150_000;

/** Gives each province its `name`, null without a town, `points` for what is there, and moves its place to the town. */
export function nameProvinces(facts, { province, regions, towns, townCell, ownProvinces }) {
  const found = [];
  // A town on the coast may be a cell out at sea, which belongs to its province as well.
  const numberAt = (called, at) => province[townCell(called, at)] - 1;
  const add = (key, number, at, name, weight, people, known) => {
    if (number >= 0) found.push({ number, at: [unwrap(at[0]), at[1]], name, weight, people, known, isOwn: ownProvinces.includes(key) });
  };
  for (const [id, at] of Object.entries(towns)) add(id, numberAt(id, at), at, textEnglish[`town.${id}`], 0, 0, true);
  for (const { geometry, properties } of read('ne_10m_populated_places_simple.json').features) {
    const { name, nameascii, pop_max: people } = properties;
    const { coordinates: at } = geometry;
    const number = numberAt(name, at);
    const own = regions[facts[number]?.region]?.id;
    const keys = [`${own} ${nameascii ?? name}`, name, nameascii];
    const later = keys.find((key) => key in notThen);
    if (later !== undefined) {
      if (notThen[later]) add(null, number, at, notThen[later], people, 0, false);
      continue;
    }
    add(name, number, at, thenCalled[keys.find((key) => key in thenCalled)] ?? name, people, people, false);
  }

  // A province that was made for a town goes by it. Of two towns with the same name, the one that is known has it, and else the bigger one.
  const taken = new Set([...regions.map(({ id }) => textEnglish[`region.${id}`]), ...Object.keys(towns).map((id) => textEnglish[`town.${id}`])]);
  const best = new Map();
  for (const town of found.toSorted((a, b) => b.isOwn - a.isOwn || b.known - a.known || b.weight - a.weight)) {
    if (best.has(town.number) || facts[town.number].isMain || (!town.known && taken.has(town.name))) continue;
    best.set(town.number, town);
    taken.add(town.name);
  }
  const most = facts.map(() => 0);
  for (const { number, people } of found) most[number] = Math.max(most[number], people);
  return facts.map((fact, i) => {
    if (fact.isMain) return { ...fact, name: null, points: fact.terrain === 'city' ? 10 : 5 };
    const town = best.get(i);
    if (!town) return { ...fact, name: null, points: 0 };
    const { city } = regions[fact.region];
    // Right at the edge of the big city it is a part of it.
    if (Math.hypot(town.at[0] - unwrap(city[0]), town.at[1] - city[1]) < 0.05) return { ...fact, name: null, points: 0 };
    return { ...fact, at: town.at, name: town.name, points: town.known || most[i] >= TOWN * 4 ? 2 : most[i] >= TOWN ? 1 : 0 };
  });
}
