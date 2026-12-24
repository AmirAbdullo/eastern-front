// Run this after changing worldMap.ts: node scripts/run-neighbors.mjs
import { writeFileSync } from 'node:fs';
import { runnerImport } from 'vite';

const { module } = await runnerImport('./scripts/neighbors.ts');
writeFileSync('data/campaigns/worldNeighbors.ts', module.neighborsFile());
