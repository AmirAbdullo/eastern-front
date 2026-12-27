// The campaign in windows of many sizes, also those of a page that is zoomed in: looks whether anything sticks out or lies on something else.
//   node scripts/look/sizes.mjs <url> <outdir> [--only 1280x720,960x540]
import { readOptions, sleep, withChrome } from './chrome.mjs';
import { readSave } from './save.mjs';

const { plain: [url, folder], options } = readOptions({ only: '' });
if (!url || !folder) throw new Error('node scripts/look/sizes.mjs <url> <outdir> [--only 1280x720]');
const sizes = (options.only ?? '2560x1440,1920x1080,1600x900,1366x768,1280x720,1280x1024,1024x768,960x540,1720x720').split(',');
const save = await readSave('world');

/** Everything around the map that should be inside the window, and what should not lie on each other. In a low window the panel scrolls, with its slips. */
const measure = `(() => {
  const seen = (selector) => [...document.querySelectorAll('#campaign ' + selector)].filter((node) => node.checkVisibility()).map((node) => ({ selector, box: node.getBoundingClientRect() }));
  const found = [];
  for (const { selector, box } of ['.topbar > *', '.ledger > *', ...(innerHeight > 640 ? ['.tray .slip'] : []), '.minimap > *', '.hand > *', '.zoom', '.rack'].flatMap(seen)) {
    if (box.width > 0 && (box.left < -1 || box.top < -1 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1)) found.push(selector + ' sticks out: ' + [box.left, box.top, box.right, box.bottom].map(Math.round));
  }
  const pairs = [['.tray .slip', '.zoom'], ['.tray .slip', '.toast'], ['.hand', '.rack'], ['.minimap', '.cards'], ['.topbar > *', '.topbar > *'], ['.legend', '.zoom'], ['.map', '.tray .slip'], ['.actions > *', '.tray .slip'], ['.army', '.tray .slip']];
  for (const [a, b] of pairs) for (const one of seen(a)) for (const other of seen(b)) {
    const [p, q] = [one.box, other.box];
    if (p === q || (a === b && p.left >= q.left)) continue;
    if (p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1) found.push(a + ' lies on ' + b);
  }
  const map = document.querySelector('#campaign .map').getBoundingClientRect();
  return { found: [...new Set(found)], map: Math.round(100 * map.width * map.height / innerWidth / innerHeight) };
})()`;

await withChrome(async (open) => {
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let size = sizes.shift(); size; size = sizes.shift()) {
      const page = await open(url, { size: size.split('x').map(Number), storage: { 'eastern-front.campaign': save } });
      await page.goOn();
      await page.press('#campaign [data-action=organize]');
      await sleep(400);
      await page.press('.rack .for-army');
      await sleep(700);
      const { found, map } = await page.js(measure);
      if (found.length > 0 || page.errors.length > 0) process.exitCode = 1;
      console.log(size, `the map has ${map}% of the window`, found.length > 0 ? `WRONG ${found.join('; ')}` : 'ok', page.errors.join('\n'));
      await page.shot(folder, size);
      await page.cmd('Page.close');
    }
  }));
}, 120);
