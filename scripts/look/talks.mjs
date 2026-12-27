// Shows what waits for a word between countries: a pocket that can fight on or surrender, an offer from the enemy, and the
// board for talks. Says what did not do what it should.
//   node scripts/look/talks.mjs <url> <outdir> [--size 1920x1080]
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
  // The capital of the enemy, from the keyboard: the panel offers to talk.
  await page.js("document.querySelector('#campaign-map, #campaign canvas')?.focus()");
  check('no errors', page.errors.length === 0, page.errors.join('\n'));
  if (wrong > 0) process.exitCode = 1;
}, 90);
