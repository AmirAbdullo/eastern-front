// Shows what waits for a word between countries: a pocket that can fight on or surrender, an offer from the enemy, and the
// board for talks. Says what did not do what it should.
//   node scripts/look/talks.mjs <url> <outdir> [--size 1920x1080]
import { goTo } from './camera.mjs';
import { readOptions, sleep, withChrome } from './chrome.mjs';
import { readSave } from './save.mjs';

const { plain: [url, folder], options } = readOptions({ size: '' });
if (!url || !folder) throw new Error('node scripts/look/talks.mjs <url> <outdir> [--size 1920x1080]');
const size = (options.size ?? '1920x1080').split('x').map(Number);
const save = await readSave('pocket');

let wrong = 0;
const check = (what, isRight, more = '') => {
  if (!isRight) wrong++;
  console.log(isRight ? 'ok   ' : 'WRONG', what, more);
};

await withChrome(async (open) => {
  const page = await open(url, { size, storage: { 'eastern-front.campaign': save } });
  await page.goOn();
  const count = (selector) => page.js(`document.querySelectorAll('${selector}').length`);
  check('an offer lies in the tray', (await count('.slip.for-offer')) === 1);
  check('a pocket lies in the tray', (await count('.slip.for-pocket')) >= 1);
  await page.press('.slip.for-pocket [data-action=answer-choice]');
  await sleep(900);
  await page.shot(folder, 'pocket');
  check('the reasons are listed', (await count('#campaign-question[open] .reasons li')) >= 2);
  await page.press('#campaign-question [data-action=answer-yield]');
  await sleep(500);
  await page.press('.slip.for-offer [data-action=answer-choice]');
  await sleep(500);
  await page.shot(folder, 'offer');
  check('the offer says what it is about', (await count('#campaign-question[open] .reasons li')) >= 2);
  await page.press('#campaign-question [data-action=answer-yes]');
  await sleep(500);
  check('the offer is answered', (await count('.slip.for-offer')) === 0);
  await page.shot(folder, 'after');
  /** Points at a place on the map and talks to whoever holds it. */
  const talkTo = async (at) => {
    await goTo(page, at, 14);
    const [x, y] = await page.js("(({ left, top, width, height }) => [left + width / 2, top + height / 2])(document.querySelector('#campaign .map').getBoundingClientRect())");
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.cmd('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
    await sleep(400);
    await page.press('#campaign .talk');
    await sleep(500);
  };
  const cards = () => page.js("[...document.querySelectorAll('#talks .deal h3')].map((node) => node.textContent)");
  await talkTo([13.2, 52.4]);
  await page.shot(folder, 'enemy');
  const enemy = await cards();
  check('an enemy can be offered an armistice and peace', enemy.includes('Armistice') && enemy.some((title) => title.startsWith('Peace')), enemy.join(', '));
  check('it says why they would say yes or no', (await count('#talks .deal .reasons li')) >= 6);
  check('nothing is wider than the board', await page.js("(() => { const body = document.querySelector('#talks .deals'); return body.scrollWidth <= body.clientWidth; })()"));
  await page.press('#talks .deal:last-child [data-action=make-offer]');
  await sleep(300);
  check('an offer is out', await page.js("document.querySelector('#talks .deal:last-child [data-action=make-offer]').disabled"));
  await page.js("document.querySelector('#talks .deals').scrollTop = 9999");
  await page.shot(folder, 'offered');
  await page.press('#talks [data-action=close-talks]');
  await talkTo([16.5, 59.6]);
  await page.shot(folder, 'neutral');
  const neutral = await cards();
  check('with a neutral country there is trade', neutral.some((title) => ['Trade', 'Goods for nothing'].includes(title)), neutral.join(', '));
  check('no errors', page.errors.length === 0, page.errors.join('\n'));
  if (wrong > 0) process.exitCode = 1;
}, 90);
