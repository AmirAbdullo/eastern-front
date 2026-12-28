// Shows the focus board from top to bottom, for the side and the day of a save, and says what sticks out of its card.
//   node scripts/look/focuses.mjs <url> <outdir> [--war decision|world|east|peace] [--size 1920x1080]
import { readOptions, sleep, withChrome } from './chrome.mjs';
import { readSave } from './save.mjs';

const { plain: [url, folder], options } = readOptions({ size: '', war: '' });
if (!url || !folder) throw new Error('node scripts/look/focuses.mjs <url> <outdir> [--war decision|world|east] [--size 1920x1080]');
const war = options.war || 'decision';
const save = await readSave(war);

await withChrome(async (open) => {
  const page = await open(url, { size: (options.size || '1920x1080').split('x').map(Number), storage: { 'eastern-front.campaign': save } });
  await page.goOn();
  await page.press('[data-action=open-focuses]');
  await sleep(500);
  const said = await page.js(`(() => {
    const cards = [...document.querySelectorAll('.focus-card')];
    const out = cards.filter((card) => card.scrollHeight > card.clientHeight + 1 || card.scrollWidth > card.clientWidth + 1).map((card) => card.dataset.focus);
    const boxes = cards.map((card) => [card.offsetLeft, card.offsetTop].join());
    const by = {};
    for (const { dataset } of cards) by[dataset.status] = (by[dataset.status] ?? 0) + 1;
    return { cards: cards.length, headings: [...document.querySelectorAll('.tree .lane')].map((one) => one.textContent), out, shared: boxes.length - new Set(boxes).size, by };
  })()`);
  console.log(JSON.stringify(said));
  await page.shot(folder, `${war}-now`);
  await page.js("document.querySelector('.tree-frame').scrollTop = 0");
  await page.shot(folder, `${war}-top`);
  await page.js("document.querySelector('.tree-frame').scrollTop = 1e5");
  await page.shot(folder, `${war}-bottom`);
  if (said.out.length > 0 || said.shared > 0 || page.errors.length > 0) {
    console.log('WRONG', page.errors.join('\n'));
    process.exitCode = 1;
  }
}, 60);
