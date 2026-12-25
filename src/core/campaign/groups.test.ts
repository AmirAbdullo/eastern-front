import { describe, expect, it } from 'vitest';
import { barbarossa } from '../../../data/campaigns/barbarossa';
import { campaignRules } from '../../../data/campaigns/campaignRules';
import { frontProvinces, groupForNew, lookAfterFronts, planZone } from './groups';
import { takeRegions } from './politics';
import { give, holding, idsIn, pass, stateWorld, testWorld } from './testWorld';
import type { ArmyGroup, CampaignEvent, CampaignScenario, CampaignState, World } from './types';
import { areEnemies, createCampaign, neighborsOf } from './world';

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

/**
 * Red's provinces r0, r1 and so on stand in a row, with an enemy in front of each: b0, b1 and so on. Every army of red has one
 * unit and the stretch from one number up to another.
 */
function row(length: number, armies: readonly (readonly [from: number, to: number])[], scenario: Partial<CampaignScenario> = {}) {
  const ids = Array.from({ length }, (_, i) => i);
  const next = (side: string, i: number) => [i - 1, i + 1].filter((j) => j >= 0 && j < length).map((j) => [`${side}${j}`, 100]);
  const place = (side: string, i: number, other: string) =>
    [`${side}${i}`, { region: `${side}${i}`, terrain: 'open', neighbors: Object.fromEntries([...next(side, i), [`${other}${i}`, 100]]) }];
  const w = testWorld({}, {}, {
    goals: {},
    regions: Object.fromEntries(ids.flatMap((i) => [[`r${i}`, { home: 'red', factories: 1 }], [`b${i}`, { home: 'blue', factories: 1 }]])),
    provinces: Object.fromEntries(ids.flatMap((i) => [place('r', i, 'b'), place('b', i, 'r')])),
    armies: Object.fromEntries(armies.map(([from]) => [`r${from}`, { foot: 1 }])),
    ...scenario,
  });
  const s = armies.reduce((now, [from, to], i) => give(w, now, 'red',
    { type: 'assign', unitIds: idsIn(now, `r${from}`), group: 'new' },
    { type: 'front', group: `red-${i + 1}`, provinces: ids.slice(from, to + 1).map((j) => `r${j}`) },
    { type: 'manage', group: `red-${i + 1}`, recruits: true }), createCampaign(w));
  return { w, s };
}
const frontOf = (s: CampaignState, id: string) => s.groups.find((group) => group.id === id)!.front.toSorted();
/** Whether an army stands next to something that its plan is after. */
const canStart = (s: CampaignState, w: World, group: ArmyGroup) => {
  const zone = planZone(s, w, group);
  return group.front.some((id) => neighborsOf(w, id).some((near) => zone.has(near)));
};

describe('an arrow that first goes along our own side of the border', () => {
  const arrow = (...provinces: string[]) => ({ type: 'plan', group: 'red-1', plan: { type: 'arrow', provinces } }) as const;

  it('takes the army over to where it crosses it, in place of the one that was there', () => {
    const { w, s } = row(7, [[0, 2], [3, 6]]);
    const planned = give(w, s, 'red', arrow('b5'));
    expect(planned.groups[0]!.plan!.provinces).toEqual(['b5']);
    expect(frontOf(planned, 'red-1')).toEqual(['r0', 'r1', 'r2', 'r5']);
    expect(frontOf(planned, 'red-2')).toEqual(['r3', 'r4', 'r6']);
    expect(canStart(planned, w, planned.groups[0]!)).toBe(true);
    // Straight ahead, nothing changes.
    expect(give(w, s, 'red', arrow('b2')).groups.map(({ front }) => front)).toEqual(s.groups.map(({ front }) => front));
  });

  it('leaves the other army its last province, and the one its own plan may begin in', () => {
    const last = row(5, [[0, 2], [4, 4]]);
    const shared = give(last.w, last.s, 'red', arrow('b4'));
    expect([frontOf(shared, 'red-1'), frontOf(shared, 'red-2')]).toEqual([['r0', 'r1', 'r2', 'r4'], ['r4']]);
    const { w, s } = row(7, [[0, 2], [3, 6]]);
    const both = give(w, s, 'red', { type: 'plan', group: 'red-2', plan: { type: 'arrow', provinces: ['b5'] } }, arrow('b5'));
    expect(both.groups.map((group) => canStart(both, w, group))).toEqual([true, true]);
  });

  it('does not make its front longer and longer: the far end goes to another army', () => {
    const { w, s } = row(16, [[2, 11], [0, 1], [12, 15]]);
    const planned = give(w, s, 'red', arrow('b14'));
    expect(planned.groups.map(({ front }) => front.length)).toEqual([10, 3, 3]);
    expect(frontOf(planned, 'red-2')).toEqual(['r0', 'r1', 'r2']);
    expect(frontOf(planned, 'red-1')).toContain('r14');
  });

  it('always gives the army something to attack, on a real map too', () => {
    const w: World = { scenario: barbarossa, rules: campaignRules };
    const s = give(w, createCampaign(w, 9), 'germany', { type: 'organize' });
    let count = 0;
    for (const { id } of s.groups) {
      for (const city of ['lvov', 'kishinev', 'odessa', 'bialystok', 'pinsk', 'riga', 'vilnius', 'minsk', 'kiev']) {
        if (!areEnemies(s, 'germany', s.holders[city]!)) continue;
        const planned = give(w, s, 'germany', { type: 'plan', group: id, plan: { type: 'arrow', provinces: [city] } });
        expect(canStart(planned, w, planned.groups.find((group) => group.id === id)!), `${id} to ${city}`).toBe(true);
        count++;
      }
    }
    expect(count).toBeGreaterThan(20);
  });

  it('keeps the land that is won along it, also with another army next to that', () => {
    const { w, s } = row(5, [[0, 1], [2, 4]], { armies: { r0: { foot: 1 }, r2: { foot: 2 } } });
    const orders = give(w, s, 'red',
      { type: 'plan', group: 'red-2', plan: { type: 'arrow', provinces: ['b2', 'b1', 'b0'] } }, { type: 'manage', group: 'red-2', running: true },
      { type: 'move', unitIds: idsIn(s, 'r2'), to: 'b2' });
    const { state } = pass(w, orders, 9);
    expect(state.holders.b2).toBe('red');
    const next = pass(w, give(w, state, 'red', { type: 'move', unitIds: idsIn(state, 'b2'), to: 'b1' }), 9).state;
    // Both of them have land next to it.
    expect([next.holders.b1, frontOf(next, 'red-2').includes('b1')]).toEqual(['red', true]);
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

  it('do not take what lies behind the line', () => {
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

  const three = { sides: ['red', 'blue', 'green'] } as const;
  const planDone = (events: readonly CampaignEvent[]) => events.filter(({ type }) => type === 'planDone');
  const marchTo = (w: World, s: CampaignState, provinces: string[]) => give(w, s, 'red',
    { type: 'organize' }, { type: 'plan', group: 'red-1', plan: { type: 'line', provinces } }, { type: 'manage', group: 'red-1', running: true });

  it('do not wait for what a country that is no enemy has taken, once something is won', () => {
    const w = testWorld({ redField: { foot: 2 } }, {}, three);
    const s = marchTo(w, createCampaign(w), ['middle', 'blueField']);
    const events: CampaignEvent[] = [];
    // Green helps itself first, and red has nothing yet. Not even if green took all of it: that was no success.
    lookAfterFronts(s, holding(w, s, 'green', 'middle', 'blueField'), w, events);
    const shared = lookAfterFronts(s, holding(w, s, 'green', 'blueField'), w, events);
    expect([events, shared.groups[0]!.running]).toEqual([[], true]);
    const { state, events: later } = pass(w, give(w, shared, 'red', { type: 'move', unitIds: idsIn(s, 'redField'), to: 'middle' }), 9);
    expect(planDone(later)).toEqual([{ type: 'planDone', side: 'red', group: 'red-1', province: 'middle' }]);
    expect(state.groups[0]).toMatchObject({ plan: null, running: false });
    // As long as an enemy has a part of it, it goes on.
    const open = marchTo(w, createCampaign(w), ['middle', 'blueField']);
    expect(planDone(pass(w, give(w, open, 'red', { type: 'move', unitIds: idsIn(s, 'redField'), to: 'middle' }), 9).events)).toEqual([]);
  });

  it('end when the land is handed over, too, and the front moves there', () => {
    const tree = { a: { branch: 'political', at: [0, 0], days: 5, effects: [{ type: 'take', regions: ['middle'], from: ['blue'] }] } } as const;
    const w = testWorld({ redField: { foot: 2 } }, { focuses: { tree } }, { focuses: { red: { tree: 'tree' } } });
    const s = give(w, marchTo(w, createCampaign(w), ['middle']), 'red', { type: 'focus', focus: 'a' });
    const { state, events } = pass(w, s, 5);
    expect(planDone(events)).toHaveLength(1);
    expect(state.groups[0]).toMatchObject({ front: ['middle'], plan: null, running: false });
    const direct: CampaignEvent[] = [];
    lookAfterFronts(s, takeRegions(s, w, 'red', ['middle'], []), w, direct);
    expect(planDone(direct)).toHaveLength(1);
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

describe('a front that nobody looks after', () => {
  /** Green has a part of the town and stands aside, so red's army only looks after the border with blue. */
  function begun(scenario: Partial<CampaignScenario> = {}) {
    const w = stateWorld({ 'redCity-1': { foot: 2 } }, {}, { sides: ['red', 'blue', 'green'], ...scenario });
    const s = createCampaign(w);
    return { w, s: give(w, { ...s, holders: { ...s.holders, 'town-2': 'green' } }, 'red', { type: 'organize' }) };
  }

  it('goes to the closest army when there is a new enemy, whoever declares the war', () => {
    const { w, s } = begun();
    expect(frontOf(s, 'red-1')).toEqual(['redCity-1']);
    for (const [side, on] of [['red', 'green'], ['green', 'red']] as const) {
      const war = give(w, s, side, { type: 'declare', on });
      expect(frontOf(war, 'red-1'), `${side} on ${on}`).toEqual(['redCity-1', 'redCity-2']);
    }
  });

  it('is shared out: the closest army takes it, but not one with a long front already', () => {
    const sides = ['red', 'blue', 'green'];
    const grow = (length: number, armies: (readonly [number, number])[], open: string[]) => {
      const { w, s } = row(length, armies, { sides });
      const later = { ...s, holders: { ...s.holders, ...Object.fromEntries(open.map((id) => [id, 'green'])) } };
      return give(w, later, 'red', { type: 'declare', on: 'green' }).groups.map(({ front }) => front.length);
    };
    expect(grow(10, [[0, 1], [6, 9]], ['b2', 'b3', 'b4', 'b5'])).toEqual([4, 6]);
    expect(grow(14, [[0, 9], [13, 13]], ['b10', 'b11', 'b12'])).toEqual([10, 4]);
  });

  it('goes there after a focus, too', () => {
    const tree = { a: { branch: 'political', at: [0, 0], days: 5, effects: [{ type: 'war', on: 'red' }] } } as const;
    const { w } = begun();
    const world = { ...w, rules: { ...w.rules, focuses: { tree } }, scenario: { ...w.scenario, focuses: { green: { tree: 'tree' } } } };
    const s = begun({ focuses: { green: { tree: 'tree' } } }).s;
    const { state } = pass(world, give(world, s, 'green', { type: 'focus', focus: 'a' }), 5);
    expect(frontOf(state, 'red-1')).toEqual(['redCity-1', 'redCity-2']);
  });

  it('is left alone without an army that takes recruits', () => {
    const { w, s } = begun();
    const war = { type: 'declare', on: 'green' } as const;
    const closed = give(w, s, 'red', { type: 'manage', group: 'red-1', recruits: false }, war);
    expect(frontOf(closed, 'red-1')).toEqual(['redCity-1']);
    expect(give(w, s, 'red', { type: 'disband', group: 'red-1' }, war).groups).toEqual([]);
  });

  it('is left alone when it is far away, or beyond the sea', () => {
    const sides = ['red', 'blue', 'green'];
    const { w, s } = row(15, [[0, 0]], { sides });
    const later = { ...s, holders: { ...s.holders, ...Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`b${i + 1}`, 'green'])) } };
    const war = give(w, later, 'red', { type: 'declare', on: 'green' });
    expect(frontProvinces(war, w, 'red')).toHaveLength(15);
    expect(frontOf(war, 'red-1')).toEqual(Array.from({ length: 9 }, (_, i) => `r${i}`));

    const { provinces } = w.scenario;
    const island = { ...provinces, r1: { ...provinces.r1!, sea: ['r2'] }, r2: { ...provinces.r2!, sea: ['r1'] } };
    const cut = { ...w, scenario: { ...w.scenario, provinces: island } };
    expect(frontOf(give(cut, later, 'red', { type: 'declare', on: 'green' }), 'red-1')).toEqual(['r0', 'r1']);
  });

  it('finds an army that had nothing to look after in peace', () => {
    const { w, s } = begun({ wars: [] });
    const idle = { ...s, groups: s.groups.map((group) => ({ ...group, front: [] })) };
    expect(frontOf(give(w, idle, 'red', { type: 'declare', on: 'green' }), 'red-1')).toEqual(['redCity-2']);
  });
});
