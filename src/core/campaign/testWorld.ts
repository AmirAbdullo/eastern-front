import type { Ruleset } from '../types';
import { advance } from './advance';
import { applyOrder } from './orders';
import type { CampaignEvent, CampaignRules, CampaignScenario, CampaignState, Order, RegionDef, World } from './types';
import { armyIn, heirOf } from './world';

/* A small made-up war for the tests of the rules, so that they do not depend on the balance of the game. */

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
  combat: { baseDamage: 3, luck: 0.2, weakest: 0.5, breakAt: 0.5, trappedLoss: 2, groundFire: 1, control: { flank: [0, 0], digIn: 0, dugMost: 0, routed: 0.5, fresh: 0, reserve: 2, calls: 9 } },
};

export const testRules: CampaignRules = {
  battle,
  hoursPerTick: 6,
  speed: { foot: 25, fast: 50, gun: 25, wing: 100 },
  enemyGround: 0.5,
  seaSpeed: 50,
  trainDays: { foot: 10, fast: 20, gun: 10, wing: 10 },
  trainLimit: 2,
  capturedOutput: 0.5,
  peaceOutput: 1,
  giveUp: [0.5, 0.9],
  mobilized: { democratic: 0.5, neutral: 0.5, fascist: 1, communist: 1 },
  industry: {
    resources: ['iron', 'fuel'],
    equipment: { arms: { cost: 1, needs: { iron: 1 } }, engines: { cost: 2, needs: { iron: 1, fuel: 1 } } },
    unitNeeds: { foot: { arms: 3 }, fast: { engines: 3 }, gun: { arms: 5 }, wing: { engines: 2 } },
    wear: 0,
    startEfficiency: 0.5,
    learnDays: 10,
    shortage: 0.25,
    buildCost: 30,
    startShares: { arms: 1, engines: 1 },
    startMonths: 1,
  },
  focuses: {},
  decisions: {},
  paths: {},
  prisoners: { perUnit: 10, upkeep: 0, mostUpkeep: 0, missing: 0.5, fit: 0.5, unitType: 'foot', starved: 1 },
  doctrines: {},
  requests: { days: { aid: 90, front: 90 }, again: 120, aid: { arms: 3 }, landing: 0.5, kept: 10, broken: 10, refused: 5 },
  politics: {
    advisers: {
      organizer: { drift: { democratic: 3 } }, demagogue: { drift: { fascist: 6 }, production: -0.1, trust: -5 },
      press: { shield: 0.5 }, mediator: { calm: 0.5 }, envoy: { reach: 0.5 },
    },
    seats: [2, 1], settleDays: 10, stayDays: 30, roots: 0, incumbent: 0, mostDrift: 5, history: { red: 'fascist' },
    exhaustion: { months: 1e9, time: 1, attacked: 0.5, land: 0, capital: 0, most: 1, cost: 0, broken: 1 },
    neighbor: { push: 0, most: 1 }, resist: 0.5,
    campaign: { push: 4, far: 0.5, most: [2, 1], cost: 0.05 },
    majority: 50, push: 45, crisisDays: 10, stand: 35, lastStand: 20,
    civilWar: { days: 40, output: 0.5, rest: 0.5, loss: 0.2, army: { democratic: 0, communist: 0, fascist: 5, neutral: 5 }, arms: { arms: 3 }, help: [10, 5], again: 20, most: 25, trust: -10 },
    overthrow: { from: 40, days: 20, arms: { arms: 3 }, perMan: 0, pause: 60, trust: 10, leverage: 10, guard: 10, worn: 10 },
    unrest: { referendum: 0, coup: 20, civilWar: 40, output: 0.8, rest: 0.8 },
    honeymoon: 10, settled: 0.75, thanks: [25, 10], kin: { 'democratic|neutral': 0.5, 'fascist|neutral': 0.5, 'communist|democratic': 0.25 },
    bond: { same: 1, opposed: 1, most: 30 }, joinAt: 20,
  },
  farFromHome: 0.5,
  restHp: 0.5,
  restOrg: 10,
  marchOrg: 0,
  hungerHp: 1,
  hungerOrg: 10,
  ground: {
    open: { like: 'open', speed: 1 }, fort: { like: 'fort', speed: 1 }, marsh: { like: 'open', speed: 0.5, defense: 2 },
  },
  combat: {
    pace: 4, bite: 0.03, width: 3, flank: 1, guns: 1, breakOff: 10, landing: 0.5, hungry: 0.5, river: 1, airRange: 1, surprised: 0.5,
    digIn: 0, digDays: 4, flak: 0.05, openGround: 'open',
  },
  battlefield: {
    units: 4, wings: 1, reserve: 0, callOrg: 0, smallest: [9, 7], largest: [13, 9], turns: 6, giveWay: 0.5, flagGround: 'fort',
    ground: { fort: [{ terrain: 'fort', share: 0.3, size: 4 }] },
  },
};

const region = (home: string, factories = 0): RegionDef => ({
  home, factories, ...(factories > 9 && { resources: { iron: 100, fuel: 100 } }),
});
const province = (of: string, neighbors: string, terrain = 'open') => ({
  region: of, terrain, neighbors: Object.fromEntries(neighbors.split(' ').map((other) => [other, 100])),
});

/**
 *   redCity - redField - middle - blueField - blueCity
 *                 \      /    \      /
 *                  redWood    blueWood
 * Every step is 100 km: four days on foot, or eight into enemy country. Every region has one province here:
 * `stateWorld` has more.
 */
export function testWorld(
  armies: CampaignScenario['armies'],
  rules: Partial<CampaignRules> = {},
  scenario: Partial<CampaignScenario> = {},
): World {
  return {
    rules: { ...testRules, ...rules },
    scenario: {
      id: 'test',
      sides: ['red', 'blue'],
      wars: [['red', 'blue']],
      startDate: '1941-01-01',
      goals: { red: ['blueCity'], blue: ['redCity'] },
      regions: {
        redCity: region('red', 30),
        redField: region('red'),
        redWood: region('red'),
        middle: region('blue', 6),
        blueField: region('blue'),
        blueWood: region('blue'),
        blueCity: region('blue', 60),
      },
      provinces: {
        redCity: province('redCity', 'redField'),
        redField: province('redField', 'redCity middle redWood'),
        redWood: province('redWood', 'redField middle'),
        middle: province('middle', 'redField redWood blueField blueWood'),
        blueField: province('blueField', 'middle blueWood blueCity'),
        blueWood: province('blueWood', 'middle blueField', 'fort'),
        blueCity: province('blueCity', 'blueField'),
      },
      armies,
      ...scenario,
    },
  };
}

/**
 *   redCity --- redCity-1 --- town-1 ---- town --- blueCity-1 --- blueCity
 *        \      /                |          |            |        /
 *        redCity-2 ~~~~~~~~~~ town-2 --- town-3 ---- blueCity-2
 * Three regions of several provinces, again with 100 km for every step. A river runs between redCity-2 and town-2, and town-3
 * is a marsh.
 */
export function stateWorld(
  armies: CampaignScenario['armies'],
  rules: Partial<CampaignRules> = {},
  scenario: Partial<CampaignScenario> = {},
): World {
  return {
    rules: { ...testRules, combat: { ...testRules.combat, river: 0.5 }, ...rules },
    scenario: {
      id: 'states',
      sides: ['red', 'blue'],
      wars: [['red', 'blue']],
      startDate: '1941-01-01',
      goals: { red: ['blueCity'], blue: ['redCity'] },
      regions: { redCity: region('red', 30), town: region('blue', 40), blueCity: region('blue', 60) },
      provinces: {
        'redCity': province('redCity', 'redCity-1 redCity-2'),
        'redCity-1': province('redCity', 'redCity redCity-2 town-1'),
        'redCity-2': { ...province('redCity', 'redCity redCity-1 town-2'), rivers: ['town-2'] },
        'town': province('town', 'town-1 town-3 blueCity-1'),
        'town-1': province('town', 'redCity-1 town town-2'),
        'town-2': { ...province('town', 'redCity-2 town-1 town-3'), rivers: ['redCity-2'] },
        'town-3': province('town', 'town town-2 blueCity-2', 'marsh'),
        'blueCity': province('blueCity', 'blueCity-1 blueCity-2'),
        'blueCity-1': province('blueCity', 'town blueCity blueCity-2'),
        'blueCity-2': province('blueCity', 'town-3 blueCity blueCity-1'),
      },
      armies,
      ...scenario,
    },
  };
}

/** The state as if a side held some provinces, with their regions going to a new owner where the rules say so. */
export function holding(world: World, state: CampaignState, side: string, ...provinces: string[]): CampaignState {
  const next = { ...state, holders: { ...state.holders, ...Object.fromEntries(provinces.map((id) => [id, side])) } };
  const owners = Object.fromEntries(Object.entries(state.owners).map(([id, owner]) => [id, heirOf(next, world, id) ?? owner]));
  return { ...next, owners };
}

/** The state as if the units of one province stood in another. */
export function placed(state: CampaignState, from: string, to: string): CampaignState {
  return { ...state, units: state.units.map((unit) => (unit.province === from ? { ...unit, province: to } : unit)) };
}

export const idsIn = (state: CampaignState, province: string): string[] => armyIn(state, province).map(({ id }) => id);

export function give(world: World, state: CampaignState, side: string, ...orders: Order[]): CampaignState {
  return orders.reduce((now, order) => applyOrder(now, world, side, order).state, state);
}

/** Lets time pass, and collects what happened. */
export function pass(world: World, state: CampaignState, days: number): { state: CampaignState; events: CampaignEvent[] } {
  const events: CampaignEvent[] = [];
  for (let i = 0; i < days * 4; i++) {
    const result = advance(state, world);
    state = result.state;
    events.push(...result.events);
  }
  return { state, events };
}
