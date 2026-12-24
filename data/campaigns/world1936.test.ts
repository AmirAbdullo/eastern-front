import { describe, expect, it } from 'vitest';
import { playCampaign, worldOf } from '../../scripts/campaigns';
import { isAtWar } from '../../src/core/campaign/world';
import { SLOWEST, testRandomPlay } from './playTests';

describe('playing world1936', () => {
  testRandomPlay('world1936');

  it('brings the war about by itself, much as it was', () => {
    const world = worldOf('world1936');
    const { state, slowest } = playCampaign(world, 1, { days: 1450 });
    expect(state.homes.vienna).toBe('germany');
    expect(state.homes.tirana).toBe('italy');
    expect(isAtWar(state, world, 'japan', 'china') || state.fallen.includes('china')).toBe(true);
    expect(isAtWar(state, world, 'germany', 'uk')).toBe(true);
    expect(isAtWar(state, world, 'germany', 'ussr')).toBe(false);
    expect(state.fallen).toContain('ethiopia');
    expect(slowest).toBeLessThan(SLOWEST);
  }, 40_000);
});
