// Changes governments on the screen in every way there is, with real clicks, and looks at what the player sees: the question
// before it, the flag at the top and the notice. Says what did not do what it should.
//   node scripts/look/regimes.mjs <url> <outdir> [--size 1920x1080]
import { readOptions, sleep, withChrome } from './chrome.mjs';
import { readSave } from './save.mjs';

const { plain: [url, folder], options } = readOptions({ size: '' });
if (!url || !folder) throw new Error('node scripts/look/regimes.mjs <url> <outdir> [--size 1920x1080]');
const size = (options.size || '1920x1080').split('x').map(Number);
const peace = JSON.parse(await readSave('germany'));

const check = (what, isRight, more = '') => {
  if (!isRight) process.exitCode = 1;
  console.log(isRight ? 'ok   ' : 'WRONG', what, more);
};
const lean = (democratic, fascist, communist, neutral) => ({ democratic, fascist, communist, neutral });
/** Germany in January 1936, with other politics in some countries. Only good for looking at it. */
const having = (politics, change = {}) => {
  const all = structuredClone(peace);
  for (const [side, own] of Object.entries(politics)) Object.assign(all.campaign.politics[side], own);
  Object.assign(all.campaign, change);
  return JSON.stringify(all);
};
const DAY = 4;

await withChrome(async (open) => {
  const from = async (name, save, work) => {
    const page = await open(url, { size, storage: { 'eastern-front.campaign': save } });
    await page.goOn();
    await sleep(500);
    const click = async (selector) => {
      const at = await page.js(`(() => { const one = document.querySelector('${selector}'); if (!one) return null; one.scrollIntoView({ block: 'nearest' }); const box = one.getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; })()`);
      if (!at) return check(`${name}: ${selector} is there`, false);
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.cmd('Input.dispatchMouseEvent', { type, ...at, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1 });
      await sleep(500);
    };
    const text = (selector) => page.js(`[...document.querySelectorAll('${selector}')].map((one) => one.textContent.trim()).join(' / ')`);
    const flag = (selector) => page.js(`document.querySelector('${selector}')?.src.split('/').pop().replace(/[-.][\\w-]{8}\\.svg$|\\.small.*$|\\.svg$/, '') ?? 'none'`);
    /** Lets time run until something is so, for half a minute at most. */
    const runUntil = async (expression) => {
      // Decisions that come up in the meantime are put off, and time goes on.
      let last = '';
      for (const end = Date.now() + 60_000; Date.now() < end; await sleep(700)) {
        if (await page.js(expression)) break;
        await page.js("document.querySelector('dialog[open]')?.close()");
        const date = await text('#campaign .topbar .date');
        if (date === last) await click('#campaign [data-action=toggle-pause]');
        last = date;
      }
      if (!await page.js(expression)) check(name, false, 'waited too long');
      await sleep(800);
    };
    const before = await flag('#campaign .topbar .side img');
    await work({ page, click, text, flag, runUntil, before });
    const errors = page.errors.filter((one) => !one.startsWith('[vite]'));
    if (errors.length > 0) check(`${name}: no errors`, false, errors.join('\n'));
    await page.cmd('Page.close');
  };
  const TOP = '#campaign .topbar .side img';
  const flagIsNot = (old) => `!document.querySelector('${TOP}').src.includes('/${old}.') && !document.querySelector('${TOP}').src.includes('/${old}-') || document.querySelector('${TOP}').src.includes('democratic')`;

  // The majority has its way when the time is up.
  await from('crisis', having({ germany: { support: lean(62, 25, 5, 8), crisis: { to: 'democratic', way: 'coup', until: 3 * DAY } } }), async ({ page, runUntil, text, flag, before }) => {
    await page.shot(folder, 'crisis-before');
    await runUntil(flagIsNot(before));
    await page.shot(folder, 'crisis-after');
    const now = await flag(TOP);
    check('a crisis that runs out changes the flag at the top', now !== before, `${before} to ${now}`);
    check('and says so', /government|democra/i.test(await text('.toast, .toast-text, .slip')), await text('.toast-text'));
  });

  // The government fights the majority.
  await from('resist', having({ germany: { support: lean(55, 35, 4, 6), crisis: { to: 'democratic', way: 'coup', until: 30 * DAY } } }), async ({ page, click, text }) => {
    await click('#campaign .topbar .side');
    await click('#politics [data-action=resist]');
    check('resisting asks first', await page.js("document.querySelector('#campaign-question').open"), await text('#campaign-question h2'));
    await page.shot(folder, 'resist-question');
    await click('#campaign-question [data-action=answer-fight]');
    check('then there is a civil war', /civil war/i.test(await text('#politics .trouble')), await text('#politics .trouble h3, #politics .trouble h4'));
    await page.shot(folder, 'resist-war');
  });

  // The player brings another government in, against one that still stands.
  await from('push', having({ germany: { support: lean(47, 42, 4, 7) } }), async ({ page, click, text }) => {
    await click('#campaign .topbar .side');
    await click('#politics [data-action=reform][data-to=democratic]');
    await page.shot(folder, 'push-question');
    check('bringing it in asks first', await page.js("document.querySelector('#campaign-question').open"), await text('#campaign-question h2'));
    await click('#campaign-question [data-action=answer-change]');
    check('then the old government fights', /civil war/i.test(await text('#politics .trouble')));
  });

  // The same against one that nobody stands up for.
  await from('change', having({ germany: { support: lean(56, 24, 8, 12) } }), async ({ page, click, flag, before }) => {
    await click('#campaign .topbar .side');
    await click('#politics [data-action=reform][data-to=democratic]');
    await click('#campaign-question [data-action=answer-change]');
    await page.shot(folder, 'change-after');
    check('without a fight the flag changes at once', (await flag(TOP)) !== before, `${before} to ${await flag(TOP)}`);
  });

  // The rebels win a civil war.
  await from('war', having({ germany: { support: lean(62, 25, 5, 8), war: { to: 'democratic', since: 0, until: 3 * DAY, help: {} } } }), async ({ page, runUntil, flag, text, before }) => {
    await page.shot(folder, 'war-before');
    await runUntil(flagIsNot(before));
    await page.shot(folder, 'war-after');
    check('rebels who win change the flag', (await flag(TOP)) !== before, `${before} to ${await flag(TOP)}, ${await text('.toast-text')}`);
  });

  // A coup in a neighbor
  const rich = structuredClone(peace.campaign.industry);
  rich.germany.pool.guns = 300;
  await from('coup', having({ austria: { support: lean(15, 48, 3, 34) } }, { tick: 120 * DAY, industry: rich, influence: [{ by: 'germany', on: 'austria', since: 0 }] }), async ({ page, click, text, flag }) => {
    await click('#campaign .topbar .side');
    await click('#politics [data-action=look-country][data-side=austria]');
    const old = await flag('#politics .country-head img');
    await click('#politics [data-action=overthrow]');
    await page.shot(folder, 'coup-question');
    check('a coup abroad asks first', await page.js("document.querySelector('#campaign-question').open"), await text('#campaign-question h2'));
    await click('#campaign-question [data-action=answer-back]');
    await page.shot(folder, 'coup-after');
    check('then that country has another flag', (await flag('#politics .country-head img')) !== old, `${old} to ${await flag('#politics .country-head img')}, ${await text('.toast-text')}`);
  });
}, 280);
