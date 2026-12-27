// Plays with everything that is special in a battle on the hex map: a unit that is held back or cut off, the reserve, air calls.
//   node scripts/look/battle.mjs <url> <outdir> [--size 1920x1080]
import { readOptions, sleep, withChrome } from './chrome.mjs';
import { readSave } from './save.mjs';

const { plain: [url, folder], options } = readOptions({ size: '' });
if (!url || !folder) throw new Error('node scripts/look/battle.mjs <url> <outdir> [--size 1920x1080]');
const size = (options.size ?? '1920x1080').split('x').map(Number);
const save = await readSave('battle');
const check = (name, good, more = '') => {
  console.log(good ? 'ok   ' : 'WRONG', name, more);
  if (!good) process.exitCode = 1;
};

await withChrome(async (open) => {
  const page = await open(url, { size, storage: { 'eastern-front.campaign': save } });
  const count = (selector) => page.js(`document.querySelectorAll('#battle ${selector}').length`);
  await page.press('.continue');
  await sleep(1500);
  await page.js("location.hash = '#battle'");
  await page.until("document.querySelector('#battle .map')?.offsetParent != null", 'the battle');
  await sleep(6000);
  await page.shot(folder, 'battle-open');
  check('somebody waits in the reserve', (await count('.unit.held')) > 0);
  await page.press('#battle .unit.held');
  await sleep(500);
  await page.shot(folder, 'battle-reserve');
  check('the reserve can come in', (await page.js("document.querySelector('#battle .details .order')?.textContent ?? ''")).includes('Pick a bright hex'));
  const wing = await page.js("document.querySelector('#battle .unit .move-pips')?.parentElement?.dataset.unit ?? ''");
  await page.press('#battle .unit');
  await sleep(300);
  check('a wing says how many calls it has', (await page.js("document.querySelector('#battle .details .facts')?.textContent ?? ''")).includes('calls left'), wing);
  await page.shot(folder, 'battle-wing');
  await page.press('#battle .finish');
  await page.until("document.querySelector('.after-action[open]') !== null", 'the report', 60_000);
  await sleep(2500);
  await page.shot(folder, 'battle-report');
  check('the report counts prisoners', (await page.js("document.querySelector('.after-facts').textContent")).includes('prisoner'));

  const other = await open(url, { size });
  await other.press('[data-action=open-practice]');
  await other.until("document.querySelector('#battle .sides [data-side=germany]')?.offsetParent != null", 'the choice of a side');
  await other.press('#battle .sides [data-side=germany]');
  await sleep(7000);
  await other.press('#battle .unit[data-unit=germany-infantry-1]');
  await sleep(400);
  await other.press('#battle [data-action=hold-back]');
  await sleep(400);
  check('a unit can be held back in the first turn', (await other.js("document.querySelectorAll('#battle .unit.held').length")) === 2);
  for (let i = 0; i < 2; i++) {
    await other.press('#battle .end-turn');
    await sleep(700);
    await other.press('#battle .end-turn');
    await sleep(2500);
  }
  await other.shot(folder, 'battle-practice');
  const errors = [...page.errors, ...other.errors].filter((text) => !text.startsWith('Autofocus processing was blocked'));
  check('no errors', errors.length === 0, errors.join('\n'));
}, 120);
