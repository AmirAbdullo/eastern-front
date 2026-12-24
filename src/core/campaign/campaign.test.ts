import { describe, expect, it } from 'vitest';
import type { Ruleset } from '../types';
import { applyCampaignAction } from './actions';
import { clash, forecastClash } from './clash';
import { attackTargets, marchReach } from './march';
import type {
  CampaignAction, CampaignRules, CampaignScenario, CampaignState, RegionDef, World,
} from './types';
import {
  armyIn, createCampaign, income, sharesVictory, suppliedRegions, trainingProblem,
} from './world';

const battle: Ruleset = {
  terrain: {
    open: { moveCost: { any: 1 }, cover: {}, assault: {} },
    fort: { moveCost: { any: 1 }, cover: { any: 1 }, assault: {}, antiAir: 5 },
  },
  unitTypes: {
    foot: { moveClass: 'any', cost: 3, movement: 1, hp: 10, attack: 4, defense: 4, range: [1, 1] },
    fast: { moveClass: 'any', cost: 6, movement: 1, hp: 10, attack: 6, defense: 5, range: [1, 1] },
    gun: { moveClass: 'any', cost: 5, movement: 1, hp: 10, attack: 6, defense: 1, range: [2, 3] },
    wing: { moveClass: 'air', cost: 4, movement: 0, hp: 10, attack: 4, defense: 0, range: [0, 0], air: true },
  },
  combat: { baseDamage: 3, luck: 0.2, weakest: 0.5, breakAt: 0.5, trappedLoss: 2, groundFire: 1 },
};
const rules: CampaignRules = {
  battle,
  movement: { foot: 2, fast: 4, gun: 2, wing: 3 },
  enterOwn: 1, enterEnemy: 2, enterSea: 2, stackLimit: 4, wingLimit: 2, trainLimit: 2, capturedOutput: 0.5,
  restHp: 2, hungerHp: 3,
  clash: { giveWay: 0.5, inCover: 1, confusion: 0, flak: 1, openGround: 'open' },
  battlefield: {
    smallest: [9, 7], largest: [13, 9], turns: 6, giveWay: 0.5, flagGround: 'fort',
    ground: { fort: [{ terrain: 'fort', share: 0.3, size: 4 }] },
  },
};

/**
 *   redCity - redField - middle - blueField - blueCity
 *                 \      /    \      /
 *                  redWood    blueWood
 */
function world(armies: CampaignScenario['armies'], change: Partial<CampaignRules> = {}): World {
  const region = (home: string, neighbors: string, output = 0, terrain = 'open') => ({
    home, terrain, output, neighbors: neighbors.split(' '),
  });
  return {
    rules: { ...rules, ...change },
    scenario: {
      id: 'test',
      sides: ['red', 'blue'],
      startDate: '1941-01-01',
      daysPerTurn: 7,
      goals: { red: ['blueCity'], blue: ['redCity'] },
      regions: {
        redCity: region('red', 'redField', 5),
        redField: region('red', 'redCity middle redWood'),
        redWood: region('red', 'redField middle'),
        middle: region('blue', 'redField redWood blueField blueWood', 3),
        blueField: region('blue', 'middle blueWood blueCity'),
        blueWood: region('blue', 'middle blueField', 0, 'fort'),
        blueCity: region('blue', 'blueField', 7),
      },
      armies,
    },
  };
}

const ids = (state: CampaignState, region: string) => armyIn(state, region).map((unit) => unit.id);
const play = (w: World, state: CampaignState, ...actions: CampaignAction[]) =>
  actions.reduce((s, action) => applyCampaignAction(s, w, action).state, state);
const end: CampaignAction = { type: 'endTurn' };

describe('setting up', () => {
  it('gives every region to its home side and the first side its income', () => {
    const w = world({ redCity: { foot: 2 } });
    const state = createCampaign(w);
    expect(state.owners.middle).toBe('blue');
    expect(state.points).toEqual({ red: 5, blue: 0 });
    expect(ids(state, 'redCity')).toEqual(['red-foot-1', 'red-foot-2']);
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  });

  it('refuses maps where a neighbor does not agree', () => {
    const w = world({});
    const regions = { ...w.scenario.regions, redWood: { ...w.scenario.regions.redWood!, neighbors: ['redField'] } };
    expect(() => createCampaign({ ...w, scenario: { ...w.scenario, regions } })).toThrow(/redWood/);
  });

  it('refuses an army over the limit', () => {
    expect(() => createCampaign(world({ redCity: { foot: 5 } }))).toThrow(/too big/);
  });
});

describe('marching', () => {
  it('goes further through own regions than through enemy ones', () => {
    const w = world({ redCity: { foot: 1 }, redField: { foot: 1 } });
    const state = createCampaign(w);
    const from = (region: string) => [...marchReach(state, w, armyIn(state, region)).keys()].sort();
    expect(from('redCity')).toEqual(['redCity', 'redField', 'redWood']);
    expect(from('redField')).toEqual(['middle', 'redCity', 'redField', 'redWood']);
  });

  it('takes every empty enemy region on the way', () => {
    const w = world({ redField: { fast: 1 } });
    const state = createCampaign(w);
    const { state: after, events } = applyCampaignAction(state, w, {
      type: 'march', unitIds: ids(state, 'redField'), to: 'blueField',
    });
    expect([after.owners.middle, after.owners.blueField]).toEqual(['red', 'red']);
    expect(events.map((event) => event.type)).toEqual(['marched', 'captured', 'captured']);
    expect(armyIn(after, 'blueField')[0]).toMatchObject({ movesLeft: 0 });
  });

  it('moves together at the pace of the slowest', () => {
    const w = world({ redField: { fast: 1, foot: 1 } });
    const state = createCampaign(w);
    expect(marchReach(state, w, armyIn(state, 'redField')).has('blueField')).toBe(false);
  });

  it('cannot enter a region with an enemy army, stop in a full one, or go past the first', () => {
    const w = world({ redField: { foot: 1 }, redWood: { foot: 4 }, middle: { foot: 1 } });
    const state = createCampaign(w);
    const unitIds = ids(state, 'redField');
    for (const to of ['middle', 'redWood', 'blueField', 'redField']) {
      expect(() => play(w, state, { type: 'march', unitIds, to })).toThrow(/cannot march/);
    }
  });

  it('refuses the other side, unknown units and units from two regions', () => {
    const w = world({ redField: { foot: 1 }, redCity: { foot: 1 }, blueCity: { foot: 1 } });
    const state = createCampaign(w);
    const march = (unitIds: string[]) => () => play(w, state, { type: 'march', unitIds, to: 'redWood' });
    expect(march(ids(state, 'blueCity'))).toThrow();
    expect(march(['nobody'])).toThrow();
    expect(march([])).toThrow();
    expect(march(['red-foot-1', 'red-foot-2'])).toThrow(/same region/);
  });
});

describe('clashes', () => {
  let made = 0;
  /** Ids have to differ between the armies, as they do in a campaign. */
  const men = (count: number, type = 'foot', hp = 10) =>
    Array.from({ length: count }, () => ({ id: `${type}${made++}`, type, hp }));

  it('are won by the bigger army, and cost it less', () => {
    const odds = forecastClash(rules, men(4), men(2), 'open');
    expect(odds.win).toBeGreaterThan(0.95);
    expect(odds.attackerLoss).toBeLessThan(odds.defenderLoss);
    expect(forecastClash(rules, men(2), men(4), 'open').win).toBeLessThan(0.05);
  });

  it('are harder against good cover', () => {
    const open = forecastClash(rules, men(4), men(4), 'open').win;
    expect(forecastClash(rules, men(4), men(4), 'fort').win).toBeLessThan(open - 0.2);
  });

  it('spare guns as long as others stand in front of them', () => {
    const defenders = [...men(3), ...men(1, 'gun')];
    const result = clash(rules, men(2), defenders, 'open', 5);
    expect(result.defenders.find((unit) => unit.type === 'gun')?.hp).toBe(10);
  });

  it('give the same result from the same seed', () => {
    const [red, blue] = [men(3), men(3)];
    expect(clash(rules, red, blue, 'open', 9)).toEqual(clash(rules, red, blue, 'open', 9));
  });
});

describe('attacking', () => {
  const attack = (w: World, seed = 1) => {
    const state = createCampaign(w, seed);
    const unitIds = ids(state, 'redField');
    return { before: state, ...applyCampaignAction(state, w, { type: 'attack', unitIds, region: 'middle' }) };
  };

  it('moves the winners in and drives the losers back', () => {
    const { state, events } = attack(world({ redField: { fast: 4 }, middle: { foot: 2 } }));
    expect(state.owners.middle).toBe('red');
    expect(armyIn(state, 'middle').every((unit) => unit.side === 'red')).toBe(true);
    expect(armyIn(state, 'redField')).toEqual([]);
    const survivors = state.units.filter((unit) => unit.side === 'blue');
    expect(survivors.length).toBeGreaterThan(0);
    expect(survivors.every((unit) => ['blueField', 'blueWood'].includes(unit.region))).toBe(true);
    expect(events[0]).toMatchObject({ type: 'clashed', won: true, trapped: 0 });
  });

  it('leaves the losers where they came from', () => {
    const { state, events } = attack(world({ redField: { foot: 1 }, middle: { fast: 4 } }));
    expect(state.owners.middle).toBe('blue');
    expect(armyIn(state, 'middle')).toHaveLength(4);
    expect(events).toHaveLength(1);
  });

  it('destroys an army that has nowhere to fall back to', () => {
    const w = world({ redField: { fast: 4 }, middle: { foot: 2 } });
    const start = createCampaign(w);
    const surrounded = { ...start, owners: { ...start.owners, blueField: 'red', blueWood: 'red' } };
    const { state, events } = applyCampaignAction(surrounded, w, {
      type: 'attack', unitIds: ids(start, 'redField'), region: 'middle',
    });
    expect(state.units.some((unit) => unit.side === 'blue')).toBe(false);
    expect((events[0] as { trapped: number }).trapped).toBeGreaterThan(0);
  });

  it('never pushes more units into a region than it holds', () => {
    const w = world({ redField: { fast: 4 }, middle: { foot: 4 }, blueField: { foot: 3 }, blueWood: { foot: 4 } });
    for (let seed = 0; seed < 20; seed++) {
      const { state } = attack(w, seed);
      for (const region of Object.keys(state.owners)) {
        expect(armyIn(state, region).length).toBeLessThanOrEqual(4);
      }
    }
  });

  it('needs a neighbor with an enemy army and enough march points', () => {
    const w = world({ redField: { foot: 1 }, middle: { foot: 1 } });
    const state = createCampaign(w);
    expect(attackTargets(state, w, armyIn(state, 'redField'))).toEqual(['middle']);
    const tired = state.units.map((unit) => ({ ...unit, movesLeft: 1 }));
    expect(attackTargets(state, w, tired.filter((unit) => unit.side === 'red'))).toEqual([]);
    expect(() => play(w, state, { type: 'attack', unitIds: ids(state, 'redField'), region: 'blueField' })).toThrow();
  });
});

describe('supply', () => {
  it('needs a chain of own regions to a city the side started with', () => {
    const w = world({});
    const { owners } = createCampaign(w);
    expect(suppliedRegions(owners, w, 'red')).toEqual(new Set(['redCity', 'redField', 'redWood']));
    // Red holds the city in the middle, but it is not a red city, and the way home is cut.
    const cut = { ...owners, middle: 'red', redField: 'blue' };
    expect(suppliedRegions(cut, w, 'red')).toEqual(new Set(['redCity']));
  });

  it('starves cut-off units each turn until they are gone', () => {
    const w = world({ redWood: { foot: 1 } });
    const start = createCampaign(w);
    let state: CampaignState = { ...start, owners: { ...start.owners, redField: 'blue' } };
    const hp: (number | undefined)[] = [];
    for (let i = 0; i < 4; i++) {
      state = play(w, state, end, end);
      hp.push(armyIn(state, 'redWood')[0]?.hp);
    }
    expect(hp).toEqual([7, 4, 1, undefined]);
  });

  it('heals supplied units that rest, up to full HP', () => {
    const w = world({ redField: { foot: 2 } });
    const start = createCampaign(w);
    const hurt = { ...start, units: start.units.map((unit) => ({ ...unit, hp: 7 })) };
    const moved = play(w, hurt, { type: 'march', unitIds: ['red-foot-1'], to: 'redWood' }, end, end);
    expect(moved.units.map((unit) => unit.hp)).toEqual([7, 9]);
    expect(play(w, moved, end, end).units.map((unit) => unit.hp)).toEqual([9, 10]);
  });
});

describe('production', () => {
  it('pays for a unit now and delivers it next turn, ready to march', () => {
    const w = world({});
    const ordered = play(w, createCampaign(w), { type: 'train', region: 'redCity', unitType: 'foot' });
    expect(ordered.points.red).toBe(2);
    expect(ordered.units).toEqual([]);
    const next = play(w, ordered, end, end);
    expect(armyIn(next, 'redCity')).toMatchObject([{ id: 'red-foot-1', hp: 10, movesLeft: 2 }]);
    expect(next.points.red).toBe(7);
  });

  it('only happens in home cities with points, room and a free slot', () => {
    const w = world({ redCity: { foot: 3 } });
    const start = createCampaign(w);
    const rich = { ...start, points: { red: 99, blue: 99 }, owners: { ...start.owners, middle: 'red' } };
    const problem = (state: CampaignState, region: string) => trainingProblem(state, w, 'red', region, 'foot');
    expect(problem(rich, 'redField')).toBe('notHome');
    expect(problem(rich, 'middle')).toBe('notHome');
    expect(problem({ ...rich, points: { red: 2, blue: 0 } }, 'redCity')).toBe('points');
    const one = play(w, rich, { type: 'train', region: 'redCity', unitType: 'foot' });
    expect(problem(one, 'redCity')).toBe('full');
    expect(() => play(w, one, { type: 'train', region: 'redCity', unitType: 'foot' })).toThrow();
    const empty = { ...rich, units: [] };
    const order: CampaignAction = { type: 'train', region: 'redCity', unitType: 'foot' };
    expect(problem(play(w, empty, order, order), 'redCity')).toBe('busy');
  });

  it('is lost with the city, and pays a conqueror half', () => {
    const w = world({ redField: { foot: 1 } });
    const start = { ...createCampaign(w), activeSide: 'blue', points: { red: 0, blue: 9 } };
    const ordered = play(w, start, { type: 'train', region: 'middle', unitType: 'foot' });
    const taken = play(w, { ...ordered, activeSide: 'red' }, { type: 'march', unitIds: ['red-foot-1'], to: 'middle' });
    expect(taken.training).toEqual([]);
    expect(income(taken, w, 'red')).toBe(5 + 1);
    expect(income(taken, w, 'blue')).toBe(7);
  });

  it('keeps new units waiting while an army fills the city', () => {
    const w = world({ redField: { foot: 4 } });
    const ordered = play(w, createCampaign(w), { type: 'train', region: 'redCity', unitType: 'foot' });
    const full = play(w, ordered, { type: 'march', unitIds: ids(ordered, 'redField'), to: 'redCity' }, end, end);
    expect(armyIn(full, 'redCity')).toHaveLength(4);
    const left = play(w, full, { type: 'march', unitIds: ['red-foot-1'], to: 'redField' }, end, end);
    expect(armyIn(left, 'redCity')).toHaveLength(4);
    expect(left.training).toEqual([]);
  });
});

describe('winning', () => {
  it('happens the moment a side takes its goal, and stops the campaign', () => {
    const w = world({ blueField: { foot: 1 } });
    const start = createCampaign(w);
    const near = { ...start, units: start.units.map((unit) => ({ ...unit, side: 'red' })), owners: { ...start.owners, blueField: 'red' } };
    const { state, events } = applyCampaignAction(near, w, { type: 'march', unitIds: ids(near, 'blueField'), to: 'blueCity' });
    expect(state.winner).toBe('red');
    expect(events.at(-1)).toEqual({ type: 'won', side: 'red' });
    expect(() => play(w, state, end)).toThrow(/over/);
  });

  it('takes every goal, not just one', () => {
    const w = withScenario(world({ blueField: { foot: 1 } }), { goals: { red: ['blueCity', 'middle'], blue: ['redCity'] } });
    const start = createCampaign(w);
    const near = { ...start, units: start.units.map((unit) => ({ ...unit, side: 'red' })), owners: { ...start.owners, blueField: 'red' } };
    const first = play(w, near, { type: 'march', unitIds: ids(near, 'blueField'), to: 'blueCity' });
    expect(first.winner).toBeNull();
    const last = play(w, { ...near, owners: { ...near.owners, middle: 'red' } }, { type: 'march', unitIds: ids(near, 'blueField'), to: 'blueCity' });
    expect(last.winner).toBe('red');
  });

  it('goes to whoever the deadline favors, once its last turn is over', () => {
    const w = withScenario(world({}), { deadline: { turn: 2, winner: 'blue' }, goals: { red: ['blueCity'], blue: [] } });
    const last = play(w, createCampaign(w), end, end, end);
    expect(last).toMatchObject({ turn: 2, winner: null });
    const { state, events } = applyCampaignAction(last, w, end);
    expect(state).toMatchObject({ turn: 2, winner: 'blue' });
    expect(events).toEqual([{ type: 'won', side: 'blue' }]);
  });

  it('needs a goal for every side that no deadline favors', () => {
    const w = withScenario(world({}), { goals: { red: ['blueCity'], blue: [] } });
    expect(() => createCampaign(w)).toThrow(/blue has no goal/);
  });
});

function withScenario(w: World, change: Partial<CampaignScenario>): World {
  return { ...w, scenario: { ...w.scenario, ...change } };
}

function withRegion(w: World, id: string, change: Partial<RegionDef>): World {
  const { regions } = w.scenario;
  return withScenario(w, { regions: { ...regions, [id]: { ...regions[id]!, ...change } } });
}

describe('partners', () => {
  /** Green has the wood behind blue's lines, and fights blue together with red. */
  const w = withScenario(withRegion(world({ redField: { foot: 1 }, blueWood: { foot: 1 } }), 'blueWood', { home: 'green' }), {
    sides: ['red', 'blue', 'green'],
    partners: ['red', 'green'],
    goals: { red: ['blueCity', 'middle'], blue: ['redCity'], green: ['blueCity'] },
  });
  const start = createCampaign(w);

  it('stay out of each other\'s regions and do not attack each other', () => {
    const inMiddle = { ...start, owners: { ...start.owners, middle: 'red' }, units: start.units.map((unit) => (unit.side === 'red' ? { ...unit, region: 'middle' } : unit)) };
    expect(marchReach(inMiddle, w, armyIn(inMiddle, 'middle')).has('blueWood')).toBe(false);
    expect(marchReach({ ...inMiddle, units: armyIn(inMiddle, 'middle') }, w, armyIn(inMiddle, 'middle')).has('blueWood')).toBe(false);
    expect(attackTargets(inMiddle, w, armyIn(inMiddle, 'middle'))).toEqual([]);
  });

  it('take their turns one after the other', () => {
    const sides = [end, end, end].reduce<CampaignState[]>((all, action) => [...all, play(w, all.at(-1)!, action)], [start]);
    expect(sides.map(({ activeSide, turn }) => `${activeSide} ${turn}`)).toEqual(['red 1', 'blue 1', 'green 1', 'red 2']);
  });

  it('win together, also with goals the other one holds', () => {
    const near: CampaignState = {
      ...start,
      owners: { ...start.owners, blueCity: 'green' },
    };
    const state = play(w, near, { type: 'march', unitIds: ids(near, 'redField'), to: 'middle' });
    expect(state.winner).toBe('red');
    expect(['red', 'green', 'blue'].map((side) => sharesVictory(state, w, side))).toEqual([true, true, false]);
  });
});

describe('the sea', () => {
  /** The way from the red field to the middle is a sea lane. */
  const lane = (change: Partial<CampaignScenario> = {}, armies: CampaignScenario['armies'] = { redField: { foot: 1 } }) => {
    const w = withRegion(withRegion(world(armies), 'redField', { sea: ['middle'] }), 'middle', { sea: ['redField'] });
    return withScenario(w, change);
  };

  it('takes a march to cross, also between own regions', () => {
    const w = lane();
    const state = createCampaign(w);
    const own = { ...state, owners: { ...state.owners, middle: 'red' } };
    expect(marchReach(own, w, armyIn(own, 'redField')).get('middle')?.cost).toBe(2);
  });

  it('can only be crossed against an enemy by those with ships for it', () => {
    const armed = { redField: { foot: 1 }, middle: { foot: 1 } };
    for (const [landings, able] of [[['red'], true], [['blue'], false]] as const) {
      const empty = lane({ landings });
      const start = createCampaign(empty);
      expect(marchReach(start, empty, armyIn(start, 'redField')).has('middle')).toBe(able);
      const held = lane({ landings }, armed);
      const state = createCampaign(held);
      expect(attackTargets(state, held, armyIn(state, 'redField'))).toEqual(able ? ['middle'] : []);
      const own = { ...start, owners: { ...start.owners, middle: 'red' } };
      expect(marchReach(own, empty, armyIn(own, 'redField')).has('middle')).toBe(true);
    }
  });

  it('is no way out for a beaten army', () => {
    const w = lane({}, { redField: { foot: 1 }, middle: { fast: 4 } });
    const start = createCampaign(w);
    const state: CampaignState = {
      ...start, activeSide: 'blue', owners: { ...start.owners, redCity: 'blue', redWood: 'blue', blueField: 'red' },
    };
    const { events } = applyCampaignAction(state, w, { type: 'attack', unitIds: ids(state, 'middle'), region: 'redField' });
    const clashed = events[0] as unknown as { trapped: number; defender: { destroyed: number }; retreatedTo: string[] };
    expect(clashed.trapped + clashed.defender.destroyed).toBe(1);
    expect(clashed.retreatedTo).toEqual([]);
  });

  it('has to be a way between neighbors', () => {
    expect(() => createCampaign(withRegion(world({}), 'redField', { sea: ['blueCity'] }))).toThrow(/sea lane/);
  });
});

describe('air wings', () => {
  it('have places of their own next to a full army, but not many', () => {
    const w = world({ redCity: { foot: 4, wing: 1 } });
    const start = { ...createCampaign(w), points: { red: 99, blue: 0 } };
    expect(trainingProblem(start, w, 'red', 'redCity', 'foot')).toBe('full');
    const more = play(w, start, { type: 'train', region: 'redCity', unitType: 'wing' });
    expect(trainingProblem(more, w, 'red', 'redCity', 'wing')).toBe('full');
    expect(armyIn(play(w, more, end, end), 'redCity')).toHaveLength(6);
    expect(() => createCampaign(world({ redCity: { wing: 3 } }))).toThrow(/too big/);
  });

  it('cannot take a region or attack alone, but go along with an army', () => {
    const w = world({ redField: { fast: 1, wing: 1 }, blueWood: { foot: 1 } });
    const state = createCampaign(w);
    const alone = armyIn(state, 'redField').filter(({ type }) => type === 'wing');
    expect([...marchReach(state, w, alone).keys()].sort()).toEqual(['redCity', 'redField', 'redWood']);
    const all = play(w, state, { type: 'march', unitIds: ids(state, 'redField'), to: 'middle' });
    expect(armyIn(all, 'middle')).toHaveLength(2);
    const ready = { ...all, units: all.units.map((unit) => ({ ...unit, movesLeft: 3 })) };
    expect(attackTargets(ready, w, armyIn(ready, 'middle'))).toEqual(['blueWood']);
    expect(attackTargets(ready, w, armyIn(ready, 'middle').filter(({ type }) => type === 'wing'))).toEqual([]);
  });

  it('do not hold a region alone: they get away when an army marches in, or are lost', () => {
    const w = world({ redField: { fast: 1 }, middle: { wing: 2 }, blueWood: { wing: 1 } });
    const start = createCampaign(w);
    const go: CampaignAction = { type: 'march', unitIds: ids(start, 'redField'), to: 'middle' };
    expect(attackTargets(start, w, armyIn(start, 'redField'))).toEqual([]);
    const after = play(w, start, go);
    expect(after.owners.middle).toBe('red');
    const wings = after.units.filter(({ type }) => type === 'wing');
    expect(wings.map(({ region }) => region).sort()).toEqual(['blueField', 'blueWood', 'blueWood']);
    const surrounded = { ...start, owners: { ...start.owners, blueField: 'red', blueWood: 'red' }, units: start.units.filter(({ region }) => region !== 'blueWood') };
    expect(play(w, surrounded, go).units.map(({ type }) => type)).toEqual(['fast']);
  });

  it('make an attack more likely to work, and pay for it with some HP', () => {
    const army = (n: number, type: string) => Array.from({ length: n }, (_, i) => ({ id: `${type}${i}`, type, hp: 10 }));
    const foes = army(4, 'fast');
    const without = forecastClash(rules, army(4, 'foot'), foes, 'open');
    const helped = forecastClash(rules, [...army(4, 'foot'), ...army(2, 'wing')], foes, 'open');
    expect(helped.win).toBeGreaterThan(without.win + 0.1);
    const lost = (terrain: string) => {
      const { attackers } = clash(rules, [...army(4, 'fast'), ...army(1, 'wing')], army(2, 'foot'), terrain, 3);
      return 10 - (attackers.find(({ type }) => type === 'wing')?.hp ?? 0);
    };
    expect(lost('open')).toBeGreaterThan(0);
    expect(lost('fort')).toBeGreaterThan(lost('open'));
  });

  it('do not keep a beaten army in the fight', () => {
    const army = (type: string, count: number) => Array.from({ length: count }, (_, i) => ({ id: `${type}${i}`, type, hp: 10 }));
    expect(forecastClash(rules, army('fast', 4), [...army('foot', 1), ...army('wing', 2)], 'open').win).toBeGreaterThan(0.9);
  });
});

describe('minor nations', () => {
  it('train only the units they can make', () => {
    const w = withRegion(world({}), 'redCity', { nation: 'redland', trains: ['foot', 'gun'] });
    const state = { ...createCampaign(w), points: { red: 99, blue: 99 } };
    expect(['foot', 'fast', 'gun', 'wing'].map((type) => trainingProblem(state, w, 'red', 'redCity', type)))
      .toEqual([null, 'type', null, 'type']);
    expect(() => play(w, state, { type: 'train', region: 'redCity', unitType: 'fast' })).toThrow(/cannot train/);
    expect(() => createCampaign(withRegion(world({}), 'redCity', { trains: ['ship'] }))).toThrow(/unknown unit/);
  });
});

describe('aid', () => {
  // Turns start on 1, 8, 15 and 22 January 1941.
  const w = withScenario(world({}), {
    aid: [{ side: 'red', from: '1941-01-10', points: 2 }, { side: 'red', from: '1941-01-22', points: 1 }],
  });

  it('comes every turn from its date on, and says when it starts or grows', () => {
    let state = createCampaign(w);
    const turns = [state.points.red!];
    const news: unknown[] = [];
    for (let i = 0; i < 4; i++) {
      state = play(w, state, end);
      const { state: next, events } = applyCampaignAction(state, w, end);
      turns.push(next.points.red! - state.points.red!);
      news.push(events.find(({ type }) => type === 'aid'));
      state = next;
    }
    expect(turns).toEqual([5, 5, 7, 8, 8]);
    expect(news).toEqual([undefined, { type: 'aid', side: 'red', points: 2 }, { type: 'aid', side: 'red', points: 3 }, undefined]);
    expect(state.points.blue).toBe(4 * 10);
  });

  it('is only for sides that take part', () => {
    const wrong = withScenario(world({}), { aid: [{ side: 'green', from: '1941-01-10', points: 2 }] });
    expect(() => createCampaign(wrong)).toThrow(/not in it/);
  });
});

describe('occupied countries', () => {
  const w = withScenario(
    withRegion(withRegion(world({ middle: { foot: 1 }, redCity: { foot: 1 }, redField: { foot: 4 } }), 'middle', { holder: 'blue', home: 'red', nation: 'redland' }), 'redCity', { nation: 'redland' }),
    { troops: { redField: 'greenland' } },
  );
  const start = createCampaign(w);

  it('start in the hands of the other side, which gets half of their output', () => {
    expect(start.owners.middle).toBe('blue');
    expect(armyIn(start, 'middle')).toMatchObject([{ id: 'blue-foot-1', side: 'blue', nation: 'blue' }]);
    expect(income(start, w, 'blue')).toBe(7 + 1);
    expect(trainingProblem({ ...start, points: { red: 9, blue: 9 } }, w, 'blue', 'middle', 'foot')).toBe('notHome');
  });

  it('are home again once they are free: full output, new units and supply', () => {
    const free: CampaignState = { ...start, units: [], points: { red: 9, blue: 0 }, owners: { ...start.owners, middle: 'red', redField: 'blue' } };
    expect(income(free, w, 'red')).toBe(5 + 3);
    expect(suppliedRegions(free.owners, w, 'red')).toEqual(new Set(['redCity', 'middle', 'redWood']));
    const next = play(w, free, { type: 'train', region: 'middle', unitType: 'foot' }, end, end);
    expect(armyIn(next, 'middle')).toMatchObject([{ side: 'red', nation: 'redland' }]);
  });

  it('number their units by country, whoever\'s side it is on', () => {
    expect(ids(start, 'redField')).toEqual([1, 2, 3, 4].map((n) => `greenland-foot-${n}`));
    expect(ids(start, 'redCity')).toEqual(['redland-foot-1']);
    expect(start.raised).toEqual({ 'blue foot': 1, 'redland foot': 1, 'greenland foot': 4 });
  });
});
