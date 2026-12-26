// Makes the finer slopes of Europe, src/art/map/inset-*.webp: node scripts/map/paint/inset.mjs, in seven to ten minutes.
// The source has a height every 5 km, which is 11 pixels at the largest zoom, so mountains look soft there. This lets water run
// over them (erosion.ts) until they have ridges and valleys of their own. Seen from further away, all stays as high as it
// really is. The pictures only hold what is new, the slope that comes on top of the one in slopes-*.webp. So plains and the sea
// are empty, and the rim of the inset cannot show. Run fetch.mjs first, and world.mjs `slopes` when the heights have changed.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import sharp from 'sharp';
import { flowOf } from '../../../data/map/flows.ts';
import { insetArea } from '../../../data/map/inset.ts';
import { decodeLine } from '../../../data/map/lines.ts';
import { locate } from '../../../data/map/projection.ts';
import { compand, INSET, sizes } from './encode.ts';
import { erode, soften } from './erosion.ts';
import { colOf, readSurface, rowOf, slopeOf } from './relief.mjs';
import { HEIGHT, readShore, WIDTH } from './shore.ts';

const OUT = 'src/art/map/';
const [LEFT, TOP, WIDE, HIGH] = insetArea;
const { width, height, parts } = sizes.inset;
/** Pixels for each map unit. */
const FINE = width / WIDE;
const METERS = 111_320;

const clamp = (x, low, high) => Math.min(Math.max(x, low), high);
const smooth = (from, to, x) => { const t = clamp((x - from) / (to - from), 0, 1); return t * t * (3 - 2 * t); };

const hash = (x, y) => {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32;
};
/** Soft noise from -0.5 to 0.5, with waves of about two units. */
function noise(x, y) {
  const [c, r] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - c, y - r].map((t) => t * t * (3 - 2 * t));
  const [up, down] = [r, r + 1].map((row) => hash(c, row) * (1 - u) + hash(c + 1, row) * u);
  return up * (1 - v) + down * v - 0.5;
}

/** How many meters a pixel is, across and down, for every row. `times` is how many pixels of the finest picture it has. */
function metersOf(rows, times) {
  const latAt = (row) => locate(0, TOP + (row * times) / FINE)[1];
  const list = (get) => Float64Array.from({ length: rows }, (_, y) => get(y));
  return {
    across: list((y) => ((METERS * Math.cos((latAt(y + 0.5) * Math.PI) / 180)) / 45 / FINE) * times),
    down: list((y) => METERS * (latAt(y) - latAt(y + 1))),
  };
}

/** How many meters the land rises from one pixel to the next, as a mean of what is around. */
function rises(heights, size) {
  const { width: cols, height: rows } = size;
  const steep = new Float32Array(heights.length);
  for (let y = 1; y < rows - 1; y++) {
    for (let i = y * cols + 1; i < (y + 1) * cols - 1; i++) steep[i] = Math.hypot(heights[i + 1] - heights[i - 1], heights[i + cols] - heights[i - cols]) / 2;
  }
  return soften(steep, size, Math.round(5 * (cols / width)));
}

console.time('all');
const drawing = JSON.parse(readFileSync('data/map/drawing.json', 'utf8'));
const shore = readShore(drawing);
const { heightAt } = readSurface(shore);
console.timeLog('all', 'the surface');

/* ---------- The land as the source has it ---------- */

const whole = { width, height, wet: new Uint8Array(width * height), base: new Float32Array(width * height), ...metersOf(height, 1) };
for (let y = 0; y < height; y++) {
  const down = TOP + (y + 0.5) / FINE;
  const row = rowOf(locate(0, down)[1]);
  for (let x = 0; x < width; x++) whole.base[y * width + x] = heightAt(colOf(locate(LEFT + (x + 0.5) / FINE, 0)[0]), row)[0];
  let [from, left] = [0, -Infinity];
  for (const right of [...shore.crossings(down), WIDTH]) {
    const to = clamp(Math.ceil((right - LEFT) * FINE - 0.5), 0, width);
    if (to > from && shore.waterAt((Math.max(left, LEFT) + Math.min(right, LEFT + WIDE)) / 2, down) !== 0) whole.wet.fill(1, y * width + from, y * width + to);
    [from, left] = [Math.max(to, from), right];
  }
}

/** Half as many pixels each way. Large valleys are found in there, which needs far fewer rounds. */
const half = { width: width / 2, height: height / 2, wet: new Uint8Array((width * height) / 4), base: new Float32Array((width * height) / 4), ...metersOf(height / 2, 2) };
for (let y = 0, i = 0; y < half.height; y++) {
  for (let x = 0; x < half.width; x++, i++) {
    const k = (y * width + x) * 2;
    const four = [k, k + 1, k + width, k + width + 1];
    half.base[i] = four.reduce((sum, at) => sum + whole.base[at], 0) / 4;
    half.wet[i] = four.reduce((sum, at) => sum + whole.wet[at], 0) > 1 ? 1 : 0;
  }
}

/** Presses the rivers of the map into the land, so that they come to run in the valleys and not over the hills between them. */
function pressRivers(heights, { width: cols, height: rows }, steep) {
  const spots = new Set();
  const scale = cols / WIDE;
  drawing.rivers.forEach(([, text], number) => {
    const line = decodeLine(text);
    if (flowOf(number).backward) line.reverse();
    line.forEach((to, i) => {
      const from = line[i - 1] ?? to;
      const steps = Math.max(Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) * scale * 2), 1);
      for (let step = 0; step <= steps; step++) {
        const [x, y] = [from.x + ((to.x - from.x) * step) / steps - LEFT, from.y + ((to.y - from.y) * step) / steps - TOP].map((way) => Math.floor(way * scale));
        if (x >= 0 && y >= 0 && x < cols && y < rows) spots.add(y * cols + x);
      }
    });
  });
  for (const spot of spots) heights[spot] -= Math.min(steep[spot] * DEEP, 400);
}

/* ---------- What water makes of it ---------- */

/** How uneven the land is before the water comes, by how steep it is, and how many pixels of such a slope a river is pressed in. */
const [ROUGH, DEEP] = [0.8, 6];
const settings = { cut: 0.075, power: 0.45, lift: 0.4, creep: 0.1 };
const tell = (name) => (round) => { if (round % 5 === 4) console.timeLog('all', name, round + 1); };

const steepHalf = rises(half.base, half);
half.heights = half.base.slice();
for (let i = 0; i < half.heights.length; i++) {
  if (half.wet[i]) continue;
  const [x, y] = [i % half.width, Math.floor(i / half.width)];
  half.heights[i] += (noise(x / 5.3, y / 5.3) * 2 + noise(x / 2.3 + 900, y / 2.3)) * steepHalf[i] * 4 * ROUGH;
}
pressRivers(half.heights, half, steepHalf);
erode(half, { ...settings, rounds: 25, hold: 4, seed: 7, tell: tell('half') });

const steep = rises(whole.base, whole);
whole.heights = new Float32Array(width * height);
for (let y = 0; y < height; y++) {
  const v = clamp((y - 0.5) / 2, 0, half.height - 1.001);
  for (let x = 0; x < width; x++) {
    const i = y * width + x;
    const u = clamp((x - 0.5) / 2, 0, half.width - 1.001);
    const [c, r] = [Math.floor(u), Math.floor(v)];
    const [p, q, k] = [u - c, v - r, r * half.width + c];
    const { heights: from } = half;
    const coarse = (from[k] * (1 - p) + from[k + 1] * p) * (1 - q) + (from[k + half.width] * (1 - p) + from[k + half.width + 1] * p) * q;
    whole.heights[i] = whole.wet[i] ? whole.base[i] : coarse + noise(x / 2.1, y / 2.1 + 5000) * steep[i] * 3 * ROUGH;
  }
}
pressRivers(whole.heights, whole, steep.map((rise) => rise / 3));
erode(whole, { ...settings, rounds: 25, hold: 8, seed: 11, tell: tell('whole') });

/* ---------- What is new in it ---------- */

/** The slopes that the game has already, at the middle of each pixel of `slopes-*.webp`. It mixes the four around a spot. */
const [stepX, stepY] = [WIDTH / sizes.slopes.width, HEIGHT / sizes.slopes.height];
const known = { left: Math.floor(LEFT / stepX) - 2, top: Math.floor(TOP / stepY) - 2, cols: Math.ceil(WIDE / stepX) + 5, rows: Math.ceil(HIGH / stepY) + 5 };
const slopes = [new Float32Array(known.cols * known.rows), new Float32Array(known.cols * known.rows)];
for (let r = 0; r < known.rows; r++) {
  const lat = locate(0, (known.top + r + 0.5) * stepY)[1];
  for (let c = 0; c < known.cols; c++) {
    slopeOf(heightAt(colOf(locate((known.left + c + 0.5) * stepX, 0)[0]), rowOf(lat)), lat).forEach((slope, plane) => { slopes[plane][r * known.cols + c] = slope; });
  }
}

/** Plains stay as they are: the source has more noise than hills there. And toward its rim the inset fades out. */
const PLAIN = [0.003, 0.012];
/** Heights 5 km apart miss most of what is steep in low mountains, such as the Urals, so there more is added, up to so much. */
const [HILLS, MORE] = [[0.012, 0.05], 0.8];
/** Over how many pixels. In the west, north and east there is the sea or a plain, but in the south the rim runs through the Zagros and the Atlas. */
const [RIM, SOUTH] = [80, 300];
const planes = [Buffer.alloc(width * height, 128), Buffer.alloc(width * height, 128)];
for (let y = 1; y < height - 1; y++) {
  const [wide, high] = [whole.across[y], whole.down[y]];
  const v = (TOP + (y + 0.5) / FINE) / stepY - 0.5 - known.top;
  for (let x = 1; x < width - 1; x++) {
    const i = y * width + x;
    if (whole.wet[i]) continue;
    const slope = steep[i] / wide;
    const share = smooth(...PLAIN, slope) * (1 + MORE * (1 - smooth(...HILLS, slope))) * smooth(0, RIM, Math.min(x, y, width - 1 - x)) * smooth(0, SOUTH, height - 1 - y);
    if (share === 0) continue;
    const u = (LEFT + (x + 0.5) / FINE) / stepX - 0.5 - known.left;
    const [c, r] = [Math.floor(u), Math.floor(v)];
    const [p, q, k] = [u - c, v - r, r * known.cols + c];
    const { heights } = whole;
    [(heights[i + 1] - heights[i - 1]) / 2 / wide, (heights[i + width] - heights[i - width]) / 2 / high].forEach((now, plane) => {
      const from = slopes[plane];
      const there = (from[k] * (1 - p) + from[k + 1] * p) * (1 - q) + (from[k + known.cols] * (1 - p) + from[k + known.cols + 1] * p) * q;
      planes[plane][i] = compand((now - there) * share, INSET);
    });
  }
}

const wide = width / parts;
for (const [plane, name] of ['x', 'y'].entries()) {
  for (let part = 0; part < parts; part++) {
    const own = Buffer.alloc(wide * height);
    for (let y = 0; y < height; y++) planes[plane].copy(own, y * wide, y * width + part * wide, y * width + (part + 1) * wide);
    await sharp(own, { raw: { width: wide, height, channels: 1 } }).webp({ effort: 6, quality: 90 }).toFile(`${OUT}inset-${name}-${part}.webp`);
  }
}
const all = readdirSync(OUT).filter((name) => name.startsWith('inset-')).reduce((sum, name) => sum + statSync(OUT + name).size, 0);
if (all > 7 * 2 ** 20) throw new Error('The inset is too large');
console.log(`the inset: ${(all / 2 ** 20).toFixed(2)} MB, and 7 is the most`);
console.timeEnd('all');
