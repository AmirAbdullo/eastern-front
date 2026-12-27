// Shows the decisions of a government: the slip, the board with one that is due, and one that was made with what came of it.
// Says what did not do what it should.
//   node scripts/look/decisions.mjs <url> <outdir> [--size 1920x1080]
import { readOptions, sleep, withChrome } from './chrome.mjs';
import { readSave } from './save.mjs';

const { plain: [url, folder], options } = readOptions({ size: '' });
if (!url || !folder) throw new Error('node scripts/look/decisions.mjs <url> <outdir> [--size 1920x1080]');
const size = (options.size ?? '1920x1080').split('x').map(Number);
const save = await readSave('decision');

let wrong = 0;
const check = (what, isRight, more = '') => {
  if (!isRight) wrong++;
  console.log(isRight ? 'ok   ' : 'WRONG', what, more);
};

await withChrome(async (open) => {
  const page = await open(url, { size, storage: { 'eastern-front.campaign': save } });
  const count = (selector) => page.js(`document.querySelectorAll('${selector}').length`);
  await page.shot(folder, 'title');
  await page.goOn();
  check('a decision lies in the tray', (await count('.slip.for-decision')) === 1);
  await page.press('.slip.for-decision [data-action=answer-choice]');
  await sleep(500);
  await page.shot(folder, 'due');
  check('it has options', (await count('#decisions[open] .option')) >= 2);
  const over = await page.js("(() => { const { scrollWidth, clientWidth } = document.querySelector('#decisions'); return scrollWidth - clientWidth; })()");
  check('nothing sticks out', over <= 0, over);
  await page.press('#decisions [data-decision=plan]');
  await sleep(300);
  await page.shot(folder, 'made');
  check('one that was made says what came of it', (await count('#decisions .came')) === 1);
  check('and what really happened', (await count('#decisions .true-story')) === 1);
  await page.press('#decisions [data-decision=munich]');
  await sleep(200);
  await page.press('#decisions [data-option=conference]');
  await sleep(300);
  check('it is made', (await count('#decisions .option')) === 0);
  await page.shot(folder, 'after');
  await page.press('#decisions [data-action=close-decisions]');
  await sleep(300);
  check('and off the tray', (await count('.tray:not([hidden]) .slip.for-decision')) === 0);
  await page.press('[data-action=open-focuses]');
  await sleep(500);
  await page.shot(folder, 'focuses');
  check('the focus board leads there', (await count('.show-decisions:not([hidden])')) === 1);
  check('no errors', page.errors.length === 0, page.errors.join('\n'));
  if (wrong > 0) process.exitCode = 1;
}, 90);
