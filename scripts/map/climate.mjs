// Works out how far every place is from the sea that the west wind comes over, and writes it into data/map/climate.ts:
// node scripts/map/climate.mjs
// Winters are cold where the wind has long blown over land. Run fetch.mjs first, and `paint/world.mjs climate` afterward.
import { readFileSync, writeFileSync } from 'node:fs';
import { inlandGrid } from '../../data/map/climate.ts';
import { encodeNumbers } from '../../data/map/lines.ts';
import { mapEdges } from '../../data/map/projection.ts';
import { COLS, readCover, readRelief, ROWS, SIZE, TOP } from './grid.mjs';

/** Degrees from one place to the next, and how many cells of the map scripts that is. */
const STEP = 0.5;
const CELLS = STEP / SIZE;
const [WIDE, HIGH] = [COLS / CELLS, ROWS / CELLS];
/** Kilometers of land that take two thirds of what the sea gave to the air, and kilometers of sea that give it back. */
const [DRY, WET] = [1500, 300];
/** Above this many meters the air loses it three times as fast. */
const RANGE = 1200;

const [cover, relief] = [readCover(), readRelief()];
const [land, meters] = [new Float32Array(WIDE * HIGH), new Float32Array(WIDE * HIGH)];
cover.forEach((kind, cell) => {
  const place = Math.floor(Math.floor(cell / COLS) / CELLS) * WIDE + Math.floor((cell % COLS) / CELLS);
  if (kind > 0) land[place] += 1 / CELLS ** 2;
  meters[place] += Math.max(relief[cell], 0) / CELLS ** 2;
});

let inland = new Float32Array(WIDE * HIGH);
for (let row = 0; row < HIGH; row++) {
  const across = STEP * 111.32 * Math.cos(((TOP - (row + 0.5) * STEP) * Math.PI) / 180);
  let share = 0;
  // Twice around the world: the wind over the first place comes from the last one.
  for (let i = 0; i < WIDE * 2; i++) {
    const place = row * WIDE + (i % WIDE);
    share += (land[place] * (1 - share) * across * (meters[place] > RANGE ? 3 : 1)) / DRY - ((1 - land[place]) * share * across) / WET;
    inland[place] = share;
  }
}

/** The mean of the places up to `far` steps away. */
function blur(values, far) {
  const mean = (at) => { let sum = 0; for (let i = -far; i <= far; i++) sum += at(i); return sum / (2 * far + 1); };
  const across = values.map((_, place) => mean((i) => values[place - (place % WIDE) + ((place + i + WIDE) % WIDE)]));
  return across.map((_, place) => mean((i) => across[Math.min(Math.max(Math.floor(place / WIDE) + i, 0), HIGH - 1) * WIDE + (place % WIDE)]));
}
for (let i = 0; i < 2; i++) inland = blur(inland, 4);

const { west, north, step, cols, rows } = inlandGrid;
const read = (lon, lat) => {
  const [x, y] = [(lon - mapEdges.west) / STEP - 0.5 + WIDE, Math.min(Math.max((TOP - lat) / STEP - 0.5, 0), HIGH - 1.001)];
  const [col, row] = [Math.floor(x), Math.floor(y)];
  const at = (c, r) => inland[r * WIDE + (c % WIDE)];
  const between = (r) => at(col, r) + (at(col + 1, r) - at(col, r)) * (x - col);
  return between(row) + (between(row + 1) - between(row)) * (y - row);
};
const values = Array.from({ length: cols * rows }, (_, i) => Math.round(read(west + (i % cols) * step, north - Math.floor(i / cols) * step) * 100));
const text = encodeNumbers(values.map((value, i) => value - (values[i - 1] ?? 0)));

const file = 'data/map/climate.ts';
const code = readFileSync(file, 'utf8');
writeFileSync(file, code.replace(/^const inland = '.*';$/m, () => `const inland = '${text}';`));
console.log(`${values.length} places in ${text.length} letters`);
