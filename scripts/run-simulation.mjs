// Plays games between two computer players and prints who wins:
//   npm run simulate -- 200            battles
//   npm run simulate -- campaign 60    whole campaigns
//   npm run simulate -- link 200       attacks, auto-resolved against played as a battle
// The games are split over a few processes, leaving half of the processor free.
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

if (process.send) {
  const { module } = await runnerImport(process.argv[2]);
  process.send(module.simulate(Number(process.argv[3]), Number(process.argv[4])), () => process.exit());
} else {
  const scripts = { campaign: './scripts/campaigns.ts', link: './scripts/link.ts' };
  const kind = process.argv[2] in scripts ? process.argv[2] : 'battle';
  const script = scripts[kind] ?? './scripts/simulate.ts';
  const games = Number(process.argv[kind === 'battle' ? 2 : 3] ?? (kind === 'campaign' ? 60 : 100));
  const workers = Math.min(games, Math.max(1, Math.floor(availableParallelism() / 2)));
  const parts = Array.from({ length: workers }, (_, i) => {
    const range = [i, i + 1].map((n) => String(Math.floor((n * games) / workers)));
    return new Promise((resolve, reject) => {
      const child = fork(fileURLToPath(import.meta.url), [script, ...range]);
      child.on('message', resolve);
      child.on('error', reject);
      child.on('exit', (code) => reject(new Error(`A worker stopped early (code ${code})`)));
    });
  });
  const outcomes = (await Promise.all(parts)).flat();
  if (kind === 'link') printLink(outcomes);
  else printGames(outcomes, kind);
}

function printGames(outcomes, kind) {
  const tally = (key) => {
    const counts = {};
    for (const o of outcomes) counts[o[key] ?? 'unfinished'] = (counts[o[key] ?? 'unfinished'] ?? 0) + 1;
    return Object.entries(counts).map(([name, count]) => `${name} ${count}`).join(', ');
  };
  const turns = outcomes.map((o) => o.turns).sort((a, b) => a - b);
  console.log(`${outcomes.length} ${kind}s, the AI on both sides`);
  console.log(`  won by: ${tally('winner')}`);
  console.log(`  how: ${tally('by')}`);
  console.log(`  turns: ${turns[0]} to ${turns.at(-1)}, middle ${turns[turns.length >> 1]}`);
  console.log(`  slowest decision: ${Math.max(...outcomes.map((o) => o.slowest)).toFixed(0)} ms`);
}

function printLink(all) {
  const row = (name, list) => {
    if (list.length === 0) return;
    const mean = (pick) => list.reduce((sum, item) => sum + Number(pick(item)), 0) / list.length;
    const percent = (pick) => `${Math.round(mean(pick) * 100)}%`.padStart(5);
    const hp = (pick) => mean(pick).toFixed(0).padStart(4);
    console.log(
      name.padEnd(18), String(list.length).padStart(4),
      ' won', percent((c) => c.odds.win), percent((c) => c.battle.won),
      ' attacker loses', hp((c) => c.odds.own), hp((c) => c.battle.own),
      ' defender loses', hp((c) => c.odds.enemy), hp((c) => c.battle.enemy),
    );
  };
  console.log(`${all.length} attacks. Each pair: auto-resolved, then played by the AI on both sides`);
  row('all', all);
  for (const [low, high] of [[0, 0.1], [0.1, 0.4], [0.4, 0.6], [0.6, 0.9], [0.9, 1.01]]) {
    row(`odds ${low * 100}-${Math.min(high * 100, 100)}%`, all.filter(({ odds }) => odds.win >= low && odds.win < high));
  }
  row('4 or more each', all.filter((c) => Math.min(c.attackers, c.defenders) >= 4));
  for (const terrain of new Set(all.map((c) => c.terrain))) row(terrain, all.filter((c) => c.terrain === terrain));
  const ways = Object.groupBy(all, (c) => c.by);
  console.log('ended by:', Object.entries(ways).map(([by, list]) => `${by} ${list.length}`).join(', '));
  const turns = all.map((c) => c.turns).sort((a, b) => a - b);
  console.log(`turns: ${turns[0]} to ${turns.at(-1)}, middle ${turns[turns.length >> 1]}; slowest ${(Math.max(...all.map((c) => c.ms)) / 1000).toFixed(1)} s`);
}
