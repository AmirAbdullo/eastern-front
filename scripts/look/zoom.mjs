// Whether zooming hitches: node scripts/look/zoom.mjs <url> [--size 2560x1440] [--preset high]
// Turns the wheel from close up to the whole world and back, four times, with a rest in between, and lists the longest gaps between two
// frames. On the way out the world becomes a globe and its targets grow. About 40 seconds. Nothing else may run meanwhile.
import { goTo } from './camera.mjs';
import { readOptions, sleep, withChrome } from './chrome.mjs';
import { readSave } from './save.mjs';

const { plain: [url], options } = readOptions({ size: '', preset: '' });
if (!url) throw new Error('node scripts/look/zoom.mjs <url> [options], see the top of the file');

/** Runs in the page: turns the wheel so many times and watches until the camera rests. */
const turn = `async (delta, times) => {
  const canvas = document.querySelector('#campaign .map');
  const { left, top, width, height } = canvas.getBoundingClientRect();
  const gaps = [];
  let last = performance.now();
  const start = last;
  for (let i = 0; performance.now() - start < 2500; i++) {
    if (i < times * 4 && i % 4 === 0) canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: delta, clientX: left + width * 0.55, clientY: top + height * 0.45, bubbles: true, cancelable: true }));
    await new Promise((done) => requestAnimationFrame(done));
    const now = performance.now();
    gaps.push(now - last);
    last = now;
  }
  gaps.sort((a, b) => b - a);
  return { frames: gaps.length, 'longest gaps in ms': gaps.slice(0, 5).map((gap) => gap.toFixed(1)).join(', '), 'over 34 ms': gaps.filter((gap) => gap > 34).length };
}`;

const save = await readSave('world');
await withChrome(async (open) => {
  const page = await open(url, {
    size: (options.size ?? '2560x1440').split('x').map(Number), calm: false,
    storage: { 'eastern-front.campaign': save, 'eastern-front.graphics': JSON.stringify({ v: 1, preset: options.preset ?? 'high', own: {} }) },
  });
  await page.goOn();
  await goTo(page, [32, 54.8], 0.8);
  await sleep(3000);
  const results = {};
  for (let i = 1; i <= 4; i++) {
    results[`out ${i}`] = await page.js(`(${turn})(240, 14)`);
    await sleep(1500);
    results[`in ${i}`] = await page.js(`(${turn})(-240, 14)`);
    await sleep(1500);
  }
  console.table(results);
  if (page.errors.length > 0) console.log(page.errors);
});
