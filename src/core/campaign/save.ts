import { hexKey, inGrid, toOffset, type Hex } from '../hex';
import type { BattleState, Waiting, Wing } from '../types';
import { isDeal, offerId } from './deals';
import { consequenceOf, decisionsOf, LASTING, lastingEffect, pastStory } from './story';
import { treeOf } from './focus';
import { ideologies, pastPolitics } from './ideology';
import { factoriesOf, lineIds } from './industry';
import { enemiesOf } from './politics';
import { FULL_ORG, type ArmyGroup, type CampaignState, type HexBattle, type Ideology, type Politics, type PoliticsRules, type Support, type World } from './types';
import { armyIn, areEnemies, areFriends, dayOf, isWing, pairOf, ruleOf, ticksPerDay } from './world';

/** Everything needed to go on with a campaign. */
export interface SavedCampaign {
  /** The side the person plays. */
  readonly player: string;
  readonly campaign: CampaignState;
}

const GAME = 'eastern-front';
/** From 9 on, armies stand in provinces. A campaign from before does not say in which, so there is no way to bring one up to date. */
const SCHEMA = 9;

export class BadSaveError extends Error {
  override name = 'BadSaveError';
  /** Whether it was fine once, for an earlier version of the game. */
  constructor(message: string, readonly outdated = false) {
    super(message);
  }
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
    need(save.game === GAME, 'game');
    if (whole(save.schema, 1, SCHEMA - 1)) throw new BadSaveError('old map', true);
    need(save.schema === SCHEMA, 'version');
    const saved = save.campaign as CampaignState;
    const world = worlds.find(({ scenario }) => scenario.id === saved.scenarioId);
    need(world !== undefined, 'scenario');
    const campaign = upToDate(saved, world);
    checkCampaign(campaign, world);
    need(world.scenario.sides.includes(save.player as string), 'player');
    return { player: save.player as string, campaign };
  } catch (error) {
    // A field of something that is not there, or a day that no calendar has, is just another way of being broken.
    if (error instanceof TypeError || error instanceof RangeError) throw new BadSaveError(error.message);
    throw error;
  }
}

/** What came later than the first saves of this version. */
const EMPTY = { paths: {}, lasting: {}, trust: {}, aims: {}, pockets: [], prisoners: {}, offers: [], asked: {}, truces: {}, trades: [], pledges: [], scorched: {}, begun: {}, influence: [] };

/** Which kind of government is more likely to have begun a war, the most likely first. */
const WARLIKE: readonly Ideology[] = ['fascist', 'communist', 'neutral', 'democratic'];

/** Who began the wars of a save that does not say it. Those of the start are known. For the others it goes by who governs. */
function pastAttackers(state: Pick<CampaignState, 'wars' | 'begun' | 'factions' | 'politics'>, { scenario }: World): CampaignState['attackers'] {
  // A war with a date has broken out later, even between two who fought at the start.
  const known = new Map(scenario.wars.flatMap(([a, b]) => (state.begun[pairOf(a, b)] === undefined ? [[pairOf(a, b), a] as const] : [])));
  const rank = (side: string): number => WARLIKE.indexOf(ruleOf(state, side));
  const likely = new Map(state.wars.map((pair) => {
    const [a, b] = pair.split('|') as [string, string];
    return [pair, known.get(pair) ?? (rank(a) === rank(b) ? undefined : rank(a) < rank(b) ? a : b)];
  }));
  // Whoever fights beside an invader has come with it: the Soviet Union did not begin the war with Germany's small allies.
  const hasCome = (side: string, on: string): boolean =>
    enemiesOf(state, on).some((id) => likely.get(pairOf(on, id)) === id && areFriends(state, id, side));
  return Object.fromEntries(state.wars.flatMap((pair) => {
    const [a, b] = pair.split('|') as [string, string];
    const by = likely.get(pair);
    const came = known.has(pair) ? [] : [a, b].filter((side) => side !== by && hasCome(side, side === a ? b : a));
    const began = came.length === 1 ? came[0] : by;
    // Between two of a kind there may be nothing to go by, and then nobody is blamed.
    return began === undefined ? [] : [[pair, began]];
  }));
}

/** Fills in what a save from before a new rule does not have yet. Everything else is checked as it is. */
function upToDate(saved: CampaignState, world: World): CampaignState {
  // What had been decided by then went as in history.
  const today = dayOf(world, saved.tick);
  const story = () => pastStory({ ...world, scenario: { ...world.scenario, startDate: today } });
  const filled = { ...EMPTY, ...saved, story: saved.story ?? story(), politics: saved.politics ?? pastPolitics(world, saved.tick) };
  const state: CampaignState = { ...filled, attackers: saved.attackers ?? pastAttackers(filled, world) };
  const { hexBattle } = state;
  if (!hexBattle || (hexBattle.state.schema as number) !== 2) return state;
  const { state: old } = hexBattle;
  const middle = (side: string): number => {
    const columns = old.units.filter((unit) => unit.side === side).map(({ hex }) => toOffset(hex).col);
    return columns.reduce((sum, col) => sum + col, 0) / columns.length;
  };
  const [first, second] = old.sides as readonly [string, string];
  const left = !(middle(first) > middle(second));
  const battle: BattleState = {
    ...old,
    schema: 3,
    units: old.units.map((unit) => ({ ...unit, dug: 0, fresh: false })),
    wings: old.wings.map((wing) => ({ ...wing, calls: 1 })),
    reserve: [],
    committed: false,
    home: { [first]: left ? 'left' : 'right', [second]: left ? 'right' : 'left' },
    captured: {},
  };
  return { ...state, hexBattle: { ...hexBattle, state: battle } };
}

type Loose = Record<string, unknown>;

function need(ok: boolean, what: string): asserts ok {
  if (!ok) throw new BadSaveError(`bad ${what}`);
}

const whole = (value: unknown, min: number, max = 0xffffffff): boolean =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

const between = (value: unknown, min: number, max: number): boolean =>
  typeof value === 'number' && value >= min && value <= max;

const has = (table: object, key: unknown): boolean =>
  typeof key === 'string' && Object.hasOwn(table, key);

/** Whether it is an object with names and values, and not a list or something simpler that only looks empty. */
const isTable = (value: unknown): value is object =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isDay = (value: unknown): boolean => /^\d{4}-\d\d-\d\d$/.test(String(value));

const unique = (values: readonly unknown[]): boolean => new Set(values).size === values.length;

function checkCampaign(state: CampaignState, world: World): void {
  const { scenario, rules } = world;
  const { unitTypes } = rules.battle;
  const isSide = (side: unknown): boolean => scenario.sides.includes(side as string);
  const isRegion = (id: unknown): boolean => has(scenario.regions, id);
  const isProvince = (id: unknown): boolean => has(scenario.provinces, id);
  const list = (value: unknown): value is readonly unknown[] => Array.isArray(value);

  need(state.schema === SCHEMA, 'campaign version');
  need(whole(state.seed, 0) && whole(state.tick, 0, 100 * 366 * ticksPerDay(world)), 'time');
  need(state.winner === null || isSide(state.winner), 'winner');

  const regions = Object.keys(scenario.regions);
  need(Object.keys(state.owners).length === regions.length, 'regions');
  need(regions.every((id) => has(state.owners, id) && isSide(state.owners[id])), 'owners');
  const provinces = Object.keys(scenario.provinces);
  need(Object.keys(state.holders).length === provinces.length, 'provinces');
  need(provinces.every((id) => has(state.holders, id) && isSide(state.holders[id])), 'holders');
  need(isTable(state.factions) && Object.entries(state.factions).every(([side, name]) => isSide(side) && typeof name === 'string'), 'factions');
  need(regions.every((id) => isSide(state.homes[id])), 'homes');
  need(list(state.fallen) && state.fallen.every(isSide), 'fallen countries');
  need(isTable(state.caught) && Object.entries(state.caught).every(([side, day]) => isSide(side) && isDay(day)), 'surprised sides');
  need(list(state.guarantees) && state.guarantees.every((pair) => pair.split('|').length === 2 && pair.split('|').every(isSide)), 'guarantees');
  need(scenario.sides.every((side) => {
    const { done, current, days } = state.focus[side]!;
    const tree = treeOf(world, side);
    return list(done) && done.every((id) => has(tree, id)) && (current === null || has(tree, current)) && whole(days, 0, 9999);
  }), 'focuses');
  need(isTable(state.story) && Object.entries(state.story).every(([side, { taken, open, pending, came }]) => {
    const defs = decisionsOf(world, side);
    const isOption = (id: string, option: unknown) => has(defs, id) && has(defs[id]!.options, option);
    return isSide(side) && Object.entries(taken).every(([id, option]) => isOption(id, option)) &&
      open.every(({ id, until }) => has(defs, id) && !has(taken, id) && whole(until, 0)) &&
      [...pending, ...came].every(({ decision, option, index, on }) => isOption(decision, option) && consequenceOf(world, side, { decision, option, index }) !== null && isDay(on));
  }), 'decisions');
  need(isTable(state.paths) && Object.entries(state.paths).every(([side, path]) =>
    isSide(side) && has(rules.paths[scenario.focuses?.[side]?.tree ?? ''] ?? {}, path)), 'paths');
  need(isTable(state.lasting) && Object.entries(state.lasting).every(([side, keys]) =>
    isSide(side) && list(keys) && keys.every((key) => typeof key === 'string' && LASTING.has(lastingEffect(world, key)?.type ?? 'war'))), 'effects');
  need(isTable(state.aims) && Object.values(state.aims).every((cities) => list(cities) && cities.length > 0 && cities.every(isRegion)), 'aims');
  need(list(state.wars) && state.wars.every((pair) => {
    const [a, b, ...rest] = pair.split('|');
    return isSide(a) && isSide(b) && a! < b! && rest.length === 0;
  }), 'wars');
  // Focuses also build in regions that had none at the start.
  need(isTable(state.factories) && Object.entries(state.factories).every(([id, count]) => isRegion(id) && whole(count, 0, 999)), 'factories');
  need(regions.every((id) => !scenario.regions[id]!.factories || has(state.factories, id)), 'factories');
  need(scenario.sides.every((side) => {
    const { pool, lines, built, staff } = state.industry[side]!;
    const ids = lineIds(world);
    return Object.keys(rules.industry.equipment).every((kind) => between(pool[kind], 0, 1e9)) &&
      Object.keys(lines).length === ids.length && ids.every((id) => whole(lines[id]!.factories, 0) && between(lines[id]!.efficiency, 0, 1)) &&
      ids.reduce((sum, id) => sum + lines[id]!.factories, 0) <= factoriesOf(state, world, side) &&
      between(built, 0, 1e6) && typeof staff.lines === 'boolean' && typeof staff.training === 'boolean' &&
      typeof staff.focuses === 'boolean';
  }), 'industry');
  need(Object.values(state.raised).every((count) => whole(count, 0)), 'numbers');

  need(list(state.units) && list(state.training), 'units');
  const nations = new Set([
    ...scenario.sides, ...Object.values(scenario.regions).map((region) => region.nation),
    ...Object.values(scenario.troops ?? {}),
  ]);
  for (const unit of state.units) {
    const { id, side, nation, type, number, province, hp, org, path, covered, dug } = unit;
    need(typeof id === 'string' && isSide(side) && nations.has(nation) && has(unitTypes, type) && whole(number, 1), 'unit');
    need(isProvince(province) && !areEnemies(state, state.holders[province]!, side), 'unit province');
    need(hp > 0 && between(hp, 0, unitTypes[type]!.hp) && between(org, 0, FULL_ORG), 'unit strength');
    need(between(dug, 0, rules.combat.digDays) && between(covered, 0, 1e5), 'unit march');
    need(list(path) && path.every((step, i) => scenario.provinces[path[i - 1] ?? province]!.neighbors[step] !== undefined), 'unit path');
  }
  need(unique(state.units.map(({ id }) => id)), 'unit ids');
  // The next unit gets the number after this one, so a low count would make a second unit of the same name.
  need(
    state.units.every(({ nation, type, number }) => (state.raised[`${nation} ${type}`] ?? 0) >= number),
    'numbers',
  );
  need(list(state.groups) && unique(state.groups.map(({ id }) => id)), 'armies');
  const groups = new Map(state.groups.map((group) => [group.id, group]));
  for (const group of groups.values()) checkGroup(group, isSide, isProvince);
  need(state.units.every(({ side, group, byHand }) =>
    typeof byHand === 'boolean' && (group === null || groups.get(group)?.side === side)), 'unit army');
  for (const { side, region, unitType, ready } of state.training) {
    need(isSide(side) && isRegion(region) && has(unitTypes, unitType) && whole(ready, 0), 'training');
  }
  need(isTable(state.battles), 'battles');
  for (const [province, battle] of Object.entries(state.battles)) {
    need(isProvince(province) && isSide(battle.attacker) && isSide(battle.defender) && whole(battle.since, 0), 'battles');
    need(between(battle.attackerLoss, 0, 1e6) && between(battle.defenderLoss, 0, 1e6), 'battles');
  }
  const isPair = (key: string): boolean => {
    const [a, b, ...rest] = key.split('|');
    return isSide(a) && isSide(b) && a !== b && rest.length === 0;
  };
  need(isTable(state.trust) && Object.entries(state.trust).every(([key, value]) => isPair(key) && between(value, -100, 100)), 'trust');
  need(isTable(state.prisoners) && Object.entries(state.prisoners).every(([key, men]) => isPair(key) && between(men, 0, 1e6)), 'prisoners');
  need(list(state.pockets) && state.pockets.every(({ side, provinces: cut, unitIds, since }) =>
    isSide(side) && cut.length > 0 && cut.every(isProvince) && unitIds.length > 0 && unitIds.every((id) => typeof id === 'string') && whole(since, 0)), 'pockets');
  need(isTable(state.truces) && Object.entries(state.truces).every(([key, until]) => isPair(key) && whole(until, 0)), 'truces');
  need(isTable(state.begun) && Object.entries(state.begun).every(([key, tick]) => isPair(key) && whole(tick, 0)) &&
    isTable(state.attackers) && Object.entries(state.attackers).every(([key, side]) => isPair(key) && key.split('|').includes(side)), 'wars');
  need(list(state.trades) && state.trades.every(({ a, b, give, get, until }) => {
    const known = [give, get].every((goods) => isTable(goods) && Object.keys(goods).every((kind) => rules.industry.resources.includes(kind)));
    return isSide(a) && isSide(b) && a !== b && known && isDeal({ type: 'trade', give, get }) && whole(until, 0);
  }), 'trades');
  need(list(state.pledges) && state.pledges.every(({ by, to, what, until }) => isSide(by) && isSide(to) && by !== to && has(rules.requests.days, what) && whole(until, 0)), 'promises');
  need(isTable(state.scorched) && Object.entries(state.scorched).every(([id, until]) => isProvince(id) && whole(until, 0)), 'burned land');
  need(isTable(state.asked) && Object.values(state.asked).every((tick) => whole(tick, 0)), 'offers');
  need(isTable(state.politics) && Object.keys(state.politics).length === (scenario.ideologies ? scenario.sides.length : 0) &&
    Object.entries(state.politics).every(([side, own]) => isSide(side) && isPolitics(own, rules.politics)), 'politics');
  need(list(state.influence) && state.influence.every(({ by, on, since }) => isSide(by) && isSide(on) && by !== on && whole(since, 0)) &&
    unique(state.influence.map(({ by, on }) => `${by}|${on}`)), 'campaigns abroad');
  need(list(state.offers) && state.offers.every(({ id, from, to, deal, until }) =>
    isSide(from) && isSide(to) && from !== to && id === offerId(from, to, deal) && whole(until, 0) && isDeal(deal)), 'offers');
  if (state.hexBattle !== null) checkBattle(state.hexBattle, state, world);
}

const isIdeology = (value: unknown): boolean => ideologies.includes(value as Ideology);

const isSupport = (support: Support): boolean =>
  ideologies.every((id) => between(support[id], 0, 100)) && Math.abs(ideologies.reduce((sum, id) => sum + support[id], 0) - 100) < 0.01;

function isPolitics({ rule, support, roots, advisers, crisis, war, unrest, since, lostThen }: Politics, rules: PoliticsRules): boolean {
  return isIdeology(rule) && isSupport(support) && isSupport(roots) && whole(unrest, 0) && (since === null || whole(since, 0)) && between(lostThen, 0, 1) &&
    Array.isArray(advisers) && advisers.length <= rules.seats[0] && unique(advisers.map(({ id }) => id)) &&
    advisers.every(({ id, since }) => has(rules.advisers, id) && whole(since, 0)) &&
    (crisis === null || (isIdeology(crisis.to) && ['referendum', 'coup', 'civilWar'].includes(crisis.way) && whole(crisis.until, 0))) &&
    (war === null || (isIdeology(war.to) && whole(war.since, 0) && whole(war.until, 0) && isTable(war.help) &&
      Object.values(war.help).every((count) => whole(Math.abs(count), 0) && Math.abs(count) <= rules.civilWar.help.length)));
}

function checkGroup(
  { id, side, number, front, loan, loanSince, plan, running, stance, recruits }: ArmyGroup,
  isSide: (side: unknown) => boolean,
  isProvince: (id: unknown) => boolean,
): void {
  need(typeof id === 'string' && isSide(side) && whole(number, 1), 'army');
  need(front.every(isProvince) && unique(front), 'army front');
  need(loan === undefined ? loanSince === undefined : front.includes(loan) && (loanSince === undefined || whole(loanSince, 0)), 'army loan');
  need(typeof running === 'boolean' && typeof recruits === 'boolean', 'army');
  need(['careful', 'balanced', 'bold'].includes(stance), 'army stance');
  need(plan === null || (['line', 'arrow'].includes(plan.type) && plan.provinces.length > 0 && plan.provinces.every(isProvince)), 'army plan');
}

function checkBattle(battle: HexBattle, campaign: CampaignState, world: World): void {
  const { province, attacker, defender, attackerIds, defenderIds, state } = battle;
  const { battle: rules } = world.rules;
  need(has(campaign.battles, province), 'battle province');
  const known = new Map(campaign.units.map((unit) => [unit.id, unit]));
  const sides = [attacker, defender];
  need(sides.every((side) => world.scenario.sides.includes(side)) && attacker !== defender, 'battle sides');
  need(attackerIds.length > 0 && defenderIds.length > 0 && unique([...attackerIds, ...defenderIds]), 'battle armies');
  need([...attackerIds, ...defenderIds].every((id) => known.has(id)), 'battle armies');
  need(defenderIds.some((id) => armyIn(campaign, province).some((unit) => unit.id === id)), 'defenders');

  const { map, limits, victory } = state;
  need(state.schema === 3 && whole(state.seed, 0) && whole(state.turn, 1), 'battle turn');
  need(state.sides.join() === sides.join() && sides.includes(state.activeSide), 'battle sides');
  need(whole(map.cols, 1, 99) && whole(map.rows, 1, 99), 'map size');
  need(map.terrain.length === map.cols * map.rows, 'map size');
  need(map.terrain.every((id) => has(rules.terrain, id)), 'terrain');
  const onMap = ({ q, r }: Hex): boolean =>
    Number.isInteger(q) && Number.isInteger(r) && inGrid(map, { q, r });

  for (const { hex, owner } of state.objectives) {
    need(onMap(hex) && (owner === null || sides.includes(owner)), 'objective');
  }
  /** Whether it is one of the units that came to fight. */
  const isReal = (unit: Waiting | Wing, wing: boolean): boolean => {
    const real = known.get(unit.id);
    const side = attackerIds.includes(unit.id) ? attacker : defenderIds.includes(unit.id) ? defender : null;
    return real !== undefined && side === unit.side && real.type === unit.type && real.nation === unit.nation &&
      real.number === unit.number && whole(unit.hp, 1, rules.unitTypes[unit.type]!.hp) && isWing(world, real) === wing;
  };
  for (const wing of state.wings) need(isReal(wing, true) && typeof wing.struck === 'boolean' && whole(wing.calls, 0, 99), 'wing');
  need(unique(state.wings.map(({ id }) => id)), 'wing ids');
  for (const unit of state.units) {
    need(isReal(unit, false), 'battle unit');
    need(whole(unit.movesLeft, 0, rules.unitTypes[unit.type]!.movement), 'battle unit');
    need(typeof unit.attacked === 'boolean' && onMap(unit.hex), 'battle unit');
    need(whole(unit.dug, 0, rules.combat.control.dugMost) && typeof unit.fresh === 'boolean', 'battle unit');
  }
  for (const unit of state.reserve) need(isReal(unit, false), 'reserve');
  need(typeof state.committed === 'boolean' && isTable(state.home) && sides.every((side) => ['left', 'right'].includes(state.home![side]!)), 'reserve');
  need(isTable(state.captured) && Object.entries(state.captured).every(([id, hp]) => known.has(id) && whole(hp, 1, 999)), 'prisoners');
  need(unique([...state.units, ...state.reserve].map(({ id }) => id)), 'battle unit ids');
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
