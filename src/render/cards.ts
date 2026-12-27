import type { ArmyGroup, CampaignState, CampaignUnit, World } from '../core/campaign/types';
import { areEnemies, isWing, provinceDef } from '../core/campaign/world';

/* Which cards lie in the deck: one for each army, and one for those who belong to none. */

/** An army, troops on ships, wings that nobody leads, and everybody else without an army. */
export type CardKind = 'army' | 'sea' | 'air' | 'loose';

export interface Card {
  readonly key: string;
  readonly kind: CardKind;
  readonly group: ArmyGroup | null;
  /** On a card in the hand, only those who are picked. */
  readonly units: readonly CampaignUnit[];
  /** How many there are of them in all. */
  readonly all: number;
}

/** On ships right now, or about to go on board */
export function isAtSea(world: World, unit: CampaignUnit): boolean {
  const [next] = unit.path;
  return next !== undefined && !isWing(world, unit) && (provinceDef(world, unit.province).sea?.includes(next) ?? false);
}

const kindOf = (world: World, unit: CampaignUnit): CardKind =>
  (unit.group !== null ? 'army' : isWing(world, unit) ? 'air' : isAtSea(world, unit) ? 'sea' : 'loose');

const others: readonly CardKind[] = ['sea', 'air', 'loose'];

/** All cards of a side: the armies by their numbers, then the rest. Troops of an army that are at sea are on both. */
export function rackOf(state: CampaignState, world: World, side: string): Card[] {
  const own = state.units.filter((unit) => unit.side === side);
  const byGroup = Map.groupBy(own, ({ group }) => group);
  const armies = state.groups.filter((group) => group.side === side).toSorted((a, b) => a.number - b.number)
    .map((group): Card => {
      const units = byGroup.get(group.id) ?? [];
      return { key: group.id, kind: 'army', group, units, all: units.length };
    });
  const rest = Map.groupBy(byGroup.get(null) ?? [], (unit) => kindOf(world, unit));
  const atSea = own.filter((unit) => isAtSea(world, unit));
  if (atSea.length > 0) rest.set('sea', atSea);
  return [...armies, ...others.flatMap((kind): Card[] => {
    const units = rest.get(kind) ?? [];
    return units.length > 0 ? [{ key: kind, kind, group: null, units, all: units.length }] : [];
  })];
}

/** The cards of what is picked: one for each army that has units among them, the most first. */
export function handOf(state: CampaignState, world: World, group: ArmyGroup | null, chosen: readonly CampaignUnit[]): Card[] {
  if (group) {
    const units = state.units.filter((unit) => unit.group === group.id);
    return [{ key: group.id, kind: 'army', group, units, all: units.length }];
  }
  const sizes = new Map<string | null, number>();
  for (const unit of chosen.length > 0 ? state.units : []) sizes.set(unit.group, (sizes.get(unit.group) ?? 0) + 1);
  return [...Map.groupBy(chosen, (unit) => unit.group ?? kindOf(world, unit))].map(([key, units]): Card => {
    const army = state.groups.find(({ id }) => id === key) ?? null;
    return { key, kind: army ? 'army' : (key as CardKind), group: army, units, all: army ? sizes.get(army.id)! : units.length };
  }).toSorted((a, b) => b.units.length - a.units.length);
}

/** What the units on a card are doing: how many battles they are in, or whether they are on the way. */
export function doingOf(state: CampaignState, units: readonly CampaignUnit[]): { readonly battles: number; readonly marching: number } {
  const battles = new Set<string>();
  let marching = 0;
  for (const { side, province, path: [next] } of units) {
    if (state.battles[province]) battles.add(province);
    if (next === undefined) continue;
    if (state.battles[next] && areEnemies(state, side, state.holders[next]!)) battles.add(next);
    else marching++;
  }
  return { battles: battles.size, marching };
}
