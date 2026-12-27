import { expect, it } from 'vitest';
import { playCampaign, worldOf } from '../../scripts/campaigns';
import { areFriends, isAtWar } from '../../src/core/campaign/world';

it('against the Soviet Union, with Poland and with the west at peace', () => {
  const world = worldOf('world1936');
  const { state } = playCampaign(world, 1, { days: 2030, paths: { germany: 'east' } });
  expect(state.story.germany!.taken).toMatchObject({ strategy: 'east', prague: 'keep', pact: 'poland' });
  expect(state.homes.prague).toBe('czechoslovakia');
  expect(areFriends(state, 'germany', 'poland')).toBe(true);
  expect(isAtWar(state, world, 'germany', 'ussr')).toBe(true);
  expect(isAtWar(state, world, 'poland', 'ussr')).toBe(true);
  for (const other of ['uk', 'france', 'usa']) expect(isAtWar(state, world, 'germany', other)).toBe(false);
  expect(state.owners.lvov).toBe('poland');
}, 300_000);
