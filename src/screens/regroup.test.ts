import { describe, expect, it } from 'vitest';
import { loadMap } from '../../data/map';
import { applyOrder } from '../core/campaign/orders';
import type { CampaignState } from '../core/campaign/types';
import { createCampaign } from '../core/campaign/world';
import { mergeArmies, reorganizeArmy, splitArmy } from './regroup';
import { worldOf } from './worlds';

await loadMap();
const world = worldOf('world1941');
const state = applyOrder(createCampaign(world, 1), world, 'ussr', { type: 'organize' }).state;
const own = (from: CampaignState) => from.groups.filter(({ side }) => side === 'ussr');
const members = (from: CampaignState, id: string) => from.units.filter(({ group }) => group === id);
/** The army with the longest front. */
const army = own(state).toSorted((a, b) => b.front.length - a.front.length)[0]!;

describe('an army that is split', () => {
  const next = splitArmy(state, world, army)!;
  const added = own(next).find(({ id }) => !own(state).some((one) => one.id === id))!;
  const old = own(next).find(({ id }) => id === army.id)!;

  it('becomes two of about the same size, and nobody is lost', () => {
    expect(own(next)).toHaveLength(own(state).length + 1);
    const [a, b] = [members(next, old.id).length, members(next, added.id).length];
    expect(a + b).toBe(members(state, army.id).length);
    expect(Math.abs(a - b)).toBeLessThanOrEqual(2);
  });

  it('cuts its front in two, so that every province still has one of them', () => {
    expect([...old.front, ...added.front].toSorted()).toEqual(army.front.toSorted());
    expect(Math.abs(old.front.length - added.front.length)).toBeLessThanOrEqual(1);
  });

  it('keeps its stance', () => {
    const bold = applyOrder(state, world, 'ussr', { type: 'manage', group: army.id, stance: 'bold' }).state;
    const after = splitArmy(bold, world, own(bold).find(({ id }) => id === army.id)!)!;
    expect(own(after).filter(({ stance }) => stance === 'bold')).toHaveLength(2);
  });

  it('needs at least two units', () => {
    const [first] = members(state, army.id);
    const units = state.units.filter((unit) => unit.group !== army.id || unit === first);
    expect(splitArmy({ ...state, units }, world, army)).toBeNull();
  });

  it('takes over the plan of the other one when the biggest has none', () => {
    const [big, small] = [old, added].toSorted((x, y) => members(next, y.id).length - members(next, x.id).length) as [typeof old, typeof old];
    const target = Object.keys(next.holders).find((id) => next.holders[id] === 'germany')!;
    const planned = applyOrder(next, world, 'ussr', { type: 'plan', group: small.id, plan: { type: 'line', provinces: [target] } }).state;
    const { state: whole, into } = mergeArmies(planned, world, 'ussr', [big.id, small.id])!;
    expect(into).toBe(big.id);
    expect(own(whole).find(({ id }) => id === into)!.plan).toEqual({ type: 'line', provinces: [target] });
  });

  it('can be put together again', () => {
    const { state: whole, into } = mergeArmies(next, world, 'ussr', [old.id, added.id])!;
    expect(own(whole)).toHaveLength(own(state).length);
    expect(members(whole, into)).toHaveLength(members(state, army.id).length);
    expect(own(whole).find(({ id }) => id === into)!.front.toSorted()).toEqual(army.front.toSorted());
  });
});

describe('an army that is put in order', () => {
  it('has nothing to do when everybody is in place', () => {
    const units = state.units.map((unit) => (unit.group === army.id ? { ...unit, province: army.front[0]! } : unit));
    const settled = { ...state, units: units.filter((unit) => unit.side !== 'ussr' || unit.group !== null) };
    expect(reorganizeArmy(settled, world, army)).toBeNull();
  });

  it('takes in units nearby that nobody leads', () => {
    const lost = members(state, army.id).filter(({ province }) => army.front.includes(province)).slice(0, 2).map(({ id }) => id);
    const loose = applyOrder(state, world, 'ussr', { type: 'assign', unitIds: lost, group: null }).state;
    const after = reorganizeArmy(loose, world, own(loose).find(({ id }) => id === army.id)!)!;
    expect(after.joined).toBeGreaterThanOrEqual(lost.length);
    expect(after.state.units.filter(({ id }) => lost.includes(id)).every(({ group }) => group === army.id)).toBe(true);
  });

  it('hands over units that stand at the front of another army', () => {
    const other = own(state).find(({ id, front }) => id !== army.id && front.length > 0)!;
    const place = other.front.find((id) => !army.front.includes(id))!;
    const [strayed] = members(state, army.id);
    const units = state.units.map((unit) => (unit === strayed ? { ...unit, province: place } : unit));
    const after = reorganizeArmy({ ...state, units }, world, army)!;
    expect(after.left).toBeGreaterThanOrEqual(1);
    expect(after.state.units.find(({ id }) => id === strayed!.id)!.group).toBe(other.id);
  });
});
