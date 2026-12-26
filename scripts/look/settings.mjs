// Tries the settings of the graphics like a player with a keyboard, on the title and in a campaign, with pictures:
//   node scripts/look/settings.mjs <url> <outdir>
import { createHash } from 'node:crypto';
import { sleep, withChrome } from './chrome.mjs';

const [, , url, folder] = process.argv;
if (!url || !folder) throw new Error('node scripts/look/settings.mjs <url> <outdir>');

const KEYS = { Tab: 9, Escape: 27, ' ': 32, ArrowLeft: 37, ArrowRight: 39, Enter: 13 };
let failed = 0;
function check(what, is, expected) {
  const good = JSON.stringify(is) === JSON.stringify(expected);
  if (!good) failed++;
  console.log(good ? 'ok  ' : 'NOT ', what, good ? '' : `is ${JSON.stringify(is)} and should be ${JSON.stringify(expected)}`);
}

await withChrome(async (open) => {
  const page = await open(url, { calm: false });
  const key = async (name) => {
    const rest = { key: name, code: name === ' ' ? 'Space' : name, windowsVirtualKeyCode: KEYS[name], ...(name === ' ' ? { text: ' ' } : name === 'Enter' ? { text: '\r' } : {}) };
    await page.cmd('Input.dispatchKeyEvent', { type: 'keyDown', ...rest });
    await page.cmd('Input.dispatchKeyEvent', { type: 'keyUp', ...rest });
    await sleep(60);
  };
  const kept = () => page.js("JSON.parse(localStorage['eastern-front.graphics'] ?? 'null')");
  const status = () => page.js("document.querySelector('.preset-about p').textContent");
  const focus = (selector) => page.js(`document.querySelector(${JSON.stringify(selector)}).focus()`);
  const openIt = async () => {
    await page.press('.menu-button');
    await page.press('#menu [data-action=open-settings]');
    await page.until("document.querySelector('#settings').open");
    await sleep(500);
  };

  await openIt();
  check('the section shows', await page.js("!document.querySelector('.graphics-settings').hidden"), true);
  console.log('     ', await page.js("document.querySelector('.card-found').textContent"));
  await page.shot(folder, 'settings-title');
  await focus('[data-action=set-preset]:checked');
  await key('ArrowRight');
  check('an arrow key picks the next preset', [(await kept()).preset, await page.js("document.activeElement.value")], ['low', 'low']);
  await key('Tab');
  check('Tab goes on to the first lever', await page.js('document.activeElement.dataset.part'), 'shadows');
  await key(' ');
  check('the space bar moves it', [(await kept()).own, await page.js("document.activeElement.ariaChecked")], [{ shadows: true }, 'true']);
  console.log('     ', await status());
  await page.shot(folder, 'settings-changed');
  await page.press('.undo-graphics');
  check('undoing brings back the preset, and keeps the focus', [(await kept()).own, await page.js('document.activeElement.value')], [{}, 'low']);
  await focus('[data-action=set-sharpness]');
  const before = await page.js("document.querySelector('[data-action=set-sharpness]').value");
  await key('ArrowRight');
  check(`the resolution goes up from ${before}`, (await kept()).own.scale, (Number(before) + 5) / 100);
  await focus('[data-action=set-fps]:checked');
  await key('ArrowLeft');
  check('the frame limit', (await kept()).own.fps, 120);
  await page.press('[data-action=toggle-edges]');
  check('scrolling at the edges', await page.js("localStorage['eastern-front.edge-scrolling']"), 'no');
  await page.press('[data-action=set-motion][value=reduced]');
  check('motion', await page.js("[localStorage['eastern-front.motion'], document.documentElement.dataset.motion, document.getAnimations().length]"), ['reduced', 'reduced', 0]);
  await key('Escape');
  check('Escape closes it', await page.js("document.querySelector('#settings').open"), false);

  // The old page still shows its buttons for a moment, so it gets a mark to tell it from the new one.
  await page.js('window.isOld = true; location.reload()');
  await page.until("!window.isOld && document.querySelector('#title [data-action=play-side]') !== null", 'the title');
  check('motion is remembered', await page.js('document.documentElement.dataset.motion'), 'reduced');
  await page.start('world1939', 'germany');
  await openIt();
  check('all of it is remembered', await page.js(`[...document.querySelectorAll('#settings :checked')].map(({ value }) => value)`), ['low', '120', 'reduced']);
  await page.shot(folder, 'settings-campaign');
  // Every control has a name for people who cannot see it.
  const { nodes } = await page.cmd('Accessibility.getFullAXTree');
  const controls = nodes.filter(({ role, ignored }) => !ignored && ['switch', 'slider', 'radio', 'radiogroup', 'button'].includes(role?.value));
  for (const { role, name, properties = [] } of controls) console.log('     ', role.value.padEnd(10), JSON.stringify(name?.value), properties.filter(({ name: what }) => ['checked', 'valuetext'].includes(what)).map(({ value }) => value.value).join());
  check('controls without a name', controls.filter(({ name }) => !name?.value).length, 0);
  for (const preset of ['low', 'medium', 'high', 'ultra', 'auto']) {
    await page.press(`[data-action=set-preset][value=${preset}]`);
    await sleep(900);
    console.log('     ', preset, '-', await status());
  }
  // What the map shows, away from the dialog
  const seen = async () => createHash('sha1').update((await page.cmd('Page.captureScreenshot', { clip: { x: 60, y: 200, width: 440, height: 500, scale: 1 } })).data).digest('hex');
  /** Without `ms` it waits until all has come that comes late: fine slopes, trees and houses. */
  const pick = async (action, value, ms) => {
    await page.press(`[data-action=${action}][value=${value}]`);
    await (ms ? sleep(ms) : page.rest());
    return seen();
  };
  const [high, rests] = [await pick('set-preset', 'high'), await seen()];
  check('with less motion the map stands still', rests === high, true);
  check('another preset shows at once, with the clock stopped and the settings open', await pick('set-preset', 'low', 2500) !== high, true);
  check('and going back gives the same picture', await pick('set-preset', 'high') === high, true);
  const first = await pick('set-motion', 'full', 500);
  await sleep(700);
  check('the map begins to move as soon as it may', await seen() !== first, true);
  await pick('set-motion', 'reduced', 500);
  check('and stops when it may not', await seen() === await seen(), true);
  check('and the map is still there', await page.js("document.querySelector('#campaign .map.is-clear') !== null"), true);
  for (const [width, height] of [[375, 812], [820, 1180], [844, 390], [2560, 1440]]) {
    await page.cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await sleep(400);
    await page.shot(folder, `settings-${width}`);
    check(`nothing sticks out at ${width}x${height}`, await page.js("(() => { const { right } = document.querySelector('#settings .board-body').getBoundingClientRect(); return [...document.querySelectorAll('#settings .board-body *')].filter((node) => (node.getBoundingClientRect().right > right + 0.5 || (node.matches('.pick') && node.scrollWidth > node.clientWidth)) && !node.closest('.icon')).map((node) => node.className || node.tagName); })()"), []);
  }
  if (page.errors.length > 0) console.log(page.errors);

  // Browsers without what the game would like to have
  for (const [name, source, text] of [
    ['without a graphics card', "const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return kind.startsWith('webgl') ? null : real.call(this, kind, ...rest); };", 'The map is drawn without'],
    ['without storage', "Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });", 'Your graphics card'],
  ]) {
    const other = await open(url);
    await other.cmd('Page.addScriptToEvaluateOnNewDocument', { source });
    await other.js('window.isOld = true');
    await other.cmd('Page.reload');
    await other.until("!window.isOld && document.querySelector('#title [data-action=play-side]') !== null", 'the title');
    await sleep(500);
    await other.press('#menu [data-action=open-settings]');
    await other.until("document.querySelector('#settings').open");
    check(`${name}, the section says the truth`, await other.js(`document.querySelector('.card-found').textContent.startsWith('${text}')`), true);
    check(`${name}, only what works is there`, await other.js("document.querySelector('.with-card').hidden"), name === 'without a graphics card');
    await other.press('[data-action=set-motion][value=full]');
    await other.press('[data-action=set-preset][value=low]');
    check(`${name}, a choice holds`, await other.js("[document.documentElement.dataset.motion, document.querySelector('[data-action=set-preset]:checked').value]"), ['full', 'low']);
    await other.shot(folder, `settings-${name.replaceAll(' ', '-')}`);
    if (other.errors.length > 0) console.log(other.errors);
  }
  if (failed > 0) process.exitCode = 1;
});
