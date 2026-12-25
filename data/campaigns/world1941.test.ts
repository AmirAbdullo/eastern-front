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
    expect(['minsk', 'kiev', 'riga'].filter((city) => state.holders[city] === 'germany')).not.toEqual([]);
    // A state only changes its owner with the last of its provinces, so what counts is the land.
    const lost = Object.entries(world.scenario.provinces).filter(([id, { region }]) => state.homes[region] === 'ussr' && state.holders[id] !== 'ussr');
    expect(lost.length).toBeGreaterThan(90);
    expect(state.owners.moscow).toBe('ussr');
    expect(slowest).toBeLessThan(SLOWEST);
  }, 90_000);
});
