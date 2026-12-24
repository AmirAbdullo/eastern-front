// Plays games between two computer players and prints who wins:
//   npm run simulate -- 200            battles
//   npm run simulate -- campaign 60    whole campaigns, that many of each
//   npm run simulate -- overlord 60    one of them: barbarossa, overlord or grandCampaign
//   npm run simulate -- link 200       attacks, auto-resolved against played as a battle
// The games are split over a few processes, leaving half of the processor free.
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

/** No side should win more of its games than this, in percent. */
const MOST_WINS = 65;

if (process.send) {
  const { module } = await runnerImport(process.argv[2]);
  process.send(module.simulate(Number(process.argv[3]), Number(process.argv[4]), process.argv[5]), () => process.exit());
} else {
  const ids = ['barbarossa', 'overlord', 'grandCampaign'];
  const [kind, count] = /^\d+$/.test(process.argv[2] ?? '0') ? ['battle', process.argv[2]] : process.argv.slice(2);
  if (kind === 'link') printLink(await run('./scripts/link.ts', count ?? 100));
  else if (kind === 'battle') printGames(await run('./scripts/simulate.ts', count ?? 100), kind);
  else if (kind !== 'campaign' && !ids.includes(kind)) throw new Error(`Nothing to simulate called "${kind}"`);
  else {
    for (const id of kind === 'campaign' ? ids : [kind]) {
      printGames(await run('./scripts/campaigns.ts', count ?? 60, id), `${id} campaign`);
    }
  }
}

async function run(script, count, ...more) {
  const games = Number(count);
  const workers = Math.min(games, Math.max(1, Math.floor(availableParallelism() / 2)));
  const parts = Array.from({ length: workers }, (_, i) => {
    const range = [i, i + 1].map((n) => String(Math.floor((n * games) / workers)));
    return new Promise((resolve, reject) => {
      const child = fork(fileURLToPath(import.meta.url), [script, ...range, ...more]);
      child.on('message', resolve);
      child.on('error', reject);
      child.on('exit', (code) => reject(new Error(`A worker stopped early (code ${code})`)));
    });
  });
  return (await Promise.all(parts)).flat();
}

function printGames(outcomes, kind) {
  const tally = (key) => {
    const counts = {};
    for (const o of outcomes) counts[o[key] ?? 'unfinished'] = (counts[o[key] ?? 'unfinished'] ?? 0) + 1;
    return Object.entries(counts).map(([name, count]) => `${name} ${count}`).join(', ');
  };
  const turns = outcomes.map((o) => o.turns).sort((a, b) => a - b);
  console.log(`${outcomes.length} ${kind}s, the AI on both sides`);
  const [most, wins] = Object.entries(Object.groupBy(outcomes, (o) => o.winner ?? 'nobody'))
    .map(([name, list]) => [name, list.length]).sort((a, b) => b[1] - a[1])[0];
  const share = Math.round((wins / outcomes.length) * 100);
  console.log(`  won by: ${tally('winner')}`);
  console.log(`  balance: ${most} wins ${share}%${share > MOST_WINS ? `, more than ${MOST_WINS}%: too much` : ''}`);
  console.log(`  how: ${tally('by')}`);
  const days = outcomes.map((o) => o.day).filter(Boolean).sort();
  if (days.length > 0) console.log(`  ended: ${days[0]} to ${days.at(-1)}, middle ${days[days.length >> 1]}`);
  else console.log(`  turns: ${turns[0]} to ${turns.at(-1)}, middle ${turns[turns.length >> 1]}`);
  console.log(`  slowest step: ${Math.max(...outcomes.map((o) => o.slowest)).toFixed(0)} ms`);
}

function printLink(all) {
  const row = (name, list) => {
    if (list.length === 0) return;
    const mean = (pick) => list.reduce((sum, item) => sum + Number(pick(item)), 0) / list.length;
    const percent = (pick) => `${Math.round(mean(pick) * 100)}%`.padStart(5);
    const hp = (pick) => mean(pick).toFixed(0).padStart(4);
    console.log(
      name.padEnd(18), String(list.length).padStart(4),
      ' won', percent((c) => c.auto.won), percent((c) => c.battle.won),
      ' attacker loses', hp((c) => c.auto.own), hp((c) => c.battle.own),
      ' defender loses', hp((c) => c.auto.enemy), hp((c) => c.battle.enemy),
    );
  };
  console.log(`${all.length} attacks. Each pair: left to the clock, then on the hex map with the AI on both sides`);
  row('all', all);
  for (const [low, high] of [[0, 0.4], [0.4, 0.5], [0.5, 0.6], [0.6, 0.7], [0.7, 0.8], [0.8, 1.01]]) {
    row(`leaning ${low * 100}-${Math.min(high * 100, 100)}%`, all.filter(({ balance }) => balance >= low && balance < high));
  }
  row('4 or more each', all.filter((c) => Math.min(c.attackers, c.defenders) >= 4));
  for (const terrain of new Set(all.map((c) => c.terrain))) row(terrain, all.filter((c) => c.terrain === terrain));
  const ways = Object.groupBy(all, (c) => c.by);
  console.log('ended by:', Object.entries(ways).map(([by, list]) => `${by} ${list.length}`).join(', '));
  const turns = all.map((c) => c.turns).sort((a, b) => a - b);
  console.log(`turns: ${turns[0]} to ${turns.at(-1)}, middle ${turns[turns.length >> 1]}; slowest ${(Math.max(...all.map((c) => c.ms)) / 1000).toFixed(1)} s`);
}
