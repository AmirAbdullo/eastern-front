// Whether the game makes the map plainer when the graphics card is too slow, and only then:
//   node scripts/look/guard.mjs <url>
// The page is told that every part of a frame takes the card so many milliseconds, or that the card does not say. About a minute and a half: only the last case depends on
// how fast this computer really is, so the others run at the same time. Each is a process of its own with its own browser, which is what the number after the url is for.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { sleep, withChrome } from './chrome.mjs';
import { readSave } from './save.mjs';

const [, , url, number] = process.argv;
if (!url) throw new Error('node scripts/look/guard.mjs <url>');

/** Answers to all questions about time, for each of the parts in gl/timing.ts. */
const taking = (ms) => `{
  const { getQueryParameter } = WebGL2RenderingContext.prototype;
  WebGL2RenderingContext.prototype.getQueryParameter = function (query, what) {
    const answer = getQueryParameter.call(this, query, what);
    return what === this.QUERY_RESULT ? ${ms * 1e6} : answer;
  };
}`;
const saysNothing = `{
  const { getExtension } = WebGL2RenderingContext.prototype;
  WebGL2RenderingContext.prototype.getExtension = function (name) { return name === 'EXT_disjoint_timer_query_webgl2' ? null : getExtension.call(this, name); };
}`;

let failed = 0;
function check(what, is, expected) {
  if (is !== expected) failed++;
  console.log(is === expected ? 'ok  ' : 'NOT ', what, is === expected ? '' : `is ${is} and should be ${expected}`);
}

const cases = [
  ['a slow card', taking(8), 'auto', true, false],
  ['a slow card and a preset that was picked', taking(8), 'high', false, true],
  ['a fast card', taking(0.3), 'auto', false, false],
  // The computer that runs this has to manage 60 pictures a second with its best preset.
  ['a card that does not say', saysNothing, 'auto', false, false],
];

const save = await readSave('world');
const tryOne = ([name, inject, preset, eased, told]) => withChrome(async (open) => {
  const page = await open(url, { calm: false, inject, storage: { 'eastern-front.campaign': save, 'eastern-front.graphics': JSON.stringify({ v: 1, preset, own: {} }) } });
  await page.goOn();
  await page.js("window.told = 0; new MutationObserver((all) => { for (const { addedNodes } of all) for (const node of addedNodes) if (node.textContent.includes('graphics you picked')) told++; }).observe(document.querySelector('.toasts'), { childList: true })");
  await page.press('#campaign .pause');
  await sleep(40_000);
  check(`${name}: the player is told`, await page.js('told'), told ? 1 : 0);
  await page.press('#menu [data-action=open-settings]');
  await sleep(1200);
  const status = await page.js("document.querySelector('.preset-about p').textContent");
  console.log('     ', status);
  check(`${name}: the map is plainer`, /for now/.test(status), eased);
  if (page.errors.length > 0) console.log(page.errors);
  if (failed > 0) process.exitCode = 1;
});

// This ends the process.
if (number) await tryOne(cases[Number(number)]);

const start = async (i) => {
  const [status] = await once(spawn(process.execPath, [fileURLToPath(import.meta.url), url, String(i)], { stdio: 'inherit' }), 'exit');
  if (status !== 0) process.exitCode = 1;
};
await Promise.all([0, 1, 2].map(start));
await start(3);
