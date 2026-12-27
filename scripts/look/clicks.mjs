// Puts the mouse on every counter of the map, on its sign and on each of its models, and looks whether the game finds the army that
// is seen there:
//   node scripts/look/clicks.mjs <url> <outdir> [--scale 0.3,0.8,1.5,2.5,5] [--preset high]
// Saves a picture for each zoom with frames around everything that can be found.
import { readFileSync } from 'node:fs';
import { goTo } from './camera.mjs';
import { readOptions, sleep, withChrome } from './chrome.mjs';
import { readSave } from './save.mjs';

const { plain: [url, folder], options } = readOptions({ scale: '', preset: '' });
if (!url || !folder) throw new Error('node scripts/look/clicks.mjs <url> <outdir> [--scale 0.3,0.8] [--preset high]');
const names = JSON.parse(readFileSync(new URL('../../data/textEnglish.json', import.meta.url), 'utf8'));

/** The map keeps what it has drawn in a WeakMap (keepSeen in worldView.ts). There is no other way to see it from outside. */
const inject = `{
  const set = WeakMap.prototype.set;
  WeakMap.prototype.set = function (key, value) {
    if (value?.counters?.[0]?.parts && value.scale) window.lookSeen = value;
    return set.call(this, key, value);
  };
}`;
/** The boxes of all counters in pixels of the page, from the one at the back to the one in front, the sign of each first. */
const boxes = `(() => {
  const { scale, toScreen } = lookCamera();
  const { left, top, width, height } = document.querySelector('#campaign .map').getBoundingClientRect();
  // With only dots on the map, these are the counters of an earlier zoom.
  if (Math.abs(lookSeen.scale / scale - 1) > 1e-4) return [];
  // Counters keep their size where the world is bent, so only the spot they stand on moves with it.
  return lookSeen.counters.map(({ counter, at, parts }) => {
    const spot = toScreen(at);
    return {
      side: counter.side, units: counter.units.length,
      parts: parts().map((box) => ({ x: spot.x + (box.x - at.x) * scale + left, y: spot.y + (box.y - at.y) * scale + top, width: box.width * scale, height: box.height * scale })),
    };
    // Those at the rim are not tried out, but they can stand in front of others.
  }).map((one) => ({ ...one, isWhole: one.parts.every((box) => box.x > left && box.y > top && box.x + box.width < left + width - 60 && box.y + box.height < top + height) }));
})()`;
const tip = `new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => {
  const card = document.querySelector('#campaign .tip');
  done(!card || card.hidden ? null : card.querySelector('strong').textContent);
})))`;

const save = await readSave('world');
await withChrome(async (open) => {
  const page = await open(url, { size: [1920, 1080], inject, storage: { 'eastern-front.campaign': save, 'eastern-front.graphics': JSON.stringify({ v: 1, preset: options.preset ?? 'high', own: {} }) } });
  await page.goOn();
  for (const scale of (options.scale ?? '0.3,0.8,1.5,2.5,5').split(',')) {
    await goTo(page, [32, 54.8], Number(scale));
    await sleep(500);
    const all = await page.js(boxes);
    const seen = all.filter(({ isWhole }) => isWhole);
    const inside = ({ x, y }, box) => x > box.x && y > box.y && x < box.x + box.width && y < box.y + box.height;
    const middle = ({ x, y, width, height }) => ({ x: Math.round(x + width / 2), y: Math.round(y + height / 2) });
    const result = { found: 0, covered: 0, 'someone else': 0, nobody: 0 };
    const wrong = [];
    for (const { parts } of seen) for (const part of parts) {
      const at = middle(part);
      // Slips and buttons lie on the map, and what is under them cannot be clicked.
      if (await page.js(`!document.elementFromPoint(${at.x}, ${at.y})?.closest('canvas')`)) {
        result.covered++;
        continue;
      }
      const front = all.findLast((one) => inside(at, one.parts[0])) ?? all.findLast((one) => one.parts.some((box) => inside(at, box)));
      await page.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
      const text = await page.js(tip);
      const isRight = text !== null && text.includes(names[`side.${front.side}`]) && Number(/\d+/.exec(text)?.[0]) === front.units;
      const what = isRight ? 'found' : text === null ? 'nobody' : 'someone else';
      result[what]++;
      if (!isRight) wrong.push({ at, front: `${front.side} ${front.units}`, text });
    }
    await page.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
    await page.js(`for (const box of ${JSON.stringify(seen.flatMap(({ parts }) => parts))}) {
      const frame = document.body.appendChild(document.createElement('div'));
      frame.className = 'look-frame';
      for (const [key, value] of Object.entries({ position: 'fixed', left: box.x + 'px', top: box.y + 'px', width: box.width + 'px', height: box.height + 'px', outline: '1px solid #fff', zIndex: 9999, pointerEvents: 'none' })) frame.style[key] = value;
    }`);
    await page.shot(folder, `clicks-${scale}`);
    await page.js("for (const frame of document.querySelectorAll('.look-frame')) frame.remove()");
    console.log(`zoom ${scale}: ${seen.length} counters`, result, wrong.slice(0, 6).map((one) => JSON.stringify(one)).join(' '));
  }
  if (page.errors.length > 0) console.log(page.errors);
}, 600);
