import { describe, expect, it } from 'vitest';
import { campaignRules } from '../../data/campaigns/campaignRules';
import { strategicWeights } from '../../data/strategicAi';
import { applyCampaignAction } from '../core/campaign/actions';
import type { CampaignAction, CampaignScenario, CampaignState, World } from '../core/campaign/types';
import { armyIn, createCampaign } from '../core/campaign/world';
import { planCampaignStep } from './strategic';

/** A row of regions: home, a, b, c, d, enemyHome. "me" starts with the first `mine` of them. */
const NAMES = ['home', 'a', 'b', 'c', 'd', 'enemyHome'] as const;
function row(mine: number, armies: CampaignScenario['armies'], points = 0): { w: World; state: CampaignState } {
  const w: World = {
    rules: campaignRules,
    scenario: {
      id: 'row', sides: ['me', 'foe'], startDate: '1941-01-01', daysPerTurn: 7,
      goals: { me: ['enemyHome'], foe: ['home'] },
      regions: Object.fromEntries(
        NAMES.map((name, i) => [name, {
          home: i < mine ? 'me' : 'foe',
          terrain: 'plains',
          output: i === 0 || i === NAMES.length - 1 ? 4 : 0,
          neighbors: [NAMES[i - 1], NAMES[i + 1]].filter((id) => id !== undefined),
        }]),
      ),
      armies,
    },
  };
  return { w, state: { ...createCampaign(w), points: { me: points, foe: 0 } } };
}

function playTurn(w: World, start: CampaignState): { state: CampaignState; actions: CampaignAction[] } {
  let state = start;
  const actions: CampaignAction[] = [];
  while (!state.winner && state.activeSide === start.activeSide) {
    const action = planCampaignStep(state, w, strategicWeights);
    state = applyCampaignAction(state, w, action).state;
    actions.push(action);
  }
  return { state, actions };
}

describe('strategic AI', () => {
  it('attacks a weak army and leaves a strong one alone', () => {
    const attacks = (foes: number) => {
      const { w, state } = row(3, { b: { infantry: 4, tank: 2 }, c: { infantry: foes } });
      return playTurn(w, state).actions.some((action) => action.type === 'attack');
    };
    expect(attacks(2)).toBe(true);
    const { w, state } = row(3, { b: { infantry: 2 }, c: { infantry: 5, tank: 3 } });
    expect(playTurn(w, state).actions.some((action) => action.type === 'attack')).toBe(false);
  });

  it('walks into empty enemy land, and takes the enemy capital when it can', () => {
    const { w, state } = row(3, { b: { infantry: 2 } });
    expect(playTurn(w, state).state.owners.c).toBe('me');
    const close = row(5, { d: { infantry: 1 } });
    expect(playTurn(close.w, close.state).state.winner).toBe('me');
  });

  it('brings units from the rear to the front', () => {
    const { w, state } = row(4, { home: { infantry: 3 }, d: { infantry: 5, tank: 3 } });
    const after = playTurn(w, state).state;
    expect(armyIn(after, 'home').length).toBeLessThan(3);
  });

  it('spends its points in a home city, on the type it is short of', () => {
    const { w, state } = row(3, { b: { infantry: 5 } }, 6);
    expect(playTurn(w, state).actions).toContainEqual({ type: 'train', region: 'home', unitType: 'tank' });
  });

  it('does not leave its capital open to an army next door', () => {
    const { w, state } = row(1, { home: { infantry: 3 }, a: { infantry: 3, tank: 2 } });
    expect(armyIn(playTurn(w, state).state, 'home').length).toBeGreaterThan(0);
  });

  it('keeps a guard at home even when the enemy is far away', () => {
    const { w, state } = row(4, { home: { infantry: 2, tank: 2 }, c: { infantry: 1 }, d: { infantry: 5, tank: 3 } });
    expect(armyIn(playTurn(w, state).state, 'home').map((unit) => unit.type)).toEqual(['infantry', 'infantry']);
  });

  it('still attacks when the enemy has no goal of its own and only holds out', () => {
    const { w, state } = row(3, { b: { infantry: 4, tank: 2 }, c: { infantry: 2 } });
    const { scenario } = w;
    const holding: World = {
      ...w, scenario: { ...scenario, goals: { ...scenario.goals, foe: [] }, deadline: { turn: 9, winner: 'foe' } },
    };
    expect(playTurn(holding, state).actions.some((action) => action.type === 'attack')).toBe(true);
    // And that enemy defends itself, although there is nothing it wants to take.
    const foesTurn = { ...state, activeSide: 'foe', points: { me: 0, foe: 6 } };
    expect(playTurn(holding, foesTurn).actions.some((action) => action.type === 'train')).toBe(true);
  });

  it('leaves partners alone and fights the common enemy', () => {
    const { w, state } = row(3, { b: { infantry: 5 }, c: { infantry: 1 } });
    const { scenario } = w;
    const three: World = {
      ...w, scenario: { ...scenario, sides: ['me', 'foe', 'pal'], partners: ['me', 'pal'], goals: { me: ['enemyHome'], foe: ['home'], pal: ['enemyHome'] } },
    };
    const shared: CampaignState = {
      ...state, sides: three.scenario.sides, points: { me: 0, foe: 0, pal: 0 },
      owners: { ...state.owners, c: 'pal' }, units: state.units.map((unit) => (unit.region === 'c' ? { ...unit, side: 'pal' } : unit)),
    };
    const { actions } = playTurn(three, shared);
    expect(actions.some((action) => action.type === 'attack' || (action.type === 'march' && action.to === 'c'))).toBe(false);
  });

  it('sends its wings to the army at the front, and lets them join the attack', () => {
    const { w, state } = row(3, { home: { infantry: 2, air: 1 }, b: { infantry: 5, tank: 3 }, c: { infantry: 8 } });
    const moved = playTurn(w, state).state;
    expect(moved.units.find(({ type }) => type === 'air')!.region).not.toBe('home');
    const close = row(3, { b: { infantry: 4, tank: 2, air: 2 }, c: { infantry: 4 } });
    const attack = playTurn(close.w, close.state).actions.find((action) => action.type === 'attack');
    expect(attack!.unitIds.filter((id) => id.includes('air'))).toHaveLength(2);
  });

  it('never leaves its capital to the wings alone', () => {
    const { w, state } = row(1, { home: { infantry: 2, air: 2 }, a: { infantry: 1 } });
    expect(armyIn(playTurn(w, state).state, 'home').some(({ type }) => type === 'infantry')).toBe(true);
  });

  it('gives the same order for the same state, and leaves the state alone', () => {
    const { w, state } = row(3, { b: { infantry: 4, tank: 2 }, c: { infantry: 3 } }, 9);
    const copy = JSON.parse(JSON.stringify(state)) as CampaignState;
    const order = planCampaignStep(state, w, strategicWeights);
    expect(state).toEqual(copy);
    expect(planCampaignStep(copy, w, strategicWeights)).toEqual(order);
  });
});
