// Compares the pictures with the same names in two folders: node scripts/look/diff.mjs <before> <after> [--most 0.5]
// Says how much the pixels differ on average and at most (0 to 255), how many are off by more than 2, and in which part of the
// picture those are. With --most it fails when an average is larger.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { readOptions } from './chrome.mjs';

const { plain: [before, after], options: { most } } = readOptions({ most: '' });
if (!before || !after) throw new Error('node scripts/look/diff.mjs <before> <after> [--most 0.5]');

const read = (path) => sharp(path).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const names = readdirSync(before).filter((name) => name.endsWith('.png'));
let worst = 0;
for (const name of names) {
  if (!existsSync(join(after, name))) {
    console.log(name, 'is missing');
    worst = Infinity;
    continue;
  }
  const [a, b] = await Promise.all([read(join(before, name)), read(join(after, name))]);
  if (a.data.length !== b.data.length) {
    console.log(name, 'has another size');
    worst = Infinity;
    continue;
  }
  const { width } = a.info;
  let [sum, top, off] = [0, 0, 0];
  let [left, up, right, down] = [Infinity, Infinity, 0, 0];
  for (let i = 0; i < a.data.length; i += 3) {
    let far = 0;
    for (let k = i; k < i + 3; k++) {
      const by = Math.abs(a.data[k] - b.data[k]);
      sum += by;
      far = Math.max(far, by);
    }
    top = Math.max(top, far);
    if (far <= 2) continue;
    off++;
    const [x, y] = [(i / 3) % width, Math.floor(i / 3 / width)];
    [left, up, right, down] = [Math.min(left, x), Math.min(up, y), Math.max(right, x), Math.max(down, y)];
  }
  const mean = sum / a.data.length;
  worst = Math.max(worst, mean);
  const where = off > 0 ? `${((off * 300) / a.data.length).toFixed(3)}% off, from ${left},${up} to ${right},${down}` : '';
  console.log(name.padEnd(28), `mean ${mean.toFixed(4)}`, `most ${top}`.padEnd(9), where);
}
if (names.length === 0 || worst > Number(most ?? Infinity)) process.exitCode = 1;
