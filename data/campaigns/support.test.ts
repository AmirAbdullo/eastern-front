import { describe, expect, it } from 'vitest';
import { ideologies, pastPolitics, politicsADay, rivalOf } from '../../src/core/campaign/ideology';
import { readSave, writeSave } from '../../src/core/campaign/save';
import type { CampaignEvent, CampaignState, Support, World } from '../../src/core/campaign/types';
import { createCampaign, dayOf, isThere, ticksPerDay } from '../../src/core/campaign/world';
import { campaignRules } from './campaignRules';
import { interests, support1936, support1939, support1941, upheavals } from './support';
import { world1936, world1939, world1941 } from './worldWar';

const starts: readonly World[] = [world1936, world1939, world1941].map((scenario) => ({ scenario, rules: campaignRules }));
const total = (support: Support): number => ideologies.reduce((sum, id) => sum + support[id], 0);
const { majority } = campaignRules.politics;

describe('the tables', () => {
  it('add up to a hundred, and only name countries that there are', () => {
    for (const table of [support1936, support1939, support1941]) {
      for (const [side, support] of Object.entries(table)) {
        expect(world1936.sides, side).toContain(side);
        expect(total(support), side).toBe(100);
        for (const id of ideologies) expect(support[id], `${side} ${id}`).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('leave room for the coups of history, which come after the first day', () => {
    for (const { side, on, to, until, below } of upheavals) {
      const rule = world1936.ideologies![side]!;
      expect(rule, side).not.toBe(to);
      expect(on > world1936.startDate && (until ?? '9999') > on, side).toBe(true);
      expect(support1936[side]![rule], side).toBeLessThan(below);
    }
  });

  it('name whom a great power courts, and never itself', () => {
    for (const [by, wanted] of Object.entries(interests)) {
      expect(world1936.majors).toContain(by);
      for (const on of Object.keys(wanted)) {
        expect(world1936.sides).toContain(on);
        expect(on).not.toBe(by);
      }
    }
  });
});

describe.each(starts.map((world) => [world.scenario.id, world] as const))('the governments of %s', (_, world) => {
  const start = createCampaign(world);

  it('rest on enough people, in every country', () => {
    expect(Object.keys(start.politics).toSorted()).toEqual([...world.scenario.sides].toSorted());
    for (const [side, own] of Object.entries(start.politics)) {
      // A country that is missing in the tables gets its numbers from what its people are used to.
      expect(total(own.support), side).toBeCloseTo(100);
      expect(total(own.roots), side).toBeCloseTo(100);
      expect(own.rule, side).toBe(world.scenario.ideologies![side]);
      expect(own.support[rivalOf(own)], side).toBeLessThan(majority);
    }
  });

  it('are not in trouble in the first month', () => {
    const events: CampaignEvent[] = [];
    let state: CampaignState = start;
    for (let day = 0; day < 30; day++) {
      state = politicsADay({ ...state, tick: state.tick + ticksPerDay(world) }, world, events);
    }
    expect(events).toEqual([]);
    for (const side of world.scenario.sides.filter((id) => isThere(state, world, id))) {
      expect(state.politics[side], side).toMatchObject({ rule: start.politics[side]!.rule, crisis: null, war: null });
    }
  });

  it('are filled in for a save from before there were any', () => {
    const { politics: _politics, influence: _influence, attackers: _attackers, ...old } = { ...start, tick: 200 * ticksPerDay(world) };
    const { campaign } = readSave(writeSave({ player: 'germany', campaign: old as CampaignState }), [world]);
    expect(campaign.politics).toEqual(pastPolitics(world, campaign.tick));
    expect(campaign).toMatchObject({ influence: [], attackers: start.attackers, owners: start.owners });
    // And the days go on from there.
    expect(politicsADay(campaign, world, []).politics.germany!.rule).toBe('fascist');
  });
});

describe('the years of peace', () => {
  it('bring the coups of history on their day, the end of the war in Spain, and no other change', () => {
    const [world] = starts as [World];
    const events: CampaignEvent[] = [];
    const start = createCampaign(world);
    const { politics: _, ...old } = start;
    // The day before a change, the day itself, and some time after it.
    const looks = ['1936-07-16', '1936-07-17', '1937-01-01', '1937-11-10', '1938-06-01', '1939-03-31', '1939-04-01'];
    let state = start;
    while (dayOf(world, state.tick) < '1939-04-02') {
      state = politicsADay({ ...state, tick: state.tick + ticksPerDay(world) }, world, events);
      const today = dayOf(world, state.tick);
      if (!looks.includes(today)) continue;
      // An old save from that day, which knows nothing of governments, gets the same ones.
      const { campaign } = readSave(writeSave({ player: 'germany', campaign: { ...old, tick: state.tick } as CampaignState }), [world]);
      for (const [side, { rule, since, war, support }] of Object.entries(campaign.politics)) {
        const now = state.politics[side]!;
        expect({ rule, since, war }, `${side} ${today}`).toEqual({ rule: now.rule, since: now.since, war: now.war });
        expect(total(support), side).toBeCloseTo(100);
        // The slow changes of the years between are not made up for, but a new government has about as many people behind it.
        if (since !== null || war) expect(Math.abs(support[rule] - now.support[rule]), `${side} ${today}`).toBeLessThan(10);
      }
    }
    const changes = events.flatMap((event) => (event.type === 'regime' ? [`${event.side} ${event.from} ${event.to} ${event.way}`] : []));
    expect(changes).toEqual([
      'greece democratic neutral coup', 'brazil democratic neutral coup', 'romania democratic neutral coup', 'spain democratic neutral civilWar',
    ]);
    expect(events.filter(({ type }) => type === 'crisis')).toEqual([]);
  });
});
