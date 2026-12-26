// Takes the graphics card away twice within a minute, as a driver that starts again does, and looks whether the map comes back:
//   node scripts/look/lost.mjs <url> <outdir>
// After the first loss it has to look exactly as before. After the second one, so soon, it comes back one preset lower.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { goTo } from './camera.mjs';
import { sleep, withChrome } from './chrome.mjs';
import { readSave } from './save.mjs';

const [, , url, folder] = process.argv;
if (!url || !folder) throw new Error('node scripts/look/lost.mjs <url> <outdir>');

const save = await readSave('world');
await withChrome(async (open) => {
  const page = await open(url, { size: [1920, 1080], storage: { 'eastern-front.campaign': save, 'eastern-front.graphics': JSON.stringify({ v: 1, preset: 'high', own: {} }) } });
  await page.goOn();
  await goTo(page, [32, 54.8], 0.8);
  await page.rest();
  const shot = async (name) => {
    await page.shot(folder, name);
    return createHash('sha1').update(readFileSync(join(folder, `${name}.png`))).digest('hex');
  };
  const before = await shot('lost-0');
  for (const turn of [1, 2]) {
    await page.js("window.old = document.querySelector('canvas.gl-map'); old.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()");
    const start = Date.now();
    await sleep(400);
    // Meanwhile the plain map has to be there.
    console.log(`loss ${turn}: the plain map shows meanwhile:`, await page.js("document.querySelector('#campaign .map:not(.is-clear)') !== null"));
    await page.shot(folder, `lost-${turn}-plain`);
    await page.until("document.querySelector('#campaign .map.is-clear') !== null && document.querySelector('canvas.gl-map') !== window.old", 'the map after the loss', 40_000);
    const seconds = ((Date.now() - start) / 1000).toFixed(1);
    await page.rest();
    const same = await shot(`lost-${turn}`) === before;
    console.log(`loss ${turn}: back after ${seconds} s, the same picture: ${same}`);
    if (turn === 1 && !same) process.exitCode = 1;
  }
  await page.js("document.querySelector('[data-action=open-settings]')?.click()");
  await sleep(1200);
  console.log('the settings say:', await page.js("document.querySelector('#settings .preset-about p')?.textContent"));
  if (page.errors.length > 0) console.log(page.errors);
});
