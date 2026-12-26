// What grows where, as shares of the eight biomes of data/mapLook.ts, from the land cover of the satellites (MODIS, IGBP
// classes). The classes say little by themselves: open shrubs are tundra in Lapland and desert in Australia, so the climate and
// the height decide what they mean. And what people have changed since the war is put back.
import { yearlyAt } from '../../../data/map/climate.ts';
import { locate } from '../../../data/map/projection.ts';
import { CELLS, cellAt, COLS, placeOf, readCover, readRelief, ROWS, SIZE, TOP } from '../grid.mjs';
import { biomes } from './encode.ts';
import { soften as blur } from './erosion.ts';
import { fillGaps } from './relief.mjs';
import { HEIGHT } from './shore.ts';

const clamp = (x) => Math.min(Math.max(x, 0), 1);
const smooth = (from, to, x) => { const t = clamp((x - from) / (to - from)); return t * t * (3 - 2 * t); };
/** 1 between `from` and `to`, and 0 from `fade` further out. */
const within = (from, to, fade, x) => smooth(from - fade, from, x) * (1 - smooth(to, to + fade, x));

const TOWN = 13;
const WATER = 0;

const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
function noise(x, y) {
  const [c, r] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - c, y - r].map((t) => t * t * (3 - 2 * t));
  const [up, down] = [r, r + 1].map((row) => hash(c, row) * (1 - u) + hash(c + 1, row) * u);
  return up * (1 - v) + down * v;
}
/** Patches of all sizes without a pattern, from 0 to 1. A spot always gets the same. */
const patches = (lon, lat) => (noise(lon * 1.6, lat * 2.8) * 4 + noise(lon * 4.1, lat * 7) * 3 + noise(lon * 9.7, lat * 16) * 2) / 9;

/** Marshes of the war that the source does not have: drained since, or too small for it. Middle, half axes in degrees, and how much of the low land they take. */
const marshes = [
  // Along the Pripet, drained from 1966 on
  { at: [27.4, 51.85], size: [4.4, 1.35], below: 168, share: 0.8 },
  // Along the Volkhov, between Novgorod and Lake Ladoga
  { at: [31.9, 59.1], size: [0.9, 0.9], below: 45, share: 0.55 },
  // The delta of the Danube
  { at: [29.3, 45.1], size: [0.6, 0.4], below: 8, share: 0.9 },
];

/** North of this line trees grow between the fields, and south of it was the open steppe. From the Prut to the Altai. */
const edgeOfSteppe = [[26, 46.4], [28.5, 47.2], [31, 48], [34, 48.9], [36.5, 49.6], [40, 50.6], [44, 51.6], [48, 52.4], [52, 52.8], [56, 53], [61, 53.6], [68, 54.4], [75, 54], [81, 52.8], [84, 51.5]];
function steppeAt(lon, lat) {
  const next = Math.max(edgeOfSteppe.findIndex(([x]) => x > lon), 1);
  const [[ax, ay], [bx, by]] = [edgeOfSteppe[next - 1], edgeOfSteppe[next]];
  const edge = ay + ((by - ay) * (lon - ax)) / (bx - ax);
  return within(27.5, 82.5, 1.5, lon) * (1 - smooth(edge - 0.9, edge + 0.7, lat)) * smooth(43, 45, lat);
}

/** Adds the shares for one cell to `add`. The order of the classes is that of IGBP. */
function sharesOf(kind, { lon, lat, meters, mean, summer, coast }, add) {
  const far = Math.abs(lat);
  /** Warm all year round. */
  const tropics = smooth(17, 21, mean);
  /** The far north, by where the classes change from open shrubs to grass in the source. */
  const north = smooth(56, 61, lat);
  /** Above the last trees. Tibet is a cold steppe instead, and looks like one. */
  const bare = Math.max(smooth(58, 62, lat), (1 - smooth(9, 12.5, summer)) * smooth(38, 42, far));
  /** Warm enough in summer for woods of larch, however cold the winter is. */
  const larch = smooth(11, 15, summer) * smooth(50, 56, lat);
  /** The mountains from Lake Baikal to the Pacific, where the ground never thaws. */
  const frozen = (1 - smooth(-4.5, -1.5, mean)) * smooth(49, 53, lat);
  /** Dry summers, from Portugal to Syria. */
  const dry = smooth(-12, -9, lon) * (1 - smooth(26, 46, lon)) * within(31, 42.5, 2, lat);
  /** Rain in every season keeps meadows green: by the sea, but not behind the Andes, and up in the Alps and the Carpathians. */
  const byTheSea = coast * smooth(36, 43, far) * (1 - dry) * (lat > 0 || lon > 0 ? 1 : 0);
  const wet = Math.max(byTheSea, within(5, 27, 2, lon) * within(43.5, 50, 1.5, lat) * smooth(500, 900, meters));
  switch (kind) {
    case 1: case 3: return add('conifer', 1);
    case 2: return add('broadleaf', 1);
    case 4: return add('broadleaf', 1);
    case 5: {
      const conifer = 0.88 - 0.55 * smooth(3, 13, mean);
      add('conifer', conifer);
      return add('broadleaf', 1 - conifer);
    }
    case 6: return add('scrub', 1);
    case 7: {
      const cold = Math.max(smooth(55, 60, lat), bare, (1 - smooth(-1, 3, mean)) * smooth(44, 50, far));
      // Between the Yenisei and the Pacific, and in Canada, thin woods of larch and spruce count as shrubs.
      const larches = 0.5 * larch * cold;
      add('conifer', larches);
      add('tundra', cold - larches);
      // It is the driest land with anything on it.
      add('scrub', (1 - cold) * 0.8);
      return add('sand', (1 - cold) * 0.2);
    }
    case 8: case 9: {
      // Trees with room between them: 8 has more of them. In the north that is the taiga close to its edge.
      const cold = Math.max(north, 1 - smooth(1, 5, mean));
      const trees = (kind === 8 ? 0.72 : 0.38) + 0.1 * cold;
      const conifers = Math.max(cold, 0.45 * (1 - smooth(3, 12, mean)));
      // Moss and lichen in the far north, bogs in Finland and Karelia, grass and bushes in the savanna, and meadows in between
      const open = 1 - trees;
      const moss = open * Math.max(smooth(61, 67, lat), north * (1 - within(8, 90, 8, lon)), frozen);
      const bog = (open - moss) * north;
      const mild = open - moss - bog;
      const bushes = Math.max(dry * 0.75, tropics * 0.3);
      const grass = Math.max(tropics, cold);
      const larches = 0.6 * moss * larch;
      const others = trees * (1 - conifers);
      add('conifer', trees * conifers + larches);
      add('broadleaf', others * (1 - dry * 0.45));
      add('scrub', others * dry * 0.45);
      add('tundra', moss - larches);
      add('marsh', bog);
      add('scrub', mild * bushes);
      add('steppe', mild * (1 - bushes) * grass);
      return add('fields', mild * (1 - bushes) * (1 - grass));
    }
    case 10: {
      const cold = Math.max(bare, frozen);
      const larches = 0.5 * larch * frozen * (1 - smooth(58, 62, lat));
      add('conifer', larches);
      add('tundra', cold - larches);
      const low = 1 - cold;
      add('fields', low * wet * 0.85);
      add('scrub', low * (1 - wet * 0.85) * dry * 0.6);
      return add('steppe', low * (1 - wet * 0.85) * (1 - dry * 0.6));
    }
    case 11: {
      const conifer = 0.2 * north;
      add('marsh', 1 - conifer);
      return add('conifer', conifer);
    }
    case 12: {
      const steppe = steppeAt(lon, lat);
      // Beyond the Volga nearly all of it was plowed after 1954.
      const wild = steppe * (0.45 + 0.4 * smooth(42, 58, lon));
      add('steppe', wild);
      return add('fields', 1 - wild);
    }
    case 14: {
      add('fields', 0.62);
      const conifer = 1 - smooth(3, 9, mean);
      add('conifer', 0.38 * conifer);
      return add('broadleaf', 0.38 * (1 - conifer));
    }
    case 15: return add('tundra', 1);
    case 16: {
      const cold = Math.max(smooth(52, 60, far), bare * smooth(44, 46, far) * smooth(800, 1600, meters));
      add('tundra', cold);
      return add('sand', 1 - cold);
    }
    default: throw new Error(`What is class ${kind}?`);
  }
}

/** South of the Sahara: the west, south, east and north of the part that is painted anew, and where that is all of it. */
const sahel = { west: -19, south: 8, east: 41, north: 23, full: [11, 19] };
/** How far around a cell counts, in cells, three times over. The change takes about five degrees then. */
const WIDELY = 24;

/**
 * The source calls everything desert up to one line, and grass from there on. In life thorn bushes come between, and sand and
 * grass reach into each other for hundreds of kilometers. So how much of the wider land around is sand decides here. That edge
 * comes and goes by up to 250 km, and patches of all sizes make it ragged. Fields, woods and marshes stay where they are.
 */
function mixSahel(place) {
  const { west, south, east, north, full } = sahel;
  const [start, cols, rows] = [cellAt([west, north]), Math.round((east - west) / SIZE), Math.round((north - south) / SIZE)];
  const cellOf = (i) => start + Math.floor(i / cols) * COLS + (i % cols);
  const dry = blur(Float32Array.from({ length: cols * rows }, (_, i) => place.sand[cellOf(i)]), { width: cols, height: rows }, WIDELY);
  dry.forEach((_, i) => {
    const cell = cellOf(i);
    const open = place.sand[cell] + place.steppe[cell] + place.scrub[cell];
    const [anyLon, lat] = placeOf(cell);
    const lon = anyLon > 180 ? anyLon - 360 : anyLon;
    const share = within(...full, 3, lat) * within(west + 2, east - 5, 2, lon);
    if (open === 0 || share === 0) return;
    const shift = Math.round(((noise(lon * 0.17 + 40, lat * 0.12) + noise(lon * 0.4 + 90, lat * 0.3) * 0.6 - 0.8) * 5.6) / SIZE);
    const around = dry[Math.min(Math.max(Math.floor(i / cols) + shift, 0), rows - 1) * cols + (i % cols)];
    const sandy = smooth(0.25, 0.75, around + (patches(lon, lat) - 0.5) * 1.5);
    const bushes = 1.6 * sandy * (1 - sandy);
    const now = { sand: sandy * (1 - bushes), scrub: bushes, steppe: (1 - sandy) * (1 - bushes) };
    for (const [biome, part] of Object.entries(now)) place[biome][cell] += (open * part - place[biome][cell]) * share;
  });
}

/** Shares of every biome for every cell of grid.mjs, one list for each biome, in the order of `biomes`. Together they are 1. */
export function readBiomes() {
  const [cover, relief] = [readCover(), readRelief()];
  const shares = biomes.map(() => new Float32Array(CELLS));
  const known = new Float32Array(CELLS);
  const place = Object.fromEntries(biomes.map((biome, i) => [biome, shares[i]]));
  for (let cell = 0; cell < CELLS; cell++) {
    const kind = cover[cell];
    // Towns are drawn on top. What grows below them and below the water is what grows beside it.
    if (kind === WATER || kind === TOWN) continue;
    const [lon, lat] = placeOf(cell);
    const { mean: atSea, swing } = yearlyAt([lon, lat]);
    const meters = Math.max(relief[cell], 0);
    const mean = atSea - 0.0065 * meters;
    const inland = clamp((Math.abs(swing / Math.max(Math.abs(lat), 1)) - 0.1) / 0.26);
    sharesOf(kind, { lon: lon > 180 ? lon - 360 : lon, lat, meters, mean, summer: mean + Math.abs(swing), coast: 1 - smooth(0.2, 0.42, inland) }, (biome, share) => { place[biome][cell] += share; });
    for (const { at, size, below, share } of marshes) {
      const away = Math.hypot((lon - at[0]) / size[0], (lat - at[1]) / size[1]);
      if (away >= 1) continue;
      // Woods stand on the drier spots, and the edge is as ragged as the ground.
      const spots = patches(lon, lat);
      const wood = 1 - 0.65 * (place.conifer[cell] + place.broadleaf[cell]);
      const wet = share * wood * smooth(0.42, 0.66, spots + 0.35 * (1 - away) - 0.02) * (1 - smooth(below - 18, below, meters + (spots - 0.5) * 30));
      for (const list of shares) list[cell] *= 1 - wet;
      place.marsh[cell] += wet;
    }
    known[cell] = 1;
  }
  mixSahel(place);
  return shares.map((list) => fillGaps(list, known, COLS, ROWS));
}

/** Takes the corners off the cells, which are about as large as a pixel. */
function soften(cells) {
  const once = new Float32Array(CELLS);
  for (let row = 0; row < ROWS; row++) {
    const start = row * COLS;
    for (let col = 0; col < COLS; col++) once[start + col] = (cells[start + ((col + COLS - 1) % COLS)] + 4 * cells[start + col] + cells[start + ((col + 1) % COLS)]) / 6;
  }
  return once.map((value, cell) => (once[Math.max(cell - COLS, cell % COLS)] + 4 * value + once[cell + COLS < CELLS ? cell + COLS : cell]) / 6);
}

/** Cells as the pixels of a picture of the world: each the mean of `times` by `times` spots in it. */
function pixelsOf(cells, { width, height }, times) {
  const pixels = new Float32Array(width * height);
  const spots = (count) => Float64Array.from({ length: count * times }, (_, i) => (i + 0.5) / (count * times));
  const cols = spots(width).map((x) => x * COLS - 0.5);
  const rows = spots(height).map((y) => Math.min(Math.max((TOP - locate(0, y * HEIGHT)[1]) / SIZE - 0.5, 0), ROWS - 1.001));
  rows.forEach((row, j) => {
    const up = Math.floor(row) * COLS;
    const v = row - Math.floor(row);
    cols.forEach((col, i) => {
      const [left, right] = [(Math.floor(col) + COLS) % COLS, (Math.floor(col) + 1) % COLS];
      const u = col - Math.floor(col);
      const value = (cells[up + left] * (1 - u) + cells[up + right] * u) * (1 - v) + (cells[up + COLS + left] * (1 - u) + cells[up + COLS + right] * u) * v;
      pixels[Math.floor(j / times) * width + Math.floor(i / times)] += value / times ** 2;
    });
  });
  return pixels;
}

const timesFor = ({ width }) => Math.max(Math.round(COLS / width), 2);
export const biomesIn = (shares, size) => shares.map((cells) => pixelsOf(soften(cells), size, timesFor(size)));

/** How little snow falls, from 0 to 1: high up in the dry middle of Asia and in the Andes, in deserts, and in the winter of northern China. */
export function thinIn(shares, size) {
  const relief = readRelief();
  const [, , , steppe, scrub, sand] = shares;
  const thin = sand.map((share, cell) => {
    const [lon, lat] = placeOf(cell);
    const high = (share + scrub[cell] + steppe[cell]) * smooth(2500, 3500, relief[cell]);
    return Math.max(high, 0.7 * share, 0.8 * within(106, 121, 6, lon) * within(34, 41, 3, lat));
  });
  return pixelsOf(thin, size, timesFor(size));
}
