import { describe, expect, it } from 'vitest';
import { campaignRules } from '../../data/campaigns/campaignRules';
import { strategicWeights } from '../../data/strategicAi';
import { applyOrder } from '../core/campaign/orders';
import { holding, placed, stateWorld } from '../core/campaign/testWorld';
import type { CampaignScenario, CampaignState, Industry, Order, World } from '../core/campaign/types';
import { armyIn, createCampaign, heldShare } from '../core/campaign/world';
import { planOrders, playTick } from './strategic';

/** A row of regions with one province each: home, a, b, c, d, enemyHome. "me" starts with the first `mine` of them, and nobody trains units for "foe". */
const NAMES = ['home', 'a', 'b', 'c', 'd', 'enemyHome'] as const;
function row(mine: number, armies: CampaignScenario['armies'], stock = 0): { w: World; state: CampaignState } {
  const w: World = {
    rules: campaignRules,
    scenario: {
      id: 'row', sides: ['me', 'foe'], wars: [['foe', 'me']], startDate: '1941-01-01',
      goals: { me: ['enemyHome'], foe: ['home'] },
      regions: Object.fromEntries(
        NAMES.map((name, i) => [name, { home: i < mine ? 'me' : 'foe', factories: i === 0 || i === NAMES.length - 1 ? 8 : 0 }]),
      ),
      provinces: Object.fromEntries(
        NAMES.map((name, i) => [name, {
          region: name,
          terrain: 'plains',
          neighbors: Object.fromEntries(
            [NAMES[i - 1], NAMES[i + 1]].filter((id) => id !== undefined).map((id) => [id, 200]),
          ),
        }]),
      ),
      armies,
    },
  };
  const state = createCampaign(w);
  const pool = Object.fromEntries(Object.keys(campaignRules.industry.equipment).map((kind) => [kind, stock]));
  const { me, foe } = state.industry as { me: Industry; foe: Industry };
  const idle = { ...foe, staff: { lines: false, training: false, focuses: false } };
  return { w, state: { ...state, industry: { me: { ...me, pool }, foe: idle } } };
}

const plan = (w: World, state: CampaignState): Order[] => planOrders(state, w, 'me', strategicWeights);
const targets = (orders: readonly Order[]) => orders.flatMap((order) => (order.type === 'move' ? [order.to] : []));
/** Only "me" gives orders. */
function play(w: World, state: CampaignState, days: number): CampaignState {
  for (let i = 0; i < days * 4; i++) state = playTick(state, w, strategicWeights, (side) => side === 'me').state;
  return state;
}

describe('strategic AI', () => {
  it('attacks a weak army and leaves a strong one alone', () => {
    const weak = row(3, { b: { infantry: 4, tank: 2 }, c: { infantry: 2 } });
    expect(targets(plan(weak.w, weak.state))).toContain('c');
    const strong = row(3, { b: { infantry: 2 }, c: { infantry: 5, tank: 3 } });
    expect(targets(plan(strong.w, strong.state))).not.toContain('c');
  });

  it('gives up on an attack that goes badly', () => {
    const { w, state } = row(3, { b: { infantry: 2 }, c: { infantry: 5, tank: 3 } });
    const unitIds = armyIn(state, 'b').map(({ id }) => id);
    const fighting = playTick(applyOrder(state, w, 'me', { type: 'move', unitIds, to: 'c' }).state, w, strategicWeights, () => false).state;
    expect(fighting.battles.c).toBeDefined();
    expect(plan(w, fighting)).toContainEqual({ type: 'halt', unitIds });
  });

  it('rests before it attacks again', () => {
    const { w, state } = row(3, { b: { infantry: 4, tank: 2 }, c: { infantry: 2 } });
    const tired = { ...state, units: state.units.map((unit) => ({ ...unit, org: unit.side === 'me' ? 40 : 100 })) };
    expect(targets(plan(w, tired))).not.toContain('c');
  });

  it('walks into empty enemy land, all the way to the capital', () => {
    const { w, state } = row(3, { b: { infantry: 2 } });
    expect(play(w, state, 25).owners.c).toBe('me');
    expect(play(w, state, 90).winner).toBe('me');
  });

  it('stays near home as a small country, even with nobody in the way', () => {
    const { w, state } = row(1, { home: { infantry: 6 }, enemyHome: { infantry: 1 } });
    const world: World = { ...w, scenario: { ...w.scenario, majors: ['foe'] } };
    const far = placed(holding(world, state, 'me', 'a', 'b', 'c'), 'home', 'c');
    const marches = (range: number) => planOrders(far, world, 'me', { ...strategicWeights, range }).some((order) => order.type === 'move' && order.to === 'd');
    expect(marches(4)).toBe(true);
    expect(marches(3)).toBe(false);
    const ally: World = { ...world, scenario: { ...world.scenario, followers: { me: 'foe' } } };
    expect(planOrders(far, ally, 'me', { ...strategicWeights, range: 3 })).toContainEqual(expect.objectContaining({ type: 'move', to: 'd' }));
  });

  it('brings units from the rear to the front', () => {
    const { w, state } = row(4, { home: { infantry: 4 }, c: { infantry: 1 }, d: { infantry: 4 } });
    // One stays behind to guard the city.
    expect(armyIn(play(w, state, 40), 'c').length).toBeGreaterThanOrEqual(3);
  });

  it('trains units, near the front and in proportion', () => {
    const { w, state } = row(3, { b: { infantry: 5 }, d: { infantry: 1 } }, 30);
    const trained = plan(w, state).filter((order) => order.type === 'train');
    expect(trained).toHaveLength(campaignRules.trainLimit);
    expect(trained[0]).toEqual({ type: 'train', region: 'home', unitType: 'tank' });
  });

  it('plays the same way from the same state, and only by the rules', () => {
    const { w, state } = row(3, { b: { infantry: 4, tank: 2, air: 1 }, c: { infantry: 2 } }, 20);
    expect(plan(w, state)).toEqual(plan(w, state));
    expect(() => plan(w, state).reduce((now, order) => applyOrder(now, w, 'me', order).state, state)).not.toThrow();
  });

  it('does nothing during peace', () => {
    const { w, state } = row(3, { b: { infantry: 4 }, c: { infantry: 1 } });
    expect(targets(plan(w, { ...state, wars: [] }))).toEqual([]);
  });
});

describe('strategic AI in regions of several provinces', () => {
  /** The small world with states, by the real rules. */
  function states(armies: CampaignScenario['armies']): { w: World; state: CampaignState } {
    const { scenario } = stateWorld(armies);
    const provinces = Object.fromEntries(Object.entries(scenario.provinces).map(([id, def]) =>
      [id, { ...def, terrain: def.terrain === 'open' ? 'plains' : def.terrain }]));
    const regions = Object.fromEntries(Object.entries(scenario.regions).map(([id, { home, factories = 0 }]) => [id, { home, factories }]));
    const w: World = { rules: campaignRules, scenario: { ...scenario, regions, provinces } };
    return { w, state: createCampaign(w) };
  }
  const marches = (w: World, state: CampaignState, days: number): CampaignState => {
    for (let i = 0; i < days * 4 && !state.winner; i++) state = playTick(state, w, strategicWeights, (side) => side === 'red').state;
    return state;
  };

  it('covers every province of its front', () => {
    const { w, state } = states({ redCity: { infantry: 8 }, town: { infantry: 6 } });
    const gathered = { ...state, units: state.units.map((unit) => (unit.side === 'red' ? { ...unit, province: 'redCity' } : unit)) };
    const later = marches(w, gathered, 12);
    for (const id of ['redCity-1', 'redCity-2']) expect(armyIn(later, id).length, id).toBeGreaterThan(0);
  });

  it('takes a region province by province', () => {
    const { w, state } = states({ redCity: { infantry: 8, tank: 4 }, 'town-3': { infantry: 1 } });
    const later = marches(w, state, 60);
    expect([later.owners.town, heldShare(later, w, 'town')]).toEqual(['red', 1]);
  });

  it('leaves the empty provinces around a city for the city itself', () => {
    const { w, state } = states({ redCity: { infantry: 2 }, 'blueCity-2': { infantry: 1 } });
    const close = placed(placed(holding(w, state, 'red', 'town', 'town-1', 'blueCity-1'), 'redCity-1', 'blueCity-1'), 'redCity-2', 'blueCity-1');
    expect(planOrders(close, w, 'red', strategicWeights)).toContainEqual(expect.objectContaining({ type: 'move', to: 'blueCity' }));
  });
});

describe('armies of the player', () => {
  const army = { b: { infantry: 5, tank: 3 }, c: { infantry: 1 }, d: { infantry: 1 } };
  /** Nobody is played by the computer, so only the plans of the armies move anybody. */
  const watch = (w: World, state: CampaignState, days: number): CampaignState => {
    for (let i = 0; i < days * 4; i++) state = playTick(state, w, strategicWeights, () => false).state;
    return state;
  };
  const order = (w: World, state: CampaignState, ...orders: Order[]) =>
    orders.reduce((now, next) => applyOrder(now, w, 'me', next).state, state);

  it('hold their front until a plan is carried out', () => {
    const { w, state } = row(3, army);
    const ready = order(w, state, { type: 'organize' }, { type: 'plan', group: 'me-1', plan: { type: 'line', provinces: ['c'] } });
    expect(watch(w, ready, 40).owners.c).toBe('foe');
  });

  it('advance to their line, and stop there', () => {
    const { w, state } = row(3, army);
    const go = order(w, state, { type: 'organize' }, { type: 'plan', group: 'me-1', plan: { type: 'line', provinces: ['c'] } },
      { type: 'manage', group: 'me-1', running: true });
    const later = watch(w, go, 120);
    expect([later.owners.c, later.owners.d]).toEqual(['me', 'foe']);
    expect(later.groups[0]).toMatchObject({ plan: null, front: ['c'] });
  });

  it('move up to a front they are given', () => {
    const { w, state } = row(3, { home: { infantry: 3 } });
    expect(armyIn(watch(w, order(w, state, { type: 'organize' }), 40), 'b')).toHaveLength(3);
  });

  it('leave units alone that have been sent somewhere by hand', () => {
    const { w, state } = row(3, { b: { infantry: 4 } });
    const unitIds = armyIn(state, 'b').slice(0, 1).map(({ id }) => id);
    const sent = order(w, state, { type: 'organize' }, { type: 'move', unitIds, to: 'home' });
    expect(armyIn(watch(w, sent, 17), 'home')).toHaveLength(1);
  });

  it('attack at worse odds when they are bold', () => {
    const { w, state } = row(3, { b: { infantry: 5, tank: 2 }, c: { infantry: 4 } });
    const attacks = (stance: 'careful' | 'bold') => {
      const go = order(w, state, { type: 'organize' }, { type: 'plan', group: 'me-1', plan: { type: 'arrow', provinces: ['c'] } },
        { type: 'manage', group: 'me-1', running: true, stance });
      return watch(w, go, 3).battles.c !== undefined;
    };
    expect([attacks('careful'), attacks('bold')]).toEqual([false, true]);
  });
});
