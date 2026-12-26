// Draws the detail of the land as sheets to look at, lit by a simple sun: node scripts/map/paint/detail.mjs <outdir>
// With names behind it only these layers. For each there is one picture as large as at the largest zoom, one as at a province,
// and one with the layer repeated eight times each way: nothing in that one may catch the eye.
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { runnerImport } from 'vite';
import { halfOf, layerOf, layers, SIZE } from '../../../src/render/gl/detail.ts';

const [folder, ...names] = process.argv.slice(2);
if (!folder) throw new Error('node scripts/map/paint/detail.mjs <outdir> [layers]');
mkdirSync(folder, { recursive: true });
const { module: { palette, rock } } = await runnerImport(fileURLToPath(new URL('../../../data/mapLook.ts', import.meta.url)));

const colors = { ...Object.fromEntries(Object.entries(palette).map(([name, { summer }]) => [name, summer])), rock: rock.summer, snow: '#dfe5ea', town: '#9a8878' };
const toLinear = (part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4);
const toScreen = (part) => (part <= 0.0031308 ? part * 12.92 : 1.055 * part ** (1 / 2.4) - 0.055);
const linearOf = (color) => [1, 3, 5].map((at) => toLinear(parseInt(color.slice(at, at + 2), 16) / 255));
/** The sun of the map at ten in the morning, and a sky that fills the shade. */
const [sun, open] = [[-0.5255, -0.5255, 0.6691], 0.25];

/** Lights `width` x `height` pixels that begin at the corner of the picture and repeat it. */
async function sheet(file, bytes, size, name, width, height) {
  const base = linearOf(colors[name]);
  const pixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = ((y % size) * size + (x % size)) * 4;
      const [nx, ny] = [(bytes[at] - 128) / 127, (bytes[at + 1] - 128) / 127];
      const nz = Math.sqrt(Math.max(1 - nx * nx - ny * ny, 0.02));
      const light = (Math.max(nx * sun[0] + ny * sun[1] + nz * sun[2], 0) / sun[2]) * (1 - open) + open;
      base.forEach((part, c) => {
        let own = part;
        if (name === 'fields') {
          // As the shader is meant to: plowed earth, ripe grain and hedges by the height.
          const top = bytes[at + 3] / 255;
          const kinds = [['#6e5a41', top < 0.22], ['#b5a05a', top > 0.55 && top < 0.8], ['#4c6237', top >= 0.8]].find(([, holds]) => holds);
          if (kinds) own = part + (linearOf(kinds[0])[c] - part) * 0.75;
        }
        pixels[(y * width + x) * 3 + c] = Math.round(Math.min(toScreen(own * light * (bytes[at + 2] / 127.5)), 1) * 255);
      });
    }
  }
  await sharp(pixels, { raw: { width, height, channels: 3 } }).png().toFile(`${folder}/${file}.png`);
}

for (const name of names.length > 0 ? names : layers) {
  const start = performance.now();
  const whole = layerOf(name);
  const time = Math.round(performance.now() - start);
  const half = halfOf(whole);
  let small = half;
  for (let round = 0; round < 2; round++) small = halfOf(small);
  await sheet(`${name}-close`, whole, SIZE, name, 1024, 1024);
  await sheet(`${name}-province`, half, SIZE / 2, name, 1024, 1024);
  await sheet(`${name}-tiled`, small, SIZE / 8, name, 1024, 1024);
  let [light, tone] = [0, 0];
  for (let at = 0; at < whole.length; at += 4) {
    const [nx, ny] = [(whole[at] - 128) / 127, (whole[at + 1] - 128) / 127];
    light += Math.max(nx * sun[0] + ny * sun[1] + Math.sqrt(1 - Math.min(nx * nx + ny * ny, 1)) * sun[2], 0) / sun[2] / (SIZE * SIZE);
    tone += whole[at + 2] / 127.5 / (SIZE * SIZE);
  }
  console.log(name, `${time} ms, mean of the light ${light.toFixed(3)}, of the tone ${tone.toFixed(3)}`);
}
