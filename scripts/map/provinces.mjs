// Divides every region into provinces. They grow from its city and from spots spread evenly around it, and like the
// regions they take their time to cross rivers and climb slopes, so that is where they meet.
import { CLIMB, RIVER, SLOW, kilometers, rough } from './grow.mjs';
import { CELLS, COLS, HIGH, WIDE, areaOf, placeOf } from './grid.mjs';

/** Km² that a province has where the war was fought, for small regions. Large ones have larger provinces. */
const SIZE = 6600;
/** Up to this many km² the number grows with the land, and after that a lot slower. */
const LARGE = 90_000;
const [SMALL_POWER, LARGE_POWER] = [0.84, 0.42];
/** An island with less than this share of a normal province belongs to the closest one. */
const PIECE = 0.3;
/** Land that others cut off is a province of its own from this many km² on, if it borders on them for this many kilometers. */
const CUT_OFF = 500;
const LONG = 20;
/** The bank of a wide river is a province of its own from this many km² on, in any case. */
const BANK = 2000;
/** Kilometers from an island to the coast that it is a part of, and between islands that belong together. */
const ISLAND = 15;
/** Provinces smaller than this share of the average in their region are joined to a neighbor. */
const SLIVER = 0.3;
/** How often the spots move to the middle of their land. Where they are far apart, nobody sees the difference. */
const ROUNDS = [6, 3];

/** How finely a part of the world is divided, by who fought there. */
const theaters = [
  // Europe up to the Volga
  { west: -11, east: 49, south: 35, north: 62, share: 1 },
  // China, Korea and Japan
  { west: 104, east: 146, south: 20, north: 48, share: 0.8 },
  // The coast of North Africa
  { west: -6, east: 35, south: 28, north: 37.5, share: 0.8 },
  // Scandinavia, the Caucasus, Turkey
  { west: -11, east: 52, south: 35, north: 72, share: 0.7 },
  // Southeast Asia and the islands
  { west: 91, east: 163, south: -12, north: 30, share: 0.65 },
];
const theaterOf = ([lon, lat]) => theaters.find(({ west, east, south, north }) => lon > west && lon < east && lat > south && lat < north);
const shareOf = (at) => theaterOf(at)?.share ?? 0.45;

export const countFor = (area, city) => {
  const small = (Math.min(area, LARGE) / SIZE) ** SMALL_POWER;
  return Math.max(Math.round(small * Math.max(area / LARGE, 1) ** LARGE_POWER * shareOf(city)), 1);
};

/**
 * Divides some regions, given by number from 1. `label` has the region of every cell. Returns for each region its provinces: the cell
 * each grew from, the land that hangs together with it, and its islands. The first is the one with the region's city. A region's
 * `towns` each get one as well: the cell `start` of the town, and on a wide river the cell `side` on its bank.
 */
export function divide({ label, land, rivers, wide: wideRivers, heights, ground, regions }, numbers) {
  const wanted = new Set(numbers);
  const cellsOf = regions.map(() => []);
  for (let cell = 0; cell < CELLS; cell++) if (land[cell] === 1 && wanted.has(label[cell])) cellsOf[label[cell] - 1].push(cell);
  const cost = new Float64Array(CELLS).fill(Infinity);
  const root = new Int32Array(CELLS).fill(-1);
  /** For every cell of land, which piece of its region it is in, from 1. */
  const pieceAt = new Uint16Array(CELLS);

  /** Spreads from some cells over the land of their region, as far as they are closer than what was there before. */
  const spread = (starts, number) => {
    const buckets = [];
    const push = (cell, at, from) => {
      if (at >= cost[cell]) return;
      cost[cell] = at;
      root[cell] = from;
      (buckets[Math.floor(at / 3)] ??= []).push(cell, at);
    };
    for (const [cell, from] of starts) push(cell, 0, from);
    for (let i = 0; i < buckets.length; i++) {
      const bucket = buckets[i];
      if (!bucket) continue;
      for (let n = 0; n < bucket.length; n += 2) {
        const cell = bucket[n];
        const at = bucket[n + 1];
        if (at > cost[cell]) continue;
        const wide = WIDE[Math.floor(cell / COLS)];
        around(cell, (other, side) => {
          if (label[other] !== number || land[other] !== 1 || pieceAt[other] !== pieceAt[cell]) return;
          const km = side === 0 ? wide : side === 1 ? HIGH : Math.hypot(wide, HIGH);
          let step = km * SLOW[ground[other]] ** 0.5 * bumpy(other);
          if (rivers[other] && !rivers[cell]) step += RIVER[rivers[other]];
          step += (Math.abs(heights[other] - heights[cell]) / 100) * CLIMB * 0.7;
          push(other, at + step, root[cell]);
        });
      }
      buckets[i] = null;
    }
  };

  return numbers.map((number) => {
    const i = number - 1;
    const region = regions[i];
    const cells = cellsOf[i];
    const size = cells.reduce((sum, cell) => sum + areaOf(cell), 0);
    const count = countFor(size, region.city);
    const normal = size / count;

    /* Pieces of land that hang together, by more than a corner. Every one that is large enough gets provinces of its own. */
    const hasWalls = theaterOf(region.city) !== undefined;
    const least = Math.max(normal * PIECE, 900);
    const pieces = [];
    for (const start of cells) {
      if (pieceAt[start]) continue;
      const piece = { cells: [start], area: 0, border: 0 };
      pieceAt[start] = 1;
      for (const cell of piece.cells) {
        piece.area += areaOf(cell);
        around(cell, (other, side) => {
          if (side === 2 || land[other] !== 1) return;
          if (label[other] !== number) piece.border += side === 0 ? HIGH : WIDE[Math.floor(cell / COLS)];
          else if (!pieceAt[other]) {
            pieceAt[other] = 1;
            piece.cells.push(other);
          }
        });
      }
      const smallest = Math.min(least, BANK);
      const banks = hasWalls && piece.area > smallest * 2 ? banksOf(piece.cells, wideRivers, smallest, [region, ...region.towns]) : [];
      pieces.push(...(banks.length > 1 ? banks.map((own) => ({ cells: own, area: areaIn(own), border: 0, isBank: true })) : [piece]));
    }
    pieces.forEach((piece, k) => { for (const cell of piece.cells) pieceAt[cell] = k + 1; });
    const pieceOf = (cell) => pieces[pieceAt[cell] - 1];
    let { start } = region;
    // A city on an island right off the coast, like Venice, goes with the land behind it.
    if (pieceOf(start).area < normal * PIECE) {
      const spot = placeOf(start);
      const close = pieces.filter(({ area }) => area >= normal * PIECE).flatMap((piece) => piece.cells)
        .map((cell) => ({ cell, far: kilometers(spot, placeOf(cell)) })).reduce((best, one) => (one.far < best.far ? one : best), { far: ISLAND });
      start = close.cell ?? start;
    }
    /** The spots that stay where they are: the city, and the towns with a province of their own. */
    const fixed = new Set([start, ...region.towns.map((town) => town.start)]);
    const settled = new Set([...fixed].map(pieceOf));
    const own = new Set(pieces.filter((piece) => settled.has(piece) || piece.isBank || piece.area > least || (piece.area > CUT_OFF && piece.border > LONG)));
    /** For islands that are large enough together, the largest of them: it is a province, and the others belong to it. */
    const largestOf = new Map();
    for (const group of archipelagos(pieces.filter((piece) => !own.has(piece) && piece.border === 0))) {
      if (group.reduce((sum, { area }) => sum + area, 0) <= least) continue;
      const largest = group.reduce((best, piece) => (piece.area > best.area ? piece : best));
      own.add(largest);
      for (const piece of group) largestOf.set(piece, largest);
    }

    let seeds = [];
    for (const piece of own) {
      const most = Math.max(Math.round(piece.area / normal), 1);
      const [first, ...later] = [...fixed].filter((seed) => pieceOf(seed) === piece);
      const mine = [first ?? middleOf(piece.cells)];
      for (const cell of piece.cells) cost[cell] = Infinity;
      spread([[mine[0], mine[0]]], number);
      // Always the spot that is farthest from those there are
      while (mine.length < most) {
        const next = piece.cells.reduce((far, cell) => (cost[cell] > cost[far] ? cell : far));
        mine.push(next);
        spread([[next, next]], number);
      }
      // Then each moves to the middle of what it got, except for the one in the city.
      for (let round = 0; round < ROUNDS[Number(size > 3 * LARGE)] && most > 1; round++) {
        const groups = new Map(mine.map((seed) => [seed, []]));
        for (const cell of piece.cells) groups.get(root[cell])?.push(cell);
        mine.splice(0, mine.length, ...mine.map((seed) => (seed === first ? seed : middleOf(groups.get(seed)))));
        for (const cell of piece.cells) cost[cell] = Infinity;
        spread(mine.map((seed) => [seed, seed]), number);
      }
      // The other towns come on top: they only take land from those around them, or a small region would lose provinces for them.
      mine.push(...later);
      spread(later.map((seed) => [seed, seed]), number);
      seeds.push(...mine);
    }

    // A city or town on a wide river begins with the land on its bank, or its neighbors would take that.
    const landing = [region, ...region.towns].filter((town) => fixed.has(town.start) && town.side !== null)
      .flatMap((town) => cellsBetween(town.start, town.side).filter((cell) => root[cell] === town.start));
    dealOut([...seeds, ...landing], (cell) => (label[cell] === number ? pieceAt[cell] : 0), (cell) => hasWalls && wideRivers[cell] === 1, root);
    let groups = new Map(seeds.map((seed) => [seed, []]));
    for (const cell of cells) if (groups.has(root[cell]) && cost[cell] < Infinity) groups.get(root[cell]).push(cell);
    // Small ones go to the neighbor they share the longest border with.
    for (;;) {
      const [smallest] = [...groups].filter(([seed, list]) => !fixed.has(seed) && pieceOf(seed).cells.length > list.length && areaIn(list) < normal * SLIVER)
        .sort((a, b) => a[1].length - b[1].length);
      if (!smallest) break;
      const [seed, list] = smallest;
      const touched = new Map();
      for (const cell of list) around(cell, (other, side) => { if (side !== 2 && land[other] === 1 && label[other] === number && pieceAt[other] === pieceAt[cell] && root[other] !== seed) touched.set(root[other], (touched.get(root[other]) ?? 0) + 1); });
      const to = [...touched].filter(([other]) => groups.has(other)).sort((a, b) => b[1] - a[1])[0]?.[0];
      if (to === undefined) break;
      for (const cell of list) root[cell] = to;
      groups.get(to).push(...list);
      groups.delete(seed);
    }
    // What is left are small islands: they belong to the closest one, or to the largest of their group.
    const islands = new Map([...groups.keys()].map((seed) => [seed, []]));
    for (const piece of pieces) {
      if (own.has(piece)) continue;
      const at = placeOf(piece.cells[0]);
      const near = [...groups.keys()].filter((seed) => !largestOf.has(piece) || pieceOf(seed) === largestOf.get(piece));
      const closest = near.reduce((best, seed) => (kilometers(at, placeOf(seed)) < kilometers(at, placeOf(best)) ? seed : best));
      islands.get(closest).push(...piece.cells);
    }
    // From the city on, the closest ones first
    const order = [...groups.keys()].sort((a, b) => (b === start) - (a === start) || kilometers(placeOf(start), placeOf(a)) - kilometers(placeOf(start), placeOf(b)));
    return order.map((seed) => ({ seed, cells: Int32Array.from(groups.get(seed)), islands: Int32Array.from(islands.get(seed)) }));
  });
}

/**
 * What a province only reached around a corner, or on a wide river, goes to the land beside it. It is easy to go down a river, so the
 * first one there would have a strip of it along all the others. `pieceOf` is 0 outside of the region, `root` the seed of each cell.
 */
function dealOut(seeds, pieceOf, isWide, root) {
  const reached = new Set(seeds);
  for (const cell of reached) around(cell, (other, side) => { if (side < 2 && pieceOf(other) === pieceOf(cell) && root[other] === root[cell] && !isWide(other)) reached.add(other); });
  for (const cell of reached) {
    around(cell, (other, side) => {
      if (side === 2 || pieceOf(other) !== pieceOf(cell) || reached.has(other)) return;
      root[other] = root[cell];
      reached.add(other);
    });
  }
}

/** Islands in groups: from each to the next one it is a short way over the water. */
function archipelagos(islands) {
  const coasts = islands.map(({ cells }) => {
    const own = new Set(cells);
    const places = cells.filter((cell) => [cell - 1, cell + 1, cell - COLS, cell + COLS].some((other) => !own.has(other))).map(placeOf);
    return { places, south: Math.min(...places.map(([, lat]) => lat)), north: Math.max(...places.map(([, lat]) => lat)) };
  });
  const far = ISLAND / (HIGH * 20);
  const isNear = (one, other) => one.south - far < other.north && other.south - far < one.north &&
    one.places.some((a) => other.places.some((b) => Math.abs(a[1] - b[1]) < far && kilometers(a, b) < ISLAND));
  const groups = [];
  const left = new Set(islands.keys());
  for (const first of left) {
    left.delete(first);
    const group = [first];
    for (const i of group) {
      for (const j of left) {
        if (!isNear(coasts[i], coasts[j])) continue;
        left.delete(j);
        group.push(j);
      }
    }
    groups.push(group.map((i) => islands[i]));
  }
  return groups;
}

/**
 * The banks of the wide rivers in a piece of land, each with half of the river. One that is too small for a province goes to the bank
 * it touches most, and so does the land between two arms. A city or town right at the river, on the cell `start`, has the bank of the
 * cell `side`.
 */
export function banksOf(cells, wide, least, towns) {
  const bankAt = new Map(cells.map((cell) => [cell, 0]));
  const banks = [];
  const add = (cell, mark) => {
    bankAt.set(cell, mark);
    banks[mark - 1].push(cell);
  };
  for (const start of cells) {
    if (wide[start] || bankAt.get(start) !== 0) continue;
    const mark = banks.push([]);
    add(start, mark);
    for (const cell of banks[mark - 1]) around(cell, (other) => { if (bankAt.get(other) === 0 && !wide[other]) add(other, mark); });
  }
  if (banks.length < 2) return [cells];
  for (const { start, side } of towns) {
    if (bankAt.get(start) === 0 && bankAt.get(side) > 0) for (const cell of cellsBetween(start, side)) if (bankAt.get(cell) === 0) add(cell, bankAt.get(side));
  }
  const edge = banks.flat();
  for (const cell of edge) {
    around(cell, (other) => {
      if (bankAt.get(other) !== 0) return;
      add(other, bankAt.get(cell));
      edge.push(other);
    });
  }
  for (;;) {
    const [small] = banks.filter((bank) => bank.length > 0 && areaIn(bank) < least).sort((a, b) => a.length - b.length);
    if (!small) break;
    const own = bankAt.get(small[0]);
    const touched = new Map();
    for (const cell of small) around(cell, (other) => { if (bankAt.has(other) && bankAt.get(other) !== own) touched.set(bankAt.get(other), (touched.get(bankAt.get(other)) ?? 0) + 1); });
    const [to] = [...touched].sort((a, b) => b[1] - a[1])[0] ?? [];
    if (to === undefined) break;
    for (const cell of small.splice(0)) add(cell, to);
  }
  return banks.filter((bank) => bank.length > 0);
}

/**
 * Puts together what `divide` returned for all regions: the province of every cell, from 1, and for each province its id, region and
 * cells, and which of those hang together with the cell it grew from. The one with the city has the same id as its region.
 */
export function joinUp({ label, regions }, divided) {
  const province = new Int16Array(CELLS);
  const provinces = [];
  divided.forEach((list, i) => list.forEach(({ seed, cells, islands }, k) => {
    const own = provinces.push({ id: k === 0 ? regions[i].id : `${regions[i].id}-${k}`, region: i, seed, mainland: [...cells], cells: [...cells, ...islands] });
    for (const cell of provinces[own - 1].cells) province[cell] = own;
  }));

  /* The sea along a coast goes with the closest land, as far as the region has it. */
  let edge = provinces.flatMap(({ cells }) => cells);
  while (edge.length > 0) {
    const next = [];
    for (const cell of edge) {
      around(cell, (other, side) => {
        if (side === 2 || province[other] !== 0 || label[other] !== label[cell] || label[other] <= 0) return;
        province[other] = province[cell];
        next.push(other);
      });
    }
    edge = next;
  }
  const firstOf = regions.map((_, i) => provinces.findIndex(({ region }) => region === i) + 1);
  for (let cell = 0; cell < CELLS; cell++) {
    if (label[cell] < 0) province[cell] = label[cell];
    // Out at sea, where another region is in between
    else if (label[cell] > 0 && province[cell] === 0) province[cell] = firstOf[label[cell] - 1];
  }
  return { province, provinces };
}

/** Each cell's four sides and four corners, around the back of the map. No region comes near its north or south edge. */
function around(cell, visit) {
  const col = cell % COLS;
  const west = col === 0 ? COLS - 1 : -1;
  const east = col === COLS - 1 ? 1 - COLS : 1;
  if (cell < COLS || cell >= CELLS - COLS) return;
  visit(cell + west, 0);
  visit(cell + east, 0);
  visit(cell - COLS, 1);
  visit(cell + COLS, 1);
  visit(cell - COLS + west, 2);
  visit(cell - COLS + east, 2);
  visit(cell + COLS + west, 2);
  visit(cell + COLS + east, 2);
}

/** Like `rough` for regions, but finer, so that borders wind over open country as well. */
function bumpy(cell) {
  const [col, row] = [cell % COLS, Math.floor(cell / COLS)];
  const hash = (x, y) => {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const small = hash(col >> 1, row >> 1);
  const middle = hash((col >> 2) + 9000, (row >> 2) + 9000);
  return rough(cell) * (0.45 + 0.7 * small + 0.7 * middle);
}

/** The cells on a straight line between two that are close to each other, one side to the next. */
function cellsBetween(from, to) {
  const found = [from];
  while (found.at(-1) !== to) {
    const at = found.at(-1);
    const [dx, dy] = [(to % COLS) - (at % COLS), Math.floor(to / COLS) - Math.floor(at / COLS)];
    found.push(Math.abs(dx) > Math.abs(dy) ? at + Math.sign(dx) : at + Math.sign(dy) * COLS);
  }
  return found;
}

const areaIn = (cells) => cells.reduce((sum, cell) => sum + areaOf(cell), 0);

/** The cell that is closest to the middle of them all. */
function middleOf(cells) {
  let [x, y] = [0, 0];
  for (const cell of cells) {
    x += cell % COLS;
    y += Math.floor(cell / COLS);
  }
  [x, y] = [x / cells.length, y / cells.length];
  const wide = WIDE[Math.round(y)] / HIGH;
  let best = { cell: cells[0], far: Infinity };
  for (const cell of cells) {
    const far = (((cell % COLS) - x) * wide) ** 2 + (Math.floor(cell / COLS) - y) ** 2;
    if (far < best.far) best = { cell, far };
  }
  return best.cell;
}
