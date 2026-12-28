import { describe, expect, it } from 'vitest';
import { worldOf } from '../../scripts/campaigns';
import { planPolitics } from '../../src/ai/politics';
import { advance } from '../../src/core/campaign/advance';
import { apply, carryOut, focusStatus, isHeldUp, stillPossible } from '../../src/core/campaign/focus';
import { causesOf, changeRule, endOfCrisis, exhaustionOf, leaveFaction, overthrowProblem, reformProblem, resistProblem, wayOf } from '../../src/core/campaign/ideology';
import { applyOrder } from '../../src/core/campaign/orders';
import { capitulate, declareWar, joinFaction } from '../../src/core/campaign/politics';
import type { CampaignEvent, CampaignState, Ideology, Order, Politics, Support, World } from '../../src/core/campaign/types';
import { areEnemies, areFriends, createCampaign, hasWon, neighborsOf, pairOf, provincesOf, ruleOf, sharesVictory, ticksPerDay } from '../../src/core/campaign/world';

/* What a change of government does to the rest of the world, in the real one. */

const lean = (democratic: number, fascist: number, communist: number, neutral: number): Support => ({ democratic, fascist, communist, neutral });
const start = (id: string): { w: World; s: CampaignState } => {
  const w = worldOf(id);
  return { w, s: createCampaign(w, 1) };
};
const having = (state: CampaignState, side: string, change: Partial<Politics>): CampaignState =>
  ({ ...state, politics: { ...state.politics, [side]: { ...state.politics[side]!, ...change } } });
/** A country with another government that it has got used to. */
const changed = (state: CampaignState, side: string, rule: Ideology): CampaignState => having(state, side, { rule, since: 0, support: { ...lean(5, 5, 5, 5), [rule]: 85 } });
const give = (state: CampaignState, w: World, side: string, order: Order): CampaignState => applyOrder(state, w, side, order).state;
const takes = (state: CampaignState, w: World, side: string, ...regions: string[]): CampaignState =>
  ({ ...state, holders: { ...state.holders, ...Object.fromEntries(regions.flatMap((region) => provincesOf(w, region)).map((id) => [id, side])) } });
const days = (state: CampaignState, w: World, count: number): { state: CampaignState; events: CampaignEvent[] } => {
  const events: CampaignEvent[] = [];
  for (let i = 0; i < count * ticksPerDay(w); i++) {
    const next = advance(state, w);
    state = next.state;
    events.push(...next.events);
  }
  return { state, events };
};
const capitalOf = (w: World, side: string): string => w.scenario.capitals![side]!;

describe('a country that leaves its faction', () => {
  it('does not stop the attacks of everybody else', () => {
    const { w, s } = start('world1941');
    const units = s.units.map((unit) => {
      const next = Object.keys(neighborsOf(w, unit.province).reduce<Record<string, true>>((all, id) => ({ ...all, [id]: true }), {})).find((id) => areEnemies(s, s.holders[id]!, unit.side));
      return next ? { ...unit, path: [next], covered: 0.5 } : unit;
    });
    const marching = units.filter(({ path }) => path.length > 0).length;
    expect(marching).toBeGreaterThan(100);
    const after = leaveFaction({ ...s, units }, w, 'mongolia', []);
    expect(after.factions.mongolia).toBeUndefined();
    expect(after.units.filter(({ path, covered }) => path.length > 0 && covered === 0.5).length).toBe(marching);
  });
});

describe('a country that was attacked', () => {
  it('closes ranks, also after it has found friends', () => {
    const { w, s } = start('world1939');
    let state = declareWar({ ...s, tick: 400 }, w, 'germany', 'yugoslavia', []);
    state = joinFaction(joinFaction(state, w, 'italy', 'axis', []), w, 'uk', 'allies', []);
    if (!areEnemies(state, 'italy', 'uk')) state = declareWar(state, w, 'italy', 'uk', []);
    const land = Object.keys(state.owners).filter((id) => state.owners[id] === 'yugoslavia' && id !== capitalOf(w, 'yugoslavia'));
    state = joinFaction(takes(state, w, 'germany', ...land.slice(0, 2)), w, 'yugoslavia', 'allies', []);
    expect(areEnemies(state, 'yugoslavia', 'italy')).toBe(true);
    expect(state.attackers[pairOf('italy', 'yugoslavia')]).toBe('italy');
    expect(exhaustionOf(state, w, 'yugoslavia')).toBeLessThan(0.2);
  });
});

describe('a government that has lost its capital', () => {
  const { w, s } = start('world1939');
  const beaten = having(takes(declareWar(s, w, 'uk', 'germany', []), w, 'uk', 'berlin'), 'germany', {
    support: lean(60, 20, 10, 10), crisis: { to: 'democratic', way: 'coup', until: 999 },
  });

  it('cannot hold on to power by force', () => {
    expect(resistProblem(beaten, w, 'germany')).toBe('capital');
    expect(() => give(beaten, w, 'germany', { type: 'resist' })).toThrow('hold on');
    expect(resistProblem(having(s, 'germany', { support: lean(60, 20, 10, 10), crisis: beaten.politics.germany!.crisis }), w, 'germany')).toBeNull();
    expect(resistProblem(having(beaten, 'germany', { crisis: null }), w, 'germany')).toBe('calm');
  });

  it('is not saved by a civil war that would end the next day', () => {
    const torn = lean(46, 42, 6, 6);
    expect(wayOf(having(s, 'germany', { support: torn }), w, 'germany', 'democratic')).toBe('civilWar');
    expect(wayOf(having(beaten, 'germany', { support: torn }), w, 'germany', 'democratic')).toBe('coup');
  });
});

describe('a crisis', () => {
  it('that runs out never means civil war', () => {
    const { w, s } = start('world1936');
    const torn = having(s, 'poland', { support: lean(53, 2, 2, 43) });
    expect(wayOf(torn, w, 'poland', 'democratic')).toBe('civilWar');
    expect(endOfCrisis(torn, w, 'poland', 'democratic')).toBe('coup');
  });

  it('is not settled by a war of its own making', () => {
    const { w, s } = start('world1939');
    const torn = having(s, 'italy', { support: lean(70, 15, 5, 10), war: { to: 'democratic', since: 0, until: 900, help: {} } });
    const attacking = days(declareWar({ ...torn, tick: 4 }, w, 'italy', 'greece', []), w, 2);
    expect(attacking.state.politics.italy!.war).not.toBeNull();
    const attacked = days(declareWar({ ...torn, tick: 4 }, w, 'greece', 'italy', []), w, 2);
    expect(attacked.events).toContainEqual({ type: 'civilWar', side: 'italy', to: 'democratic', won: false });
  });
});

describe('a government in exile', () => {
  it('neither changes itself nor loses anybody at home', () => {
    const { w, s } = start('world1939');
    const gone = having(capitulate(declareWar(s, w, 'germany', 'france', []), w, 'france', []), 'france', { support: lean(38, 46, 8, 8) });
    expect(gone.fallen).toContain('france');
    expect(reformProblem(gone, w, 'france', 'fascist')).toBe('occupied');
    expect(causesOf(gone, w, 'france')).toEqual([]);
  });
});

describe('an invitation', () => {
  const { w, s } = start('world1936');
  const invited = (state: CampaignState, by: string, focus: string) => carryOut(state, w, by, w.rules.focuses[w.scenario.focuses![by]!.tree]![focus]!, []).factions;

  it('takes a country in that is governed as it was', () => {
    expect(invited(s, 'uk', 'eng.france').france).toBe('allies');
    expect(invited(s, 'germany', 'ger.partners').hungary).toBe('axis');
  });

  it('is not for one that has changed to another camp', () => {
    expect(invited(changed(s, 'france', 'fascist'), 'uk', 'eng.france').france).toBeUndefined();
    expect(invited(changed(s, 'hungary', 'communist'), 'germany', 'ger.partners')).not.toHaveProperty('hungary');
    expect(invited(changed(s, 'hungary', 'fascist'), 'germany', 'ger.partners').hungary).toBe('axis');
  });

  it('does not bring the Spanish republic into the Axis', () => {
    const join = { type: 'join', faction: 'axis' } as const;
    expect(ruleOf(s, 'spain')).toBe('democratic');
    expect(carryOut({ ...s, factions: { ...s.factions, germany: 'axis' } }, w, 'spain', { effects: [join], days: 1, at: [0, 0], branch: 'political' } as never, []).factions.spain).toBeUndefined();
  });
});

describe('a country in disorder', () => {
  const { w, s } = start('world1936');
  const troubled = having(s, 'italy', { unrest: 400 });

  it('joins nobody and works on no plan to do so', () => {
    expect(apply(troubled, w, 'italy', { type: 'join', faction: 'axis' }, []).factions.italy).toBeUndefined();
    const planning = (state: CampaignState): CampaignState => ({ ...state, focus: { ...state.focus, italy: { ...state.focus.italy!, current: 'ita.pact', days: 3 } } });
    expect([isHeldUp(planning(troubled), w, 'italy'), isHeldUp(planning(s), w, 'italy')]).toEqual([true, false]);
    expect(days(planning(troubled), w, 3).state.focus.italy!.days).toBe(3);
  });

  it('brings down no government abroad', () => {
    const near = { ...having(s, 'germany', { unrest: 9999 }), tick: 800, influence: [{ by: 'germany', on: 'austria', since: 0 }] };
    expect(overthrowProblem(near, w, 'germany', 'austria')).toBe('disorder');
  });
});

describe('a new government', () => {
  it('is not excused for land that has come back', () => {
    const { w, s } = start('world1941');
    const land = Object.keys(s.owners).filter((id) => s.owners[id] === 'romania' && id !== capitalOf(w, 'romania')).slice(0, 2);
    const after = changeRule(takes(s, w, 'ussr', ...land), w, 'romania', 'democratic', 'coup', []);
    expect(areEnemies(after, 'romania', 'ussr')).toBe(false);
    expect(after.politics.romania!.lostThen).toBe(0);
  });

  it('that is the old one again counts as won over by nobody', () => {
    const { w, s } = start('world1936');
    const turned = (rule: Ideology) => ['germany', 'italy', 'japan'].reduce((state, side) => changed(state, side, rule), { ...s, factions: { uk: 'allies' } } as CampaignState);
    expect(hasWon(turned('neutral'), w, 'uk')).toBe(true);
    expect(hasWon(turned('fascist'), w, 'uk')).toBe(false);
  });

  it('has not won by taking the side of those who win', () => {
    const { w, s } = start('world1936');
    const joined: CampaignState = { ...changed(s, 'germany', 'democratic'), factions: { ...s.factions, uk: 'allies', germany: 'allies' }, winner: 'uk' };
    expect(sharesVictory(joined, w, 'germany')).toBe(false);
    expect(sharesVictory(joined, w, 'uk')).toBe(true);
    // But it has when it fought for that.
    const fought = declareWar(declareWar(joined, w, 'uk', 'italy', []), w, 'germany', 'italy', []);
    expect(areEnemies(fought, 'germany', 'italy')).toBe(true);
    expect(sharesVictory(fought, w, 'germany')).toBe(true);
  });
});

describe('a speaker', () => {
  it('offends the great powers with other ideas than those spoken for', () => {
    const { w, s } = start('world1936');
    const after = give(s, w, 'germany', { type: 'appoint', adviser: 'speaker.democratic' });
    const change = (side: string) => (after.trust[pairOf('germany', side)] ?? 0) - (s.trust[pairOf('germany', side)] ?? 0);
    expect([change('uk'), change('usa'), change('italy'), change('ussr')]).toEqual([0, 0, -5, -5]);
  });
});

describe('the computer', () => {
  it('leaves the governments of its friends alone, and of those who fight for their lives', () => {
    const { w, s } = start('world1939');
    const rich = { ...s.industry, uk: { ...s.industry.uk!, pool: { ...s.industry.uk!.pool, guns: 5000 } } };
    const near: CampaignState = { ...having(s, 'greece', { support: lean(49, 5, 4, 42) }), tick: 5000, industry: rich, influence: [{ by: 'uk', on: 'greece', since: 0 }], trust: { ...s.trust, [pairOf('uk', 'greece')]: 90 } };
    const coups = (state: CampaignState) => planPolitics(state, w, 'uk').filter(({ type }) => type === 'overthrow');
    expect(coups(near)).toEqual([{ type: 'overthrow', on: 'greece' }]);
    // On history's path nobody does so in the first years.
    expect(coups({ ...near, tick: 1600 })).toEqual([]);
    expect(coups({ ...near, tick: 1600, paths: { germany: 'east' } })).toHaveLength(1);
    expect(coups({ ...near, factions: { ...near.factions, uk: 'allies', greece: 'allies' } })).toEqual([]);
    expect(coups(declareWar(near, w, 'italy', 'greece', []))).toEqual([]);
    expect(areFriends(near, 'uk', 'greece')).toBe(false);
  });

  const joins = (state: CampaignState, w: World, side: string) => planPolitics(state, w, side).filter(({ type }) => type === 'join');
  const trusting = (state: CampaignState, a: string, b: string, trust = 25): CampaignState => ({ ...state, trust: { ...state.trust, [pairOf(a, b)]: trust } });

  it('goes with whichever great power has won a country over, not only with the leader', () => {
    const { w, s } = start('world1936');
    const allied = { ...s, factions: { ...s.factions, uk: 'allies', france: 'allies', germany: 'axis', italy: 'axis' } };
    for (const [by, side, rule, faction] of [['france', 'yugoslavia', 'democratic', 'allies'], ['uk', 'yugoslavia', 'democratic', 'allies'], ['italy', 'hungary', 'fascist', 'axis']] as const) {
      const turned = changed(allied, side, rule);
      expect(joins(trusting(turned, by, side), w, side), `${by} ${side}`).toEqual([{ type: 'join', faction }]);
      expect(joins(trusting(turned, by, side, 10), w, side), `${by} ${side}`).toEqual([]);
    }
  });

  it('has a great power with another government look for friends of its new kind, and win over its neighbors', () => {
    const { w, s } = start('world1936');
    // It has left the faction of its old kind.
    const { germany: _, ...factions } = s.factions;
    const allied: CampaignState = { ...s, factions: { ...factions, uk: 'allies', france: 'allies' } };
    const turned = changed(allied, 'germany', 'democratic');
    const [first] = planPolitics(turned, w, 'germany');
    expect(first).toMatchObject({ type: 'influence' });
    expect(ruleOf(turned, (first as { on: string }).on)).not.toBe('democratic');
    // It does one thing at a time. With enough campaigns abroad it turns to its new friends.
    let state = trusting(turned, 'france', 'germany');
    const orders: Order[] = [];
    for (let i = 0; i < 8; i++) {
      const [order] = planPolitics(state, w, 'germany');
      if (!order) break;
      orders.push(order);
      state = give(state, w, 'germany', order);
    }
    expect(orders).toContainEqual({ type: 'join', faction: 'allies' });
    expect(state.factions.germany).toBe('allies');
    // As it is, it does what the real one did.
    expect(joins(trusting(allied, 'france', 'germany', 60), w, 'germany')).toEqual([]);
  });

  it('goes on with a campaign when another neighbor becomes easier to win over', () => {
    const { w, s } = start('world1936');
    let state = changed(s, 'ussr', 'democratic');
    const act = (orders: Order[]) => { for (const order of orders) state = give(state, w, 'ussr', order); };
    for (let i = 0; i < 6; i++) act(planPolitics(state, w, 'ussr'));
    const courted = state.influence.filter(({ by }) => by === 'ussr').map(({ on }) => on);
    expect(courted).toHaveLength(3);
    // One of them raises more troops, and has more to say for itself than the next on the list.
    for (const on of courted) {
      const [unit] = state.units.filter(({ side }) => side === on);
      if (!unit) continue;
      const more = { ...state, units: [...state.units, ...[1, 2, 3].map((n) => ({ ...unit, id: `more-${on}-${n}` }))] };
      expect(planPolitics(more, w, 'ussr').filter((order) => order.type === 'influence' && order.stop), on).toEqual([]);
    }
  });

  it('passes over neighbors that cannot be won, and takes the next', () => {
    const { w, s } = start('world1941');
    let state = changed(s, 'ussr', 'democratic');
    for (let i = 0; i < 6; i++) for (const order of planPolitics(state, w, 'ussr')) state = give(state, w, 'ussr', order);
    const courted = state.influence.filter(({ by }) => by === 'ussr').map(({ on }) => on);
    // Hungary is an enemy.
    expect(courted).not.toContain('hungary');
    expect(courted).toContain('turkey');
  });

  it('leaves those out of the war who were of its kind all along, as the neutrals were', () => {
    const { w, s } = start('world1939');
    const near = trusting(declareWar({ ...s, tick: 400, factions: { ...s.factions, uk: 'allies', france: 'allies' } }, w, 'germany', 'poland', []), 'netherlands', 'uk');
    expect(joins(near, w, 'netherlands')).toEqual([]);
    expect(joins({ ...near, paths: { germany: 'east' } }, w, 'netherlands')).toEqual([]);
  });
});

describe('a focus', () => {
  it('for land that cannot be had is not worth what people think of it', () => {
    const { w, s } = start('world1939');
    const ready = { ...s, tick: 800, focus: { ...s.focus, ussr: { ...s.focus.ussr!, done: Object.keys(w.rules.focuses[w.scenario.focuses!.ussr!.tree]!).filter((id) => !['sov.karelia', 'sov.bessarabia'].includes(id)) } } };
    const shielded = { ...ready, owners: { ...ready.owners, viipuri: 'sweden', kishinev: 'hungary' } };
    expect([focusStatus(shielded, w, 'ussr', 'sov.karelia'), focusStatus(shielded, w, 'ussr', 'sov.bessarabia')]).toEqual(['pointless', 'pointless']);
    expect(focusStatus(ready, w, 'ussr', 'sov.karelia')).not.toBe('pointless');
  });

  it('for another government does not show where only the war counts', () => {
    for (const id of ['barbarossa', 'overlord', 'grandCampaign']) {
      const w = worldOf(id);
      for (const side of ['germany', 'ussr']) {
        if (!w.scenario.focuses?.[side]) continue;
        const left = [...stillPossible(w, side)];
        for (const dead of ['ger.caution', 'ger.constitution', 'sov.arrestsStop', 'sov.ballot', 'sov.assembly']) expect(left, `${id} ${side}`).not.toContain(dead);
        expect(left.length).toBeGreaterThan(5);
      }
    }
  });
});
