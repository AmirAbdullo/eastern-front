import { armyIn, dayOf, income, ticksPerDay } from '../src/core/campaign/world';
import { playCampaign, worldOf } from './campaigns';

/** The course of one campaign, a line per month: for tuning. Run with `node scripts/run-watch.mjs <id> <seed>`. */
export function watch(id: string, seed: number): string[] {
  const world = worldOf(id);
  const lines: string[] = [];
  let battles = 0;
  let trapped = 0;
  let news: string[] = [];
  const line = (state: Parameters<typeof armyIn>[0] & Parameters<typeof income>[0]) => {
    const parts = world.scenario.sides.map((side) => {
      const units = state.units.filter((unit) => unit.side === side);
      const land = Object.values(state.owners).filter((owner) => owner === side).length;
      return `${side} ${land}r ${units.length}u ${Math.round(units.reduce((sum, { hp }) => sum + hp, 0))}hp ${Math.round(state.points[side]!)}+${income(state, world, side).toFixed(1)}`;
    });
    lines.push(`${dayOf(world, state.tick)} ${parts.join(' | ')} | battles ${battles} trapped ${trapped} | ${news.join(' ')}`);
    battles = trapped = 0;
    news = [];
  };
  const { state, slowest } = playCampaign(world, seed, {
    watch(now, events) {
      for (const event of events) {
        if (event.type === 'battleStarted') battles++;
        if (event.type === 'trapped') trapped += event.units;
        if (event.type === 'captured') news.push(`${event.side[0]}:${event.region}`);
      }
      if (now.tick % (30 * ticksPerDay(world)) === 0) line(now);
    },
  });
  line(state);
  return [...lines, `winner ${state.winner} on ${dayOf(world, state.tick)}, slowest step ${slowest.toFixed(1)} ms`];
}
