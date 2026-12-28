import { factoriesOf } from '../src/core/campaign/industry';
import type { CampaignState } from '../src/core/campaign/types';
import { dayOf, isThere, ticksPerDay } from '../src/core/campaign/world';
import { playCampaign, worldOf } from './campaigns';

/**
 * The course of one campaign, a line per month or so: for tuning. Run with `node scripts/run-watch.mjs <id> <seed>`.
 * For each side it has the states it owns (s), the provinces it holds (p), its units (u), their strength (hp) and its factories (f),
 * and then the states that changed owners. On the map of the world it only tells about the majors, and what happens to countries.
 */
export function watch(id: string, seed: number, step = 30, days?: number): string[] {
  const world = worldOf(id);
  const { sides, majors } = world.scenario;
  const lines: string[] = [];
  let battles = 0;
  let trapped = 0;
  let news: string[] = [];
  const line = (state: CampaignState) => {
    const parts = (majors ? [...majors, 'china'] : sides).filter((side) => isThere(state, world, side)).map((side) => {
      const units = state.units.filter((unit) => unit.side === side);
      const count = (all: Readonly<Record<string, string>>) => Object.values(all).filter((id) => id === side).length;
      const land = `${count(state.owners)}s ${count(state.holders)}p`;
      const { pool, lines: running } = state.industry[side]!;
      const stock = `${factoriesOf(state, world, side)}f [${Object.entries(running).map(([id, { factories }]) => `${id[0]}${factories}/${Math.round(pool[id] ?? 0)}`).join(' ')}]`;
      const hp = Math.round(units.reduce((sum, { hp }) => sum + hp, 0));
      return majors ? `${side.slice(0, 3)} ${land} ${units.length}u ${hp}hp ${factoriesOf(state, world, side)}f` : `${side} ${land} ${units.length}u ${hp}hp ${stock}`;
    });
    lines.push(`${dayOf(world, state.tick)} ${parts.join(' | ')} | battles ${battles} trapped ${trapped} | ${news.join(' ')}`);
    battles = trapped = 0;
    news = [];
  };
  const start = performance.now();
  const { state, slowest } = playCampaign(world, seed, {
    ...(days && { days }),
    watch(now, events) {
      for (const event of events) {
        if (event.type === 'battleStarted') battles++;
        if (event.type === 'trapped') trapped += event.units;
        if (majors && event.type === 'captured' && Object.values(world.scenario.capitals!).includes(event.province)) news.push(`${event.side.slice(0, 3)}:${event.province}`);
        if (!majors && event.type === 'regionTaken') news.push(`${event.side.slice(0, 3)}:${event.region}`);
        if (event.type === 'war' && [event.side, event.on].every((id) => !majors || majors.includes(id) || id === 'china')) news.push(`${event.side}!${event.on}`);
        if (event.type === 'joined') news.push(`${event.side}+${event.faction}`);
        if (event.type === 'capitulated') news.push(`${event.side.toUpperCase()}-GIVES-UP`);
        if (event.type === 'annexed') news.push(`${event.side}=${event.other}`);
        if (event.type === 'regime') news.push(`${event.side}:${event.from}>${event.to}(${event.way})`);
        if (event.type === 'civilWar') news.push(`${event.side}-CIVIL-WAR${event.won === undefined ? '' : event.won ? '-rebels' : '-government'}`);
      }
      if (now.tick % (step * ticksPerDay(world)) === 0) line(now);
    },
  });
  line(state);
  const took = (performance.now() - start) / state.tick;
  return [...lines, `winner ${state.winner} on ${dayOf(world, state.tick)}, slowest step ${slowest.toFixed(1)} ms, average ${took.toFixed(2)} ms`];
}
