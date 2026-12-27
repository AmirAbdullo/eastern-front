// Plays the first steps of the tutorial with a real mouse, up to its first battle, with a picture of each step:
//   node scripts/look/tutorial.mjs <url> <outdir> [--size 1920x1080] [--preset low] [--plain]
// `--plain` takes the graphics card away, so it is the 2D map that has to do. Fails when a step does not lead to the next one.
import { readOptions, sleep, withChrome } from './chrome.mjs';

const { plain: [url, folder], options } = readOptions({ size: '', preset: '', plain: true });
if (!url || !folder) throw new Error('node scripts/look/tutorial.mjs <url> <outdir> [options], see the top of the file');

const noCard = "const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return kind.startsWith('webgl') ? null : real.call(this, kind, ...rest); };";

await withChrome(async (open) => {
  const page = await open(url, {
    size: (options.size ?? '1920x1080').split('x').map(Number),
    storage: options.preset ? { 'eastern-front.graphics': JSON.stringify({ v: 1, preset: options.preset, own: {} }) } : {},
  });
  if (options.plain) {
    await page.cmd('Page.addScriptToEvaluateOnNewDocument', { source: noCard });
    await page.js('location.reload()');
    await sleep(500);
    await page.until("document.querySelector('#title [data-action=start-tutorial]') !== null", 'the title');
  }
  const mouse = (type, x, y, buttons = 0) => page.cmd('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
  const click = async ({ x, y }) => {
    await mouse('mouseMoved', x, y);
    await sleep(120);
    await mouse('mousePressed', x, y, 1);
    await mouse('mouseReleased', x, y);
  };
  /** The middle of the ring around the province that the lesson is about, once the map has come to rest. */
  const ring = async () => {
    const read = "(() => { const { x, y, width } = document.querySelector('.region-mark').getBoundingClientRect(); return { x, y, hidden: document.querySelector('.region-mark').hidden, width }; })()";
    for (let [i, last] = [0, null]; i < 40; i++, await sleep(150)) {
      const now = await page.js(read);
      if (!now.hidden && last && Math.hypot(now.x - last.x, now.y - last.y) < 0.2) return now;
      last = now;
    }
    throw new Error('no ring around a province');
  };
  let count = 0;
  const lesson = async (title, ms = 30_000) => {
    await page.until(`document.querySelector('#coach:not([hidden]) h2')?.textContent === ${JSON.stringify(title)}`, `the lesson “${title}”`, ms);
    await sleep(900);
    await page.shot(folder, `tutorial-${++count}`);
    console.log(count, title);
  };

  await page.press('[data-action=start-tutorial]');
  if (options.plain) await page.until("document.querySelector('#campaign .map')?.offsetParent != null", 'the map');
  else await page.until("document.querySelector('#campaign .map.is-clear') !== null", 'the map');
  await sleep(2500);
  console.log('the graphics card draws:', await page.js("document.querySelector('#campaign canvas.gl-map') !== null"));
  await lesson('Welcome to the front');
  if (await page.js("document.querySelector('#campaign .tray').checkVisibility()")) throw new Error('The in-tray must stay empty during the lessons');
  await page.press('[data-action=coach-next]');
  await lesson('Look around');
  const { x, y } = await page.js("(() => { const { left, top, width, height } = document.querySelector('#campaign .map').getBoundingClientRect(); return { x: left + width / 2, y: top + height / 2 }; })()");
  await mouse('mousePressed', x, y, 1);
  for (let i = 1; i <= 8; i++) await mouse('mouseMoved', x - i * 12, y + i * 6, 1);
  await mouse('mouseReleased', x - 96, y + 48);
  await lesson('Pick an army');
  await click(await ring());
  await lesson('Order an attack');
  await click(await ring());
  await lesson('Attack from two sides');
  await click(await ring());
  await sleep(700);
  await click(await ring());
  await lesson('Start the clock');
  await page.press('#campaign [data-action=toggle-pause]');
  await lesson('Zoom in on the battle', 120_000);
  await click(await ring());
  await page.until("[...document.querySelectorAll('[data-action=fight-battle]')].some((node) => node.offsetParent)", 'the button to fight it');
  await page.press('[data-action=fight-battle]');
  await page.until("location.hash === '#battle'", 'the battle');
  await sleep(4000);
  await lesson('Your units on the ground');
  // Chrome says this about every reload of an address with a #, and nothing is wrong.
  const errors = page.errors.filter((text) => !text.startsWith('Autofocus processing was blocked'));
  if (errors.length > 0) {
    console.log(errors);
    process.exitCode = 1;
  }
});
