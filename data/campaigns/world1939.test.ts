import { describe, expect, it } from 'vitest';
import { playCampaign, worldOf } from '../../scripts/campaigns';
import { isAtWar } from '../../src/core/campaign/world';
import { SLOWEST, testRandomPlay } from './playTests';

describe('playing world1939', () => {
  testRandomPlay('world1939');

  it('takes Poland first and lets Germany turn east after that', () => {
    const world = worldOf('world1939');
    const { state, slowest } = playCampaign(world, 1, { days: 720 });
    expect(state.fallen).toContain('poland');
    expect(state.owners.warsaw).not.toBe('poland');
    expect(state.fallen).toContain('france');
    expect(state.fallen).not.toContain('uk');
    expect(isAtWar(state, world, 'germany', 'ussr')).toBe(true);
    expect(state.factions.hungary).toBe('axis');
    expect(slowest).toBeLessThan(SLOWEST);
  }, 90_000);
});
