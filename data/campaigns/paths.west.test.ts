import { expect, it } from 'vitest';
import { playCampaign, worldOf } from '../../scripts/campaigns';
import { isAtWar } from '../../src/core/campaign/world';

it('against the west first: the Soviet Union is kept quiet, and Britain gets a landing instead of an air war', () => {
  const world = worldOf('world1936');
  const { state } = playCampaign(world, 1, { days: 1960, paths: { germany: 'west' } });
  expect(state.story.germany!.taken).toMatchObject({ strategy: 'west', pact: 'sign', britain: 'sea', barbarossa: 'align' });
  expect(state.fallen).toContain('france');
  expect(isAtWar(state, world, 'germany', 'uk')).toBe(true);
  expect(isAtWar(state, world, 'germany', 'ussr')).toBe(false);
  expect(state.aims.axis).toEqual(['paris', 'london', 'suez']);
  expect(world.scenario.regions.london!.home).toBe('uk');
  expect(state.units.some(({ side, province }) => side === 'germany' && world.scenario.provinces[province]!.region === 'london') || state.holders.london === 'germany').toBe(true);
}, 300_000);
