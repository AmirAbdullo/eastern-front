// Prints how one campaign goes: node scripts/run-watch.mjs <campaign> <seed> <days for each line> <days to play>
import { runnerImport } from 'vite';

const { module } = await runnerImport('./scripts/watch.ts');
const [id = 'barbarossa', seed = 1, step = 30, days] = process.argv.slice(2);
console.log(module.watch(id, Number(seed), Number(step), days && Number(days)).join('\n'));
