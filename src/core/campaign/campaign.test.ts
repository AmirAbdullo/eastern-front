import { describe, expect, it } from 'vitest';
import { advance } from './advance';
import { forecast } from './combat';
import { applyOrder } from './orders';
import { findRoute } from './route';
import { give, holding, idsIn, pass, placed, testRules, testWorld } from './testWorld';
import { FULL_ORG, type CampaignState, type World } from './types';
import {
  areEnemies, areFriends, armyIn, createCampaign, dayOf, hourOf, sharesVictory, suppliedProvinces, trainingProblem,
} from './world';

const begin = (...args: Parameters<typeof testWorld>): { w: World; s: CampaignState } => {
  const w = testWorld(...args);
  return { w, s: createCampaign(w) };
};
const go = (w: World, s: CampaignState, from: string, to: string) =>
  give(w, s, s.holders[from]!, { type: 'move', unitIds: idsIn(s, from), to });

describe('setting up', () => {
  it('puts everybody in place, at full strength, in a state that survives JSON', () => {
    const { s } = begin({ redCity: { foot: 2 } });
    expect(s.owners.middle).toBe('blue');
    expect(idsIn(s, 'redCity')).toEqual(['red-foot-1', 'red-foot-2']);
    expect(s.units[0]).toMatchObject({ hp: 10, org: FULL_ORG, path: [] });
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });

  it('refuses maps where a neighbor does not agree, also on the distance', () => {
    const w = testWorld({});
    for (const neighbors of [{ redField: 100 }, { redField: 100, middle: 90 }] as Record<string, number>[]) {
      const provinces = { ...w.scenario.provinces, redWood: { ...w.scenario.provinces.redWood!, neighbors } };
      expect(() => createCampaign({ ...w, scenario: { ...w.scenario, provinces } })).toThrow(/redWood/);
    }
  });

  it('refuses a war or a faction with somebody who is not there', () => {
    expect(() => createCampaign(testWorld({}, {}, { wars: [['red', 'green']] }))).toThrow(/not in it/);
    expect(() => createCampaign(testWorld({}, {}, { factions: { green: 'x' } }))).toThrow(/not in it/);
  });
});

describe('time', () => {
  it('runs in ticks of six hours', () => {
    const { w, s } = begin({});
    expect([dayOf(w, 0), hourOf(w, 0), hourOf(w, 3), dayOf(w, 3), dayOf(w, 4)])
      .toEqual(['1941-01-01', 0, 18, '1941-01-01', '1941-01-02']);
    expect(pass(w, s, 31).state.tick).toBe(124);
  });

  it('leads from the same state to the same future', () => {
    const { w, s } = begin({ redField: { foot: 3, gun: 1, wing: 1 }, middle: { foot: 3 } });
    const play = () => pass(w, go(w, s, 'redField', 'middle'), 20);
    expect(play()).toEqual(play());
    const other = pass(w, { ...go(w, s, 'redField', 'middle'), seed: 99 }, 20);
    expect(other.state.units).not.toEqual(play().state.units);
  });

  it('does not change the state it is given', () => {
    const { w, s } = begin({ redField: { foot: 3 }, middle: { foot: 1 } });
    const copy = structuredClone(s);
    pass(w, go(w, s, 'redField', 'middle'), 10);
    expect(s).toEqual(copy);
  });
});

describe('marching', () => {
  it('takes as long as the way is, and longer in enemy country', () => {
    const { w, s } = begin({ redCity: { foot: 1 }, redField: { fast: 1 } });
    const marching = go(w, s, 'redCity', 'redField');
    expect(idsIn(pass(w, marching, 3).state, 'redCity')).toHaveLength(1);
    expect(idsIn(pass(w, marching, 4).state, 'redField')).toHaveLength(2);
    const raid = go(w, s, 'redField', 'middle');
    expect(pass(w, raid, 3).state.owners.middle).toBe('blue');
    const { state, events } = pass(w, raid, 4);
    expect(state.owners.middle).toBe('red');
    expect(events).toContainEqual({ type: 'captured', side: 'red', from: 'redField', province: 'middle' });
  });

  it('goes on to a far place by itself, and stops when told to', () => {
    const { w, s } = begin({ redCity: { fast: 1 } });
    const far = go(w, s, 'redCity', 'blueField');
    expect(far.units[0]!.path).toEqual(['redField', 'middle', 'blueField']);
    expect(pass(w, far, 10).state.owners).toMatchObject({ middle: 'red', blueField: 'red' });
    const halted = give(w, pass(w, far, 1).state, 'red', { type: 'halt', unitIds: idsIn(s, 'redCity') });
    expect(idsIn(pass(w, halted, 10).state, 'redCity')).toHaveLength(1);
  });

  it('keeps what it has covered when the next province stays the same', () => {
    const { w, s } = begin({ redCity: { foot: 1 } });
    const on = pass(w, go(w, s, 'redCity', 'redField'), 2).state;
    expect(go(w, on, 'redCity', 'redWood').units[0]!.covered).toBe(on.units[0]!.covered);
  });

  it('avoids provinces with an enemy army when there is a way around', () => {
    const { w, s } = begin({ middle: { foot: 1 } });
    const others = holding(w, s, 'red', 'middle', 'blueWood');
    expect(findRoute(others, w, 'red', 'redField', 'blueWood')).toEqual(['middle', 'blueWood']);
    expect(findRoute(s, w, 'red', 'redCity', 'redWood')).toEqual(['redField', 'redWood']);
  });

  it('is refused for units of somebody else, unknown provinces and wings alone over enemy land', () => {
    const { w, s } = begin({ redField: { foot: 1, wing: 1 }, middle: { foot: 1 } });
    const move = (side: string, unitIds: string[], to: string) => () => applyOrder(s, w, side, { type: 'move', unitIds, to });
    expect(move('blue', ['red-foot-1'], 'redCity')).toThrow();
    expect(move('red', ['red-foot-1'], 'atlantis')).toThrow();
    expect(move('red', [], 'redCity')).toThrow();
    expect(move('red', ['red-wing-1'], 'middle')().state.units.find(({ id }) => id === 'red-wing-1')!.path).toEqual([]);
  });

  it('crosses the sea at the pace of ships, and only lands where a side can', () => {
    const w = testWorld({ redCity: { foot: 1 } }, {}, { landings: ['blue'] });
    const { redCity, blueCity } = w.scenario.provinces;
    const provinces = {
      ...w.scenario.provinces,
      redCity: { ...redCity!, neighbors: { ...redCity!.neighbors, blueCity: 100 }, sea: ['blueCity'] },
      blueCity: { ...blueCity!, neighbors: { ...blueCity!.neighbors, redCity: 100 }, sea: ['redCity'] },
    };
    const sea = { ...w, scenario: { ...w.scenario, provinces } };
    const s = createCampaign(sea);
    expect(findRoute(s, sea, 'red', 'redCity', 'blueCity')).toEqual(['redField', 'middle', 'blueField', 'blueCity']);
    expect(findRoute(s, sea, 'blue', 'blueCity', 'redCity')).toEqual(['redCity']);
    const friends = holding(sea, s, 'red', 'blueCity');
    expect(idsIn(pass(sea, go(sea, friends, 'redCity', 'blueCity'), 2).state, 'blueCity')).toHaveLength(1);
  });
});

describe('battles', () => {
  it('last for days, and the winner moves in', () => {
    const { w, s } = begin({ redField: { foot: 3, fast: 2 }, middle: { foot: 2 } });
    const attack = go(w, s, 'redField', 'middle');
    const early = pass(w, attack, 1);
    expect(early.events[0]).toEqual({ type: 'battleStarted', province: 'middle', attacker: 'red', defender: 'blue' });
    expect(early.state.battles.middle).toMatchObject({ attacker: 'red', defender: 'blue', since: 1 });
    expect(early.state.owners.middle).toBe('blue');
    const late = pass(w, attack, 25);
    const ended = late.events.find((event) => event.type === 'battleEnded');
    expect(ended).toMatchObject({ province: 'middle', won: true });
    expect(late.state.owners.middle).toBe('red');
    expect(late.state.battles).toEqual({});
    // Beaten, not destroyed: they fell back to a neighbor.
    expect(late.state.units.filter(({ side }) => side === 'blue').map(({ province }) => province)).toEqual(['blueField', 'blueField']);
  });

  it('end when a tired attacker breaks off', () => {
    const { w, s } = begin({ redField: { foot: 1 }, middle: { foot: 3 } });
    const { state, events } = pass(w, go(w, s, 'redField', 'middle'), 20);
    expect(events.find((event) => event.type === 'battleEnded')).toMatchObject({ won: false });
    expect(state.owners.middle).toBe('blue');
    expect(state.units.find(({ side }) => side === 'red')).toMatchObject({ province: 'redField', path: [] });
  });

  it('cost both sides strength and organization', () => {
    const { w, s } = begin({ redField: { foot: 2 }, middle: { foot: 2 } });
    const { state } = pass(w, go(w, s, 'redField', 'middle'), 3);
    for (const unit of state.units) {
      expect(unit.org).toBeLessThan(FULL_ORG);
      expect(unit.hp).toBeLessThan(10);
    }
    expect(state.battles.middle!.attackerLoss).toBeCloseTo(20 - armyIn(state, 'redField').reduce((sum, { hp }) => sum + hp, 0));
  });

  it('destroy whoever has nowhere to fall back to', () => {
    const { w, s } = begin({ redCity: { foot: 1 }, redField: { foot: 3, fast: 2 }, middle: { foot: 1 } });
    const cut = placed(holding(w, s, 'red', 'blueField', 'blueWood'), 'redCity', 'blueField');
    const { state, events } = pass(w, go(w, cut, 'redField', 'middle'), 15);
    expect(events).toContainEqual(expect.objectContaining({ type: 'trapped', side: 'blue', by: 'red', province: 'middle', units: 1 }));
    expect(state.units.some(({ side }) => side === 'blue')).toBe(false);
  });

  it('go better from two sides, on open ground and with wings, and worse without supply', () => {
    const { w, s } = begin({
      redField: { foot: 4 }, redWood: { foot: 4, wing: 1 }, middle: { foot: 6 }, blueField: { fast: 4 }, blueWood: { foot: 2 },
    });
    const at = (...provinces: string[]) => provinces.flatMap((id) => armyIn(s, id));
    const ground = (list: typeof s.units) => list.filter(({ type }) => type !== 'wing');
    const lean = (attackers: typeof s.units, province = 'middle', state = s) =>
      forecast(state, w, attackers, armyIn(state, province), province).balance;
    const four = at('redField');
    expect(lean(ground(at('redField', 'redWood')))).toBeGreaterThan(lean(four));
    expect(lean(at('redWood'))).toBeGreaterThan(lean(ground(at('redWood'))));
    const two = armyIn(s, 'blueWood');
    const open = forecast(s, w, four, two, 'blueField').balance;
    expect(open).toBeGreaterThan(forecast(s, w, four, two, 'blueWood').balance);
    const cut = holding(w, s, 'blue', 'redCity');
    expect(lean(four, 'middle', cut)).toBeLessThan(lean(four));
  });

  it('get help from wings as far away as the rules say', () => {
    const losses = (airRange: number) => {
      const { w, s } = begin({ redCity: { wing: 1 }, redField: { foot: 3 }, middle: { foot: 3 } }, { combat: { ...testRules.combat, airRange } });
      return pass(w, go(w, s, 'redField', 'middle'), 1).state.battles.middle!.defenderLoss;
    };
    // It is two provinces from the city to the battle.
    expect(losses(2)).toBeGreaterThan(losses(1) * 1.1);
  });

  it('cannot be started by a side that is surprised, which also defends badly', () => {
    const surprised = { side: 'blue', hp: 8, org: 50, until: '1941-01-15' };
    const { w, s } = begin({ redField: { foot: 1 }, middle: { foot: 4 } }, {}, { surprised });
    expect(armyIn(s, 'middle')[0]).toMatchObject({ hp: 8, org: 50 });
    const attack = go(w, s, 'middle', 'redField');
    expect(pass(w, attack, 13).state.battles).toEqual({});
    expect(pass(w, attack, 15).state.battles.redField).toBeDefined();
    const later = { ...s, tick: 100 };
    const odds = (state: CampaignState) => forecast(state, w, armyIn(s, 'redField'), armyIn(s, 'middle'), 'middle').balance;
    expect(odds(s)).toBeGreaterThan(odds(later));
  });
});

describe('friends', () => {
  const allies = {
    sides: ['red', 'blue', 'green'], factions: { red: 'us', green: 'us' },
    wars: [['red', 'blue'], ['blue', 'green']] as const,
  };

  it('share their land, their supply and the victory', () => {
    const { w, s } = begin({ redField: { foot: 1 } }, {}, allies);
    const mixed = holding(w, holding(w, s, 'green', 'middle'), 'red', 'blueWood');
    expect(areFriends(mixed, 'red', 'green') && !areEnemies(mixed, 'red', 'green')).toBe(true);
    expect(suppliedProvinces(mixed, w, 'red').has('blueWood')).toBe(true);
    expect(idsIn(pass(w, go(w, mixed, 'redField', 'middle'), 4).state, 'middle')).toHaveLength(1);
    expect(sharesVictory({ ...mixed, winner: 'red' }, w, 'green')).toBe(true);
    expect(sharesVictory({ ...mixed, winner: 'red' }, w, 'blue')).toBe(false);
  });

  it('give liberated land back', () => {
    const { w, s } = begin({ redField: { fast: 1 } }, {}, allies);
    const { state } = pass(w, go(w, { ...s, homes: { ...s.homes, middle: 'green' } }, 'redField', 'middle'), 5);
    expect(state.owners.middle).toBe('green');
  });
});

describe('supply', () => {
  it('comes from home cities over own provinces, and units wither without it', () => {
    const { w, s } = begin({ blueWood: { foot: 1 }, redCity: { foot: 1 } });
    const cut = holding(w, s, 'red', 'middle', 'blueField');
    expect(suppliedProvinces(cut, w, 'blue')).toEqual(new Set(['blueCity']));
    const { state } = pass(w, cut, 4);
    expect(armyIn(state, 'blueWood')[0]!.hp).toBeCloseTo(6);
    expect(armyIn(state, 'blueWood')[0]!.org).toBeCloseTo(60);
    expect(armyIn(state, 'redCity')[0]).toMatchObject({ hp: 10, org: 100 });
  });

  it('lets units recover, half as fast far from home', () => {
    const { w, s } = begin({ redCity: { foot: 1 }, redField: { foot: 1 } });
    const weak = { ...s, units: s.units.map((unit) => ({ ...unit, hp: 5, org: 20 })) };
    const tired = placed(holding(w, weak, 'red', 'middle'), 'redField', 'middle');
    const { state } = pass(w, tired, 4);
    expect([armyIn(state, 'redCity')[0]!.org, armyIn(state, 'middle')[0]!.org]).toEqual([60, 40]);
    expect([armyIn(state, 'redCity')[0]!.hp, armyIn(state, 'middle')[0]!.hp]).toEqual([7, 6]);
  });
});

describe('training', () => {
  it('trains units at home, which are ready after some days', () => {
    const { w, s } = begin({});
    const training = give(w, s, 'red', { type: 'train', region: 'redCity', unitType: 'foot' });
    expect(training.industry.red!.pool).toEqual({ ...s.industry.red!.pool, arms: s.industry.red!.pool.arms! - 3 });
    expect(idsIn(pass(w, training, 9).state, 'redCity')).toEqual([]);
    const { state, events } = pass(w, training, 10);
    expect(events).toContainEqual({ type: 'arrived', side: 'red', region: 'redCity', unitType: 'foot' });
    expect(armyIn(state, 'redCity')[0]).toMatchObject({ id: 'red-foot-1', hp: 10, path: [] });
    expect(state.training).toEqual([]);
  });

  it('says why a city cannot train', () => {
    const { w, s } = begin({});
    const rich = { ...holding(w, s, 'red', 'middle'), industry: { ...s.industry, blue: { ...s.industry.blue!, pool: { arms: 2, engines: 9 } } } };
    expect(trainingProblem(rich, w, 'red', 'redField', 'foot')).toBe('notHome');
    expect(trainingProblem(rich, w, 'red', 'middle', 'foot')).toBe('notHome');
    expect(trainingProblem(rich, w, 'blue', 'blueCity', 'foot')).toBe('equipment');
    const order = { type: 'train', region: 'redCity', unitType: 'foot' } as const;
    const full = give(w, rich, 'red', order, order);
    expect(trainingProblem(full, w, 'red', 'redCity', 'foot')).toBe('busy');
    expect(() => give(w, full, 'red', order)).toThrow(/busy/);
  });

  it('and supply come from cities that got their factories later, too', () => {
    const { w, s } = begin({ redWood: { foot: 1 } });
    // Only the wood is left of red's country, and nothing was made there at the start.
    const last = holding(w, s, 'blue', 'redCity', 'redField');
    expect(trainingProblem(last, w, 'red', 'redWood', 'foot')).toBe('notHome');
    expect(suppliedProvinces(last, w, 'red').size).toBe(0);
    const built = { ...last, factories: { ...last.factories, redWood: 2 } };
    expect(trainingProblem(built, w, 'red', 'redWood', 'foot')).toBeNull();
    expect(suppliedProvinces(built, w, 'red')).toEqual(new Set(['redWood']));
    // What was known about the land before is not mixed up with it.
    expect(suppliedProvinces(last, w, 'red').size).toBe(0);
  });

  it('stops where the enemy marches in', () => {
    const { w, s } = begin({ redField: { fast: 1 } });
    const training = give(w, s, 'blue', { type: 'train', region: 'middle', unitType: 'fast' });
    expect(pass(w, go(w, training, 'redField', 'middle'), 5).state.training).toEqual([]);
  });
});

describe('winning', () => {
  it('ends the campaign when a side holds its goals', () => {
    const { w, s } = begin({ blueField: { foot: 1 } }, {}, {});
    const close = { ...holding(w, s, 'red', 'blueField'), units: s.units.map((unit) => ({ ...unit, side: 'red' })) };
    const attack = give(w, close, 'red', { type: 'move', unitIds: idsIn(s, 'blueField'), to: 'blueCity' });
    const { state, events } = pass(w, attack, 10);
    expect(state.winner).toBe('red');
    expect(events.at(-1)).toEqual({ type: 'won', side: 'red' });
    expect(advance(state, w).state).toBe(state);
    expect(() => give(w, state, 'red', { type: 'halt', unitIds: idsIn(state, 'blueCity') })).toThrow(/over/);
  });

  it('goes to whoever held out on the last day', () => {
    const { w, s } = begin({}, {}, { deadline: { date: '1941-01-10', winner: 'blue' } });
    expect(pass(w, s, 8).state.winner).toBeNull();
    expect(pass(w, s, 9).state.winner).toBe('blue');
  });
});

describe('a beaten pocket', () => {
  it('gives itself up when nobody around it has supply', () => {
    // Red stands on both sides of the middle, so blue in the middle is cut off.
    const { w, s } = begin({ redCity: { foot: 1 }, redField: { foot: 5 }, middle: { foot: 1 } });
    const cut = placed(holding(w, s, 'red', 'blueField', 'blueWood'), 'redCity', 'blueField');
    const { events } = pass(w, go(w, cut, 'redField', 'middle'), 20);
    expect(events).toContainEqual(expect.objectContaining({ type: 'trapped', side: 'blue', by: 'red', province: 'middle', units: 1 }));
  });

  it('does so even with a province of its own next door, when that is cut off as well', () => {
    const { regions } = testWorld({}).scenario;
    const poor = { ...regions, middle: { home: 'blue' } };
    const { w, s } = begin({ redCity: { foot: 1 }, redField: { foot: 5 }, middle: { foot: 1 } }, {}, { regions: poor });
    const beaten = (state: CampaignState) => pass(w, go(w, state, 'redField', 'middle'), 20);
    const cut = beaten(placed(holding(w, s, 'red', 'blueField'), 'redCity', 'blueField'));
    expect(cut.events).toContainEqual(expect.objectContaining({ type: 'trapped', side: 'blue', by: 'red', province: 'middle', units: 1 }));
    // With a way to a city, it gets away.
    const { state, events } = beaten(s);
    expect(events.some(({ type }) => type === 'trapped')).toBe(false);
    expect(state.units.filter(({ side }) => side === 'blue')).toHaveLength(1);
  });
});
