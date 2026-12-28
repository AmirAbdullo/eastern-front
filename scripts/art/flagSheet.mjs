// Every flag of the game on one picture: node scripts/art/flagSheet.mjs [file.png]
//   Without a file name it writes docs/flags/all.png. Run it after adding or changing a flag.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { countries, flags, flagsOf } from '../../data/flags.ts';

const FOLDER = new URL('../../data/flags/', import.meta.url);
const target = process.argv[2] ?? fileURLToPath(new URL('../../docs/flags/all.png', import.meta.url));
const text = JSON.parse(readFileSync(new URL('../../data/textEnglish.json', import.meta.url), 'utf8'));
const KINDS = ['democratic', 'fascist', 'communist', 'neutral'];
const [BLOCKS, NAME, CELL, ROW, HEIGHT, EDGE, HEAD] = [3, 128, 92, 48, 34, 20, 44];

const own = countries.filter((id) => KINDS.some((kind) => flagsOf(id, () => kind)[0] !== id));
const list = [...own, ...countries.filter((id) => !own.includes(id))];
const rows = Math.ceil(list.length / BLOCKS);
const block = NAME + CELL * KINDS.length + EDGE;
const [width, height] = [EDGE + block * BLOCKS, HEAD + rows * ROW + EDGE];
const label = (x, y, words, more = '') => `<text x="${x}" y="${y}" font-family="Segoe UI, sans-serif" font-size="14" fill="#e8e2d0" ${more}>${words}</text>`;

let labels = '';
const pictures = [];
for (let i = 0; i < BLOCKS; i++) {
  KINDS.forEach((kind, k) => { labels += label(EDGE + i * block + NAME + k * CELL, 28, text[`ideology.${kind}`], 'opacity="0.7"'); });
}
for (const [i, id] of list.entries()) {
  const [left, top] = [EDGE + Math.floor(i / rows) * block, HEAD + (i % rows) * ROW];
  labels += label(left, top + HEIGHT / 2 + 5, text[`side.${id}`] ?? text[`nation.${id}`]);
  for (const [k, kind] of (own.includes(id) ? KINDS : KINDS.slice(0, 1)).entries()) {
    const [flag] = flagsOf(id, () => kind);
    const [wide, high] = flags[flag].shape;
    const tall = Math.min(HEIGHT, Math.floor(((CELL - 8) * high) / wide));
    const size = { width: Math.round((tall * wide) / high), height: tall };
    pictures.push({
      // Drawn four times as large first, so that the edges come out smooth.
      input: await sharp(await sharp(readFileSync(new URL(`${flag}.svg`, FOLDER)), { density: 288 }).resize({ height: tall * 4 }).png().toBuffer()).resize(size).png().toBuffer(),
      left: left + NAME + k * CELL, top: top + Math.round((HEIGHT - tall) / 2),
    });
  }
}
const page = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#262b28"/>${labels}</svg>`;
await sharp(Buffer.from(page)).composite(pictures).png({ palette: true }).toFile(target);
console.log(`${pictures.length} flags of ${list.length} countries, ${width}x${height}: ${target}`);
