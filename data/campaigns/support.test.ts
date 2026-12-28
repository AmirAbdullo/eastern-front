import { describe, expect, it } from 'vitest';
import { ideologies, politicsADay, rivalOf, startPolitics } from '../../src/core/campaign/ideology';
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
    expect(campaign.politics).toEqual(startPolitics(world));
    expect(campaign).toMatchObject({ influence: [], attackers: {}, owners: start.owners });
    // And the days go on from there.
    expect(politicsADay(campaign, world, []).politics.germany!.rule).toBe('fascist');
  });
});

describe('the years of peace', () => {
  it('bring the coups of history on their day, the end of the war in Spain, and no other change', () => {
    const [world] = starts as [World];
    const events: CampaignEvent[] = [];
    let state = createCampaign(world);
    while (dayOf(world, state.tick) < '1939-04-02') state = politicsADay({ ...state, tick: state.tick + ticksPerDay(world) }, world, events);
    const changes = events.flatMap((event) => (event.type === 'regime' ? [`${event.side} ${event.from} ${event.to} ${event.way}`] : []));
    expect(changes).toEqual([
      'greece democratic neutral coup', 'brazil democratic neutral coup', 'romania democratic neutral coup', 'spain democratic neutral civilWar',
    ]);
    expect(events.filter(({ type }) => type === 'crisis')).toEqual([]);
  });
});
