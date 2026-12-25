// Which provinces troops can go between: over land where a border is long enough, and over the water where a lane is open.
import { placeOf } from './grid.mjs';
import { kilometers } from './grow.mjs';

/** How many stretches of coast a lane has on each side, and how much longer than the shortest way they may be. */
const LANDINGS = 3;
const LONGER = 1.6;
/**
 * A part of a region with ways over land to others needs no strait to its own country. It has one only where the water is really
 * narrow, in kilometers, and the way from town to town is short.
 */
const [NARROW, SHORT] = [40, 200];
/** Farther than this it is an ocean, and ships leave from one port for another. In kilometers. */
const OCEAN = 1000;

/** How much of a border has to run on a river to make it a crossing, or right beside one: borders of countries are often drawn a cell off. */
const [ON_RIVER, BESIDE_RIVER] = [0.5, 0.75];

export function linkUp({ arcs, facts, regions, roads, lanes, straits, least }) {
  const pairs = new Map();
  for (const { left, right, length, easy, wet, beside, isMain } of arcs) {
    // Nobody walks from an island of one province to the mainland of another.
    if (left <= 0 || right <= 0 || left === right || length === 0 || !isMain) continue;
    const key = left < right ? `${left} ${right}` : `${right} ${left}`;
    const pair = pairs.get(key) ?? { a: Math.min(left, right) - 1, b: Math.max(left, right) - 1, length: 0, easy: 0, wet: 0, beside: 0 };
    pair.length += length;
    pair.easy += easy;
    pair.wet += wet;
    pair.beside += beside;
    pairs.set(key, pair);
  }
  const all = [...pairs.values()];
  const open = new Set(all.filter(({ easy }) => easy >= least));
  const straitPairs = [];

  // Groups of provinces that hang together
  const parent = facts.map((_, i) => i);
  const root = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const km = (a, b) => Math.max(Math.round(kilometers(facts[a].at, facts[b].at)), 30);
  const widest = (list) => list.reduce((best, pair) => (!best || pair.easy > best.easy || (pair.easy === best.easy && pair.length > best.length) ? pair : best), null);

  /** Whether the part of its region that a province hangs together with has a way over land to another region. */
  const hasWaysOut = (i) => [...open].some(({ a, b }) => facts[a].region !== facts[b].region &&
    [a, b].some((end) => facts[end].region === facts[i].region && root(end) === root(i)));

  /* Inside of a region there is a way to every province, over a border that is short or in the desert if need be, or by boat. */
  regions.forEach((_, region) => {
    const own = facts.flatMap((fact, i) => (fact.region === region ? [i] : []));
    for (const i of own) parent[i] = i;
    const inside = all.filter(({ a, b }) => facts[a].region === region && facts[b].region === region);
    for (const pair of inside) if (open.has(pair)) parent[root(pair.a)] = root(pair.b);
    for (;;) {
      const next = widest(inside.filter(({ a, b }) => root(a) !== root(b)));
      if (!next) break;
      open.add(next);
      parent[root(next.a)] = root(next.b);
    }
    while (new Set(own.map(root)).size > 1) {
      const best = own.filter((i) => facts[i].coast.length > 0).flatMap((a) => own.filter((b) => a < b && facts[b].coast.length > 0 && root(a) !== root(b)).map((b) => ({ a, b, far: gap(facts[a], facts[b]) })))
        .reduce((one, other) => (!one || other.far < one.far ? other : one), null);
      // Without a coast it is a country in two parts, with another one in between.
      if (!best) break;
      // Over an ocean it is ships in any case, as from Wake to Guam.
      const isNarrow = best.far <= NARROW && km(best.a, best.b) <= SHORT;
      straitPairs.push({ ...best, strait: isNarrow || (best.far <= OCEAN && ![best.a, best.b].some((i) => root(i) !== root(own[0]) && hasWaysOut(i))) });
      parent[root(best.a)] = root(best.b);
    }
  });

  /* Roads through the desert, and an oasis has at least the way to its own country. */
  const between = (one, other) => all.filter(({ a, b }) => [facts[a].region, facts[b].region].sort().join() === [one, other].sort().join());
  for (const road of roads) {
    const pair = widest(between(...road.map((id) => regions.findIndex((region) => region.id === id))));
    if (pair) open.add(pair);
  }
  regions.forEach((region, i) => {
    const own = all.filter(({ a, b }) => (facts[a].region === i) !== (facts[b].region === i));
    if (own.length === 0 || own.some((pair) => open.has(pair))) return;
    const alike = ({ a, b }) => Number(regions[facts[a].region].owners.join() === regions[facts[b].region].owners.join());
    open.add(own.toSorted((x, y) => alike(y) - alike(x) || y.length - x.length)[0]);
  });

  const links = [...open].map(({ a, b, length, wet, beside }) => ({ a: facts[a].id, b: facts[b].id, km: km(a, b), wet: wet > length * ON_RIVER || beside > length * BESIDE_RIVER }));

  /* The stretches of coast on both sides of a lane that are closest to each other */
  const byRegion = new Map(regions.map(({ id }, i) => [id, facts.flatMap((fact, j) => (fact.region === i && fact.coast.length > 0 ? [j] : []))]));
  const crossings = straitPairs.map(({ a, b, strait }) => ({ a: facts[a].id, b: facts[b].id, km: km(a, b), strait }));
  const isStrait = new Set(straits.map((pair) => pair.toSorted().join()));
  for (const lane of new Map([...straits, ...lanes].map((pair) => [pair.toSorted().join(), pair])).values()) {
    const [from, to] = lane.map((id) => byRegion.get(id));
    if (!from?.length || !to?.length) throw new Error(`No coast for ${lane}`);
    const ways = from.flatMap((a) => to.map((b) => ({ a, b, far: gap(facts[a], facts[b]) }))).sort((x, y) => x.far - y.far);
    const used = { a: new Set(), b: new Set() };
    const isOcean = ways[0].far > OCEAN;
    if (isOcean) {
      const isPort = (i) => Number(facts[i].isMain);
      ways.sort((x, y) => isPort(y.a) + isPort(y.b) - isPort(x.a) - isPort(x.b) || x.far - y.far);
    }
    const most = ways[0].far * LONGER + 80;
    let count = 0;
    for (const { a, b, far } of ways) {
      if (far > most || count === (isOcean ? 1 : LANDINGS)) break;
      // Every way is new for one side at least: another beach, or another port.
      if (used.a.has(a) && used.b.has(b)) continue;
      count++;
      used.a.add(a);
      used.b.add(b);
      if (!open.has(pairs.get(`${Math.min(a, b) + 1} ${Math.max(a, b) + 1}`))) crossings.push({ a: facts[a].id, b: facts[b].id, km: km(a, b), strait: isStrait.has(lane.toSorted().join()) });
    }
  }
  return { links, crossings };
}

/** Kilometers of water between two coasts, near enough: a part of the cells on both. */
function gap(one, other) {
  let best = Infinity;
  const few = ({ coast, cells }) => (coast.length > 0 ? coast : cells);
  const [as, bs] = [few(one), few(other)];
  const [stepA, stepB] = [Math.ceil(as.length / 60), Math.ceil(bs.length / 60)];
  for (let i = 0; i < as.length; i += stepA) {
    const at = placeOf(as[i]);
    for (let j = 0; j < bs.length; j += stepB) best = Math.min(best, kilometers(at, placeOf(bs[j])));
  }
  return best;
}
