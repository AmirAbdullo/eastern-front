import { describe, expect, it } from 'vitest';
import { playCampaign, worldOf } from '../../scripts/campaigns';
import { isAtWar } from '../../src/core/campaign/world';
import { SLOWEST, testRandomPlay } from './playTests';

describe('playing world1941', () => {
  testRandomPlay('world1941');

  it('drives deep into the Soviet Union and brings America into the war', () => {
    const world = worldOf('world1941');
    const { state, slowest } = playCampaign(world, 1, { days: 240 });
    expect(isAtWar(state, world, 'usa', 'japan')).toBe(true);
    expect(state.owners.minsk).toBe('germany');
    expect(state.owners.moscow).toBe('ussr');
    expect(slowest).toBeLessThan(SLOWEST);
  }, 90_000);
});
