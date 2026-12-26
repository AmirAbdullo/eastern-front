// All pictures for the scoring sheet, section 5 of docs/graphics-plan.md: node scripts/look/sheet.mjs <url> <outdir> [words]
//   npx vite build --outDir <folder> && npx vite preview --outDir <folder> --port 4180 --strictPort
//   node scripts/look/sheet.mjs http://localhost:4180/ <outdir>              five at a time, about a minute and a half
//   node scripts/look/sheet.mjs http://localhost:4180/ <outdir> front,alps   only those whose names have one of the words
// Always the same places, dates and armies, so that two builds can be laid side by side. The light is that of ten in the morning,
// except where it says night. Builds before there was a night, seasons or a scale of 3 show what they have.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const [, , url, folder, only] = process.argv;
if (!url || !folder) throw new Error('node scripts/look/sheet.mjs <url> <outdir> [words]');

const seasons = ['--date', '01-15,04-15,07-15,10-15'];
const summer = ['--date', '07-15'];
const smolensk = ['--at', '32,54.8', '--scale', '0.8'];
/** Name, and what shots.mjs is told. */
const pictures = {
  // As far out as the game goes, which is about .18 in this window
  world: ['--at', '20,30', '--scale', '0.05', ...seasons],
  front: [...smolensk, ...seasons],
  province: ['--at', '36.2,50', '--scale', '3', ...seasons],
  alps: ['--at', '9,46', '--scale', '3', ...seasons],
  coast: ['--at', '4,54', '--scale', '2', ...summer],
  battle: ['--at', '31.5,56.8', '--scale', '2', ...summer, '--motion'],
  // At the usual speed the light takes 43 seconds around the clock, so it is midnight after about 25.
  night: [...smolensk, ...summer, '--motion', '--run', '22'],
  preset: [...smolensk, ...summer, '--preset', 'low,medium,high,ultra'],
  // Without --motion everything stands still, as for people who asked their computer for that. Everything above but the battle and the night does.
  moving: [...smolensk, ...summer, '--motion'],
};

const shots = fileURLToPath(new URL('./shots.mjs', import.meta.url));
const waiting = Object.entries(pictures).filter(([name]) => !only || only.split(',').some((word) => name.includes(word)));
/** Takes one kind of picture after the other until none is left. */
async function work() {
  for (let next = waiting.shift(); next; next = waiting.shift()) {
    const [name, options] = next;
    const [status] = await once(spawn(process.execPath, [shots, url, folder, '--size', '2560x1440', '--name', name, ...options], { stdio: 'inherit' }), 'exit');
    if (status !== 0) process.exitCode = 1;
  }
}
await Promise.all(Array.from({ length: 5 }, work));
