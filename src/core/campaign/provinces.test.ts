import { describe, expect, it } from 'vitest';
import { nextRandom } from '../random';
import { forecast, hitOn } from './combat';
import { carryOut } from './focus';
import { factoriesOf, outputShare, resourcesOf, trimLines } from './industry';
import { applyOrder } from './orders';
import { capitulate, takeRegions } from './politics';
import { daysTo, findRoute } from './route';
import { readSave, writeSave } from './save';
import { give, holding, idsIn, pass, placed, stateWorld } from './testWorld';
import type { CampaignEvent, CampaignScenario, CampaignState, FocusDef, Order, World } from './types';
import {
  areEnemies, areFriends, armyIn, createCampaign, hasWon, heirOf, heldShare, neighborsOf, provincesOf, sharesOf, suppliedProvinces, trainingProblem,
} from './world';

/* What is different when a region has several provinces. In most of these tests red marches into the town of blue. */

const begin = (...args: Parameters<typeof stateWorld>): { w: World; s: CampaignState } => {
  const w = stateWorld(...args);
  return { w, s: createCampaign(w) };
};
const go = (w: World, s: CampaignState, from: string, to: string) =>
  give(w, s, armyIn(s, from)[0]!.side, { type: 'move', unitIds: idsIn(s, from), to });
const taken = (events: readonly CampaignEvent[]) => events.filter(({ type }) => type === 'regionTaken');
const linesOf = (s: CampaignState, side: string) =>
  Object.values(s.industry[side]!.lines).reduce((sum, { factories }) => sum + factories, 0);

const three = { sides: ['red', 'blue', 'green'], wars: [['red', 'blue'], ['blue', 'green']] } as const;
const allies = { ...three, factions: { red: 'us', green: 'us' } } as const;
/** The town belongs to green, and blue has occupied it. */
const occupied = (): Partial<CampaignScenario> => {
  const { regions } = stateWorld({}).scenario;
  return { ...allies, regions: { ...regions, town: { ...regions.town!, home: 'green', holder: 'blue' } } };
};

describe('setting up provinces', () => {
  it('spreads the army of a region along the front, with the wings in the city', () => {
    const { s } = begin({ town: { foot: 4, wing: 1 }, blueCity: { foot: 2 }, 'town-3': { gun: 1 } });
    expect(['town-1', 'town-2', 'town-3', 'town'].map((id) => armyIn(s, id).map(({ type }) => type)))
      .toEqual([['foot', 'foot'], ['foot', 'foot'], ['gun'], ['wing']]);
    // Nothing threatens the city behind it.
    expect(armyIn(s, 'blueCity')).toHaveLength(2);
  });

  it('refuses a region without a city, an unknown region and unknown ground', () => {
    const w = stateWorld({});
    const { town, 'town-1': other, ...rest } = w.scenario.provinces;
    const setUp = (provinces: CampaignScenario['provinces']) => () => createCampaign({ ...w, scenario: { ...w.scenario, provinces } });
    expect(setUp({ ...rest, 'town-1': other! })).toThrow(/no province for its city/);
    expect(setUp({ ...rest, town: town!, 'town-1': { ...other!, region: 'atlantis' } })).toThrow(/unknown region/);
    expect(setUp({ ...rest, town: town!, 'town-1': { ...other!, terrain: 'lava' } })).toThrow(/unknown terrain/);
  });
});

describe('a region', () => {
  it('keeps its owner while that holds any of its provinces', () => {
    const { w, s } = begin({ 'redCity-1': { fast: 1 } });
    const { state, events } = pass(w, go(w, s, 'redCity-1', 'town'), 8);
    expect([state.holders['town-1'], state.holders.town, state.owners.town]).toEqual(['red', 'red', 'blue']);
    expect(events).toContainEqual({ type: 'captured', side: 'red', from: 'redCity-1', province: 'town-1' });
    expect(events).toContainEqual({ type: 'captured', side: 'red', from: 'town-1', province: 'town' });
    expect(taken(events)).toEqual([]);
  });

  it('goes over with the last one', () => {
    const { w, s } = begin({ 'redCity-1': { fast: 1 } });
    const nearly = placed(holding(w, s, 'red', 'town', 'town-1', 'town-2'), 'redCity-1', 'town');
    expect(nearly.owners.town).toBe('blue');
    const { state, events } = pass(w, go(w, nearly, 'town', 'town-3'), 8);
    expect([state.owners.town, state.homes.town]).toEqual(['red', 'blue']);
    expect(events).toContainEqual({ type: 'captured', side: 'red', from: 'town', province: 'town-3' });
    expect(taken(events)).toEqual([{ type: 'regionTaken', side: 'red', from: 'blue', region: 'town' }]);
  });

  it('goes to whoever has its city, when several enemies share it', () => {
    const { w, s } = begin({ 'redCity-2': { fast: 1 } }, {}, three);
    const shared = holding(w, holding(w, s, 'green', 'town'), 'red', 'town-1', 'town-2');
    expect(heirOf(shared, w, 'town')).toBeNull();
    const { state, events } = pass(w, go(w, placed(shared, 'redCity-2', 'town-2'), 'town-2', 'town-3'), 8);
    expect(taken(events)).toEqual([{ type: 'regionTaken', side: 'green', from: 'blue', region: 'town' }]);
    // They are no friends, so red keeps what it has.
    expect(provincesOf(w, 'town').map((id) => state.holders[id])).toEqual(['green', 'red', 'red', 'red']);
  });

  it('is left to its new owner by the friends who helped', () => {
    const { w, s } = begin({ 'redCity-1': { fast: 1 } }, {}, allies);
    const helped = placed(holding(w, s, 'green', 'town-1', 'town-2', 'town-3'), 'redCity-1', 'town-1');
    const { state } = pass(w, go(w, helped, 'town-1', 'town'), 4);
    expect(state.owners.town).toBe('red');
    expect(sharesOf(state, w, 'town')).toEqual([['red', 1]]);
  });

  it('goes back to a friend it belongs to, province by province', () => {
    const { w, s } = begin({ 'redCity-1': { fast: 1 } }, {}, occupied());
    const { state, events } = pass(w, go(w, s, 'redCity-1', 'town-1'), 4);
    expect([state.holders['town-1'], state.owners.town]).toEqual(['green', 'blue']);
    expect(events).toContainEqual({ type: 'captured', side: 'green', from: 'redCity-1', province: 'town-1' });
    const last = holding(w, state, 'green', 'town', 'town-2');
    const freed = pass(w, go(w, placed(last, 'town-1', 'town'), 'town', 'town-3'), 8);
    expect(taken(freed.events)).toEqual([{ type: 'regionTaken', side: 'green', from: 'blue', region: 'town' }]);
    expect(sharesOf(freed.state, w, 'town')).toEqual([['green', 1]]);
  });

  it('is shared by those who hold a part of it, the biggest part first', () => {
    const { w, s } = begin({}, {}, three);
    const shared = holding(w, holding(w, s, 'red', 'town-1', 'town-2'), 'green', 'town-3', 'blueCity-1');
    expect(sharesOf(shared, w, 'town')).toEqual([['red', 0.5], ['blue', 0.25], ['green', 0.25]]);
    expect(heldShare(shared, w, 'town')).toBe(0.25);
    for (const id in w.scenario.regions) {
      expect(sharesOf(shared, w, id).reduce((sum, [, share]) => sum + share, 0)).toBeCloseTo(1);
    }
  });

  it('is handed over whole, with all who stand in it', () => {
    const { w, s } = begin({ 'town-1': { foot: 1 }, 'redCity-1': { foot: 1 } });
    const events: CampaignEvent[] = [];
    const state = takeRegions(holding(w, s, 'red', 'town-2'), w, 'red', ['town'], events);
    expect([state.owners.town, state.homes.town, sharesOf(state, w, 'town')]).toEqual(['red', 'red', [['red', 1]]]);
    expect(events).toEqual([{ type: 'handedOver', side: 'red', region: 'town' }]);
    expect(state.holders[state.units.find(({ side }) => side === 'blue')!.province]).toBe('blue');
  });

  it('falls to whoever has its city when its country gives up', () => {
    const { w, s } = begin({ 'blueCity-2': { foot: 1 } }, {}, { ...three, capitals: { blue: 'blueCity' } });
    const shared = holding(w, holding(w, s, 'green', 'town'), 'red', 'town-1', 'blueCity');
    const state = capitulate(shared, w, 'blue', []);
    expect(state.owners).toEqual({ redCity: 'red', town: 'green', blueCity: 'red' });
    expect(provincesOf(w, 'town').map((id) => state.holders[id])).toEqual(['green', 'red', 'green', 'green']);
    expect(state.units).toEqual([]);
  });
});

describe('a country without any land', () => {
  /** Green stands with blue and has the town, but only its city is still in the hands of a friend. */
  const lost = (city: string, rest: string) => {
    const { w, s } = begin({ 'redCity-1': { fast: 1 }, 'blueCity-1': { foot: 1 } }, {}, {
      ...three, wars: [['red', 'blue'], ['red', 'green']], factions: { blue: 'them', green: 'them' },
    });
    const owned = { ...s, owners: { ...s.owners, town: 'green' }, homes: { ...s.homes, town: 'green' } };
    const holders = { ...owned.holders, 'town': city, 'town-1': rest, 'town-2': rest, 'town-3': rest };
    return { w, s: { ...owned, holders } };
  };

  it('leaves its regions to whoever has the city, and friends leave that the rest', () => {
    const { w, s } = lost('blue', 'red');
    expect(heirOf(s, w, 'town')).toBe('blue');
    const { state, events } = pass(w, s, 1);
    expect(taken(events)).toEqual([{ type: 'regionTaken', side: 'blue', from: 'green', region: 'town' }]);
    // It still belongs there by right, and red keeps what it has.
    expect([state.owners.town, state.homes.town, state.holders['town-1']]).toEqual(['blue', 'green', 'red']);
    expect(factoriesOf(state, w, 'blue')).toBe(65);
    const enemy = lost('red', 'blue');
    expect(heirOf(enemy.s, enemy.w, 'town')).toBe('red');
  });

  it('leaves what it had occupied to the country it belongs to, when that is a friend of whoever has the city', () => {
    const { w, s } = begin({}, {}, {
      sides: ['red', 'blue', 'green', 'pink'], wars: [['red', 'blue']], factions: { red: 'us', green: 'us', blue: 'them', pink: 'them' },
    });
    // Blue is gone, and its friend pink still holds a province of the town.
    const all = holding(w, holding(w, s, 'red', ...provincesOf(w, 'blueCity'), 'town', 'town-1', 'town-2'), 'pink', 'town-3');
    const free = {
      ...all, owners: { ...all.owners, town: 'blue' }, homes: { ...all.homes, town: 'green' }, holders: { ...all.holders, 'blueCity-2': 'green' },
    };
    expect(heirOf(free, w, 'town')).toBe('green');
    expect(heirOf({ ...free, holders: all.holders }, w, 'town')).toBe('red');
  });

  it('keeps its regions as long as it has land somewhere', () => {
    const { w, s } = lost('blue', 'red');
    const there = { ...s, holders: { ...s.holders, 'blueCity-2': 'green' } };
    expect(heirOf(there, w, 'town')).toBeNull();
    expect(pass(w, there, 1).state.owners.town).toBe('green');
  });
});

describe('what a focus sends to a region', () => {
  const def: FocusDef = {
    branch: 'military', at: [0, 0], days: 5,
    effects: [{ type: 'units', unitType: 'foot', count: 2, region: 'town' }, { type: 'factories', count: 3, region: 'town' }],
  };
  const sent = (s: CampaignState, w: World) => {
    const state = carryOut(s, w, 'blue', def, []);
    return { state, at: state.units.map(({ province }) => province), built: Object.keys(state.factories).filter((id) => state.factories[id] !== s.factories[id]) };
  };

  it('goes there while we or a friend have its city', () => {
    const { w, s } = begin({}, {}, { ...three, wars: [['red', 'blue']], factions: { blue: 'them', green: 'them' } });
    expect(sent(s, w)).toMatchObject({ at: ['town', 'town'], built: ['town'] });
    expect(sent(holding(w, s, 'green', 'town'), w)).toMatchObject({ at: ['town', 'town'], built: ['town'] });
  });

  it('goes to another city when the enemy has that one, and the campaign can still be saved', () => {
    const { w, s } = begin({});
    const fallen = holding(w, s, 'red', 'town');
    expect(fallen.owners.town).toBe('blue');
    const { state, at, built } = sent(fallen, w);
    expect([at, built]).toEqual([['blueCity', 'blueCity'], ['blueCity']]);
    const industry = { ...state.industry, blue: trimLines(state, w, 'blue') };
    const save = { player: 'red', campaign: { ...state, industry } };
    expect(readSave(writeSave(save), [w])).toEqual(save);
  });
});

describe('the output of a region', () => {
  it('follows the share that is held, and ends with the city', () => {
    const { w, s } = begin({});
    expect(factoriesOf(s, w, 'blue')).toBe(100);
    const part = holding(w, s, 'red', 'town-1');
    expect(outputShare(part, w, 'town')).toBe(0.75);
    expect([factoriesOf(part, w, 'blue'), factoriesOf(part, w, 'red')]).toEqual([90, 30]);
    expect(resourcesOf(part, w, 'blue').iron!.own).toBe(175);
    const city = holding(w, s, 'red', 'town');
    expect(outputShare(city, w, 'town')).toBe(0);
    // Nobody has anything of it before the whole region is taken, and then it is only half.
    expect([factoriesOf(city, w, 'blue'), factoriesOf(city, w, 'red')]).toEqual([60, 30]);
    const all = holding(w, s, 'red', ...provincesOf(w, 'town'));
    expect([factoriesOf(all, w, 'blue'), factoriesOf(all, w, 'red')]).toEqual([60, 50]);
  });

  it('takes factories off the lines as the enemy marches in', () => {
    const { w, s } = begin({ 'redCity-1': { fast: 1 } });
    expect(linesOf(s, 'blue')).toBe(100);
    const first = pass(w, go(w, s, 'redCity-1', 'town'), 4).state;
    expect([first.holders['town-1'], linesOf(first, 'blue')]).toEqual(['red', 90]);
    const second = pass(w, first, 4).state;
    expect([second.holders.town, linesOf(second, 'blue')]).toEqual(['red', 60]);
  });

  it('counts what friends hold', () => {
    const { w, s } = begin({}, {}, { ...three, wars: [['red', 'blue']], factions: { blue: 'them', green: 'them' } });
    expect(outputShare(holding(w, s, 'green', 'town-3'), w, 'town')).toBe(1);
  });
});

describe('training in a region', () => {
  const order = { type: 'train', region: 'town', unitType: 'gun' } as const;

  it('goes on until the city falls', () => {
    const { w, s } = begin({ 'redCity-1': { fast: 1 } });
    const training = go(w, give(w, s, 'blue', order), 'redCity-1', 'town');
    const first = pass(w, training, 4).state;
    expect([first.holders['town-1'], first.training.length]).toEqual(['red', 1]);
    const second = pass(w, first, 4).state;
    expect([second.owners.town, second.training]).toEqual(['blue', []]);
    expect(pass(w, second, 5).events.some(({ type }) => type === 'arrived')).toBe(false);
  });

  it('takes the city, and nothing else of it', () => {
    const { w, s } = begin({});
    expect(trainingProblem(holding(w, s, 'red', 'town-1', 'town-2', 'town-3'), w, 'blue', 'town', 'gun')).toBeNull();
    const lost = holding(w, s, 'red', 'town');
    expect(lost.owners.town).toBe('blue');
    expect(trainingProblem(lost, w, 'blue', 'town', 'gun')).toBe('notHome');
    expect(trainingProblem(lost, w, 'red', 'town', 'gun')).toBe('notHome');
  });
});

describe('a pocket', () => {
  const around = ['town', 'town-1', 'town-3'];

  it('goes over when it is small, empty and without supply', () => {
    const { w, s } = begin({});
    const { state, events } = pass(w, holding(w, s, 'red', ...around), 1);
    expect(state.holders['town-2']).toBe('red');
    expect(taken(events)).toEqual([{ type: 'regionTaken', side: 'red', from: 'blue', region: 'town' }]);
  });

  it('holds out with troops in it, or with a way to a city', () => {
    const { w, s } = begin({ 'town-2': { foot: 1 } });
    expect(pass(w, holding(w, s, 'red', ...around), 1).state.holders['town-2']).toBe('blue');
    const empty = begin({});
    expect(pass(empty.w, holding(empty.w, empty.s, 'red', 'town', 'town-1'), 1).state.holders['town-2']).toBe('blue');
  });

  it('counts wings as nobody, and they do not stay behind', () => {
    const { w, s } = begin({ town: { wing: 1 } });
    const { state } = pass(w, placed(holding(w, s, 'red', ...around), 'town', 'town-2'), 1);
    expect([state.holders['town-2'], state.units]).toEqual(['red', []]);
  });

  it('is left alone when it is big, or when a neutral country is next to it', () => {
    const { regions } = stateWorld({}).scenario;
    const poor = { ...regions, town: { home: 'blue' }, blueCity: { home: 'blue' } };
    const big = begin({}, {}, { regions: poor });
    expect(suppliedProvinces(big.s, big.w, 'blue').size).toBe(0);
    expect(pass(big.w, big.s, 2).state.holders).toEqual(big.s.holders);
    const { w, s } = begin({}, {}, { ...three, wars: [['red', 'blue']] });
    const neutral = holding(w, holding(w, s, 'red', 'town', 'town-1'), 'green', 'town-3');
    expect(pass(w, neutral, 1).state.holders['town-2']).toBe('blue');
  });

  it('can decide the campaign', () => {
    const { regions } = stateWorld({}).scenario;
    const { w, s } = begin({ 'redCity-1': { foot: 1 } }, {}, { regions: { ...regions, town: { home: 'blue' } }, goals: { red: ['town'] } });
    const cut = placed(holding(w, s, 'red', 'town-1', 'town-3', 'town-2', 'blueCity-1'), 'redCity-1', 'blueCity-1');
    const { state, events } = pass(w, cut, 1);
    expect([state.holders.town, state.winner]).toEqual(['red', 'red']);
    expect(events.at(-1)).toEqual({ type: 'won', side: 'red' });
  });
});

describe('the ground', () => {
  it('makes an attack over a river harder, but not for wings', () => {
    const { w, s } = begin({ 'redCity-2': { foot: 1 }, redCity: { wing: 1 }, 'town-2': { foot: 1 } });
    const [foot, wing] = [armyIn(s, 'redCity-2')[0]!, armyIn(s, 'redCity')[0]!];
    const [target] = armyIn(s, 'town-2');
    const over = (shooter: typeof foot, from: string) => hitOn(s, w, { ...shooter, province: from }, target!, { province: 'town-2', attacking: true });
    // From town-1 there is no river in between.
    const dry = holding(w, s, 'red', 'town-1');
    const same = hitOn(dry, w, { ...foot, province: 'town-1' }, target!, { province: 'town-2', attacking: true });
    expect(over(foot, 'redCity-2') / same).toBeCloseTo(0.5);
    expect(over(wing, 'redCity-2')).toBeCloseTo(over(wing, 'redCity-1'));
    // Those who defend shoot over it as well as ever.
    const back = (at: string) => hitOn(s, w, target!, { ...foot, province: at }, { province: 'town-2', attacking: false });
    expect(back('redCity-2')).toBe(back('redCity-1'));
  });

  it('decides who wins there', () => {
    const { w, s } = begin({ 'redCity-1': { foot: 3 }, 'town-1': { foot: 2 }, 'town-2': { foot: 2 } });
    const attackers = armyIn(s, 'redCity-1');
    const lean = (from: string, to: string) =>
      forecast(s, w, attackers.map((unit) => ({ ...unit, province: from })), armyIn(s, 'town-1'), to).balance;
    expect(lean('redCity-2', 'town-2')).toBeLessThan(lean('redCity-1', 'town-1'));
    // In the marsh the same defenders are worth twice as much.
    const red = holding(w, s, 'red', 'town-1', 'town-2');
    const hit = (province: string) => hitOn(red, w, { ...attackers[0]!, province: 'town-2' }, armyIn(s, 'town-1')[0]!, { province, attacking: true });
    expect(hit('town') / hit('town-3')).toBeCloseTo(2);
  });

  it('slows down those who march into it, but not wings', () => {
    const { w, s } = begin({ 'redCity-2': { fast: 1 } });
    const red = holding(w, s, 'red', 'town-1', 'town-2', 'town-3');
    const days = (type: string, to: string, state = red) => daysTo(state, w, 'red', type, 'town-2', to);
    expect([days('fast', 'town-1'), days('fast', 'town-3'), days('wing', 'town-3')]).toEqual([2, 4, 1]);
    expect(days('fast', 'town-3', holding(w, s, 'red', 'town-2'))).toBe(8);
    const marching = go(w, placed(red, 'redCity-2', 'town-2'), 'town-2', 'town-3');
    expect(idsIn(pass(w, marching, 3).state, 'town-3')).toEqual([]);
    expect(idsIn(pass(w, marching, 4).state, 'town-3')).toHaveLength(1);
  });
});

describe('supply over provinces', () => {
  it('goes around a cut, and stops when there is no way left', () => {
    const { w, s } = begin({ 'redCity-1': { foot: 1 }, 'town-1': { foot: 1 }, 'town-2': { foot: 1 } });
    const deep = placed(holding(w, s, 'red', 'town', 'town-1', 'town-2', 'town-3', 'blueCity-1'), 'redCity-1', 'blueCity-1');
    const reaches = (state: CampaignState) => suppliedProvinces(state, w, 'red').has('blueCity-1');
    expect(reaches(deep)).toBe(true);
    const detour = holding(w, deep, 'blue', 'town-1');
    expect(reaches(detour)).toBe(true);
    const cut = holding(w, detour, 'blue', 'town-2');
    expect(reaches(cut)).toBe(false);
    // The town it stands on is no source for it, whatever is made there.
    expect(suppliedProvinces(cut, w, 'red')).toEqual(new Set(provincesOf(w, 'redCity')));
    // Blue's troops keep the way closed. Without them the land would go over by itself.
    expect(armyIn(pass(w, cut, 2).state, 'blueCity-1')[0]!.hp).toBeCloseTo(8);
    const alone = { ...deep, units: deep.units.filter(({ side }) => side === 'red') };
    expect(armyIn(pass(w, alone, 2).state, 'blueCity-1')[0]!.hp).toBe(10);
  });
});

describe('victory', () => {
  it('asks for the city of a goal, and for nothing around it', () => {
    const { w, s } = begin({ 'redCity-1': { fast: 1 }, 'blueCity-2': { foot: 1 } });
    const all = Object.keys(s.holders).filter((id) => id !== 'blueCity');
    expect(hasWon(holding(w, s, 'red', ...all), w, 'red')).toBe(false);
    const close = placed(holding(w, s, 'red', 'town', 'town-1', 'blueCity-1'), 'redCity-1', 'blueCity-1');
    const { state, events } = pass(w, go(w, close, 'blueCity-1', 'blueCity'), 4);
    expect([state.winner, state.owners.blueCity, state.holders['blueCity-2']]).toEqual(['red', 'blue', 'blue']);
    expect(events.at(-1)).toEqual({ type: 'won', side: 'red' });
  });
});

describe('the way through provinces', () => {
  it('keeps out of land that is closed, and of armies in the way', () => {
    const { w, s } = begin({}, {}, { ...three, wars: [['red', 'blue']] });
    const neutral = holding(w, s, 'green', 'town-1');
    expect(findRoute(neutral, w, 'red', 'redCity-1', 'town')).toEqual(['redCity-2', 'town-2', 'town-3', 'town']);
    expect(findRoute(neutral, w, 'red', 'redCity-1', 'town-1')).toBeNull();
    expect(findRoute(holding(w, neutral, 'green', 'town-2'), w, 'red', 'redCity', 'blueCity')).toBeNull();
    const route = (guarded: string[]) => findRoute(s, w, 'red', 'redCity-1', 'blueCity-1', { guarded: () => new Set(guarded) });
    expect(route([])).toEqual(['town-1', 'town', 'blueCity-1']);
    expect(findRoute(s, w, 'red', 'redCity', 'town-3', { guarded: () => new Set(['town-1']) })).toEqual(['redCity-2', 'town-2', 'town-3']);
  });

  it('starts at the closest of several places, and is no way at all to where one is', () => {
    const { w, s } = begin({});
    expect(findRoute(s, w, 'red', ['redCity', 'redCity-2'], 'town-2')).toEqual(['town-2']);
    expect(findRoute(s, w, 'red', ['redCity', 'redCity-2'], 'redCity')).toEqual([]);
    expect(findRoute(s, w, 'red', 'redCity', 'atlantis')).toBeNull();
  });

  it('is the quickest there is, whatever the distances and the ground', () => {
    let seed = 3;
    for (let round = 0; round < 100; round++) {
      const w = stateWorld({});
      const ids = Object.keys(w.scenario.provinces);
      const neighbors: Record<string, Record<string, number>> = Object.fromEntries(ids.map((id) => [id, {}]));
      for (const id of ids) {
        for (const other of neighborsOf(w, id)) {
          if (id > other) continue;
          const roll = nextRandom(seed);
          seed = roll.seed;
          neighbors[id]![other] = neighbors[other]![id] = 10 + Math.floor(roll.value * 300);
        }
      }
      const provinces = Object.fromEntries(ids.map((id) => [id, { ...w.scenario.provinces[id]!, neighbors: neighbors[id]! }]));
      const uneven = { ...w, scenario: { ...w.scenario, provinces } };
      const s = holding(uneven, createCampaign(uneven), 'red', ...ids);
      // The slow way to work it out: try every step again until nothing gets shorter.
      const far = (id: string, other: string) => neighbors[id]![other]! / w.rules.ground[provinces[other]!.terrain]!.speed;
      const best = new Map([['redCity', 0]]);
      for (let i = 0; i < ids.length; i++) {
        for (const [id, cost] of [...best]) {
          for (const other in neighbors[id]) best.set(other, Math.min(best.get(other) ?? Infinity, cost + far(id, other)));
        }
      }
      for (const to of ids) {
        const route = ['redCity', ...findRoute(s, uneven, 'red', 'redCity', to)!];
        expect(route.slice(1).reduce((sum, id, i) => sum + far(route[i]!, id), 0)).toBeCloseTo(best.get(to)!);
      }
    }
  });
});

describe('hundreds of random orders', () => {
  const armies = { redCity: { foot: 5, fast: 3, wing: 1 }, town: { foot: 4, gun: 1 }, blueCity: { foot: 2, fast: 2, wing: 1 } };

  function check(w: World, before: CampaignState, state: CampaignState, events: readonly CampaignEvent[]): void {
    for (const id in state.owners) {
      expect(heldShare(state, w, id), `the owner of ${id} has a part of it`).toBeGreaterThan(0);
      if (before.owners[id] !== state.owners[id]) expect(taken(events)).toContainEqual(expect.objectContaining({ region: id, side: state.owners[id] }));
    }
    for (const { region, side } of state.training) expect([state.owners[region], state.holders[region]]).toEqual([side, side]);
    for (const { province, side, path } of state.units) {
      expect(areEnemies(state, state.holders[province]!, side), 'a unit on enemy ground').toBe(false);
      if (path[0] !== undefined) expect(neighborsOf(w, province)).toContain(path[0]);
    }
    for (const [province, { attacker }] of Object.entries(state.battles)) {
      expect(areEnemies(state, state.holders[province]!, attacker), 'a battle for land of its own').toBe(true);
    }
    for (const side of w.scenario.sides) expect(linesOf(state, side)).toBeLessThanOrEqual(factoriesOf(state, w, side));
    for (const event of events) {
      if (event.type !== 'captured') continue;
      expect(neighborsOf(w, event.from)).toContain(event.province);
      expect(areFriends(state, before.holders[event.province]!, event.side)).toBe(false);
    }
  }

  it.each([1, 2, 3, 4, 5, 6])('keep to all the rules, and can always be saved (%i)', (first) => {
    // Without goals it goes on for as long as we like.
    const { w, s } = begin(armies, {}, { ...occupied(), goals: {} });
    const provinces = Object.keys(s.holders);
    let dice = first;
    const pick = <T>(items: readonly T[]): T => {
      const roll = nextRandom(dice);
      dice = roll.seed;
      return items[Math.floor(roll.value * items.length)]!;
    };
    let state = { ...s, seed: first };
    for (let i = 0; i < 300 && state.units.length > 0; i++) {
      const { side, province } = pick(state.units);
      const unitIds = armyIn(state, province).filter((unit) => unit.side === side).map(({ id }) => id);
      const orders: Order[] = [
        { type: 'move', unitIds, to: pick(provinces) },
        { type: 'train', region: pick(['redCity', 'town', 'blueCity']), unitType: pick(['foot', 'fast']) },
        { type: 'halt', unitIds },
      ];
      const order = pick(orders);
      try {
        state = applyOrder(state, w, side, order).state;
      } catch (error) {
        expect((error as Error).name).toBe('IllegalActionError');
      }
      const { state: next, events } = pass(w, state, pick([0.25, 1, 2]));
      check(w, state, next, events);
      state = next;
    }
    const save = { player: 'red', campaign: state };
    expect(readSave(writeSave(save), [w])).toEqual(save);
  });
});
