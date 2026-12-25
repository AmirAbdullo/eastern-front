import type { Ruleset } from '../types';
import { advance } from './advance';
import { applyOrder } from './orders';
import type { CampaignEvent, CampaignRules, CampaignScenario, CampaignState, Order, World } from './types';
import { armyIn } from './world';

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
  combat: { baseDamage: 3, luck: 0.2, weakest: 0.5, breakAt: 0.5, trappedLoss: 2, groundFire: 1 },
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
  farFromHome: 0.5,
  restHp: 0.5,
  restOrg: 10,
  marchOrg: 0,
  hungerHp: 1,
  hungerOrg: 10,
  ground: { open: { like: 'open', speed: 1 }, fort: { like: 'fort', speed: 1 } },
  combat: {
    pace: 4, bite: 0.03, width: 3, flank: 1, guns: 1, breakOff: 10, landing: 0.5, hungry: 0.5, river: 1, airRange: 1, surprised: 0.5,
    digIn: 0, digDays: 4, flak: 0.05, openGround: 'open',
  },
  battlefield: {
    units: 4, wings: 1, smallest: [9, 7], largest: [13, 9], turns: 6, giveWay: 0.5, flagGround: 'fort',
    ground: { fort: [{ terrain: 'fort', share: 0.3, size: 4 }] },
  },
};

/**
 *   redCity - redField - middle - blueField - blueCity
 *                 \      /    \      /
 *                  redWood    blueWood
 * Every step is 100 km: four days on foot, or eight into enemy country. Every region has one province here, except where
 * a test adds more.
 */
export function testWorld(
  armies: CampaignScenario['armies'],
  rules: Partial<CampaignRules> = {},
  scenario: Partial<CampaignScenario> = {},
): World {
  const region = (home: string, factories = 0) => ({
    home, factories, ...(factories > 9 && { resources: { iron: 100, fuel: 100 } }),
  });
  const province = (id: string, neighbors: string, terrain = 'open') => ({
    region: id, terrain, neighbors: Object.fromEntries(neighbors.split(' ').map((other) => [other, 100])),
  });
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
