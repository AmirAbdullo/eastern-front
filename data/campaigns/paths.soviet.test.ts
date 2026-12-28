import { expect, it } from 'vitest';
import { playCampaign, worldOf } from '../../scripts/campaigns';
import type { CampaignEvent } from '../../src/core/campaign/types';
import { areFriends, isAtWar } from '../../src/core/campaign/world';

const isWar = (event: CampaignEvent, side: string, on: string): boolean => event.type === 'war' && event.side === side && event.on === on;

it('with the West first: no treaty with Berlin, and war while France still fights', () => {
  const world = worldOf('world1936');
  let franceStood = false;
  // In a few games France is beaten before May 1940, and nobody has to decide about this war. This is not one of them.
  const { state } = playCampaign(world, 2, {
    days: 1700, paths: { ussr: 'west' },
    watch: (now, events) => {
      if (events.some((event) => isWar(event, 'ussr', 'germany'))) franceStood = !now.fallen.includes('france');
    },
  });
  expect(state.story.ussr!.taken).toMatchObject({ course: 'west', pact: 'west', finland: 'settle', spring: 'strike' });
  // Without the treaty there is no share of Poland, and the Baltic states stay what they are.
  expect(state.homes.lvov).toBe('poland');
  expect(state.homes.riga).toBe('latvia');
  expect(state.homes.kishinev).toBe('romania');
  expect(state.homes.viipuri).toBe('finland');
  expect(state.focus.ussr!.done).toEqual(expect.arrayContaining(['sov.london', 'sov.staffTalks', 'sov.springPlan']));
  expect(state.focus.ussr!.done).not.toContain('sov.berlin');
  expect(state.focus.germany!.done).not.toContain('ger.moscow');
  expect(isAtWar(state, world, 'ussr', 'germany')).toBe(true);
  expect(franceStood).toBe(true);
  expect(areFriends(state, 'ussr', 'germany')).toBe(false);
}, 300_000);

it('ready early: the treaty buys time, and the attack finds an army that expects it', () => {
  const world = worldOf('world1936');
  let caught: string | undefined;
  let attacked = false;
  const { state } = playCampaign(world, 1, {
    days: 2060, paths: { ussr: 'early' },
    watch: (now, events) => {
      if (!events.some((event) => isWar(event, 'germany', 'ussr'))) return;
      attacked = true;
      caught = now.caught.ussr;
    },
  });
  expect(state.story.ussr!.taken).toMatchObject({ plants: 'east', course: 'ready', pact: 'sign', line: 'old', warnings: 'mobilize', evacuation: 'all' });
  expect(state.focus.ussr!.done).toEqual(expect.arrayContaining(['sov.callUp', 'sov.warGames', 'sov.berlin', 'sov.reserveFront']));
  expect(attacked).toBe(true);
  expect(caught).toBeUndefined();
  expect(state.owners.moscow).toBe('ussr');
}, 300_000);
