// Prints how one campaign goes, month by month: node scripts/run-watch.mjs barbarossa 1
import { runnerImport } from 'vite';

const { module } = await runnerImport('./scripts/watch.ts');
console.log(module.watch(process.argv[2] ?? 'barbarossa', Number(process.argv[3] ?? 1)).join('\n'));
