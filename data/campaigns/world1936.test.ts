import { describe, expect, it } from 'vitest';
import { playCampaign, worldOf } from '../../scripts/campaigns';
import { isAtWar } from '../../src/core/campaign/world';
import { SLOWEST, testRandomPlay } from './playTests';

describe('playing world1936', () => {
  testRandomPlay('world1936');

  it('brings the war about by itself, much as it was', () => {
    const world = worldOf('world1936');
    let attacked = false;
    const { state, slowest } = playCampaign(world, 1, {
      days: 1450, watch: (_, events) => { attacked ||= events.some((event) => event.type === 'war' && event.side === 'japan' && event.on === 'china'); },
    });
    expect(state.homes.vienna).toBe('germany');
    expect(state.homes.tirana).toBe('italy');
    // How that war ends is up to them.
    expect(attacked).toBe(true);
    expect(isAtWar(state, world, 'germany', 'uk')).toBe(true);
    expect(isAtWar(state, world, 'germany', 'ussr')).toBe(false);
    expect(state.fallen).toContain('ethiopia');
    expect(slowest).toBeLessThan(SLOWEST);
  }, 90_000);
});
