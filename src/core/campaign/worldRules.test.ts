import { describe, expect, it } from 'vitest';
import { attackersOf, hitOn, isSurprised, skillOf } from './combat';
import { canGuard } from './groups';
import { joinProblem, mustGiveUp, shareLost, warProblem } from './politics';
import { canEnter, daysTo } from './route';
import { give, holding, idsIn, pass, placed, testWorld } from './testWorld';
import type { CampaignRules, CampaignScenario, CampaignState, World } from './types';
import { areFriends, createCampaign, hasWon, menFor, sharesVictory, trainingProblem } from './world';

/* The rules that only the map of the world uses. Blue's capital is blueCity, and green lives in blueWood. */

const world: Partial<CampaignScenario> = {
  sides: ['red', 'blue', 'green'],
  capitals: { red: 'redCity', blue: 'blueCity', green: 'blueWood' },
  surrender: { exiles: [], limits: {} },
  ideologies: { red: 'fascist', blue: 'democratic', green: 'neutral' },
  blocs: { fists: 'fascist', votes: 'democratic' },
};

function begin(
  scenario: Partial<CampaignScenario> = {}, armies: CampaignScenario['armies'] = {}, rules: Partial<CampaignRules> = {},
): { w: World; s: CampaignState } {
  const base = testWorld(armies, rules);
  const regions = { ...base.scenario.regions, blueWood: { ...base.scenario.regions.blueWood!, home: 'green' } };
  const w = { ...base, scenario: { ...base.scenario, regions, ...world, ...scenario } };
  return { w, s: createCampaign(w) };
}

describe('giving up', () => {
  it('takes the capital and a good part of the country, or nearly all of it', () => {
    const { w, s } = begin();
    expect(mustGiveUp(holding(w, s, 'red', 'middle', 'blueField'), w, 'blue')).toBe(false);
    expect(mustGiveUp(holding(w, s, 'red', 'blueCity'), w, 'blue')).toBe(true);
    const tough = begin({ surrender: { exiles: [], limits: { blue: 0.95 } } });
    expect(mustGiveUp(holding(tough.w, tough.s, 'red', 'blueCity'), tough.w, 'blue')).toBe(false);
  });

  it('ends the army, shares out the land and sets occupied countries free', () => {
    const { w, s } = begin({ wars: [['red', 'blue'], ['blue', 'green']] }, { redCity: { foot: 1 }, blueField: { foot: 2 } });
    const occupied = holding(w, s, 'blue', 'blueWood');
    const { state, events } = pass(w, placed(holding(w, occupied, 'red', 'blueCity'), 'redCity', 'blueCity'), 1);
    expect(events).toContainEqual({ type: 'capitulated', side: 'blue' });
    expect([state.owners.middle, state.owners.blueField, state.owners.blueWood]).toEqual(['red', 'red', 'green']);
    expect(state.units.filter(({ side }) => side === 'blue')).toEqual([]);
  });

  it('comes in the end for whoever loses all of the land in one day, too', () => {
    const { w, s } = begin({ factions: { blue: 'votes', green: 'votes' } }, { redCity: { foot: 1 } });
    const { state, events } = pass(w, placed(holding(w, s, 'red', 'blueCity', 'blueField', 'middle'), 'redCity', 'blueCity'), 1);
    expect(events).toContainEqual({ type: 'capitulated', side: 'blue' });
    expect(state.fallen).toEqual(['blue']);
    expect(pass(w, state, 1).events).toEqual([]);
  });

  it('happens once, until friends have brought the country back', () => {
    const { w, s } = begin({ factions: { blue: 'votes', green: 'votes' } }, { redCity: { foot: 1 } });
    const { state } = pass(w, placed(holding(w, s, 'red', 'blueCity'), 'redCity', 'blueCity'), 1);
    expect(state.fallen).toEqual(['blue']);
    expect(mustGiveUp(state, w, 'blue')).toBe(false);
    const freed = holding(w, state, 'blue', 'blueCity', 'blueField', 'middle');
    expect(pass(w, freed, 1).state.fallen).toEqual([]);
  });

  it('needs most of the country back before it can happen again, not only the capital', () => {
    const { w, s } = begin({ factions: { blue: 'votes', green: 'votes' } }, { redCity: { foot: 1 } });
    const { state } = pass(w, placed(holding(w, s, 'red', 'blueCity'), 'redCity', 'blueCity'), 1);
    // The army is gone from the city, and red still has the middle, where a tenth of the country's factories are.
    const capital = holding(w, { ...state, units: [] }, 'blue', 'blueCity');
    expect(shareLost(capital, w, 'blue')).toBeLessThan(0.2);
    expect(pass(w, capital, 1).state.fallen).toEqual([]);
    const { middle } = w.scenario.regions;
    const rich = { ...w, scenario: { ...w.scenario, regions: { ...w.scenario.regions, middle: { ...middle!, factories: 30 } } } };
    expect(shareLost(capital, rich, 'blue')).toBeGreaterThan(0.2);
    expect(pass(rich, capital, 1).state.fallen).toEqual(['blue']);
  });
});

describe('ships', () => {
  const sea = { landings: ['red'] };
  function straits(narrow: boolean) {
    const { w } = begin();
    const provinces = {
      ...w.scenario.provinces,
      redField: { ...w.scenario.provinces.redField!, sea: ['middle'], ...(narrow && { strait: ['middle'] }) },
      middle: { ...w.scenario.provinces.middle!, sea: ['redField'], ...(narrow && { strait: ['redField'] }) },
    };
    return begin({ ...sea, provinces });
  }

  it('are what it takes to land on an enemy coast, but not to cross a strait', () => {
    const wide = straits(false);
    expect(canEnter(wide.s, wide.w, 'red', 'redField', 'middle')).toBe(true);
    expect(canEnter(wide.s, wide.w, 'blue', 'middle', 'redField')).toBe(false);
    const narrow = straits(true);
    expect(canEnter(narrow.s, narrow.w, 'blue', 'middle', 'redField')).toBe(true);
  });

  it('take days to load before a landing, but not for a strait, a friend or wings', () => {
    const tree = { landing: { branch: 'military' as const, at: [0, 0] as const, days: 5, effects: [{ type: 'boost' as const, stat: 'landing' as const, by: 0.5 }] } };
    /** How many days longer the way over the water gets when ships take 12 days to load. */
    const longer = (narrow: boolean, type = 'foot', { done = [] as string[], own = false } = {}) => {
      const { w } = straits(narrow);
      const days = (loading: number) => {
        const scenario = { ...w.scenario, loading, focuses: { red: { tree: 'tree', done } } };
        const world = { scenario, rules: { ...w.rules, focuses: { tree } } };
        const s = createCampaign(world);
        return daysTo(own ? holding(world, s, 'red', 'middle') : s, world, 'red', type, 'redField', 'middle');
      };
      return days(12) - days(0);
    };
    expect(longer(false)).toBeCloseTo(12);
    expect(longer(false, 'foot', { done: ['landing'] })).toBeCloseTo(8);
    expect([longer(true), longer(false, 'foot', { own: true }), longer(false, 'wing')]).toEqual([0, 0, 0]);
  });
});

describe('a surprise attack', () => {
  it('leaves the victim in disorder for some days', () => {
    const tree = { a: { branch: 'political' as const, at: [0, 0] as const, days: 5, effects: [{ type: 'war' as const, on: 'blue', surprise: 10 }] } };
    const { w, s } = begin({ wars: [], focuses: { red: { tree: 'tree' } } }, { blueField: { foot: 1 } }, { focuses: { tree } });
    const { state } = pass(w, give(w, s, 'red', { type: 'focus', focus: 'a' }), 5);
    expect(isSurprised(state, w, 'blue')).toBe(true);
    expect(state.units[0]!.org).toBeLessThan(80);
    expect(isSurprised(pass(w, state, 10).state, w, 'blue')).toBe(false);
  });
});

describe('men', () => {
  it('are called up in war, and only in part before it', () => {
    const { w, s } = begin({ men: { blue: 2 } }, { blueCity: { foot: 1 } });
    expect([menFor(s, w, 'blue'), menFor({ ...s, wars: [] }, w, 'blue'), menFor(s, w, 'red')]).toEqual([2, 1, Infinity]);
    expect(trainingProblem(s, w, 'blue', 'blueCity', 'foot')).not.toBe('men');
    expect(trainingProblem({ ...s, wars: [] }, w, 'blue', 'blueCity', 'foot')).toBe('men');
  });
});

describe('talks between countries', () => {
  it('let democracies only attack those who attack others', () => {
    const { w, s } = begin({ wars: [] });
    expect(warProblem(s, w, 'red', 'blue')).toBeNull();
    expect(warProblem(s, w, 'blue', 'red')).toBe('democracy');
    const busy = give(w, s, 'red', { type: 'declare', on: 'green' });
    expect(warProblem(busy, w, 'blue', 'red')).toBeNull();
    expect(() => give(w, s, 'blue', { type: 'declare', on: 'red' })).toThrow();
  });

  it('open a faction to those with the same ideas or the same enemy', () => {
    const { w, s } = begin({ factions: { blue: 'votes' } });
    expect(joinProblem(s, w, 'red', 'votes')).toBe('ideology');
    expect(joinProblem(s, w, 'green', 'votes')).toBe('reason');
    const attacked = give(w, s, 'red', { type: 'declare', on: 'green' });
    const joined = give(w, attacked, 'green', { type: 'join', faction: 'votes' });
    expect(areFriends(joined, 'green', 'blue')).toBe(true);
  });
});

describe('a world of alliances', () => {
  it('is won by a faction that holds its cities, together', () => {
    const { w, s } = begin({ factions: { blue: 'votes', green: 'votes' }, victory: { votes: ['redCity'], fists: ['blueCity'] } });
    expect(hasWon(s, w, 'blue')).toBe(false);
    const { state } = pass(w, holding(w, s, 'green', 'redCity'), 1);
    expect(state.winner).not.toBeNull();
    expect([sharesVictory(state, w, 'blue'), sharesVictory(state, w, 'green'), sharesVictory(state, w, 'red')]).toEqual([true, true, false]);
  });

  it('names the country that took the last city, not a friend with the same goal', () => {
    const { w, s } = begin(
      { sides: ['red', 'green', 'blue'], factions: { red: 'fists', green: 'fists' }, wars: [['red', 'blue'], ['green', 'blue']], goals: { red: ['middle'], green: ['middle'] } },
      { blueWood: { foot: 3 } },
    );
    const marching = give(w, s, 'green', { type: 'move', unitIds: idsIn(s, 'blueWood'), to: 'middle' });
    const { state, events } = pass(w, marching, 20);
    expect(events).toContainEqual(expect.objectContaining({ type: 'captured', side: 'green', province: 'middle' }));
    expect(state.winner).toBe('green');
  });

  it('counts helpers on their way to a battle as helpers', () => {
    const { w, s } = begin(
      { factions: { blue: 'votes', green: 'votes' }, wars: [['red', 'blue'], ['red', 'green']] },
      { redField: { foot: 2 }, middle: { foot: 3 }, blueWood: { foot: 1 } },
    );
    const go = (state: CampaignState, side: string, from: string) =>
      give(w, state, side, { type: 'move', unitIds: idsIn(state, from), to: 'middle' });
    const { state } = pass(w, go(go(s, 'red', 'redField'), 'green', 'blueWood'), 1);
    expect(new Set(attackersOf(state, w, 'middle').map(({ side }) => side))).toEqual(new Set(['red']));
  });

  it('lets armies guard a border before there is a war', () => {
    const { w, s } = begin({ wars: [] }, { redCity: { foot: 2 } });
    expect(['redCity', 'redField', 'redWood'].map((id) => canGuard(s, w, 'red', id))).toEqual([false, true, true]);
    const ready = give(w, s, 'red', { type: 'organize' });
    expect(ready.groups.flatMap(({ front }) => front).toSorted()).toEqual(['redField', 'redWood']);
  });
});

describe('the last day', () => {
  const winner = (fists: string[], votes: string[]) => {
    const { w, s } = begin({ deadline: { date: '1941-01-03' }, factions: { red: 'fists', blue: 'votes' }, victory: { fists, votes } });
    return pass(w, s, 3).state.winner;
  };

  it('goes to whoever has come closest to the goal, and only then to whoever has more factories', () => {
    expect(winner(['redCity', 'redWood', 'blueCity'], ['middle', 'redCity', 'redWood'])).toBe('red');
    expect(winner(['redCity', 'blueField', 'blueCity'], ['middle', 'blueField', 'redWood'])).toBe('blue');
    // Blue has more of them.
    expect(winner(['redCity', 'blueCity'], ['middle', 'redCity'])).toBe('blue');
  });
});

describe('how well troops fight', () => {
  const skill = { red: [['1941-01-01', 1.2], ['1941-02-01', 0.8]] } as const;

  it('changes on the dates of the scenario', () => {
    const { w, s } = begin({ skill });
    expect([skillOf(s, w, 'red'), skillOf({ tick: 30 * 4 }, w, 'red'), skillOf({ tick: 31 * 4 }, w, 'red')]).toEqual([1.2, 1.2, 0.8]);
    expect(skillOf(s, w, 'blue')).toBe(1);
  });

  it('counts from the first day of each campaign, also when several share the table', () => {
    const early = begin({ skill });
    const late = begin({ skill, startDate: '1941-02-01' });
    expect([skillOf(early.s, early.w, 'red'), skillOf(late.s, late.w, 'red')]).toEqual([1.2, 0.8]);
  });

  it('counts in attack and in defense', () => {
    const armies = { redField: { foot: 1 }, middle: { foot: 1 } };
    const hit = (scenario: Partial<CampaignScenario>, attacking: boolean) => {
      const { w, s } = begin(scenario, armies);
      const [red, blue] = [s.units.find(({ side }) => side === 'red')!, s.units.find(({ side }) => side === 'blue')!];
      return hitOn(s, w, red, blue, { province: attacking ? 'middle' : 'redField', attacking });
    };
    for (const attacking of [true, false]) expect(hit({ skill }, attacking) / hit({}, attacking)).toBeCloseTo(1.2);
  });
});
