import { describe, expect, it } from 'vitest';
import { tutorialWorld as world } from '../../scripts/campaigns';
import { playTick } from '../../src/ai/strategic';
import { applyOrder } from '../../src/core/campaign/orders';
import { armyIn, createCampaign, ticksPerDay } from '../../src/core/campaign/world';
import type { CampaignState } from '../../src/core/campaign/types';
import { INFANTRY, opening, TANKS } from '../../src/screens/lessons';
import { strategicWeights } from '../strategicAi';
import { testRandomPlay } from './playTests';

/** Someone new: the two armies of the lessons attack the city, and go on to the next one when it has fallen. Nothing else. */
function beginner(seed: number): { state: CampaignState; rostov: number; days: number } {
  let state = applyOrder(createCampaign(world, seed), world, 'ussr', opening).state;
  let rostov = 0;
  const armies = new Set([INFANTRY, TANKS].flatMap((province) => armyIn(state, province)).map(({ id }) => id));
  const send = (to: string): void => {
    const unitIds = state.units.filter(({ id, path, province }) => armies.has(id) && path.length === 0 && province !== to).map(({ id }) => id);
    if (unitIds.length > 0) state = applyOrder(state, world, 'ussr', { type: 'move', unitIds, to }).state;
  };
  while (!state.winner && state.tick < 200 * ticksPerDay(world)) {
    const taken = state.holders.rostov === 'ussr';
    if (taken && rostov === 0) rostov = state.tick / ticksPerDay(world);
    // They look at it every other day.
    if (state.tick % (2 * ticksPerDay(world)) === 0) send(taken ? 'stalino' : 'rostov');
    state = playTick(state, world, strategicWeights, (side) => side === 'germany').state;
  }
  return { state, rostov, days: state.tick / ticksPerDay(world) };
}

describe('the tutorial', () => {
  const games = Array.from({ length: 12 }, (_, i) => beginner(i * 7919 + 1));

  it('is won by somebody who only does what the lessons say', () => {
    expect(games.map(({ state }) => state.winner)).toEqual(games.map(() => 'ussr'));
  });

  it('is short: Rostov falls within weeks, and the end comes in a few months', () => {
    for (const { rostov, days } of games) {
      expect(rostov).toBeGreaterThan(1);
      expect(rostov).toBeLessThan(45);
      expect(days).toBeLessThan(120);
    }
  });

  it('leaves time to read: the Germans take nothing in the first weeks from a player who does nothing', () => {
    let state = createCampaign(world, 5);
    for (let i = 0; i < 40 * ticksPerDay(world); i++) state = playTick(state, world, strategicWeights, (side) => side === 'germany').state;
    expect(Object.values(state.owners).filter((side) => side === 'ussr')).toHaveLength(4);
  });
});

describe('playing the tutorial at random', () => testRandomPlay('rostov'));
