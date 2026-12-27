import { expect, it } from 'vitest';
import { playCampaign, worldOf } from '../../scripts/campaigns';
import { isAtWar } from '../../src/core/campaign/world';

it('against the west first: the Soviet Union is kept quiet, and Britain gets a landing instead of an air war', () => {
  const world = worldOf('world1936');
  const inBritain: string[] = [];
  const { state } = playCampaign(world, 1, {
    days: 2090, paths: { germany: 'west' },
    watch: (_, events) => {
      for (const event of events) {
        if (event.type === 'captured' && event.side === 'germany' && world.scenario.regions[world.scenario.provinces[event.province]!.region]!.home === 'uk') inBritain.push(event.province);
      }
    },
  });
  expect(state.story.germany!.taken).toMatchObject({ strategy: 'west', pact: 'sign', britain: 'sea', barbarossa: 'align' });
  expect(state.fallen).toContain('france');
  expect(isAtWar(state, world, 'germany', 'uk')).toBe(true);
  expect(isAtWar(state, world, 'germany', 'ussr')).toBe(false);
  expect(state.aims.axis).toEqual(['paris', 'london', 'suez']);
  // It has crossed the Channel.
  expect(inBritain.length).toBeGreaterThan(0);
}, 300_000);
