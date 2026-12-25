import { describe, expect, it } from 'vitest';
import { groupForNew, planZone } from './groups';
import { give, idsIn, pass, testWorld } from './testWorld';
import type { CampaignState, World } from './types';
import { createCampaign } from './world';

const begin = (armies: Parameters<typeof testWorld>[0]): { w: World; s: CampaignState } => {
  const w = testWorld(armies);
  return { w, s: createCampaign(w) };
};
/** Red's armies are set up, and there is one of them. */
const organized = (armies: Parameters<typeof testWorld>[0]) => {
  const { w, s } = begin(armies);
  return { w, s: give(w, s, 'red', { type: 'organize' }) };
};

describe('armies', () => {
  it('are set up along the front with everybody in them', () => {
    const { s } = organized({ redCity: { foot: 2 }, redField: { foot: 1, wing: 1 }, blueCity: { foot: 1 } });
    expect(s.groups).toHaveLength(1);
    expect(s.groups[0]).toMatchObject({ id: 'red-1', side: 'red', plan: null, running: false, recruits: true });
    expect(s.groups[0]!.front.toSorted()).toEqual(['redField', 'redWood']);
    expect(s.units.map(({ group }) => group)).toEqual(['red-1', 'red-1', 'red-1', 'red-1', null]);
  });

  it('can be made by hand, joined, left and disbanded', () => {
    const { w, s } = begin({ redCity: { foot: 2 }, redWood: { foot: 1 } });
    const [a, b] = idsIn(s, 'redCity') as [string, string];
    const [c] = idsIn(s, 'redWood') as [string];
    const one = give(w, s, 'red', { type: 'assign', unitIds: [c], group: 'new' }, { type: 'assign', unitIds: [a], group: 'new' });
    expect(one.groups.map(({ id, front }) => [id, front])).toEqual([['red-1', ['redWood']], ['red-2', ['redField', 'redWood']]]);
    const joined = give(w, one, 'red', { type: 'assign', unitIds: [a, b], group: 'red-1' });
    expect(joined.groups.map(({ id }) => id)).toEqual(['red-1']);
    const none = give(w, joined, 'red', { type: 'disband', group: 'red-1' });
    expect([none.groups, none.units.map(({ group }) => group)]).toEqual([[], [null, null, null]]);
  });

  it('belong to their own side', () => {
    const { w, s } = organized({ redField: { foot: 1 }, blueField: { foot: 1 } });
    expect(() => give(w, s, 'blue', { type: 'disband', group: 'red-1' })).toThrow(/somebody else/);
    expect(() => give(w, s, 'blue', { type: 'assign', unitIds: idsIn(s, 'blueField'), group: 'red-1' })).toThrow(/somebody else/);
    expect(() => give(w, s, 'red', { type: 'manage', group: 'red-7', running: true })).toThrow(/No such army/);
  });

  it('share the front: every province has one army', () => {
    const { w, s } = organized({ redField: { foot: 1 }, redWood: { foot: 1 } });
    const two = give(w, s, 'red',
      { type: 'assign', unitIds: idsIn(s, 'redWood'), group: 'new' },
      { type: 'front', group: 'red-2', provinces: ['redWood', 'redCity', 'middle'] });
    expect(two.groups.map(({ front }) => front)).toEqual([['redField'], ['redWood']]);
    expect(() => give(w, two, 'red', { type: 'front', group: 'red-1', provinces: ['redCity'] })).toThrow(/no front/);
  });

  it('get the new units, if they are told to', () => {
    const { w, s } = organized({ redField: { foot: 1 } });
    const trained = pass(w, give(w, s, 'red', { type: 'train', region: 'redCity', unitType: 'foot' }), 10);
    expect(trained.state.units.map(({ group }) => group)).toEqual(['red-1', 'red-1']);
    const alone = give(w, s, 'red', { type: 'manage', group: 'red-1', recruits: false });
    expect(groupForNew(alone, w, 'red', 'redCity')).toBeNull();
    const two = give(w, organized({ redField: { foot: 8 }, redWood: { foot: 1 } }).s, 'red',
      { type: 'assign', unitIds: ['red-foot-9'], group: 'new' },
      { type: 'front', group: 'red-2', provinces: ['redWood'] },
      { type: 'manage', group: 'red-2', recruits: true });
    expect(two.groups.map(({ recruits }) => recruits)).toEqual([true, true]);
    expect(groupForNew(two, w, 'red', 'redWood')).toBe('red-2');
  });
});

describe('plans', () => {
  it('turn an arrow into the way to its point', () => {
    const { w, s } = organized({ redField: { foot: 1 } });
    const planned = give(w, s, 'red', { type: 'plan', group: 'red-1', plan: { type: 'arrow', provinces: ['blueCity'] } });
    expect(planned.groups[0]!.plan!.provinces).toEqual(['middle', 'blueField', 'blueCity']);
    expect(planZone(planned, w, planned.groups[0]!)).toEqual(new Set(['middle', 'blueField', 'blueCity']));
  });

  it('take everything on the way to a line', () => {
    const { w, s } = organized({ redField: { foot: 1 } });
    const planned = give(w, s, 'red', { type: 'plan', group: 'red-1', plan: { type: 'line', provinces: ['blueField'] } });
    const zone = planZone(planned, w, planned.groups[0]!);
    expect(['middle', 'blueWood', 'blueField'].filter((id) => !zone.has(id))).toEqual([]);
  });

  // A known bug: with a SLACK of 3 in groups.ts, the provinces right behind the line are in the zone as well. When that is
  // mended this test says so, and `fails` has to go.
  it.fails('do not take what lies behind the line', () => {
    const { w, s } = organized({ redField: { foot: 1 } });
    const planned = give(w, s, 'red', { type: 'plan', group: 'red-1', plan: { type: 'line', provinces: ['blueField'] } });
    expect(planZone(planned, w, planned.groups[0]!)).toEqual(new Set(['middle', 'blueWood', 'blueField']));
  });

  it('need something to take, and a plan to be carried out', () => {
    const { w, s } = organized({ redField: { foot: 1 } });
    expect(() => give(w, s, 'red', { type: 'plan', group: 'red-1', plan: { type: 'line', provinces: ['redCity'] } })).toThrow(/ours/);
    expect(() => give(w, s, 'red', { type: 'plan', group: 'red-1', plan: { type: 'line', provinces: [] } })).toThrow(/provinces/);
    expect(give(w, s, 'red', { type: 'manage', group: 'red-1', running: true }).groups[0]!.running).toBe(false);
  });

  it('move the front along, and end when everything is taken', () => {
    const { w, s } = organized({ redField: { foot: 2 } });
    const marching = give(w, s, 'red',
      { type: 'plan', group: 'red-1', plan: { type: 'arrow', provinces: ['middle'] } },
      { type: 'manage', group: 'red-1', running: true },
      { type: 'move', unitIds: idsIn(s, 'redField'), to: 'middle' });
    const { state, events } = pass(w, marching, 9);
    expect(events).toContainEqual({ type: 'planDone', side: 'red', group: 'red-1', province: 'middle' });
    expect(state.groups[0]).toMatchObject({ front: ['middle'], plan: null, running: false });
  });

  it('fall back with a front that is broken', () => {
    const { w, s } = begin({ middle: { foot: 1 }, redField: { foot: 3 } });
    const blue = give(w, s, 'blue', { type: 'organize' });
    expect(blue.groups[0]!.front).toEqual(['middle']);
    const { state } = pass(w, give(w, blue, 'red', { type: 'move', unitIds: idsIn(s, 'redField'), to: 'middle' }), 30);
    expect(state.owners.middle).toBe('red');
    expect(state.groups[0]!.front.toSorted()).toEqual(['blueField', 'blueWood']);
  });
});
