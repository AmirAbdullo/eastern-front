// What the start screen loads, as it comes over the net: node scripts/look/bytes.mjs <url>
// `before the live map` is what counts for the start: nothing new may come in there. What workers load is in the list as well.
import { sleep, withChrome } from './chrome.mjs';

const [, , url] = process.argv;
if (!url) throw new Error('node scripts/look/bytes.mjs <url>');

await withChrome(async (open) => {
  const page = await open(url, { workers: true });
  await page.until("document.querySelector('.backdrop.is-clear') !== null", 'the map behind the title');
  // The large pictures come once the page has nothing else to do.
  await sleep(6000);
  const files = await page.js("performance.getEntriesByType('resource').map(({ name, encodedBodySize, startTime }) => ({ name: name.split('/').at(-1), bytes: encodedBodySize, at: startTime }))");
  const from = await page.js('performance.timeOrigin');
  files.push(...page.fromWorkers.map(({ name, bytes, at }) => ({ name: name.split('/').at(-1), bytes, at: at - from })));
  const map = files.find(({ name }) => name.startsWith('titleMap'))?.at ?? Infinity;
  const sum = (some) => some.reduce((all, { bytes }) => all + bytes, 0);
  const early = files.filter(({ at }) => at < map);
  console.table(files.map(({ name, bytes, at }) => ({ name, bytes, 'before the live map': at < map })));
  console.log(`before the live map ${sum(early)} bytes in ${early.length} files, all ${sum(files)} bytes in ${files.length} files`);
});
