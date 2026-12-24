// The grid that everything is worked out on: cells of a twentieth of a degree, about 5 km, from the map's west edge
// and from 80° north to 60° south.
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { mapEdges } from '../../data/map/projection.ts';

export const SIZE = 0.05;
export const COLS = 7200;
export const ROWS = 2800;
export const TOP = 80;
export const CELLS = COLS * ROWS;

const DIR = '.map-sources/';
export const read = (file) => JSON.parse(readFileSync(DIR + file, 'utf8'));

/** On this map, 175° west is 185° east. */
export const unwrap = (lon) => (lon < mapEdges.west ? lon + 360 : lon);
export const colOf = (lon) => Math.floor((unwrap(lon) - mapEdges.west) / SIZE);
export const rowOf = (lat) => Math.floor((TOP - lat) / SIZE);
export const cellAt = ([lon, lat]) => rowOf(lat) * COLS + colOf(lon);
export const placeOf = (cell) => [mapEdges.west + ((cell % COLS) + 0.5) * SIZE, TOP - (Math.floor(cell / COLS) + 0.5) * SIZE];
/** Kilometers across a cell from west to east, by row. From north to south it is always the same. */
export const HIGH = SIZE * 111.2;
export const WIDE = Float64Array.from({ length: ROWS }, (_, row) => HIGH * Math.cos(((TOP - (row + 0.5) * SIZE) * Math.PI) / 180));
export const areaOf = (cell) => HIGH * WIDE[Math.floor(cell / COLS)];

/** Calls `paint` for each cell whose middle is inside lines that together enclose something. Gives the rows where they do not. */
export function fill(lines, paint) {
  const rows = new Map();
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      let [[ax, ay], [bx, by]] = [line[i - 1], line[i]];
      if (ay === by || Math.abs(bx - ax) > 180) continue;
      if (ay > by) [ax, ay, bx, by] = [bx, by, ax, ay];
      for (let row = Math.max(rowOf(by) - 1, 0); row <= Math.min(rowOf(ay) + 1, ROWS - 1); row++) {
        // A hair off the middle, so that no corner of a line is ever exactly on it
        const lat = TOP - (row + 0.5) * SIZE + 0.000031;
        if (lat < ay || lat >= by) continue;
        if (!rows.has(row)) rows.set(row, []);
        rows.get(row).push(ax + ((lat - ay) / (by - ay)) * (bx - ax));
      }
    }
  }
  let open = 0;
  for (const [row, crossings] of rows) {
    if (crossings.length % 2) {
      open++;
      continue;
    }
    crossings.sort((a, b) => a - b);
    for (let i = 0; i < crossings.length; i += 2) {
      const from = Math.ceil((crossings[i] - mapEdges.west) / SIZE - 0.5);
      const to = Math.floor((crossings[i + 1] - mapEdges.west) / SIZE - 0.5);
      for (let col = from; col <= to; col++) paint(row * COLS + ((col + COLS) % COLS));
    }
  }
  return open;
}

/** Calls `mark` for every cell that a line goes through, one side to the next, without gaps at the corners. */
export function walk(line, mark) {
  let before = null;
  for (let i = 1; i < line.length; i++) {
    const [[ax, ay], [bx, by]] = [line[i - 1], line[i]];
    if (Math.abs(bx - ax) > 180) continue;
    const steps = Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) / (SIZE / 4)) || 1;
    for (let step = 0; step <= steps; step++) {
      const t = step / steps;
      const at = [ax + (bx - ax) * t, ay + (by - ay) * t];
      const [col, row] = [colOf(at[0]), rowOf(at[1])];
      if (before && col !== before[0] && row !== before[1]) mark(row * COLS + before[0]);
      if (!before || col !== before[0] || row !== before[1]) mark(row * COLS + col);
      before = [col, row];
    }
  }
}

/** 1 for every cell that is at most `far` steps from one of the chosen ones. */
export function spreadFrom(isChosen, far) {
  const near = new Uint8Array(CELLS);
  let edge = [];
  for (let cell = 0; cell < CELLS; cell++) {
    if (!isChosen(cell)) continue;
    near[cell] = 1;
    edge.push(cell);
  }
  for (let round = 0; round < far; round++) {
    const next = [];
    for (const cell of edge) {
      for (const other of [cell - 1, cell + 1, cell - COLS, cell + COLS]) {
        if (other < 0 || other >= CELLS || near[other]) continue;
        near[other] = 1;
        next.push(other);
      }
    }
    edge = next;
  }
  return near;
}

export const ringsOf = ({ type, coordinates }) => (type === 'Polygon' ? [coordinates] : type === 'MultiPolygon' ? coordinates : []);
export const linesOf = ({ type, coordinates }) => (type === 'LineString' ? [coordinates] : type === 'MultiLineString' ? coordinates : []);

/** Meters above the sea for every cell, from the relief's nodes on the same spacing. */
export function readRelief() {
  const file = readFileSync(`${DIR}etopo1.nc`);
  const [nodeRows, nodeCols] = [2801, 7201];
  // The altitudes are the last thing in the file, from south to north.
  const start = file.length - nodeRows * nodeCols * 2;
  const heights = new Int16Array(CELLS);
  for (let cell = 0; cell < CELLS; cell++) {
    const [lon, lat] = placeOf(cell);
    const col = Math.min(Math.round(((lon > 180 ? lon - 360 : lon) + 180) / SIZE), nodeCols - 1);
    heights[cell] = file.readInt16BE(start + (Math.round((lat + 60) / SIZE) * nodeCols + col) * 2);
  }
  return heights;
}

/** The colors of the land cover pictures, as the numbers of the IGBP classes. */
const CLASSES = {
  '134,202,227': 0, '33,138,33': 1, '49,204,49': 2, '152,204,49': 3, '150,250,150': 4, '141,186,141': 5, '186,141,141': 6, '245,222,179': 7,
  '218,235,157': 8, '255,213,0': 9, '240,185,103': 10, '71,131,181': 11, '250,239,115': 12, '255,0,0': 13, '153,147,86': 14, '255,255,255': 15,
  '191,191,189': 16,
};

function readPng(file) {
  const bytes = readFileSync(DIR + file);
  const parts = [];
  let [width, height] = [0, 0];
  for (let at = 8; at < bytes.length;) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.toString('latin1', at + 4, at + 8);
    const data = bytes.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') [width, height] = [data.readUInt32BE(0), data.readUInt32BE(4)];
    if (type === 'IDAT') parts.push(data);
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const stride = width * 4;
  const pixels = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const left = x >= 4 ? pixels[y * stride + x - 4] : 0;
      const above = y ? pixels[(y - 1) * stride + x] : 0;
      const corner = x >= 4 && y ? pixels[(y - 1) * stride + x - 4] : 0;
      const [a, b, c] = [Math.abs(above - corner), Math.abs(left - corner), Math.abs(left + above - 2 * corner)];
      const guess = [0, left, above, (left + above) >> 1, a <= b && a <= c ? left : b <= c ? above : corner][filter];
      pixels[y * stride + x] = raw[y * (stride + 1) + 1 + x] + guess;
    }
  }
  return { width, height, pixels };
}

/** The IGBP class of every cell. */
export function readCover() {
  const cover = new Uint8Array(CELLS);
  for (const west of [-180, -90, 0, 90]) {
    for (const south of [-90, 0]) {
      const { width, height, pixels } = readPng(`lc_${west}_${south}.png`);
      for (let y = 0; y < height; y++) {
        const lat = south + 90 - ((y + 0.5) * 90) / height;
        const row = rowOf(lat);
        if (row < 0 || row >= ROWS) continue;
        for (let x = 0; x < width; x++) {
          const at = (y * width + x) * 4;
          cover[row * COLS + colOf(west + ((x + 0.5) * 90) / width)] = CLASSES[`${pixels[at]},${pixels[at + 1]},${pixels[at + 2]}`] ?? 0;
        }
      }
    }
  }
  return cover;
}
