import { describe, expect, it } from 'vitest';
import { barbarossa } from '../../data/campaigns/barbarossa';
import { campaignRules } from '../../data/campaigns/campaignRules';
import type { CampaignState, CampaignUnit, World } from '../core/campaign/types';
import { createCampaign, neighborsOf, provinceDef } from '../core/campaign/world';
import { firstClash, orderLines, waysTo } from './orderText';
import { placeName } from './placeNames';

const world: World = { scenario: barbarossa, rules: campaignRules };
const begin = createCampaign(world, 1);
const template = begin.units.find(({ side, type }) => side === 'germany' && type === 'infantry')!;

/** Nobody on the map but these: so many units of a side in a province. */
function withUnits(...armies: readonly (readonly [side: string, province: string, count: number, type?: string])[]): CampaignState {
  let number = 0;
  const units: CampaignUnit[] = armies.flatMap(([side, province, count, type = 'infantry']) =>
    Array.from({ length: count }, () => ({ ...template, id: `t${++number}`, number, side, nation: side, type, province, path: [], group: null })));
  return { ...begin, units, groups: [], battles: {} };
}

const of = (state: CampaignState, side = 'germany') => state.units.filter((unit) => unit.side === side);
const read = (state: CampaignState, to: string) => orderLines(state, world, of(state), waysTo(state, world, of(state), to), to).map(({ text }) => text);

/** A march into the enemy's land over at least two provinces: from the last one that is ours. */
const FROM = 'moldavia';
const GOAL = Object.keys(begin.holders).find((id) => placeName(id) === 'Tiraspol')!;
const alone = withUnits(['germany', FROM, 2]);
const between = waysTo(alone, world, of(alone), GOAL)![0]!.steps.find((id) => begin.holders[id] === 'ussr')!;

describe('what an order would do', () => {
  it('is only a march while nobody stands in the way', () => {
    const lines = read(withUnits(['germany', FROM, 2]), GOAL);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^March to Tiraspol and take it: 2 units, about \d+ days?$/);
  });

  it('names the first enemy army on the way, how that battle leans, and that the days leave it out', () => {
    expect(between).not.toBe(GOAL);
    const lines = read(withUnits(['germany', FROM, 2], ['ussr', between, 3]), GOAL);
    expect(lines[0]).toMatch(/without the fighting$/);
    expect(lines[1]).toContain(`First they meet the enemy in ${placeName(between)}: 3 units`);
    expect(lines.at(-1)).toMatch(/^Leans \d+% your way/);
  });

  it('is about the army on the way before the one in the goal', () => {
    const state = withUnits(['germany', FROM, 2], ['ussr', between, 3], ['ussr', GOAL, 5]);
    const lines = read(state, GOAL);
    expect(lines[0]).toContain('Attack Tiraspol: 5 units');
    expect(lines[1]).toContain('without the fighting');
    expect(lines[2]).toContain(placeName(between));
    expect(firstClash(state, world, of(state), waysTo(state, world, of(state), GOAL)!)).toMatchObject({ province: between });
  });

  it('counts a river only where the attack goes over it', () => {
    const [to, from] = Object.keys(begin.holders).flatMap((id) => (provinceDef(world, id).rivers ?? [])
      .filter((other) => begin.holders[id] === 'ussr' && begin.holders[other] === 'germany').map((other) => [id, other] as const))[0]!;
    const state = withUnits(['germany', from, 2], ['ussr', to, 2]);
    expect(read(state, to).join(' ')).toContain('goes over a river');
  });
});

describe('units from several provinces', () => {
  const near = neighborsOf(world, FROM).find((id) => begin.holders[id] === 'germany')!;
  const state = withUnits(['germany', FROM, 2], ['germany', near, 3]);

  it('each take their own way, and the longest one sets the days', () => {
    const ways = waysTo(state, world, of(state), GOAL)!;
    expect(ways.map(({ from }) => from)).toEqual([FROM, near]);
    const days = (text: string) => Number(/about (\d+)/.exec(text)![1]);
    const apart = [FROM, near].map((id) => days(read(withUnits(['germany', id, 2]), GOAL)[0]!));
    const [together] = read(state, GOAL);
    expect(together).toContain('5 units');
    expect(days(together!)).toBe(Math.max(...apart));
  });

  it('can gather where some of them already are', () => {
    expect(waysTo(state, world, of(state), FROM)!.map(({ from }) => from)).toEqual([near]);
    expect(read(state, FROM)[0]).toContain('3 units');
  });

  it('have no way over the enemy when they are all wings', () => {
    const wings = withUnits(['germany', FROM, 1, 'air'], ['germany', near, 1, 'air']);
    expect(waysTo(wings, world, of(wings), GOAL)).toBeNull();
    expect(read(wings, GOAL)).toEqual(['Tiraspol: air wings cannot go there without an army']);
  });
});
