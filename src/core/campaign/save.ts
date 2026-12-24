import { hexKey, inGrid, type Hex } from '../hex';
import type { Unit, Wing } from '../types';
import type { CampaignBattle, CampaignState, CampaignUnit, World } from './types';
import { fitsIn, isWing } from './world';

/** Everything needed to go on with a campaign. */
export interface SavedCampaign {
  /** The side the person plays. */
  readonly player: string;
  readonly campaign: CampaignState;
}

const GAME = 'eastern-front';
const SCHEMA = 2;

export class BadSaveError extends Error {
  override name = 'BadSaveError';
}

export function writeSave({ player, campaign }: SavedCampaign): string {
  return JSON.stringify({ game: GAME, schema: SCHEMA, player, campaign });
}

/**
 * Reads a save and checks all of it, because a file can come from anywhere and an old one may not
 * fit the map any more. Throws a BadSaveError instead of letting a broken state into the game.
 * `worlds` are the campaigns there are; the save says which one it belongs to.
 */
export function readSave(text: string, worlds: readonly World[]): SavedCampaign {
  let save: Loose;
  try {
    save = JSON.parse(text) as Loose;
  } catch {
    throw new BadSaveError('not JSON');
  }
  try {
    need(save.game === GAME && save.schema === SCHEMA, 'game or version');
    const campaign = save.campaign as CampaignState;
    const world = worlds.find(({ scenario }) => scenario.id === campaign.scenarioId);
    need(world !== undefined, 'scenario');
    checkCampaign(campaign, world);
    need(campaign.sides.includes(save.player as string), 'player');
    return { player: save.player as string, campaign };
  } catch (error) {
    // Reading a field of something that is not there is just another way of being broken.
    if (error instanceof BadSaveError || error instanceof TypeError) throw new BadSaveError(error.message);
    throw error;
  }
}

type Loose = Record<string, unknown>;

function need(ok: boolean, what: string): asserts ok {
  if (!ok) throw new BadSaveError(`bad ${what}`);
}

const whole = (value: unknown, min: number, max = 0xffffffff): boolean =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

const has = (table: object, key: unknown): boolean =>
  typeof key === 'string' && Object.hasOwn(table, key);

const unique = (values: readonly unknown[]): boolean => new Set(values).size === values.length;

function checkCampaign(state: CampaignState, world: World): void {
  const { scenario, rules } = world;
  const { unitTypes } = rules.battle;
  const isSide = (side: unknown): boolean => scenario.sides.includes(side as string);
  const list = (value: unknown): value is readonly unknown[] => Array.isArray(value);

  need(state.schema === 2, 'campaign version');
  need(whole(state.seed, 0) && whole(state.turn, 1), 'turn');
  need(list(state.sides) && state.sides.join() === scenario.sides.join(), 'sides');
  need(isSide(state.activeSide), 'active side');
  need(state.winner === null || isSide(state.winner), 'winner');

  const regions = Object.keys(scenario.regions);
  need(Object.keys(state.owners).length === regions.length, 'regions');
  need(regions.every((id) => has(state.owners, id) && isSide(state.owners[id])), 'owners');
  need(scenario.sides.every((side) => whole(state.points[side], 0)), 'points');
  need(Object.values(state.raised).every((count) => whole(count, 0)), 'numbers');

  need(list(state.units) && list(state.training), 'units');
  const nations = new Set([
    ...scenario.sides, ...Object.values(scenario.regions).map((region) => region.nation),
    ...Object.values(scenario.troops ?? {}),
  ]);
  const armies = new Map<string, CampaignUnit[]>();
  for (const unit of state.units) {
    const { id, side, nation, type, number, region, hp, movesLeft } = unit;
    need(typeof id === 'string' && isSide(side) && nations.has(nation) && has(unitTypes, type) && whole(number, 1), 'unit');
    need(has(scenario.regions, region) && state.owners[region] === side, 'unit region');
    need(whole(hp, 1, unitTypes[type]!.hp) && whole(movesLeft, 0, rules.movement[type]), 'unit strength');
    armies.set(region, [...(armies.get(region) ?? []), unit]);
  }
  need(unique(state.units.map(({ id }) => id)), 'unit ids');
  need([...armies.values()].every((army) => fitsIn(world, army)), 'army size');
  // The next unit gets the number after this one, so a low count would make a second unit of the same name.
  need(
    state.units.every(({ nation, type, number }) => (state.raised[`${nation} ${type}`] ?? 0) >= number),
    'numbers',
  );
  for (const { side, region, unitType } of state.training) {
    need(isSide(side) && has(scenario.regions, region) && has(unitTypes, unitType), 'training');
  }
  if (state.battle !== null) checkBattle(state.battle, state, world);
}

function checkBattle({ region, attackerIds, state }: CampaignBattle, campaign: CampaignState, world: World): void {
  const { battle: rules } = world.rules;
  need(has(world.scenario.regions, region), 'battle region');
  const attackers = campaign.units.filter(({ id }) => attackerIds.includes(id));
  const defenders = campaign.units.filter((unit) => unit.region === region);
  need(attackers.length > 0 && attackers.length === attackerIds.length, 'attackers');
  need(attackers.every(({ side }) => side === campaign.activeSide), 'attackers');
  need(attackers.every((unit) => unit.region === attackers[0]!.region), 'attackers');
  need(defenders.length > 0 && defenders[0]!.side !== campaign.activeSide, 'defenders');
  const sides = [campaign.activeSide, defenders[0]!.side];

  const { map, limits, victory } = state;
  need(state.schema === 2 && whole(state.seed, 0) && whole(state.turn, 1), 'battle turn');
  need(state.sides.join() === sides.join() && sides.includes(state.activeSide), 'battle sides');
  need(whole(map.cols, 1, 99) && whole(map.rows, 1, 99), 'map size');
  need(map.terrain.length === map.cols * map.rows, 'map size');
  need(map.terrain.every((id) => has(rules.terrain, id)), 'terrain');
  const onMap = ({ q, r }: Hex): boolean =>
    Number.isInteger(q) && Number.isInteger(r) && inGrid(map, { q, r });

  for (const { hex, owner } of state.objectives) {
    need(onMap(hex) && (owner === null || sides.includes(owner)), 'objective');
  }
  const known = new Map([...attackers, ...defenders].map((unit) => [unit.id, unit]));
  /** Whether it is one of the units that came to fight. */
  const isReal = (unit: Unit | Wing, wing: boolean): boolean => {
    const real = known.get(unit.id);
    return real !== undefined && real.side === unit.side && real.type === unit.type &&
      real.nation === unit.nation && real.number === unit.number && whole(unit.hp, 1, real.hp) &&
      isWing(world, real) === wing;
  };
  for (const wing of state.wings) need(isReal(wing, true) && typeof wing.struck === 'boolean', 'wing');
  need(unique(state.wings.map(({ id }) => id)), 'wing ids');
  for (const unit of state.units) {
    need(isReal(unit, false), 'battle unit');
    need(whole(unit.movesLeft, 0, rules.unitTypes[unit.type]!.movement), 'battle unit');
    need(typeof unit.attacked === 'boolean' && onMap(unit.hex), 'battle unit');
  }
  need(unique(state.units.map(({ id }) => id)), 'battle unit ids');
  need(unique(state.units.map(({ hex }) => hexKey(hex))), 'battle unit places');
  need(limits !== null && sides.includes(limits.holder) && whole(limits.lastTurn, 1), 'limits');
  need(limits.giveWay > 0 && limits.giveWay <= 1, 'limits');
  need(sides.every((side) => whole(limits.startHp[side], 1)), 'limits');
  if (victory === null) {
    need(sides.every((side) => state.units.some((unit) => unit.side === side)), 'battle armies');
  } else {
    need(sides.includes(victory.side), 'victory');
    need(['objectives', 'destruction', 'rout', 'time'].includes(victory.by), 'victory');
  }
}
