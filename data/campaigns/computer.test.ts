import { describe, expect, it } from 'vitest';
import { playCampaign, worldOf } from '../../scripts/campaigns';
import { planOrders, playTick } from '../../src/ai/strategic';
import { enemiesOf } from '../../src/core/campaign/politics';
import { daysTo } from '../../src/core/campaign/route';
import type { CampaignEvent, CampaignState } from '../../src/core/campaign/types';
import { armyIn, canInvade, createCampaign, isWing } from '../../src/core/campaign/world';
import { strategicWeights } from '../strategicAi';

const world = worldOf('world1939');

/** Four months of the war of 1939, with everything that happened. */
function autumn(): { states: CampaignState[]; events: CampaignEvent[] } {
  const [states, events]: [CampaignState[], CampaignEvent[]] = [[], []];
  playCampaign(world, 1, { days: 120, watch: (state, news) => {
    if (state.tick % 80 === 0) states.push(state);
    events.push(...news);
  } });
  return { states, events };
}

describe('the computer in the war of 1939', () => {
  const { states, events } = autumn();
  const last = states.at(-1)!;

  it('keeps Japan out of the war in Europe until it has planned to join', () => {
    expect(enemiesOf(last, 'japan')).toEqual(['china']);
    expect(last.factions.japan).toBeUndefined();
  });

  it('sends nobody on a journey around the world', () => {
    for (const state of states) {
      const far = state.units.filter((unit) => {
        if (isWing(world, unit)) return false;
        const way = [unit.province, ...unit.path];
        return way.slice(1).reduce((days, to, i) => days + daysTo(state, world, unit.side, unit.type, way[i]!, to), 0) > 120;
      });
      expect(far.length).toBeLessThan(state.units.length / 50);
    }
  });

  it('tells of every country that enters an alliance or a war', () => {
    const start = createCampaign(world);
    const joined = Object.keys(last.factions).filter((id) => !start.factions[id]);
    for (const side of joined) expect(events).toContainEqual(expect.objectContaining({ type: 'joined', side }));
  });
});

describe('the computer in the war of 1941', () => {
  const east = worldOf('world1941');

  it('keeps a garrison in Leningrad when the front comes close', () => {
    let garrison = 99;
    playCampaign(east, 1, { days: 60, watch: (state) => {
      if (state.holders.leningrad === 'ussr') garrison = Math.min(garrison, armyIn(state, 'leningrad').filter((unit) => !isWing(east, unit)).length);
      else garrison = 0;
    } });
    expect(garrison).toBeGreaterThan(0);
  });

  it('orders nothing that the rules forbid', () => {
    const state = createCampaign(east);
    for (const side of east.scenario.sides) expect(() => planOrders(state, east, side, strategicWeights)).not.toThrow();
    expect(playTick(state, east, strategicWeights).state.tick).toBe(1);
  });
});

describe('ships', () => {
  it.each(['grandCampaign', 'overlord'])('only take those to an enemy coast in %s who are meant to have them', (id) => {
    const campaign = worldOf(id);
    const { scenario } = campaign;
    const state = createCampaign(campaign);
    const able = new Set<string>();
    for (const [from, { sea = [], strait = [] }] of Object.entries(scenario.provinces)) {
      const side = state.holders[from]!;
      if (sea.some((to) => !strait.includes(to) && canInvade(state, campaign, side, from, to))) able.add(side);
    }
    expect([...able]).toEqual(scenario.landings);
  });
});
