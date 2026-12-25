// Whether the rules and the computer player still do exactly what they did: node scripts/look/outcomes.mjs
// Plays each campaign once for 400 days, the computer on all sides and always with the same dice, and compares the end with
// the one kept in outcomes.json. Work on the graphics may never change one of them. When the rules change on purpose:
//   node scripts/look/outcomes.mjs --write
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';
import { readOptions } from './chrome.mjs';

const { options: { write } } = readOptions({ write: true });
const from = (path) => fileURLToPath(new URL(path, import.meta.url));
const { ids, play } = (await runnerImport(from('./outcomes.ts'))).module;
const kept = write ? {} : JSON.parse(readFileSync(from('./outcomes.json'), 'utf8'));

const endings = {};
for (const id of ids) {
  const start = performance.now();
  const { state, ...rest } = play(id);
  endings[id] = { hash: createHash('sha256').update(state).digest('hex').slice(0, 16), ...rest };
  const same = write || kept[id]?.hash === endings[id].hash;
  if (!same) process.exitCode = 1;
  const { hash, day, units, battles, winner } = endings[id];
  console.log(id.padEnd(14), hash, same ? (write ? 'kept' : 'same') : 'DIFFERENT', `${day}, ${units} units, ${battles} battles${winner ? `, won by ${winner}` : ''}, ${((performance.now() - start) / 1000).toFixed(1)} s`);
  if (!same) console.log('  before:', JSON.stringify(kept[id]));
}
if (write) writeFileSync(from('./outcomes.json'), `${JSON.stringify(endings, null, 2)}\n`);
else console.log(process.exitCode ? 'Something in the rules, the computer player or the data of the campaigns has changed.' : 'All campaigns end as before.');
