import { describe, expect, it } from 'vitest';
import { playCampaign, worldOf } from '../../scripts/campaigns';
import { testComputer, testRandomPlay } from './playTests';

describe('playing barbarossa', () => {
  testRandomPlay('barbarossa');
  testComputer('barbarossa');

  it('takes Moscow from an opponent that only waits', () => {
    expect(playCampaign(worldOf('barbarossa'), 1, { idle: ['ussr'] }).state.winner).toBe('germany');
  }, 20_000);
});
