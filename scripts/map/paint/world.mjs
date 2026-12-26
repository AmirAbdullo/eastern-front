// Makes the pictures that the light, the sea and the coast of the map are worked out from: node scripts/map/paint/world.mjs
// With names behind it only these: `slopes`, `heights`, `coast`, `depth`, `biomes`, `climate`. Section 2.1 of docs/graphics-plan.md says what each
// holds, and docs/map.md where the numbers come from. Run fetch.mjs first.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import sharp from 'sharp';
import { CLIMATE_OFFSET, CLIMATE_RANGE, yearlyAt } from '../../../data/map/climate.ts';
import { locate } from '../../../data/map/projection.ts';
import { biomesIn, readBiomes, thinIn } from './biomes.mjs';
import { COAST, compand, DEEPEST, HIGHEST, rootOf, shareOf, sizes, SLOPE } from './encode.ts';
import { between, blur, colOf, readSurface, rowOf, ROWS, slopeOf } from './relief.mjs';
import { HEIGHT, readShore, squareTo, WIDTH } from './shore.ts';

const OUT = 'src/art/map/';
const chosen = process.argv.slice(2);
const wants = (name) => chosen.length === 0 || chosen.includes(name);

/** Where the middle of a pixel is on the map. */
const placeIn = ({ width, height }) => [(x) => ((x + 0.5) / width) * WIDTH, (y) => ((y + 0.5) / height) * HEIGHT];
const latOf = (y) => locate(0, y)[1];
const lonOf = (x) => locate(x, 0)[0];

async function save(name, pixels, { width, height }, options) {
  await sharp(pixels, { raw: { width, height, channels: 1 }, limitInputPixels: false }).webp({ effort: 6, ...options }).toFile(`${OUT}${name}.webp`);
  console.log(name, width, height, Math.round(statSync(`${OUT}${name}.webp`).size / 1024), 'KB');
}

/** In two halves, left and right. */
async function saveHalves(name, pixels, { width, height }, options) {
  const half = width / 2;
  for (const part of [0, 1]) {
    const own = Buffer.alloc(half * height);
    for (let y = 0; y < height; y++) pixels.copy(own, y * half, y * width + part * half, y * width + (part + 1) * half);
    await save(`${name}-${part}`, own, { width: half, height }, options);
  }
}

/** Several planes in one picture, one below the other. */
const saveStack = (name, planes, { width, height }, options) =>
  save(name, Buffer.concat(planes.map((plane) => Buffer.from(plane))), { width, height: height * planes.length }, options);

/** Map units from every pixel to the coast, positive on land. */
function distances(shore, { width, height }) {
  const { lines } = shore;
  const [across, down] = [WIDTH / width, HEIGHT / height];
  /** The square of the way to the closest stretch of coast that is known so far, and which one that is. */
  const [far, nearest] = [new Float32Array(width * height).fill(Infinity), new Int32Array(width * height).fill(-1)];
  const offer = (x, y, line) => {
    const i = y * width + x;
    if (nearest[i] === line) return;
    const square = squareTo(lines, line, (x + 0.5) * across, (y + 0.5) * down);
    if (square < far[i]) [far[i], nearest[i]] = [square, line];
  };
  for (let line = 0; line < lines.length; line += 4) {
    const [ax, ay, bx, by] = lines.subarray(line, line + 4);
    const [left, right] = [Math.min(ax, bx) / across - 2, Math.max(ax, bx) / across + 2].map((v) => Math.min(Math.max(Math.round(v), 0), width - 1));
    const [top, bottom] = [Math.min(ay, by) / down - 2, Math.max(ay, by) / down + 2].map((v) => Math.min(Math.max(Math.round(v), 0), height - 1));
    for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) offer(x, y, line);
  }
  // Then every pixel tries what is closest to the pixels beside it. Twice there and back leaves nothing to find.
  for (let round = 0; round < 2; round++) {
    for (const way of [1, -1]) {
      for (let n = 0; n < height; n++) {
        const y = way > 0 ? n : height - 1 - n;
        const before = y - way;
        for (const side of [1, -1]) {
          for (let m = 0; m < width; m++) {
            const x = side > 0 ? m : width - 1 - m;
            const others = [x - side, y, x - side, before, x, before, x + side, before];
            for (let k = 0; k < 8; k += 2) {
              const [ox, oy] = [others[k], others[k + 1]];
              if (ox < 0 || oy < 0 || ox >= width || oy >= height) continue;
              const line = nearest[oy * width + ox];
              if (line >= 0) offer(x, y, line);
            }
          }
        }
      }
    }
  }
  const signed = far;
  for (let row = 0; row < height; row++) {
    const y = (row + 0.5) * down;
    let from = 0;
    let left = -Infinity;
    for (const right of [...shore.crossings(y), WIDTH]) {
      const to = Math.min(Math.ceil(right / across - 0.5), width);
      const sign = to > from && shore.waterAt((Math.max(left, 0) + right) / 2, y) === 0 ? 1 : -1;
      for (; from < to; from++) signed[row * width + from] = Math.sqrt(far[row * width + from]) * sign;
      left = right;
    }
  }
  return signed;
}

console.time('all');
const shore = readShore(JSON.parse(readFileSync('data/map/drawing.json', 'utf8')));

if (wants('coast')) {
  const size = sizes.coast;
  const pixels = Buffer.from(distances(shore, size).map((way) => compand(way, COAST)));
  await saveHalves('coast', pixels, size, { quality: 100, preset: 'drawing' });
}

if (['slopes', 'heights', 'depth'].some(wants)) {
  const { heightAt, depths, levels } = readSurface(shore);
  console.log('levels of the waters inland', [...levels.values()].join(' '));
  if (wants('slopes')) {
    const size = sizes.slopes;
    const [toX, toY] = placeIn(size);
    const planes = [Buffer.alloc(size.width * size.height), Buffer.alloc(size.width * size.height)];
    for (let y = 0; y < size.height; y++) {
      const lat = latOf(toY(y));
      for (let x = 0; x < size.width; x++) {
        slopeOf(heightAt(colOf(lonOf(toX(x))), rowOf(lat)), lat).forEach((slope, i) => { planes[i][y * size.width + x] = compand(slope, SLOPE); });
      }
    }
    await saveHalves('slopes-x', planes[0], size, { quality: 85 });
    await saveHalves('slopes-y', planes[1], size, { quality: 85 });
  }

  if (wants('heights')) {
    const size = sizes.heights;
    const pixels = Buffer.alloc(size.width * size.height);
    const third = [-1 / 3, 0, 1 / 3];
    const [toX, toY] = placeIn(size);
    for (let y = 0; y < size.height; y++) {
      const rows = third.map((by) => rowOf(latOf(toY(y + by))));
      for (let x = 0; x < size.width; x++) {
        // A pixel is larger than a cell of the source, so it is the mean of nine spots.
        const cols = third.map((by) => colOf(lonOf(toX(x + by))));
        let sum = 0;
        for (const row of rows) for (const col of cols) sum += heightAt(col, row)[0];
        pixels[y * size.width + x] = rootOf(sum / 9, HIGHEST);
      }
    }
    await save('heights', pixels, size, { quality: 85 });
  }

  if (wants('depth')) {
    const size = sizes.depth;
    const pixels = Buffer.alloc(size.width * size.height);
    // The source has whole meters at every twentieth of a degree. In shallow water that looks like stairs, so it is softened.
    const soft = blur(depths, 3);
    const [toX, toY] = placeIn(size);
    for (let y = 0; y < size.height; y++) {
      const row = Math.min(Math.max(rowOf(latOf(toY(y))), 0), ROWS - 1.001);
      for (let x = 0; x < size.width; x++) pixels[y * size.width + x] = rootOf(between(soft, colOf(lonOf(toX(x))), row) ** 2, DEEPEST);
    }
    // Between 20 and 60 meters there are only eight steps, so one that is off shows as a square. The game rounds the steps
    // off (`withoutSteps` in src/render/gl/pictureWorker.ts), which needs every one of them where it is.
    await save('depth', pixels, size, { lossless: true });
  }
}

if (['biomes', 'climate'].some(wants)) {
  const biomes = readBiomes();

  if (wants('biomes')) {
    const planes = biomesIn(biomes, sizes.biomes).map((shares) => Uint8Array.from(shares, shareOf));
    for (let i = 0; i < planes.length; i += 2) await saveStack(`biomes-${i / 2}`, planes.slice(i, i + 2), sizes.biomes, { quality: 70 });
  }

  if (wants('climate')) {
    const size = sizes.climate;
    const [, , fields, steppe, , , , marsh] = biomesIn(biomes, size);
    const thin = thinIn(biomes, size);
    const planes = Array.from({ length: 4 }, () => new Uint8Array(size.width * size.height));
    const [toX, toY] = placeIn(size);
    for (let i = 0; i < size.width * size.height; i++) {
      const { mean, swing, mud } = yearlyAt([lonOf(toX(i % size.width)), latOf(toY(Math.floor(i / size.width)))]);
      const values = [(mean + CLIMATE_OFFSET) / CLIMATE_RANGE, (swing + CLIMATE_OFFSET) / CLIMATE_RANGE, mud * (fields[i] + steppe[i] + marsh[i]), thin[i]];
      planes.forEach((plane, k) => { plane[i] = shareOf(values[k]); });
    }
    // A step is a quarter of a degree, or a day of snow more or less, so nothing may be lost.
    await saveStack('climate', planes, size, { lossless: true });
  }
}
const all = readdirSync(OUT).filter((name) => /^(slopes-|coast-|heights|depth|biomes-|climate)/.test(name)).reduce((sum, name) => sum + statSync(OUT + name).size, 0);
console.log(`all pictures of the world: ${(all / 2 ** 20).toFixed(2)} MB, and 7 is the most`);
console.timeEnd('all');
