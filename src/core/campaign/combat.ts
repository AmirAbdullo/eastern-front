import { boost } from './focus';
import type { CampaignState, CampaignUnit, World } from './types';
import { areEnemies, areFriends, dayOf, isWing, neighborsOf, onGround, regionDef, suppliedRegions } from './world';

/** Who takes part in a battle for a region at one moment. */
export interface Line {
  /** The units that shoot and can be hit, and the guns behind them that only shoot. */
  readonly front: readonly CampaignUnit[];
  readonly guns: readonly CampaignUnit[];
}

function isGun({ rules }: World, unit: CampaignUnit): boolean {
  return rules.battle.unitTypes[unit.type]!.range[0] > 1;
}

/** Picks the best rested units for as much room as there is. The others wait their turn. */
export function lineUp(world: World, units: readonly CampaignUnit[], directions: number): Line {
  const { width, flank, guns } = world.rules.combat;
  const room = width + flank * (Math.max(directions, 1) - 1);
  const rested = onGround(world, units).toSorted((a, b) => b.org - a.org);
  const infantry = rested.filter((unit) => !isGun(world, unit));
  const artillery = rested.filter((unit) => isGun(world, unit));
  if (infantry.length === 0) return { front: artillery.slice(0, room), guns: [] };
  return { front: infantry.slice(0, room), guns: artillery.slice(0, guns) };
}

const learned = new WeakMap<object, ReadonlyMap<string, readonly (readonly [tick: number, skill: number])[]>>();

/** How well a side's troops fight on a day, where 1 is normal. */
export function skillOf({ tick }: Pick<CampaignState, 'tick'>, world: World, side: string): number {
  const { skill, startDate } = world.scenario;
  if (!skill) return 1;
  let known = learned.get(skill);
  if (!known) {
    const ticks = (date: string) => ((Date.parse(date) - Date.parse(startDate)) / 3_600_000) / world.rules.hoursPerTick;
    known = new Map(Object.entries(skill).map(([id, steps]) => [id, steps.map(([from, value]) => [ticks(from), value] as const)]));
    learned.set(skill, known);
  }
  const steps = known.get(side);
  return steps?.findLast(([from]) => from <= tick)?.[1] ?? steps?.[0]?.[1] ?? 1;
}

/** What makes a battle easier or harder for one side of it. */
export interface Situation {
  readonly region: string;
  /** Whether the shooters are the ones attacking the region. */
  readonly attacking: boolean;
}

/** Organization that a shooter takes from a target in one tick, with average luck. */
export function hitOn(
  state: CampaignState,
  world: World,
  shooter: CampaignUnit,
  target: CampaignUnit,
  { region, attacking }: Situation,
): number {
  const { battle, combat } = world.rules;
  const def = battle.unitTypes[shooter.type]!;
  const aim = battle.unitTypes[target.type]!;
  const { terrain, sea, fort } = regionDef(world, region);
  const ground = battle.terrain[attacking ? terrain : combat.openGround]!;
  let attack = def.attack * (0.4 + (0.6 * shooter.hp) / def.hp) *
    boost(state, world, shooter.side, 'attack', shooter.type) * skillOf(state, world, shooter.side);
  let defense = Math.max(aim.defense, 1) * boost(state, world, target.side, 'defense', target.type) * (1 + (ground.cover[aim.moveClass] ?? 0));
  if (attacking) {
    attack *= 1 + (def.air ? 0 : (ground.assault[def.moveClass] ?? 0));
    if (!def.air && sea?.includes(shooter.region)) attack *= Math.min((world.scenario.landing ?? combat.landing) * boost(state, world, shooter.side, 'landing'), 1);
    defense *= 1 + (combat.digIn * target.dug) / combat.digDays;
    if (fort && areFriends(state, state.homes[region]!, target.side)) defense *= 1 + fort;
    if (isSurprised(state, world, target.side)) defense *= combat.surprised;
  }
  if (!suppliedRegions(state, world, shooter.side).has(shooter.region)) attack *= combat.hungry;
  return (combat.pace * attack) / defense;
}

/** Whether a side is still too stunned to attack. */
export function isSurprised({ caught, tick }: Pick<CampaignState, 'tick' | 'caught'>, world: World, side: string): boolean {
  const until = caught[side];
  return until !== undefined && dayOf(world, tick) < until;
}

export interface Forecast {
  /** Between 0 and 1: how the battle leans toward the attackers. 0.5 is even. */
  readonly balance: number;
  /** Days until one side has had enough, if nobody joins or leaves. */
  readonly days: number;
}

/**
 * How a battle will go with average luck: how long each side can take what the other deals out.
 * Exact enough for the player's display, and quick enough for the computer to ask all day.
 */
export function forecast(
  state: CampaignState,
  world: World,
  attackers: readonly CampaignUnit[],
  defenders: readonly CampaignUnit[],
  region: string,
): Forecast {
  const directions = new Set(attackers.map((unit) => unit.region)).size;
  const lines = [lineUp(world, attackers, directions), lineUp(world, defenders, directions)] as const;
  if (lines[0].front.length === 0) return { balance: 0, days: 0 };
  if (lines[1].front.length === 0) return { balance: 1, days: 0 };
  const ticks = [0, 1].map((side) => {
    const shooting = side === 0 ? 1 : 0;
    const targets = lines[side]!.front;
    const { front, guns } = lines[shooting];
    const wings = (shooting === 0 ? attackers : defenders).filter((unit) => isWing(world, unit));
    let taken = 0;
    for (const shooter of [...front, ...guns, ...wings]) {
      let sum = 0;
      for (const target of targets) {
        sum += hitOn(state, world, shooter, target, { region, attacking: shooting === 0 });
      }
      taken += sum / targets.length;
    }
    const units = onGround(world, side === 0 ? attackers : defenders);
    return units.reduce((sum, unit) => sum + unit.org, 0) / taken;
  });
  const [own, enemy] = ticks as [number, number];
  return {
    balance: own / (own + enemy),
    days: (Math.min(own, enemy) * world.rules.hoursPerTick) / 24,
  };
}

/** The units attacking a region right now, from next door. */
export function attackersOf(state: CampaignState, world: World, region: string): CampaignUnit[] {
  // Friends of whoever holds it are on their way to help.
  return state.units.filter((unit) => unit.path[0] === region && !isWing(world, unit) && state.battles[region] !== undefined &&
    areEnemies(state, unit.side, state.owners[region]!));
}

/** Air wings close enough to help in a battle for a region: based there or next door. */
export function wingsNear(
  world: World,
  units: readonly CampaignUnit[],
  region: string,
): CampaignUnit[] {
  const near = new Set([region, ...neighborsOf(world, region)]);
  return units.filter((unit) => isWing(world, unit) && near.has(unit.region));
}
