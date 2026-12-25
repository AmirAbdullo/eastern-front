import { forecast, isSurprised } from '../core/campaign/combat';
import { routeFor } from '../core/campaign/orders';
import { daysTo } from '../core/campaign/route';
import type { CampaignState, CampaignUnit, World } from '../core/campaign/types';
import { areEnemies, areFriends, armyIn, isWing, onGround, provinceDef } from '../core/campaign/world';
import { t } from '../text';
import { countDays, countUnits, leanPercent, longDate, meanOrg, totalHp } from './campaignText';
import { placeName } from './placeNames';

/* What an order would do, in words: how long the march takes, who stands in the way, and how that would go. */

/** The way of the picked units from one of the provinces they stand in. */
export interface Way {
  readonly from: string;
  readonly steps: readonly string[];
}

/** The first enemy army that they run into. */
export interface Clash {
  readonly province: string;
  /** Days until the first of the picked units are there. */
  readonly days: number;
  /** Whether it is right next to where they stand. */
  readonly close: boolean;
  readonly river: boolean;
  readonly attackers: readonly CampaignUnit[];
  readonly defenders: readonly CampaignUnit[];
}

export interface OrderLine {
  readonly text: string;
  readonly strong?: boolean;
}

/** Wings fly along with an army, so only an order for wings alone goes by them. */
function leaders(world: World, units: readonly CampaignUnit[]): readonly CampaignUnit[] {
  const walkers = onGround(world, units);
  return walkers.length > 0 ? walkers : units;
}

/** One way from every province the units stand in, except the goal. Null when some of them cannot get there, because then the order does not count. */
export function waysTo(state: CampaignState, world: World, units: readonly CampaignUnit[], to: string): Way[] | null {
  const ways: Way[] = [];
  const all = leaders(world, units);
  for (const from of new Set(all.map(({ province }) => province))) {
    if (from === to) continue;
    const steps = routeFor(state, world, all.filter(({ province }) => province === from), to);
    if (!steps) return null;
    ways.push({ from, steps });
  }
  return ways;
}

const enemiesIn = (state: CampaignState, world: World, side: string, province: string): CampaignUnit[] =>
  onGround(world, armyIn(state, province)).filter((unit) => areEnemies(state, unit.side, side));

/** Days until the slowest unit that starts there has gone so many steps. */
function daysAlong(state: CampaignState, world: World, units: readonly CampaignUnit[], { from, steps }: Way, count = steps.length): number {
  const types = new Map(leaders(world, units).filter(({ province }) => province === from).map(({ type, side }) => [type, side]));
  return Math.max(...[...types].map(([type, side]) =>
    steps.slice(0, count).reduce((sum, step, i) => sum + daysTo(state, world, side, type, steps[i - 1] ?? from, step), 0)));
}

export function firstClash(state: CampaignState, world: World, units: readonly CampaignUnit[], ways: readonly Way[]): Clash | null {
  const { side } = units[0]!;
  const [first] = ways.flatMap((way) => {
    const at = way.steps.findIndex((id) => enemiesIn(state, world, side, id).length > 0);
    return at < 0 ? [] : [{ way, at, days: daysAlong(state, world, units, way, at + 1) }];
  }).toSorted((a, b) => a.days - b.days);
  if (!first) return null;
  const { way, at, days } = first;
  const province = way.steps[at]!;
  const through = new Set(ways.filter(({ steps }) => steps.includes(province)).map(({ from }) => from));
  return {
    province, days, close: at === 0,
    river: provinceDef(world, province).rivers?.includes(way.steps[at - 1] ?? way.from) ?? false,
    attackers: units.filter((unit) => through.has(unit.province) || isWing(world, unit)),
    defenders: enemiesIn(state, world, side, province),
  };
}

const strength = (units: readonly CampaignUnit[]) => ({ units: countUnits(units.length), hp: totalHp(units), org: meanOrg(units) });

/** What sending the units to a province would do. */
export function orderLines(state: CampaignState, world: World, chosen: readonly CampaignUnit[], ways: readonly Way[] | null, to: string): OrderLine[] {
  const { side } = chosen[0]!;
  const region = placeName(to);
  const holder = state.holders[to]!;
  if (!ways?.length) {
    const why = !areFriends(state, side, holder) && !areEnemies(state, side, holder) ? 'neutral'
      : onGround(world, chosen).length === 0 ? 'wings' : 'noWay';
    return [{ text: t(`march.${why}`, { region, side: t(`side.${holder}`) }), strong: true }];
  }
  const days = countDays(Math.max(...ways.map((way) => daysAlong(state, world, chosen, way))));
  const clash = firstClash(state, world, chosen, ways);
  const onTheWay = clash !== null && clash.province !== to;
  const defenders = enemiesIn(state, world, side, to);
  const lines: OrderLine[] = [];
  if (defenders.length > 0) {
    lines.push({ text: t('attack.target', { region, ...strength(defenders) }), strong: true });
    if (onTheWay) lines.push({ text: t('march.length', { days }) });
  } else {
    const key = areEnemies(state, side, holder) ? 'march.take' : 'march.here';
    const units = countUnits(chosen.filter(({ province }) => province !== to).length);
    lines.push({ text: t(onTheWay ? `${key}.fighting` : key, { region, units, days }), strong: true });
  }
  if (!clash) return lines;
  if (onTheWay) lines.push({ text: t('march.through', { region: placeName(clash.province), ...strength(clash.defenders) }) });
  if (clash.river && onGround(world, clash.attackers).length > 0) {
    lines.push({ text: t('attack.river', { percent: Math.round((1 - world.rules.combat.river) * 100) }) });
  }
  if (isSurprised(state, world, side)) return [...lines, { text: t('attack.surprised', { date: longDate(state.caught[side]!) }) }];
  const { balance, days: long } = forecast(state, world, clash.attackers, clash.defenders, clash.province);
  return [...lines, {
    text: t(clash.close ? 'attack.odds' : 'attack.oddsLater', { percent: leanPercent(balance), days: countDays(long), march: countDays(clash.days) }),
  }];
}
