// Opens five campaigns one after the other in the same page, with a picture of each, and then the title again. Shows whether
// changing maps works: node scripts/look/maps.mjs <url> <outdir>
import { sleep, withChrome } from './chrome.mjs';

const [, , url, folder] = process.argv;
if (!url || !folder) throw new Error('node scripts/look/maps.mjs <url> <outdir>');

await withChrome(async (open) => {
  const page = await open(url, { size: [1440, 900] });
  for (const [campaign, side] of [['world1939', 'germany'], ['barbarossa', 'ussr'], ['overlord', 'allies'], ['world1941', 'usa'], ['grandCampaign', 'germany']]) {
    await page.start(campaign, side);
    await sleep(2500);
    await page.shot(folder, `map-${campaign}`);
    await page.js("location.hash = 'title'");
    await sleep(1500);
  }
  await page.shot(folder, 'map-title');
  console.log('done', page.errors);
});
