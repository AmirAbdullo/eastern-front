import { describe, expect, it } from 'vitest';
import type { ArmyGroup } from '../core/campaign/types';
import { areEnemies, createCampaign, neighborsOf } from '../core/campaign/world';
import { worldOf } from '../screens/worlds';
import { battleToFight, describedProvince, talksOf, type Look } from './subject';

const world = worldOf('world1941');
const state = createCampaign(world, 1);
const look = (more: Partial<Look>): Look => ({ world, state, player: 'usa', selected: null, focus: null, chosen: [], group: null, far: true, ...more });
const group = {} as ArmyGroup;

describe('the buttons for another country', () => {
  it('are about the picked province, and about the one under the cursor while it is elsewhere', () => {
    expect(state.owners.athens).toBe('italy');
    expect(talksOf(look({ selected: 'athens', focus: 'athens' })).declare).toBe('italy');
    expect(talksOf(look({ selected: 'athens' })).declare).toBe('italy');
    expect(talksOf(look({ selected: 'athens', focus: 'berlin' })).declare).toBe('germany');
    // A democracy does not attack another one.
    expect(state.owners.tunis).toBe('france');
    expect(talksOf(look({ selected: 'athens', focus: 'tunis' })).declare).toBeNull();
  });

  it('stay away while the mouse only passes by, and while an army or units are picked', () => {
    const none = { declare: null, join: null, talk: null, politics: null };
    expect(talksOf(look({ focus: 'berlin' }))).toEqual(none);
    expect(talksOf(look({ selected: 'berlin', group }))).toEqual(none);
    expect(talksOf(look({ selected: 'berlin', chosen: [state.units[0]!] }))).toEqual(none);
  });
});

it('the government of a country can be looked at, whether it is a friend or an enemy, but not in a campaign without governments', () => {
  expect(talksOf(look({ selected: 'berlin' })).politics).toBe('germany');
  expect(talksOf(look({ selected: 'london' })).politics).toBe('uk');
  expect(talksOf(look({ selected: 'washington' })).politics).toBeNull();
  const east = worldOf('grandCampaign');
  expect(talksOf({ ...look({ selected: 'berlin' }), world: east, state: createCampaign(east, 1), player: 'ussr' }).politics).toBeNull();
});

describe('the battle to fight by hand', () => {
  /** Two battles of Germany against the Soviet Union, each with one unit that attacks. */
  const attacks = state.units.filter(({ side }) => side === 'ussr').flatMap(({ province }) => {
    const from = neighborsOf(world, province).find((id) => areEnemies(state, 'ussr', state.holders[id]!));
    return from === undefined ? [] : [{ province, from }];
  }).filter(({ province }, i, all) => all.findIndex((other) => other.province === province) === i).slice(0, 2);
  const [first, second] = attacks.map(({ province }) => province) as [string, string];
  const [infantry] = state.units.filter(({ side, type }) => side === 'germany' && type === 'infantry');
  const units = attacks.map(({ province, from }, i) => ({ ...infantry!, id: `attacker-${i}`, province: from, path: [province] }));
  const battles = Object.fromEntries(attacks.map(({ province }) => [province, { since: 0, attacker: 'germany', defender: 'ussr', attackerLoss: 0, defenderLoss: 0 }]));
  const war = { ...state, units: [...state.units.filter(({ side }) => side === 'ussr'), ...units], battles };
  const watch = (more: Partial<Look>) => look({ state: war, player: 'germany', ...more });

  it('is the one that the panel describes', () => {
    expect(battleToFight(watch({ selected: first, focus: first }))).toBe(first);
    expect(battleToFight(watch({ selected: first }))).toBe(first);
    expect(battleToFight(watch({ selected: first, focus: second }))).toBe(second);
    expect(battleToFight(watch({ focus: second, group }))).toBeNull();
  });

  it('is the one that picked units attack in, wherever the cursor is', () => {
    expect(battleToFight(watch({ selected: units[1]!.province, chosen: [units[1]!], focus: first }))).toBe(second);
  });
});

it('describes the province under the cursor before the picked one, and none beside an army', () => {
  expect(describedProvince(look({ selected: 'athens', focus: 'tunis' }))).toBe('tunis');
  expect(describedProvince(look({ selected: 'athens' }))).toBe('athens');
  expect(describedProvince(look({ focus: 'tunis', group }))).toBeNull();
});
