// What the start screen loads, as it comes over the net: node scripts/look/bytes.mjs <url>
// `before the live map` is what counts for the start: nothing new may come in there.
import { sleep, withChrome } from './chrome.mjs';

const [, , url] = process.argv;
if (!url) throw new Error('node scripts/look/bytes.mjs <url>');

await withChrome(async (open) => {
  const page = await open(url);
  await page.until("document.querySelector('.backdrop.is-clear') !== null", 'the map behind the title');
  await sleep(2500);
  const files = await page.js("performance.getEntriesByType('resource').map(({ name, encodedBodySize, startTime }) => ({ name: name.split('/').at(-1), bytes: encodedBodySize, at: startTime }))");
  const map = files.find(({ name }) => name.startsWith('titleMap'))?.at ?? Infinity;
  const sum = (some) => some.reduce((all, { bytes }) => all + bytes, 0);
  const early = files.filter(({ at }) => at < map);
  console.table(files.map(({ name, bytes, at }) => ({ name, bytes, 'before the live map': at < map })));
  console.log(`before the live map ${sum(early)} bytes in ${early.length} files, all ${sum(files)} bytes in ${files.length} files`);
});
