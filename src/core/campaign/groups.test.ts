import { describe, expect, it } from 'vitest';
import { barbarossa } from '../../../data/campaigns/barbarossa';
import { campaignRules } from '../../../data/campaigns/campaignRules';
import { frontProvinces, groupForNew, lookAfterFronts, planZone, threatTo } from './groups';
import { takeRegions } from './politics';
import { readSave, writeSave } from './save';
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

  it('hand their front on when they are no more, to the army their units go to or else to the closest', () => {
    const { w, s } = row(9, [[0, 1], [2, 4], [6, 8]]);
    const assign = (from: string, group: string | null) => give(w, s, 'red', { type: 'assign', unitIds: idsIn(s, from), group });
    // Even where another one is closer.
    const joined = assign('r0', 'red-3');
    expect(joined.groups.map(({ id }) => [id, frontOf(joined, id)])).toEqual([['red-2', ['r2', 'r3', 'r4']], ['red-3', ['r0', 'r1', 'r6', 'r7', 'r8']]]);
    expect(frontOf(assign('r2', 'new'), 'red-4')).toEqual(['r2', 'r3', 'r4']);
    // R5 had no army before, so the player wants it that way.
    for (const gone of [assign('r6', null), give(w, s, 'red', { type: 'disband', group: 'red-3' })]) {
      expect(gone.groups.map(({ id }) => [id, frontOf(gone, id)])).toEqual([['red-1', ['r0', 'r1']], ['red-2', ['r2', 'r3', 'r4', 'r6', 'r7', 'r8']]]);
      expect(pass(w, gone, 2).state.groups).toEqual(gone.groups);
    }
    // Who only gives some of them away keeps its front.
    const more = row(4, [[0, 1], [2, 3]], { armies: { r0: { foot: 2 }, r2: { foot: 1 } } });
    const some = give(more.w, more.s, 'red', { type: 'assign', unitIds: idsIn(more.s, 'r0').slice(1), group: 'red-2' });
    expect(some.groups).toEqual(more.s.groups);
  });

  it('do not take over a front that is more than eight steps away', () => {
    for (const [last, taken] of [[8, ['r0', 'r8']], [9, ['r0']]] as const) {
      const { w, s } = row(last + 1, [[0, 0], [last, last]]);
      expect(frontOf(give(w, s, 'red', { type: 'disband', group: 'red-2' }), 'red-1')).toEqual(taken);
    }
  });

  it('count the enemies who could attack a province, by how many places those can choose from', () => {
    const threat = (armies: Parameters<typeof testWorld>[0]) => {
      const { w, s } = begin(armies);
      return ['redField', 'redWood', 'redCity'].map((id) => threatTo(s, w, 'red', id));
    };
    expect(threat({ middle: { foot: 4 } })).toEqual([2, 2, 0]);
    // Wings take no land, and those further back are not there yet.
    expect(threat({ middle: { foot: 2, wing: 3 }, blueField: { foot: 9 } })).toEqual([1, 1, 0]);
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
  const arrow = (goal: string, group = 'red-1') => ({ type: 'plan', group, plan: { type: 'arrow', provinces: [goal] } }) as const;
  const start = (group = 'red-1', running = true) => ({ type: 'manage', group, running }) as const;
  const fronts = (s: CampaignState) => s.groups.map(({ id }) => frontOf(s, id));
  const at = (s: CampaignState, id: string, province: string): CampaignState => ({ ...s, units: s.units.map((unit) => (unit.id === id ? { ...unit, province, path: [] } : unit)) });
  /** Two armies on seven provinces, with some units each. */
  const two = (first: number, second: number) => {
    const { w, s } = row(7, [[0, 2], [3, 6]], { armies: { r0: { foot: first }, r3: { foot: second } } });
    return { w, s: give(w, s, 'red', { type: 'assign', unitIds: idsIn(s, 'r0'), group: 'red-1' }, { type: 'assign', unitIds: idsIn(s, 'r3'), group: 'red-2' }) };
  };

  it('changes no front as long as it is only drawn', () => {
    const { w, s } = two(4, 1);
    const drawn = give(w, s, 'red', arrow('b5'));
    expect(drawn.groups[0]!.plan!.provinces).toEqual(['b5']);
    expect([fronts(drawn), drawn.units]).toEqual([fronts(s), s.units]);
    expect(fronts(pass(w, drawn, 8).state)).toEqual(fronts(s));
  });

  it('starts from where it crosses it, and the army that was there stays until enough of the others have come', () => {
    const { w, s } = two(4, 2);
    const begun = give(w, at(s, idsIn(s, 'r3')[0]!, 'r5'), 'red', arrow('b5'), start());
    expect(fronts(begun)).toEqual([['r0', 'r1', 'r2', 'r5'], ['r3', 'r4', 'r5', 'r6']]);
    expect(canStart(begun, w, begun.groups[0]!)).toBe(true);
    // It is twelve days on foot to there, and nobody leaves before.
    const waiting = pass(w, begun, 4).state;
    expect(fronts(waiting)).toEqual(fronts(begun));
    const taken = pass(w, at(waiting, idsIn(s, 'r0')[0]!, 'r5'), 1).state;
    expect(fronts(taken)).toEqual([['r0', 'r1', 'r2', 'r5'], ['r3', 'r4', 'r6']]);
    // One against two is not enough yet.
    const weak = pass(w, at(at(waiting, idsIn(s, 'r0')[0]!, 'r5'), 'red-foot-6', 'r5'), 1).state;
    expect(fronts(weak)).toEqual(fronts(begun));
    // Straight ahead, nothing changes.
    expect(fronts(give(w, s, 'red', arrow('b2'), start()))).toEqual(fronts(s));
  });

  it('sends a part of the army there at once, but nobody who is alone on its front', () => {
    const { w, s } = two(4, 1);
    const begun = give(w, s, 'red', arrow('b5'), start());
    const going = begun.units.filter(({ path }) => path.at(-1) === 'r5');
    // Four units and four provinces: one and a half each.
    expect(going.map(({ group, byHand }) => [group, byHand])).toEqual([['red-1', true], ['red-1', true]]);
    // Of two, both would go.
    const short = give(w, two(2, 1).s, 'red', { type: 'front', group: 'red-1', provinces: ['r0'] }, arrow('b5'), start());
    expect(short.units.filter(({ path }) => path.length > 0)).toHaveLength(1);
    for (const order of [start('red-1', false), { type: 'plan', group: 'red-1', plan: null } as const]) {
      expect(give(w, begun, 'red', order).units).toEqual(s.units);
    }
    // Another goal behind the same crossing lets them march on.
    const marching = pass(w, begun, 2).state;
    expect(marching.units.some(({ covered }) => covered > 0)).toBe(true);
    expect(give(w, marching, 'red', arrow('b5')).units).toEqual(marching.units);
  });

  /** Two armies on seven provinces again, with units of blue as well. Whoever stands in r0 to r2 belongs to the first one. */
  const facing = (armies: Parameters<typeof testWorld>[0]) => {
    const { w, s } = row(7, [[0, 2], [3, 6]], { armies: { r3: { foot: 1 }, ...armies } });
    const ids = ['r1', 'r2'].flatMap((id) => idsIn(s, id));
    return { w, s: ids.length > 0 ? give(w, s, 'red', { type: 'assign', unitIds: ids, group: 'red-1' }) : s };
  };
  /** How many units are on their way to a province from each of some others. */
  const leaving = (s: CampaignState, to: string, from: readonly string[]) =>
    from.map((id) => s.units.filter(({ province, path }) => province === id && path.at(-1) === to).length);

  it('leaves enough against the enemy opposite when it sends them, and takes the closest', () => {
    const begin = (armies: Parameters<typeof testWorld>[0]) => {
      const { w, s } = facing(armies);
      return leaving(give(w, s, 'red', arrow('b6'), start()), 'r6', ['r0', 'r1', 'r2']);
    };
    // Twelve units and four provinces: five are to go. One enemy is enough for half of them to stay.
    expect(begin({ r0: { foot: 4 }, r1: { foot: 4 }, r2: { foot: 4 } })).toEqual([0, 2, 3]);
    expect(begin({ r0: { foot: 4 }, r1: { foot: 4 }, r2: { foot: 4 }, b2: { foot: 1 } })).toEqual([0, 3, 2]);
    expect(begin({ r0: { foot: 4 }, r1: { foot: 4 }, r2: { foot: 4 }, b2: { foot: 3 }, b1: { foot: 9 } })).toEqual([3, 0, 2]);
    // In the middle of a war there are often as many enemies opposite as there are units. Half of them go all the same.
    expect(begin({ r0: { foot: 4 }, r1: { foot: 4 }, r2: { foot: 4 }, b0: { foot: 4 }, b1: { foot: 9 }, b2: { foot: 4 } })).toEqual([1, 2, 2]);
  });

  it('sends everybody it needs from behind its front', () => {
    const { w, s } = facing({ r0: { foot: 3 }, r1: { foot: 1 }, r2: { foot: 1 } });
    const begun = give(w, s, 'red', { type: 'front', group: 'red-1', provinces: ['r1', 'r2'] }, arrow('b6'), start());
    expect(leaving(begun, 'r6', ['r0', 'r1', 'r2'])).toEqual([3, 0, 0]);
  });

  it('stops nobody else when it is stopped', () => {
    const { w, s } = two(4, 1);
    const begun = give(w, s, 'red', arrow('b5'), start());
    const [other, led] = begun.units.filter(({ province, path }) => province === 'r0' && path.length === 0).map(({ id }) => id) as [string, string];
    // One is sent elsewhere by the player, and one is on its way to the start because the plan wants it.
    const moved = give(w, begun, 'red', { type: 'move', unitIds: [other], to: 'r2' });
    const both = { ...moved, units: moved.units.map((unit) => (unit.id === led ? { ...unit, path: ['r1', 'r2', 'r3', 'r4', 'r5'] } : unit)) };
    const stopped = give(w, both, 'red', start('red-1', false));
    expect([other, led].map((id) => stopped.units.find((unit) => unit.id === id)!.path.at(-1))).toEqual(['r2', 'r5']);
    expect(stopped.units.filter(({ path }) => path.length > 0)).toHaveLength(2);
  });

  it('sends nobody who is in a battle, already on the move or would have to go through the enemy', () => {
    // There are more in r2 than it has to keep.
    const { w, s } = facing({ r0: { foot: 4 }, r1: { foot: 4 }, r2: { foot: 8 }, b2: { foot: 4 } });
    const order = [arrow('b6'), start()] as const;
    const sent = (state: CampaignState) => leaving(give(w, state, 'red', ...order), 'r6', ['r0', 'r1', 'r2']);
    const battle = pass(w, give(w, s, 'blue', { type: 'move', unitIds: idsIn(s, 'b2'), to: 'r2' }), 0.25).state;
    expect(Object.keys(battle.battles)).toEqual(['r2']);
    expect(sent(battle)).toEqual([3, 3, 0]);
    expect(sent(s)).toEqual([0, 2, 4]);
    expect(sent(give(w, s, 'red', { type: 'move', unitIds: idsIn(s, 'r2'), to: 'r0' }))).toEqual([3, 3, 0]);
    // The only way of the army is through r3.
    const cut = give(w, holding(w, s, 'blue', 'r3'), 'red', { type: 'front', group: 'red-1', provinces: ['r0', 'r1', 'r2', 'r4'] }, ...order);
    expect(cut.groups[0]!.loan).toBe('r6');
    expect(leaving(cut, 'r6', ['r0', 'r1', 'r2'])).toEqual([0, 0, 0]);
  });

  it('frees those who are on their way when the enemy takes the start or comes between', () => {
    const { w, s } = two(4, 1);
    const begun = pass(w, give(w, s, 'red', arrow('b5'), start()), 2).state;
    const sent = begun.units.filter(({ byHand }) => byHand).map(({ id }) => id);
    expect(sent).toHaveLength(2);
    const free = (state: CampaignState) => state.units.filter(({ id }) => sent.includes(id)).map(({ path, byHand, covered }) => [path, byHand, covered]);
    for (const lost of ['r5', 'r2']) {
      const after = lookAfterFronts(begun, holding(w, begun, 'blue', lost), w, []);
      expect(free(after), lost).toEqual([[[], false, 0], [[], false, 0]]);
    }
    // What falls elsewhere is no reason to stop.
    expect(lookAfterFronts(begun, holding(w, begun, 'blue', 'r6'), w, []).units).toEqual(begun.units);
    // The same when they or their army are put somewhere else, and when the start is taken out of the front.
    for (const order of [
      { type: 'assign', unitIds: sent, group: null }, { type: 'assign', unitIds: sent, group: 'new' }, { type: 'disband', group: 'red-1' },
      { type: 'front', group: 'red-1', provinces: ['r0', 'r1'] },
    ] as const) expect(free(give(w, begun, 'red', order)), order.type).toEqual([[[], false, 0], [[], false, 0]]);
    // Armies set up anew may lead them somewhere else, too.
    expect(give(w, begun, 'red', { type: 'organize' }).units.some(({ byHand }) => byHand)).toBe(false);
  });

  it('lets those who are still on their way march on when the others have taken over', () => {
    const { w, s } = two(8, 1);
    const begun = pass(w, give(w, s, 'red', arrow('b5'), start()), 2).state;
    const [first, ...others] = begun.units.filter(({ byHand }) => byHand);
    const taken = pass(w, at(begun, first!.id, 'r5'), 0.25).state;
    expect(taken.groups[0]!.loan).toBeUndefined();
    const now = taken.units.filter(({ id }) => others.some((unit) => unit.id === id));
    expect(now.map(({ path, byHand }) => [path.at(-1), byHand])).toEqual(others.map(() => ['r5', false]));
    expect(now[0]!.covered).toBeGreaterThan(others[0]!.covered);
  });

  it('takes over with enough against the enemies opposite, or after three weeks with whoever is there', () => {
    /** Some of red-1 have come to where five of red-2 stand, with a number of enemies opposite. */
    const wait = (own: number, enemies: number) => {
      const { w, s } = facing({ r0: { foot: 6 }, r3: { foot: 5 }, ...(enemies > 0 && { b5: { foot: enemies } }) });
      const begun = give(w, s, 'red', arrow('b5'), start());
      const [mine, theirs] = [idsIn(s, 'r0').slice(0, own), idsIn(s, 'r3')];
      const there = [...mine, ...theirs].reduce((now, id) => at(now, id, 'r5'), begun);
      return { w, there, soon: pass(w, there, 1).state };
    };
    expect(wait(3, 3).soon.groups[0]!.loan).toBeUndefined();
    expect(wait(2, 3).soon.groups[0]!.loan).toBe('r5');
    // One alone is too few even without an enemy.
    expect(wait(2, 0).soon.groups[0]!.loan).toBeUndefined();
    const { w, there, soon } = wait(1, 0);
    expect(soon.groups[0]!.loan).toBe('r5');
    // The others who were sent stay at home here, so that nobody else comes.
    const alone = { ...there, units: there.units.map((unit) => ({ ...unit, path: [], byHand: false })) };
    const later = pass(w, alone, 20).state;
    expect([later.groups[0]!.loan, later.groups[0]!.loanSince]).toEqual(['r5', 1]);
    const { groups } = pass(w, later, 2).state;
    expect([groups[0]!.loan, groups[0]!.loanSince, groups[1]!.front.includes('r5')]).toEqual([undefined, undefined, false]);
    // The same when the one who had come has been sent on since.
    const [first] = later.units.filter(({ province, group }) => province === 'r5' && group === 'red-1');
    expect(pass(w, at(later, first!.id, 'r0'), 2).state.groups[0]!.loan).toBeUndefined();
    // As long as nobody has come, nothing is handed over, however long it takes.
    const nobody = pass(w, at(alone, idsIn(alone, 'r5').find((id) => alone.units.find((unit) => unit.id === id)!.group === 'red-1')!, 'r0'), 40).state;
    expect(nobody.groups[0]!.loan).toBe('r5');
  });

  it('makes the start its own when the army that was there joins it or is disbanded', () => {
    const { w, s } = two(4, 1);
    const begun = give(w, s, 'red', arrow('b5'), start());
    for (const order of [{ type: 'assign', unitIds: idsIn(s, 'r3'), group: 'red-1' }, { type: 'disband', group: 'red-2' }] as const) {
      const { groups } = give(w, begun, 'red', order);
      expect(groups).toHaveLength(1);
      expect([groups[0]!.front.toSorted(), 'loan' in groups[0]!]).toEqual([['r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6'], false]);
    }
  });

  it('does not start again when the player has taken its start out by hand', () => {
    const { w, s } = two(4, 1);
    const own = give(w, s, 'red', arrow('b5'), start(), { type: 'front', group: 'red-1', provinces: ['r0', 'r1'] });
    // Something changes hands elsewhere.
    const later = lookAfterFronts(own, holding(w, own, 'red', 'b6'), w, []);
    expect(later.groups[0]).toMatchObject({ front: ['r0', 'r1'], running: true, plan: { provinces: ['b5'] } });
  });

  it('leaves the fronts as they were when it was only tried out', () => {
    const { w, s } = two(4, 1);
    const tried = give(w, s, 'red', arrow('b5'), start(), arrow('b4'), arrow('b6'));
    expect(fronts(tried)).toEqual([['r0', 'r1', 'r2', 'r6'], frontOf(s, 'red-2')]);
    expect(give(w, tried, 'red', { type: 'plan', group: 'red-1', plan: null }).groups).toEqual(s.groups);
    expect(give(w, tried, 'red', start('red-1', false)).groups.map(({ front }) => front)).toEqual(s.groups.map(({ front }) => front));
    // Where nobody was before, nobody is left behind either.
    const open = give(w, s, 'red', { type: 'front', group: 'red-2', provinces: ['r3', 'r6'] });
    expect(fronts(give(w, open, 'red', arrow('b5'), start(), arrow('b4'), arrow('b2')))).toEqual(fronts(open));
    // Who has arrived stays.
    const there = pass(w, at(give(w, s, 'red', arrow('b5'), start()), idsIn(s, 'r0')[0]!, 'r5'), 1).state;
    expect(frontOf(give(w, there, 'red', { type: 'plan', group: 'red-1', plan: null }), 'red-1')).toContain('r5');
  });

  it('does not take the crossing from the other army when the front is drawn anew', () => {
    const { w, s } = two(4, 1);
    const begun = give(w, s, 'red', arrow('b5'), start());
    const drawn = give(w, begun, 'red', { type: 'front', group: 'red-1', provinces: ['r1', 'r2', 'r3', 'r5'] });
    expect(fronts(drawn)).toEqual([['r1', 'r2', 'r3', 'r5'], ['r4', 'r5', 'r6']]);
    expect(give(w, drawn, 'red', start('red-1', false)).groups[0]!.front).toEqual(['r1', 'r2', 'r3']);
    // The other way round, the crossing stays the start of the arrow.
    expect(fronts(give(w, begun, 'red', { type: 'front', group: 'red-2', provinces: ['r4', 'r5'] }))).toEqual([['r0', 'r1', 'r2', 'r5'], ['r4', 'r5']]);
    // Whoever takes it out and puts it in again means it.
    const own = [['r1', 'r2'], ['r1', 'r2', 'r5']].reduce((now, provinces) => give(w, now, 'red', { type: 'front', group: 'red-1', provinces }), begun);
    expect(fronts(own)).toEqual([['r1', 'r2', 'r5'], ['r3', 'r4', 'r6']]);
  });

  it('leaves what others win or lose there to them, as long as nobody of its army has come', () => {
    const { w, s } = two(4, 1);
    const [guard] = idsIn(s, 'r3') as [string];
    const begun = give(w, at(s, guard, 'r5'), 'red', arrow('b5'), start(), { type: 'move', unitIds: [guard], to: 'b5' });
    const won = pass(w, begun, 9).state;
    expect(won.holders.b5).toBe('red');
    expect(fronts(won)).toEqual([['r0', 'r1', 'r2'], ['b5', 'r3', 'r4', 'r6']]);

    /** Blue marches into a province where nobody is. */
    const lost = (from: string, to: string, second: string) => {
      const world = { ...w, scenario: { ...w.scenario, armies: { ...w.scenario.armies, [from]: { foot: 1 } } } };
      const all = give(world, createCampaign(world), 'red',
        { type: 'assign', unitIds: idsIn(s, 'r0'), group: 'new' }, { type: 'assign', unitIds: [guard], group: 'new' },
        { type: 'front', group: 'red-1', provinces: ['r0', 'r1', 'r2'] }, { type: 'front', group: 'red-2', provinces: [second] }, arrow('b5'), start());
      const state = pass(world, give(world, all, 'blue', { type: 'move', unitIds: idsIn(all, from), to }), 9).state;
      expect(state.holders[to]).toBe('blue');
      return fronts(state);
    };
    const [first, second] = lost('b5', 'r5', 'r5');
    expect([first!.length, second]).toEqual([4, ['r4', 'r6']]);
    expect(lost('b4', 'r4', 'r4')[1]).toEqual(['r3', 'r5']);
  });

  it('gives the crossing back when it is reached, or when it goes on from somewhere else', () => {
    const { w, s } = two(4, 1);
    // Blue has r6, so that r5 stays a front whatever becomes of the arrow. Nobody looks after it.
    const open = give(w, holding(w, s, 'blue', 'r6'), 'red', { type: 'front', group: 'red-2', provinces: ['r3'] });
    const begun = give(w, open, 'red', arrow('b5'), start());
    expect(frontOf(begun, 'red-1')).toEqual(['r0', 'r1', 'r2', 'r5']);
    const done = lookAfterFronts(begun, holding(w, begun, 'red', 'b5'), w, []);
    expect(done.groups[0]!.plan).toBeNull();
    expect(done.groups.flatMap(({ front }) => front)).not.toContain('r5');

    const long = give(w, open, 'red', { type: 'plan', group: 'red-1', plan: { type: 'arrow', provinces: ['b5', 'b4', 'b3'] } }, start());
    expect(frontOf(long, 'red-1')).toEqual(['r0', 'r1', 'r2', 'r5']);
    const world = { ...w, scenario: { ...w.scenario, sides: ['red', 'blue', 'green'] } };
    expect(frontOf(lookAfterFronts(long, holding(world, long, 'green', 'b5'), world, []), 'red-1')).toEqual(['r0', 'r1', 'r2', 'r4']);
  });

  it('leaves the other army its last province, and the one its own plan begins in', () => {
    const last = row(5, [[0, 2], [4, 4]]);
    const begun = give(last.w, last.s, 'red', arrow('b4'), start());
    const shared = pass(last.w, at(begun, idsIn(last.s, 'r0')[0]!, 'r4'), 1).state;
    expect(fronts(shared)).toEqual([['r0', 'r1', 'r2', 'r4'], ['r4']]);
    const { w, s } = row(7, [[0, 2], [3, 6]]);
    const both = give(w, s, 'red', arrow('b5', 'red-2'), start('red-2'), arrow('b5'), start());
    const { state } = pass(w, at(both, idsIn(s, 'r0')[0]!, 'r5'), 1);
    expect(state.groups.map((group) => canStart(state, w, group))).toEqual([true, true]);
  });

  /** Red-1 has a long front and has just come to where its arrow starts. */
  const arrived = (length: number, armies: Parameters<typeof row>[1], goal: number) => {
    const { w, s } = row(length, armies);
    const begun = give(w, s, 'red', arrow(`b${goal}`), start());
    return { w, state: pass(w, at(begun, idsIn(s, `r${armies[0]![0]}`)[0]!, `r${goal}`), 1).state };
  };

  it('does not make its front longer and longer: the far end goes to another army once that has come there', () => {
    const { w, state } = arrived(16, [[2, 11], [0, 1], [12, 15]], 14);
    // Until then, both have it.
    expect(state.groups.map(({ front }) => front.length)).toEqual([11, 3, 3]);
    expect(frontOf(state, 'red-2')).toEqual(['r0', 'r1', 'r2']);
    const later = pass(w, at(state, state.units.find(({ group }) => group === 'red-2')!.id, 'r2'), 1).state;
    expect(later.groups.map(({ front }) => front.length)).toEqual([10, 3, 3]);
    expect([frontOf(later, 'red-1').includes('r2'), frontOf(later, 'red-1').includes('r14')]).toEqual([false, true]);
  });

  it('does not give the far end to an army that already has something on loan', () => {
    const { w, s } = row(16, [[2, 11], [0, 1], [12, 15]]);
    const both = give(w, s, 'red', arrow('b13', 'red-2'), start('red-2'), arrow('b14'), start());
    expect(both.groups[1]!.loan).toBe('r13');
    const { state } = pass(w, at(both, idsIn(s, 'r2')[0]!, 'r14'), 1);
    expect(state.groups[0]!.loan).toBeUndefined();
    expect([frontOf(state, 'red-2'), state.groups[1]!.loan]).toEqual([['r0', 'r1', 'r13'], 'r13']);
  });

  it('keeps the far end when every other army is too far away from it', () => {
    // From r1 to r10 it is nine steps, one more than an army goes.
    expect(arrived(23, [[10, 19], [0, 1], [20, 22]], 21).state.groups.map(({ front }) => front.length)).toEqual([11, 2, 2]);
    expect(arrived(23, [[10, 19], [0, 2], [20, 22]], 21).state.groups.map(({ front }) => front.length)).toEqual([11, 4, 2]);
  });

  it('goes on when the enemy takes the province it starts from', () => {
    const { w, s } = two(4, 1);
    const events: CampaignEvent[] = [];
    const lose = (before: CampaignState, ...provinces: string[]) => lookAfterFronts(before, holding(w, before, 'blue', ...provinces), w, events);
    const begun = give(w, s, 'red', arrow('b5'), start());
    const cut = lose(begun, 'r5');
    expect(cut.groups[0]).toMatchObject({ running: true, plan: { type: 'arrow', provinces: ['r5', 'b5'] } });
    expect(canStart(cut, w, cut.groups[0]!)).toBe(true);
    expect(fronts(cut)).toEqual([['r0', 'r1', 'r2', 'r4'], ['r3', 'r4', 'r6']]);
    // And again, now with the place it has gone back to.
    const again = lose(cut, 'r4');
    expect(again.groups[0]!.plan!.provinces).toEqual(['r4', 'r5', 'b5']);
    expect(canStart(again, w, again.groups[0]!)).toBe(true);
    // Straight ahead from its own front, too.
    const ahead = lose(give(w, s, 'red', arrow('b2'), start()), 'r2');
    expect(canStart(ahead, w, ahead.groups[0]!)).toBe(true);
  });

  it('is the same after a save', () => {
    const { w, s } = two(4, 1);
    const begun = give(w, s, 'red', arrow('b5'), start());
    const read = readSave(writeSave({ player: 'red', campaign: begun }), [w]).campaign;
    expect(pass(w, read, 12).state).toEqual(pass(w, begun, 12).state);
    expect(give(w, read, 'red', start('red-1', false)).groups.map(({ front }) => front)).toEqual(s.groups.map(({ front }) => front));
  });

  it('always gives the army something to attack, on a real map too', () => {
    const w: World = { scenario: barbarossa, rules: campaignRules };
    const s = give(w, createCampaign(w, 9), 'germany', { type: 'organize' });
    let count = 0;
    for (const { id } of s.groups) {
      for (const city of ['lvov', 'kishinev', 'odessa', 'bialystok', 'pinsk', 'riga', 'vilnius', 'minsk', 'kiev']) {
        if (!areEnemies(s, 'germany', s.holders[city]!)) continue;
        const begun = give(w, s, 'germany', arrow(city, id), start(id));
        expect(canStart(begun, w, begun.groups.find((group) => group.id === id)!), `${id} to ${city}`).toBe(true);
        // Whoever stood there does so still.
        for (const other of s.groups) if (other.id !== id) expect(frontOf(begun, other.id)).toEqual(frontOf(s, other.id));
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

  it('goes to the closest army when a country joins the enemy', () => {
    const { w, s } = begun({ ideologies: { green: 'fascist', blue: 'fascist' }, blocs: { axis: 'fascist' }, factions: { blue: 'axis' } });
    expect(frontOf(give(w, s, 'green', { type: 'join', faction: 'axis' }), 'red-1')).toEqual(['redCity-1', 'redCity-2']);
  });

  it('stays without an army where the player has left it out', () => {
    const { w, s } = row(7, [[0, 4], [6, 6]], { sides: ['red', 'blue', 'green'], wars: [['red', 'blue'], ['green', 'blue']] });
    const short = give(w, s, 'red', { type: 'front', group: 'red-1', provinces: ['r0'] });
    // Something changes hands elsewhere: whoever has lost r6 falls back, and nobody else moves.
    const lost = lookAfterFronts(short, holding(w, short, 'blue', 'r6'), w, []);
    expect(frontOf(lost, 'red-1')).toEqual(['r0']);
    // What is front only since then does get an army, and nothing but that.
    const won = lookAfterFronts(short, holding(w, short, 'red', 'b3'), w, []);
    expect(won.groups.flatMap(({ front }) => front).toSorted()).toEqual(['b3', 'r0', 'r6']);
    // So does what has lost its army in the meantime, and what a friend has looked after until now.
    const gone = lookAfterFronts(s, { ...holding(w, s, 'red', 'b6'), groups: s.groups.filter(({ id }) => id === 'red-2') }, w, []);
    expect(frontOf(gone, 'red-2')).toEqual(expect.arrayContaining(['r0', 'r1', 'r2', 'r3', 'r4']));
    const friends = { ...short, factions: { red: 'allies', green: 'allies' } };
    const back = lookAfterFronts(holding(w, friends, 'green', 'r3'), friends, w, []);
    expect(back.groups.flatMap(({ front }) => front).toSorted()).toEqual(['r0', 'r3', 'r6']);
  });
});

describe('the border', () => {
  it('is left by an army as soon as it has a real front', () => {
    const w = stateWorld({ 'redCity-1': { foot: 2 } }, {}, { sides: ['red', 'blue', 'green'] });
    const s = createCampaign(w);
    const half = { ...s, holders: { ...s.holders, 'town-2': 'green' } };
    const both = give(w, half, 'red', { type: 'organize' }, { type: 'front', group: 'red-1', provinces: ['redCity-1', 'redCity-2'] });
    // Redcity-2 only touches green, who stands aside.
    expect(frontOf(both, 'red-1')).toEqual(['redCity-1', 'redCity-2']);
    const after = lookAfterFronts(both, { ...both, holders: { ...both.holders } }, w, []);
    expect(frontOf(after, 'red-1')).toEqual(['redCity-1']);
  });
});
