// When the big events of the war happen in games the computer plays alone, next to the real dates:
//   node scripts/run-milestones.mjs world1939 8 '{"combat":{"bite":0.03}}' 700
// The number after that is how many days to play, since a whole world war takes some minutes. Without it, or with 0, they go on to the end.
// One more number is the first seed. Numbers that were tuned on some games have to hold in others too:
//   node scripts/run-milestones.mjs world1941 32 '{}' 0 100
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const { module } = await runnerImport('./scripts/milestones.ts');
if (process.send) {
  const [, , id, seed, trial, days] = process.argv;
  process.send(module.course(id, Number(seed), JSON.parse(trial), Number(days) || Infinity), () => process.exit());
} else {
  const [, , id = 'world1936', games = '8', trial = '{}', days = '', first = '0'] = process.argv;
  const waiting = Array.from({ length: Number(games) }, (_, game) => game);
  const courses = [];
  const work = async () => {
    for (let game = waiting.shift(); game !== undefined; game = waiting.shift()) {
      const seed = Number(first) + game;
      courses[game] = await new Promise((resolve, reject) => {
        const child = fork(fileURLToPath(import.meta.url), [id, String(seed), trial, days]);
        child.on('message', resolve);
        child.on('exit', (code) => reject(new Error(`Game ${seed} stopped early (code ${code})`)));
      });
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.floor(availableParallelism() / 2)) }, work));
  const row = (name, real, cells) => console.log(name.padEnd(24), real.padEnd(8), cells.map((cell) => (cell ?? '-').padEnd(7)).join(' '));
  console.log(`${id} ${trial}`);
  module.milestones.forEach(([name, real], i) => {
    if (courses.some(({ dates }) => dates[i])) row(name, real, courses.map(({ dates }) => dates[i]));
  });
  for (const side of new Set(courses.flatMap(({ paths }) => Object.keys(paths)))) row(`${side} takes`, '', courses.map(({ paths }) => paths[side]?.slice(0, 7)));
  row('Won by', '', courses.map(({ winner }) => winner?.slice(0, 7)));
  row('Ends', '1945-08', courses.map(({ end }) => end));
  for (const city of Object.keys(courses[0].holders)) row(`${city} held by`, '', courses.map(({ holders }) => holders[city].slice(0, 7)));
  for (const side of Object.keys(courses[0].factories)) row(`${side} factories`, '', courses.map(({ factories }) => String(factories[side])));
}
