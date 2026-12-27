// Pictures of the map, for a look and to compare two builds with diff.mjs.
//
//   npx vite build --outDir <folder> && npx vite preview --outDir <folder> --port 4180
//   node scripts/look/shots.mjs http://localhost:4180/ <outdir>
//     without --at: the title, a new campaign and a late war, each at four zooms
//   node scripts/look/shots.mjs http://localhost:4180/ <outdir> --at 32,54.8 --scale 0.8,3 --date 01-15,07-15
//     one picture of the late war for each scale, date and preset
//
//   --size 2560x1440     the window, 1920x1080 without it
//   --density 2          pixels of the screen for each CSS pixel
//   --at 32,54.8         longitude and latitude for the middle of the map
//   --scale 0.13,0.8,3   CSS pixels for each map unit. The game stops at its own limits and the script says so.
//   --date 01-15,07-15   the same armies on these days, by another tick in the save
//   --preset low,high    low, medium, high, ultra or auto
//   --set clouds=false   single settings on top of that, with commas in between
//   --motion             the map lives. Without it nothing moves by itself, and two pictures of the same are the same.
//   --run 12             lets the campaign run for so many seconds before the picture: with --motion, that is how it gets night
//   --save east          the late war on the map of the whole world (`world`, which it is without this) or of the Eastern Front
//                        (`east`), or a save from a file. The tour takes `east`.
//   --mode supply,air    map modes: political, terrain, supply, air or naval, one picture for each
//   --armies             sets up armies first, so that sectors and their numbers show
//   --name coast         what the files are called
import { readOptions, sleep, withChrome } from './chrome.mjs';
import { goTo } from './camera.mjs';
import { onDay, readSave } from './save.mjs';

const { plain: [url, folder], options } = readOptions({ size: '', density: '', at: '', scale: '', date: '', preset: '', set: '', motion: true, run: '', save: '', armies: true, name: '', mode: '' });
if (!url || !folder) throw new Error('node scripts/look/shots.mjs <url> <outdir> [options], see the top of the file');

const list = (text) => text?.split(',') ?? [undefined];
const size = (options.size ?? '1920x1080').split('x').map(Number);
const own = Object.fromEntries((options.set ? options.set.split(',') : []).map((part) => {
  const [key, value] = part.split('=');
  return [key, ['true', 'false'].includes(value) || !Number.isNaN(Number(value)) ? JSON.parse(value) : value];
}));
const settings = (preset = 'auto') => (preset === 'auto' && !options.set ? {} : { 'eastern-front.graphics': JSON.stringify({ v: 1, preset, own }) });
const look = { size, density: Number(options.density ?? 1), calm: !options.motion };
const isTour = !options.at && !options.date;
const save = await readSave(options.save ?? (isTour ? 'east' : 'world'));

const wait = 1500;
async function zooms(page, name) {
  const presses = async (action, times) => {
    for (let i = 0; i < times; i++) {
      await page.press(`#campaign [data-action=${action}]`);
      await sleep(40);
    }
    await sleep(wait);
  };
  await page.shot(folder, `${name}-open`);
  await presses('zoom-in', 12);
  await page.shot(folder, `${name}-near`);
  await presses('zoom-out', 5);
  await page.shot(folder, `${name}-mid`);
  await presses('zoom-out', 14);
  await page.shot(folder, `${name}-far`);
}

/** Says when something went wrong in the page, and goes on with the others. */
async function tour(open) {
  const jobs = {
    async title(page) {
      await page.until("document.querySelector('.backdrop.is-clear') !== null", 'the map behind the title');
      await sleep(2500);
      await page.shot(folder, 'title');
    },
    async fresh(page) {
      await page.start('world1939', 'germany');
      await zooms(page, 'fresh');
    },
    async late(page) {
      await page.goOn();
      await zooms(page, 'late');
    },
  };
  await Promise.all(Object.entries(jobs).map(async ([name, work]) => {
    const page = await open(url, { ...look, storage: { ...settings(options.preset), ...(name === 'late' ? { 'eastern-front.campaign': save } : {}) } });
    await work(page);
    console.log(name, 'done', page.errors);
  }));
}

async function places(open) {
  for (const preset of list(options.preset)) {
    for (const date of list(options.date)) {
      const campaign = date ? await onDay(save, date) : save;
      const page = await open(url, { ...look, storage: { ...settings(preset), 'eastern-front.campaign': campaign } });
      await page.goOn();
      if (options.armies) await page.press('#campaign [data-action=organize]');
      for (const scale of list(options.scale)) {
        const name = [options.name ?? 'map', scale, date, preset].filter(Boolean).join('-');
        const at = options.at ? options.at.split(',').map(Number) : null;
        const { scale: real, off } = at ? await goTo(page, at, scale && Number(scale)) : { scale: Number(scale), off: 0 };
        await page.rest(options.motion ? 6000 : undefined);
        if (options.run) {
          await page.press('#campaign .pause');
          await sleep(Number(options.run) * 1000);
          await page.press('#campaign .pause');
          await sleep(wait);
        }
        for (const mode of list(options.mode)) {
          if (mode) {
            await page.press(`#campaign [data-mode=${mode}]`);
            await page.rest(options.motion ? 1000 : undefined);
          }
          await page.shot(folder, mode ? `${name}-${mode}` : name);
        }
        const isThere = off < 2 && (!scale || Math.abs(real / Number(scale) - 1) < 0.01);
        console.log(name, `scale ${real.toFixed(3)}`, isThere ? '' : `as close as the game goes, ${off} pixels off`);
      }
      if (page.errors.length > 0) console.log(page.errors);
      await page.cmd('Page.close');
    }
  }
}

if (options.scale && !options.at) throw new Error('--scale needs --at');
await withChrome(isTour ? tour : places);
