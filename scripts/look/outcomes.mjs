// Whether the rules and the computer player still do exactly what they did: node scripts/look/outcomes.mjs
// Plays each campaign once for 400 days, the computer on all sides and always with the same dice, and compares the end with
// the one kept in outcomes.json. Work on the graphics may never change one of them. When the rules change on purpose:
//   node scripts/look/outcomes.mjs --write
// Each campaign plays in a process of its own, all at the same time. That is also what makes it fair: 1936 and 1939 share a table of
// skills, and `skillOf` in combat.ts remembers its dates for the one that is played first, so 1939 ends differently after 1936.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { runnerImport } from 'vite';
import { readOptions } from './chrome.mjs';

const { options: { write, only } } = readOptions({ write: true, only: '' });
const from = (path) => fileURLToPath(new URL(path, import.meta.url));
const { ids, play } = (await runnerImport(from('./outcomes.ts'))).module;
const kept = write ? {} : JSON.parse(readFileSync(from('./outcomes.json'), 'utf8'));

// One of the processes below: it only says how its campaign ends.
if (only) {
  const start = performance.now();
  const { state, ...rest } = play(only);
  const ending = { hash: createHash('sha256').update(state).digest('hex').slice(0, 16), ...rest };
  console.log(JSON.stringify({ ending, seconds: (performance.now() - start) / 1000 }));
  process.exit();
}

const run = promisify(execFile);
const all = await Promise.all(ids.map(async (id) => JSON.parse((await run(process.execPath, [fileURLToPath(import.meta.url), '--only', id])).stdout)));

const endings = {};
for (const [i, id] of ids.entries()) {
  const { ending, seconds } = all[i];
  endings[id] = ending;
  const same = write || kept[id]?.hash === endings[id].hash;
  if (!same) process.exitCode = 1;
  const { hash, day, units, battles, winner } = endings[id];
  console.log(id.padEnd(14), hash, same ? (write ? 'kept' : 'same') : 'DIFFERENT', `${day}, ${units} units, ${battles} battles${winner ? `, won by ${winner}` : ''}, ${seconds.toFixed(1)} s`);
  if (!same) console.log('  before:', JSON.stringify(kept[id]));
}
if (write) writeFileSync(from('./outcomes.json'), `${JSON.stringify(endings, null, 2)}\n`);
else console.log(process.exitCode ? 'Something in the rules, the computer player or the data of the campaigns has changed.' : 'All campaigns end as before.');
