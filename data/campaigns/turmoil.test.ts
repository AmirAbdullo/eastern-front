import { describe, expect, it } from 'vitest';
import { worldOf } from '../../scripts/campaigns';
import { playTick } from '../../src/ai/strategic';
import { ideologies } from '../../src/core/campaign/ideology';
import { applyOrder } from '../../src/core/campaign/orders';
import { readSave, writeSave } from '../../src/core/campaign/save';
import type { CampaignEvent, CampaignState, Ideology, Order, Support, World } from '../../src/core/campaign/types';
import { areEnemies, areFriends, createCampaign, isThere, ruleOf, ticksPerDay } from '../../src/core/campaign/world';
import { nextRandom } from '../../src/core/random';
import { strategicWeights } from '../strategicAi';

/** The world in turmoil: the computer plays, minds change overnight, and everybody meddles with everybody. The rules have to hold. */
function turmoil(world: World, seed: number, days: number, check: (state: CampaignState) => void): { state: CampaignState; events: CampaignEvent[] } {
  const { scenario, rules } = world;
  let state = createCampaign(world, seed);
  let dice = seed;
  const pick = <T>(items: readonly T[]): T => {
    const roll = nextRandom(dice);
    dice = roll.seed;
    return items[Math.floor(roll.value * items.length)]!;
  };
  const events: CampaignEvent[] = [];
  const sides = scenario.sides.filter((side) => state.politics[side]);
  for (let day = 0; day < days && !state.winner; day++) {
    if (day % 5 === 0) {
      // Every few days, two of three people of some country want something else.
      const [side, to] = [pick(sides), pick(ideologies)];
      const own = state.politics[side]!;
      const support = Object.fromEntries(ideologies.map((id) => [id, own.support[id] / 3 + (id === to ? 200 / 3 : 0)])) as unknown as Support;
      state = { ...state, politics: { ...state.politics, [side]: { ...own, support } } };
    }
    const [side, on] = [pick(sides), pick(sides)];
    const orders: Order[] = [
      { type: 'appoint', adviser: pick(Object.keys(rules.politics.advisers)), out: pick([true, false]) },
      { type: 'influence', on, stop: pick([true, false]) },
      { type: 'overthrow', on },
      { type: 'reform', to: pick(ideologies) },
      { type: 'resist' },
      { type: 'arm', on, rebels: pick([true, false]) },
    ];
    for (const order of orders) {
      try {
        const done = applyOrder(state, world, side, order);
        state = done.state;
        events.push(...done.events);
      } catch (error) {
        if ((error as Error).name !== 'IllegalActionError') throw error;
      }
    }
    for (let i = 0; i < ticksPerDay(world); i++) {
      const played = playTick(state, world, strategicWeights, () => true);
      state = played.state;
      events.push(...played.events);
    }
    check(state);
  }
  return { state, events };
}

describe.each(['world1936', 'world1939', 'world1941'])('turmoil in %s', (id) => {
  const world = worldOf(id);
  const { sides, blocs = {}, majors = [] } = world.scenario;
  const isGreat = (side: string) => majors.includes(side);
  const { advisers, seats, campaign } = world.rules.politics;

  function check(state: CampaignState): void {
    const wrong: string[] = [];
    for (const side of sides) {
      const own = state.politics[side];
      if (!own) continue;
      const shares = ideologies.map((ideology) => own.support[ideology]);
      if (Math.abs(shares.reduce((sum, share) => sum + share, 0) - 100) > 1e-6 || shares.some((share) => !(share >= 0))) wrong.push(`${side}: support of ${shares.join(' ')}`);
      if (own.advisers.length > seats[isGreat(side) ? 0 : 1] || own.advisers.some(({ id }) => !advisers[id])) wrong.push(`${side}: too many advisers`);
      if (own.war?.to === own.rule || own.crisis?.to === own.rule) wrong.push(`${side}: fights for the government it has`);
      if (own.war && own.war.until <= state.tick) wrong.push(`${side}: a civil war without end`);
      if (own.crisis && own.crisis.until < state.tick) wrong.push(`${side}: a crisis without end`);
      if ((own.war || own.crisis) && !isThere(state, world, side)) wrong.push(`${side}: is gone, and still in crisis`);
      const faction = state.factions[side];
      const kind: Ideology | undefined = faction === undefined ? undefined : blocs[faction];
      // Under fire, a country can stand with another kind, but not with the opposite one on the day of a change.
      if (kind && own.since === state.tick && kind !== own.rule && own.rule !== 'neutral') wrong.push(`${side}: changed, and stayed with the ${faction}`);
      for (const other of sides) if (areEnemies(state, side, other) && areFriends(state, side, other)) wrong.push(`${side}: at war with its friend ${other}`);
    }
    for (const { by, on } of state.influence) {
      if (!isThere(state, world, by) || !isThere(state, world, on) || areEnemies(state, by, on) || ruleOf(state, by) === ruleOf(state, on)) wrong.push(`a campaign of ${by} in ${on}`);
    }
    for (const by of sides) if (state.influence.filter((one) => one.by === by).length > campaign.most[isGreat(by) ? 0 : 1]) wrong.push(`${by}: too many campaigns`);
    if (wrong.length) throw new Error(`Tick ${state.tick}: ${wrong.join('; ')}`);
  }

  it('never breaks the rules, and can always be saved', () => {
    const { state, events } = turmoil(world, 5, 220, check);
    const ways = new Set(events.flatMap((event) => (event.type === 'regime' ? [event.way] : [])));
    expect([...ways].toSorted()).toEqual(['civilWar', 'coup', 'referendum']);
    const save = { player: 'germany', campaign: state };
    expect(readSave(writeSave(save), [world])).toEqual(save);
  }, 90_000);
});
