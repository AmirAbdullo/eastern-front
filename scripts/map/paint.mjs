// Paints the pictures that the WebGL map is made from: node scripts/map/paint.mjs
// Everything comes from the open data that fetch.mjs downloads: heights and sea depths (ETOPO1, NOAA) and land cover
// (MODIS, NASA). The pictures have the projection of the game, so the shaders only need to stretch them over the map.
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { locate, mapEdges, project, UNIT } from '../../data/map/projection.ts';
import { CELLS, COLS, ROWS, SIZE, TOP, readCover, readRelief } from './grid.mjs';
import { readLand, readShores } from './ground.mjs';

const OUT = 'src/art/map/';
mkdirSync(OUT, { recursive: true });
const WIDTH = (mapEdges.east - mapEdges.west) * UNIT;
const HEIGHT = project([0, mapEdges.south])[1];

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x, low = 0, high = 1) => (x < low ? low : x > high ? high : x);
const smooth = (from, to, x) => { const t = clamp((x - from) / (to - from)); return t * t * (3 - 2 * t); };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/* ---------- What is where, on the grid of the map scripts ---------- */

const { is: isLandCell } = (() => {
  const land = readLand(readShores());
  const cells = land.land ?? land;
  return { is: (cell) => cells[cell] === 1 };
})();
const relief = readRelief();
const cover = readCover();

/** Colors of the land by what grows on it (IGBP classes): a painter's palette, not a satellite's. */
const palette = {
  1: '#46583a', 2: '#3f5c36', 3: '#55643f', 4: '#5b7040', 5: '#4f643c', 6: '#8d8658', 7: '#a4966b', 8: '#74804b', 9: '#9a985b',
  10: '#9c9c66', 11: '#67765a', 12: '#969957', 13: '#969957', 14: '#7f8b52', 15: '#e6ebec', 16: '#cbb17e',
};
const colors = Object.fromEntries(Object.entries(palette).map(([kind, hex]) => [kind, rgb(hex)]));
const woods = { 1: 1, 2: 1, 3: 0.9, 4: 0.95, 5: 1, 8: 0.45, 14: 0.12, 11: 0.15 };

/** Blurs a grid that goes around the world, by running means: three times is close to a bell curve. */
function blur(source, radius, times = 3) {
  let from = Float32Array.from(source);
  let to = new Float32Array(from.length);
  const size = 2 * radius + 1;
  for (let round = 0; round < times; round++) {
    for (let row = 0; row < ROWS; row++) {
      const start = row * COLS;
      let sum = 0;
      for (let i = -radius; i <= radius; i++) sum += from[start + ((i + COLS) % COLS)];
      for (let col = 0; col < COLS; col++) {
        to[start + col] = sum / size;
        sum += from[start + ((col + radius + 1) % COLS)] - from[start + ((col - radius + COLS) % COLS)];
      }
    }
    [from, to] = [to, from];
    for (let col = 0; col < COLS; col++) {
      let sum = 0;
      for (let i = -radius; i <= radius; i++) sum += from[clamp(i, 0, ROWS - 1) * COLS + col];
      for (let row = 0; row < ROWS; row++) {
        to[row * COLS + col] = sum / size;
        sum += from[Math.min(row + radius + 1, ROWS - 1) * COLS + col] - from[Math.max(row - radius, 0) * COLS + col];
      }
    }
    [from, to] = [to, from];
  }
  return from;
}

/** Fills the cells without a value from their neighbors, ring after ring, so that a picture goes on below the other one's coast. */
function spill(layers, has, rounds) {
  let edge = [];
  const done = Uint8Array.from({ length: CELLS }, (_, cell) => Number(has(cell)));
  const around = (cell) => [cell - 1, cell + 1, cell - COLS, cell + COLS].filter((other) => other >= 0 && other < CELLS);
  for (let cell = 0; cell < CELLS; cell++) if (!done[cell] && around(cell).some((other) => done[other])) edge.push(cell);
  for (let round = 0; round < rounds && edge.length > 0; round++) {
    const values = edge.map((cell) => {
      const near = around(cell).filter((other) => done[other]);
      return layers.map((layer) => near.reduce((sum, other) => sum + layer[other], 0) / near.length);
    });
    edge.forEach((cell, i) => layers.forEach((layer, k) => { layer[cell] = values[i][k]; }));
    for (const cell of edge) done[cell] = 1;
    edge = [...new Set(edge.flatMap((cell) => around(cell).filter((other) => !done[other])))];
  }
}

console.time('grids');
const isLand = Uint8Array.from({ length: CELLS }, (_, cell) => Number(isLandCell(cell)));
const height = Float32Array.from(relief, (meters, cell) => (isLand[cell] ? Math.max(meters, 1) : 0));
spill([height], (cell) => isLand[cell] === 1, 14);
const depth = Float32Array.from(relief, (meters, cell) => (isLand[cell] ? 0 : Math.max(-meters, 4)));
spill([depth], (cell) => isLand[cell] === 0, 6);

const [red, green, blue, wood] = Array.from({ length: 4 }, () => new Float32Array(CELLS));
const known = (cell) => isLand[cell] === 1 && colors[cover[cell]] !== undefined;
for (let cell = 0; cell < CELLS; cell++) {
  if (!known(cell)) continue;
  const kind = cover[cell];
  const lat = TOP - (Math.floor(cell / COLS) + 0.5) * SIZE;
  let [r, g, b] = colors[kind];
  // What is dry shrub in Spain is tundra in Lapland.
  const north = smooth(58, 68, lat) * (kind === 7 || kind === 10 || kind === 6 ? 1 : 0.25);
  [r, g, b] = [mix(r, 0.49, north), mix(g, 0.51, north), mix(b, 0.41, north)];
  [red[cell], green[cell], blue[cell], wood[cell]] = [r, g, b, woods[kind] ?? 0];
}
spill([red, green, blue, wood], known, 26);
const [softR, softG, softB, softWood] = [red, green, blue, wood].map((layer) => blur(layer, 1, 2));
const broad = blur(height, 5);
const wide = blur(height, 18);
const softDepth = blur(depth, 2, 2);
const wideDepth = blur(depth, 12);
console.timeEnd('grids');

/* ---------- From the grid to the map ---------- */

/** Reads a grid between its cells: a smooth curve through four, so that slopes have no corners. */
function read(grid, col, row) {
  const [c, r] = [Math.floor(col), Math.floor(row)];
  const [x, y] = [col - c, row - r];
  const at = (dc, dr) => grid[clamp(r + dr, 0, ROWS - 1) * COLS + ((c + dc + COLS) % COLS)];
  const cubic = (a, b, d, e, t) => b + 0.5 * t * (d - a + t * (2 * a - 5 * b + 4 * d - e + t * (3 * (b - d) + e - a)));
  const line = (dr) => cubic(at(-1, dr), at(0, dr), at(1, dr), at(2, dr), x);
  return cubic(line(-1), line(0), line(1), line(2), y);
}
function readFast(grid, col, row) {
  const [c, r] = [Math.floor(col), clamp(Math.floor(row), 0, ROWS - 2)];
  const [x, y] = [col - c, clamp(row - r)];
  const [a, b] = [r * COLS + ((c + COLS) % COLS), r * COLS + ((c + 1 + COLS) % COLS)];
  return mix(mix(grid[a], grid[b], x), mix(grid[a + COLS], grid[b + COLS], x), y);
}

/** Noise without a pattern: the same number for the same spot. */
const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
function noise(x, y) {
  const [c, r] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - c, y - r].map((t) => t * t * (3 - 2 * t));
  return mix(mix(hash(c, r), hash(c + 1, r), u), mix(hash(c, r + 1), hash(c + 1, r + 1), u), v);
}
const clouds = (x, y) => (noise(x, y) + noise(x * 2.1 + 7, y * 2.1 + 3) / 2 + noise(x * 4.3 + 1, y * 4.3 + 9) / 4) / 1.75;

const cols = Float64Array.from({ length: 8192 }, (_, x) => ((x + 0.5) / 8192) * COLS - 0.5);
const rowsOf = (count) => Float64Array.from({ length: count }, (_, y) => (TOP - locate(0, ((y + 0.5) / count) * HEIGHT)[1]) / SIZE - 0.5);

/** Light from the upper left on a slope, 0 in deep shade and 1 on flat ground, more toward the sun. */
function light(dx, dy, strength) {
  const [nx, ny] = [-dx * strength, -dy * strength];
  const long = Math.hypot(nx, ny, 1);
  return (nx * -0.5 + ny * -0.55 + 0.67) / long / 0.67;
}

async function paint(name, wide_, colorAt, options, channels = 3) {
  const high = Math.round((wide_ * HEIGHT) / WIDTH);
  const rows = rowsOf(high);
  const pixels = Buffer.alloc(wide_ * high * channels);
  const step = 8192 / wide_;
  for (let y = 0; y < high; y++) {
    for (let x = 0; x < wide_; x++) {
      const color = colorAt(cols[Math.floor((x + 0.5) * step)] , rows[y], x * step, y * step);
      for (let i = 0; i < channels; i++) pixels[(y * wide_ + x) * channels + i] = Math.round(clamp(color[i]) * 255);
    }
  }
  const image = sharp(pixels, { raw: { width: wide_, height: high, channels }, limitInputPixels: false });
  const { size } = await image.webp(options).toFile(`${OUT}${name}.webp`);
  console.log(name, wide_, high, Math.round(size / 1024), 'KB');
  return { pixels, high };
}

const [rock, pale, snow] = ['#8b7a61', '#a89d8b', '#eef1f2'].map(rgb);

function landAt(col, row, x, y) {
  const meters = Math.max(read(height, col, row), 0);
  const lat = TOP - (row + 0.5) * SIZE;
  const across = Math.max(Math.cos((lat * Math.PI) / 180), 0.25);
  const slope = (grid, d) => [(readFast(grid, col + d, row) - readFast(grid, col - d, row)) / (2 * d) / across, (readFast(grid, col, row + d) - readFast(grid, col, row - d)) / (2 * d)];
  const [fx, fy] = slope(height, 0.6);
  const [bx, by] = slope(broad, 2);
  const [wx, wy] = slope(wide, 6);
  const shade = light(fx, fy, 1 / 260) * 0.5 + light(bx, by, 1 / 120) * 0.32 + light(wx, wy, 1 / 70) * 0.18;
  // Ridges catch light, valleys keep the shade.
  const ridge = clamp((meters - readFast(broad, col, row)) / 420, -1, 1);
  const steep = smooth(40, 330, Math.hypot(fx, fy));
  let color = [readFast(softR, col, row), readFast(softG, col, row), readFast(softB, col, row)];
  const bare = clamp(smooth(900, 2600, meters) * 0.55 + steep * 0.35);
  color = color.map((c, i) => mix(c, rock[i], bare));
  color = color.map((c, i) => mix(c, pale[i], smooth(2400, 4200, meters) * 0.6));
  const line = mix(5200, 1500, smooth(22, 66, Math.abs(lat)));
  const white = smooth(line * 0.9, line * 1.45, meters + ridge * 260 + (noise(x / 9, y / 9) - 0.5) * 300);
  color = color.map((c, i) => mix(c, snow[i], white * 0.85));
  const spots = 1 + (clouds(x / 60, y / 60) - 0.5) * 0.16 + (clouds(x / 9, y / 9) - 0.5) * 0.1;
  const lit = clamp(shade, 0.36, 1.5) * (1 + ridge * 0.16) * spots;
  // A map is quieter than a photo: the countries' colors come on top.
  const gray = color[0] * 0.3 + color[1] * 0.59 + color[2] * 0.11;
  color = color.map((c) => mix(gray, c, 0.84));
  // Shade is a little blue and light a little yellow, as painters do it.
  const warm = clamp(lit - 1, -0.6, 0.5);
  return [color[0] * lit * (1 + warm * 0.06), color[1] * lit, color[2] * lit * (1 - warm * 0.1)];
}

const seaTones = [[0, '#6d9ea0'], [40, '#5a8f97'], [130, '#477c89'], [600, '#336477'], [2200, '#275267'], [4200, '#1f4359'], [6500, '#17344a']].map(([d, hex]) => [d, rgb(hex)]);
function seaAt(col, row, x, y) {
  const deep = Math.max(read(softDepth, col, row), 0);
  const next = Math.max(seaTones.findIndex(([d]) => d > deep), 1);
  const [[d0, a], [d1, b]] = deep >= 6500 ? seaTones.slice(-2) : [seaTones[next - 1], seaTones[next]];
  const t = clamp((deep - d0) / (d1 - d0));
  const [dx, dy] = [-(readFast(softDepth, col + 1.5, row) - readFast(softDepth, col - 1.5, row)) / 3, -(readFast(softDepth, col, row + 1.5) - readFast(softDepth, col, row - 1.5)) / 3];
  const [ux, uy] = [-(readFast(wideDepth, col + 5, row) - readFast(wideDepth, col - 5, row)) / 10, -(readFast(wideDepth, col, row + 5) - readFast(wideDepth, col, row - 5)) / 10];
  const lit = mix(1, light(dx, dy, 1 / 420) * 0.6 + light(ux, uy, 1 / 200) * 0.4, 0.42) * (1 + (clouds(x / 90, y / 90) - 0.5) * 0.08);
  return a.map((c, i) => mix(c, b[i], t) * clamp(lit, 0.6, 1.4));
}

console.time('land');
const { pixels, high } = await paint('land', 8192, landAt, { quality: 72, effort: 6, smartSubsample: true });
const { size } = await sharp(pixels, { raw: { width: 8192, height: high, channels: 3 }, limitInputPixels: false }).resize(4096).webp({ quality: 74, effort: 6, smartSubsample: true }).toFile(`${OUT}land-small.webp`);
console.log('land-small', Math.round(size / 1024), 'KB');
console.timeEnd('land');
await paint('sea', 2048, seaAt, { quality: 80, effort: 6, smartSubsample: true });

/* What grows where, for the detail that the shaders add close up: woods, rocks and sand. */
await paint('cover', 2048, (col, row) => {
  const steep = Math.hypot(readFast(height, col + 0.7, row) - readFast(height, col - 0.7, row), readFast(height, col, row + 0.7) - readFast(height, col, row - 0.7)) / 1.4;
  const sandy = clamp((readFast(softR, col, row) - readFast(softG, col, row)) * 9 - 0.25);
  return [readFast(softWood, col, row), smooth(45, 300, steep), sandy * (1 - smooth(60, 200, steep))];
}, { quality: 82, effort: 6, smartSubsample: true });

/* How far it is to the coast: 0.5 on it, more on land and less at sea, for shallows and surf. */
{
  const far = 24;
  const signed = new Float32Array(CELLS);
  for (const inside of [1, 0]) {
    const away = new Float32Array(CELLS).fill(1e6);
    for (let cell = 0; cell < CELLS; cell++) if (isLand[cell] !== inside) away[cell] = 0;
    for (const [from, to, step] of [[0, CELLS, 1], [CELLS - 1, -1, -1]]) {
      for (let cell = from; cell !== to; cell += step) {
        for (const [other, cost] of [[cell - step, 1], [cell - step * COLS, 1], [cell - step * (COLS + 1), 1.414], [cell - step * (COLS - 1), 1.414]]) {
          if (other >= 0 && other < CELLS && away[other] + cost < away[cell]) away[cell] = away[other] + cost;
        }
      }
    }
    for (let cell = 0; cell < CELLS; cell++) if (isLand[cell] === inside) signed[cell] = (away[cell] - 0.5) * (inside ? 1 : -1);
  }
  const soft = blur(signed, 1, 2);
  await paint('coast', 4096, (col, row) => { const v = clamp(0.5 + readFast(soft, col, row) / far / 2); return [v, v, v]; }, { quality: 80, effort: 6 });
}
