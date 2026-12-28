// Opens every board and looks whether the mouse can reach what shows in it: at the top, the middle and the end of everything that
// scrolls, the topmost thing over the middle of each button and field has to be that one. Then it starts a focus with real clicks.
//   node scripts/look/reach.mjs <url> <outdir> [--size 1920x1080] [--war peace]
import { goTo } from './camera.mjs';
import { readOptions, sleep, withChrome } from './chrome.mjs';
import { readSave } from './save.mjs';

const { plain: [url, folder], options } = readOptions({ size: '', war: '' });
if (!url || !folder) throw new Error('node scripts/look/reach.mjs <url> <outdir> [--size 1920x1080] [--war peace]');
const size = (options.size || '1920x1080').split('x').map(Number);
const save = await readSave(options.war || 'peace');

/** What cannot be reached in the open board, as it is scrolled now. Parts that are scrolled out of sight do not count. */
const covered = `(() => {
  const board = document.querySelector('dialog[open]');
  const wrong = [];
  let tried = 0;
  for (const one of board.querySelectorAll('button, a[href], input, select, summary')) {
    const { left, top, width, height } = one.getBoundingClientRect();
    const [x, y] = [left + width / 2, top + height / 2];
    if (!width || !height || one.disabled || !one.checkVisibility({ visibilityProperty: true })) continue;
    let isIn = x > 0 && y > 0 && x < innerWidth && y < innerHeight;
    for (let up = one.parentElement; up && up !== board; up = up.parentElement) {
      if (getComputedStyle(up).overflow === 'visible') continue;
      const box = up.getBoundingClientRect();
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) isIn = false;
    }
    if (!isIn) continue;
    tried++;
    const hit = document.elementFromPoint(x, y);
    const isIt = hit && (one.contains(hit) || hit.contains(one) && hit.closest('label') || one.labels && [...one.labels].some((label) => label.contains(hit)));
    if (!isIt) wrong.push((one.getAttribute('aria-label') ?? one.textContent.trim()).slice(0, 40) + ' [' + (one.dataset.action ?? one.className) + '] under ' + (hit?.tagName ?? 'nothing') + '.' + (hit?.getAttribute('class') ?? ''));
  }
  return { tried, wrong };
})()`;
const scrollTo = (part) => `for (const one of document.querySelectorAll('dialog[open], dialog[open] *')) if (one.scrollHeight > one.clientHeight + 4) one.scrollTop = (one.scrollHeight - one.clientHeight) * ${part}`;

await withChrome(async (open) => {
  const page = await open(url, { size, storage: { 'eastern-front.campaign': save } });
  await page.goOn();
  const say = (name, good, more = '') => {
    console.log(good ? 'ok   ' : 'WRONG', name, more);
    if (!good) process.exitCode = 1;
  };
  for (const board of ['production', 'focuses', 'decisions', 'talks', 'politics', 'settings', 'help']) {
    // The decisions stand behind the focuses, and one talks to the country that the panel shows.
    if (board === 'decisions') await page.press('[data-action=open-focuses]');
    if (board === 'talks') {
      await goTo(page, [2.35, 48.86], 14);
      const [x, y] = await page.js("(({ left, top, width, height }) => [left + width / 2, top + height / 2])(document.querySelector('#campaign .map').getBoundingClientRect())");
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.cmd('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
      await sleep(400);
    }
    const opener = board === 'decisions' ? '[data-action=show-decisions]' : `[data-action=open-${board}]`;
    if (!await page.js(`document.querySelector('${opener}') !== null`)) { say(board, false, 'has no button that opens it'); continue; }
    await page.press(opener);
    await sleep(500);
    if (!await page.js(`document.querySelector('#${board}')?.open === true`)) { say(board, false, 'does not open'); continue; }
    for (const [name, part] of [['as it opens', null], ['top', 0], ['middle', 0.5], ['end', 1]]) {
      if (part !== null) await page.js(scrollTo(part));
      await sleep(150);
      const { tried, wrong } = await page.js(covered);
      say(`${board}, ${name}`, tried > 0 && wrong.length === 0, `${tried} tried${wrong.map((one) => `\n        ${one}`).join('')}`);
    }
    await page.js("document.querySelector('dialog[open]').close()");
    await sleep(300);
  }
  // A focus from start to end with nothing but the mouse
  const click = async (selector) => {
    const { x, y } = await page.js(`(() => { const box = document.querySelector('${selector}').getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; })()`);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.cmd('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    await sleep(400);
  };
  await click('#campaign [data-action=open-focuses]');
  await page.js("document.querySelector('.tree-frame').scrollTop = 0");
  await click('.focus-card[data-status=open]');
  await click('#focuses .start-focus');
  say('a click starts a focus', await page.js("document.querySelector('.focus-card[data-status=current]') !== null"));
  await page.shot(folder, 'focus-by-mouse');
  await click('#focuses .close');
  say('a click closes the board', await page.js("document.querySelector('#focuses').open === false"));
  const errors = page.errors.filter((one) => !one.startsWith('[vite]'));
  if (errors.length > 0) say('no errors', false, errors.join('\n'));
}, 120);
