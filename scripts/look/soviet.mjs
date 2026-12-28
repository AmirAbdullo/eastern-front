// Shows what belongs to the Soviet Union, in summer 1941: a decision that is due, its focus tree, burned land on the supply map,
// how its army fights, and a request to an ally. Says what did not do what it should.
//   node scripts/look/soviet.mjs <url> <outdir> [--size 1920x1080]
import { goTo } from './camera.mjs';
import { readOptions, sleep, withChrome } from './chrome.mjs';
import { readSave } from './save.mjs';

const { plain: [url, folder], options } = readOptions({ size: '' });
if (!url || !folder) throw new Error('node scripts/look/soviet.mjs <url> <outdir> [--size 1920x1080]');
const size = (options.size || '1920x1080').split('x').map(Number);
const save = await readSave('retreat');

let wrong = 0;
const check = (what, isRight, more = '') => {
  if (!isRight) wrong++;
  console.log(isRight ? 'ok   ' : 'WRONG', what, more);
};

await withChrome(async (open) => {
  const page = await open(url, { size, storage: { 'eastern-front.campaign': save } });
  const count = (selector) => page.js(`document.querySelectorAll('${selector}').length`);
  const text = (selector) => page.js(`[...document.querySelectorAll('${selector}')].map((node) => node.textContent).join(' | ')`);
  await page.goOn();
  check('a decision lies in the tray', (await count('.slip.for-decision')) >= 1);
  await page.press('.slip.for-decision [data-action=answer-choice]');
  await sleep(500);
  await page.shot(folder, 'decision');
  check('it is about Kiev, with two ways', (await count('#decisions[open] .option')) === 2, await text('#decisions .option h4, #decisions .option strong'));
  check('what was decided before is listed', (await count('#decisions [data-decision]')) >= 15);
  check('nothing sticks out', (await page.js("(() => { const { scrollWidth, clientWidth } = document.querySelector('#decisions'); return scrollWidth - clientWidth; })()")) <= 0);
  await page.press('#decisions [data-option=withdraw]');
  await sleep(300);
  await page.press('#decisions [data-action=close-decisions]');
  await page.press('[data-action=open-focuses]');
  await sleep(500);
  const headings = await text('.tree .lane');
  // What was decided against before the first day is not shown. The whole tree: focuses.mjs --war peace
  check('the tree has the parts that are left in 1941', headings.split(' | ').length === 3, headings);
  check('and more than forty focuses', (await count('.focus-card')) >= 40, await count('.focus-card'));
  await page.js("document.querySelector('.tree-frame').scrollTop = 0");
  await page.shot(folder, 'focuses-top');
  await page.js("document.querySelector('.tree-frame').scrollTop = 1e5; document.querySelector('.tree-frame').scrollLeft = 1e5");
  await page.shot(folder, 'focuses-bottom');
  await page.js("document.querySelector('dialog[open] [data-action^=close]').click()");
  await sleep(300);
  /** Points at a place on the map. */
  const point = async (at, zoom = 14) => {
    await goTo(page, at, zoom);
    const [x, y] = await page.js("(({ left, top, width, height }) => [left + width / 2, top + height / 2])(document.querySelector('#campaign .map').getBoundingClientRect())");
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.cmd('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
    await sleep(400);
  };
  for (const type of ['keyDown', 'keyUp']) await page.cmd('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(300);
  await page.shot(folder, 'doctrine');
  const lines = await text('#campaign .doctrine li');
  check('the panel says how the army fights', /Deep reserves/.test(lines) && /Scorched earth/.test(lines), lines);
  await page.press('#campaign [data-mode=supply]');
  await goTo(page, [27, 53.5], 5);
  await sleep(700);
  await page.shot(folder, 'burned');
  check('the legend names burned land', /Burned on a retreat/.test(await page.js("document.querySelector('#campaign').textContent")));
  await page.press('#campaign [data-mode=political]');
  await point([-0.1, 51.5]);
  await page.press('#campaign .talk');
  await sleep(500);
  await page.shot(folder, 'london');
  check('no line lies on another', await page.js("(() => { const boxes = [...document.querySelectorAll('#talks .deals > *')].map((node) => node.getBoundingClientRect()); return boxes.every((a, i) => boxes.every((b, j) => i >= j || a.bottom <= b.top + 1 || b.bottom <= a.top + 1 || a.right <= b.left + 1 || b.right <= a.left + 1)); })()"));
  const talks = await text('#talks .deal h3, #talks .note');
  check('London can be asked for supplies', /supplies/.test(talks), talks);
  check('no errors', page.errors.length === 0, page.errors.join('\n'));
  if (wrong > 0) process.exitCode = 1;
}, 90);
