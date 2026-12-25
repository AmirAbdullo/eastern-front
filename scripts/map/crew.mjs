// Spreads the slow steps of the pipeline over the cores of the computer. This file is also what runs on each of them.
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { drawBattles } from './battles.mjs';
import { divide } from './provinces.mjs';

const jobs = {
  divide: ({ grid }, numbers) => divide(grid, numbers),
  battles: ({ source, facts }, chosen) => chosen.map((i) => drawBattles(source, facts, [i])[0]),
};

if (!isMainThread) parentPort.postMessage(jobs[workerData.job](workerData.input, workerData.part));

/** Does a job for every item, in the order they came. The items are dealt out like cards, so that nobody gets all the big ones. */
export async function share(job, input, items) {
  const hands = Array.from({ length: Math.min(Math.max(availableParallelism() >> 1, 1), items.length) }, () => []);
  items.forEach((item, i) => hands[i % hands.length].push(item));
  const results = await Promise.all(hands.map((part) => new Promise((resolve, reject) => {
    const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { job, input, part } });
    worker.on('message', resolve);
    worker.on('error', reject);
  })));
  return items.map((_, i) => results[i % hands.length][Math.floor(i / hands.length)]);
}

/** The same numbers in memory that all cores can read, so that nobody has to copy them. */
export function shared(array) {
  const copy = new array.constructor(new SharedArrayBuffer(array.byteLength));
  copy.set(array);
  return copy;
}
