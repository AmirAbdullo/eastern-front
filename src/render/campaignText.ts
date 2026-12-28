import type { ArmyGroup, CampaignRules, CampaignState, CampaignUnit, TrainingOrder, World } from '../core/campaign/types';
import { aimsOf, dayOf, hasWon, regionOf, sharesOf, ticksPerDay } from '../core/campaign/world';
import { t } from '../text';

/* Words and numbers of the campaign. They are apart from the panel, because the start screen needs them right away. */

export function regionName(id: string): string {
  return t(`region.${id}`);
}

export function countUnits(count: number): string {
  return t(count === 1 ? 'count.units.one' : 'count.units.other', { count });
}

export function groupName({ number }: Pick<ArmyGroup, 'number'>): string {
  return t('group.name', { number });
}

export function countDays(days: number): string {
  const count = Math.max(Math.round(days), 1);
  return t(count === 1 ? 'count.days.one' : 'count.days.other', { count });
}

export function countFront(count: number): string {
  return t(count === 1 ? 'count.front.one' : 'count.front.other', { count });
}

/** When the units in training are ready. Those of a type that are ready on the same day share a line. */
export function comingUnits(orders: readonly TrainingOrder[], { tick }: Pick<CampaignState, 'tick'>, world: World): string[] {
  const alike = new Map<string, { name: string; days: string; count: number }>();
  for (const { unitType, ready } of orders) {
    const [name, days] = [t(`unit.${unitType}`), countDays((ready - tick) / ticksPerDay(world))];
    const same = alike.get(name + days);
    if (same) same.count++;
    else alike.set(name + days, { name, days, count: 1 });
  }
  return [...alike.values()].map(({ name, days, count }) =>
    t('train.coming', { type: count === 1 ? name : t('equipment.count', { count, name }), days }));
}

/** Strength in whole points. A unit that is still there never shows as 0. */
export function totalHp(units: readonly CampaignUnit[]): number {
  return Math.ceil(units.reduce((sum, unit) => sum + unit.hp, 0) - 1e-6);
}

export function meanOrg(units: readonly CampaignUnit[]): number {
  return Math.round(units.reduce((sum, unit) => sum + unit.org, 0) / Math.max(units.length, 1));
}

/** How a battle leans, in percent. It never promises anything. */
export function leanPercent(share: number): number {
  return Math.min(Math.max(Math.round(share * 100), 1), 99);
}

/** Shares as whole percents. Whoever holds anything has at least one, and together they are always 100. */
export function sharePercents(shares: readonly (readonly [side: string, share: number])[]): (readonly [side: string, percent: number])[] {
  const small = shares.slice(1).map(([side, share]) => [side, Math.max(Math.round(share * 100), 1)] as const);
  const rest = small.reduce((sum, [, percent]) => sum - percent, 100);
  return shares[0] ? [[shares[0][0], rest], ...small] : [];
}

/**
 * The country that a look at a province is about: from far away the owner of its state, close up whoever holds it.
 * The panel and the buttons under it both ask here, or the player could declare war on somebody else than the panel shows.
 */
export function countryAt({ owners, holders }: Pick<CampaignState, 'owners' | 'holders'>, world: World, province: string, far: boolean): string {
  return far ? owners[regionOf(world, province)]! : holders[province]!;
}

/** Whose the state around a province is and who holds how much of it, for those who cannot see the bar. Empty while its owner holds all of it. */
export function splitText(state: Pick<CampaignState, 'owners' | 'holders'>, world: World, province: string): string[] {
  const region = regionOf(world, province);
  const owner = state.owners[region]!;
  const shares = sharePercents(sharesOf(state, world, region));
  if (shares.length === 1 && shares[0]![0] === owner) return [];
  const parts = shares.map(([side, percent]) => t('state.share', { side: t(`side.${side}`), percent }));
  return [t('cursor.split', { side: t(`side.${owner}`), shares: new Intl.ListFormat('en-GB').format(parts) })];
}

/** What a kind of ground does to infantry, as changes from open ground: how fast it marches in, and how well it holds out there. */
export function groundEffect({ battle, ground }: CampaignRules, terrain: string): { march: number; defense: number } {
  const { like, speed, defense = 1 } = ground[terrain]!;
  const { cover } = battle.terrain[like]!;
  return { march: speed - 1, defense: (1 + (cover.foot ?? 0)) * defense - 1 };
}

/** "Moscow", or "Moscow and Alexandria" */
export function regionList(ids: readonly string[]): string {
  return new Intl.ListFormat('en-GB').format(ids.map(regionName));
}

export function dateOf(tick: number, world: World): string {
  return longDate(dayOf(world, tick));
}

/** How a campaign was won, once it has a winner. */
export function victoryText(state: CampaignState, world: World): string {
  const winner = state.winner!;
  const { victory, goals, regions } = world.scenario;
  const faction = victory && state.factions[winner];
  const cities = (faction ? aimsOf(state, world, faction) : goals[winner]) ?? [];
  // A country that has changed its government keeps its city, so nobody has taken that one.
  const isAllTaken = !faction || cities.every((id) => state.holders[id] !== regions[id]!.home);
  const how = hasWon(state, world, winner) ? (isAllTaken ? 'wonBy' : 'reached') : faction ? 'strongest' : 'heldOut';
  return t(`campaign.${how}`, { side: t(faction ? `faction.${faction}` : `side.${winner}`), goal: regionList(cities), date: dateOf(state.tick, world) });
}

/** "1 January 1942" for 1942-01-01 */
export function longDate(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

/** "1 Jan 1942" */
export function shortDate(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}

export function countryList(nations: Iterable<string>): string {
  return new Intl.ListFormat('en-GB').format([...nations].map((id) => t(`nation.${id}`)).sort());
}

/** The countries on a side besides the one it is named after: those that fight, and those under occupation. */
export function countriesOf({ scenario: { regions, troops = {} } }: World, side: string): { free: Set<string>; occupied: Set<string> } {
  const free = new Set<string>();
  const occupied = new Set<string>();
  for (const [id, { home, holder = home, nation = home }] of Object.entries(regions)) {
    if (holder === side) free.add(holder === home ? nation : (troops[id] ?? side));
    else if (home === side) occupied.add(nation);
  }
  free.delete(side);
  return { free, occupied: new Set([...occupied].filter((nation) => !free.has(nation) && nation !== side)) };
}

/** What a side has to do to win, in the words for one of the texts that start with `key`. */
export function taskText(key: string, world: World, side: string): string {
  const { goals, deadline } = world.scenario;
  const wanted = goals[side] ?? [];
  const vars = {
    side: t(`side.${side}`),
    goal: regionList(wanted),
    date: deadline ? longDate(deadline.date) : '',
  };
  const holdsOut = deadline?.winner === side;
  if (wanted.length === 0) return t(`${key}.hold`, vars);
  return t(`${key}.${holdsOut ? 'both' : deadline ? 'takeBy' : 'take'}`, vars);
}

/** What wins on the map of the world, for somebody in a faction or on their own. */
export function worldTask(world: World, state: Pick<CampaignState, 'factions' | 'aims'>, side: string): string {
  const { deadline } = world.scenario;
  const date = deadline ? longDate(deadline.date) : '';
  const faction = state.factions[side];
  const cities = aimsOf(state, world, faction ?? '');
  if (!faction || cities.length === 0) return t('campaign.task.alone', { date });
  return t('campaign.task.faction', { faction: t(`faction.${faction}`), goal: regionList(cities), date });
}
