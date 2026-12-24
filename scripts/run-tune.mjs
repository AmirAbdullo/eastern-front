// Tries other numbers without touching the data files, one process per campaign:
// node scripts/run-tune.mjs 32 barbarossa,overlord '{"combat":{"landing":0.7}}'
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const [games = '16', ids = 'barbarossa,overlord,grandCampaign', trial = '{}'] = process.argv.slice(2);
if (process.send) {
  const { module } = await runnerImport('./scripts/tune.ts');
  process.send(module.tune(ids, Number(games), JSON.parse(trial)), () => process.exit());
} else {
  for (const id of ids.split(',')) {
    fork(fileURLToPath(import.meta.url), [games, id, trial]).on('message', (line) => console.log(line));
  }
}
