// Tries out everything around the map that is about the whole country: the ledger, the lamps, the in-tray, the news and
// the cards of the armies.
//   node scripts/look/cockpit.mjs <url> <outdir> [--size 1920x1080]
// Saves a picture of each, and says what did not do what it should.
import { readOptions, sleep, withChrome } from './chrome.mjs';
import { readSave } from './save.mjs';

const { plain: [url, folder], options } = readOptions({ size: '' });
if (!url || !folder) throw new Error('node scripts/look/cockpit.mjs <url> <outdir> [--size 1920x1080]');
const size = (options.size ?? '1920x1080').split('x').map(Number);
const save = await readSave('world');

let wrong = 0;
const check = (what, isRight, more = '') => {
  if (!isRight) wrong++;
  console.log(isRight ? 'ok   ' : 'WRONG', what, more);
};

/** The late war, with armies set up by the staff. */
async function war(page) {
  await page.goOn();
  await page.press('#campaign [data-action=organize]');
  await sleep(500);
  const title = () => page.js("document.querySelector('#campaign .details h2')?.textContent ?? ''");
  const lit = await page.js("[...document.querySelectorAll('.lamp.lit')].map((lamp) => lamp.dataset.alarm)");
  check('some lamps are lit, and not all', lit.length > 0 && lit.length < 8, lit.join());
  for (const id of lit) {
    await page.press(`.lamp[data-alarm=${id}]`);
    await sleep(700);
    const [first, board] = [await title(), await page.js("document.querySelector('#production').open")];
    check(`the lamp "${id}" leads somewhere`, board || first !== '', board ? 'the production board' : first);
    if (board) await page.press('#production .close');
  }
  await page.js("document.querySelector('.plate.for-factories').focus()");
  await sleep(600);
  await page.shot(folder, 'ledger');
  const row = await page.js("(() => { const { scrollWidth, clientWidth, offsetHeight } = document.querySelector('.ledger'); return { scrollWidth, clientWidth, offsetHeight }; })()");
  check('the ledger fits', row.scrollWidth <= row.clientWidth, JSON.stringify(row));
  const slips = () => page.js("document.querySelectorAll('.tray:not([hidden]) .slip').length");
  const before = await slips();
  check('slips lie in the tray', before > 0, String(before));
  await page.press('.slip [data-action=answer-choice]');
  await sleep(800);
  await page.shot(folder, 'slip');
  await page.press('.slip [data-action=put-away]');
  const badge = await page.js("Number(document.querySelector('.tray-button .badge').textContent)");
  check('a slip can be put away', (await slips()) < before || badge >= before, `${badge} left`);
  await page.press('[data-action=toggle-tray]');
  check('the tray folds', (await slips()) === 0);
  await page.press('[data-action=toggle-tray]');
}

/** A month of the war at full speed: the news must wait for each other. */
async function news(page) {
  await page.goOn();
  for (let i = 0; i < 4; i++) await page.press('#campaign .faster');
  await page.press('#campaign .pause');
  let [most, waited] = [0, false];
  for (let i = 0; i < 40; i++) {
    await sleep(400);
    const [now, more] = await page.js("[document.querySelectorAll('.toast:not(.leaving)').length, document.querySelector('.toast-more')?.textContent ?? '']");
    most = Math.max(most, now);
    if (more && !waited) {
      waited = true;
      await page.shot(folder, 'news');
    }
  }
  check('at most three news at a time', most > 0 && most <= 3, `${most}${waited ? ', and others waited' : ''}`);
}

/** The deck: picks armies, splits one, puts two together, and gives units that were left out back. */
async function deck(page) {
  await page.goOn();
  await page.press('#campaign [data-action=organize]');
  await sleep(500);
  const count = (what) => page.js(`document.querySelectorAll('${what}').length`);
  const armies = await count('.rack .for-army');
  check('every army has its card', armies > 1, String(armies));
  await page.press('.rack .for-army');
  await sleep(800);
  check('a click picks the army', (await count('.hand-cards .card')) === 1);
  await page.shot(folder, 'army');
  await page.press('[data-action=split-army]');
  await sleep(300);
  check('a split makes one more', (await count('.rack .for-army')) === armies + 1);
  await page.press('[data-action=reorganize-army]');
  await sleep(300);
  const shift = (n) => page.js(`document.querySelectorAll('.rack .for-army')[${n}].dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }))`);
  for (const n of [1, 2, 3]) await shift(n);
  await sleep(500);
  const held = await count('.hand-cards .card');
  check('Shift adds cards to the hand', held === 4 || held === 3, String(held));
  await page.shot(folder, 'hand');
  await page.press('[data-action=merge-army]');
  await sleep(500);
  check('merging leaves one of them', (await count('.hand-cards .card')) === 1 && (await count('.rack .for-army')) === armies + 2 - held);
  const wide = await page.js("(() => { const { right } = document.querySelector('.hand').getBoundingClientRect(); return right <= document.querySelector('.deck').getBoundingClientRect().right; })()");
  check('the hand fits', wide);
}

await withChrome(async (open) => {
  await Promise.all([war, news, deck].map(async (work) => {
    const page = await open(url, { size, storage: { 'eastern-front.campaign': save } });
    await work(page);
    check(`no errors in "${work.name}"`, page.errors.length === 0, page.errors.join('\n'));
  }));
  if (wrong > 0) process.exitCode = 1;
}, 120);
