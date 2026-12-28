import { describe, expect, it } from 'vitest';
import { hasOfficers, officerOf } from '../../data/officers';
import { loadMap } from '../../data/map';
import texts from '../../data/textEnglish.json';
import { applyOrder } from '../core/campaign/orders';
import type { CampaignState, World } from '../core/campaign/types';
import { createCampaign, suppliedProvinces } from '../core/campaign/world';
import { worldOf, worlds } from '../screens/worlds';
import { alarmIds, alarmsOf, looseUnits, openTowns } from './alarms';
import type { News, NewsKind } from './campaignPanel';
import { doingOf, handOf, isAtSea, rackOf } from './cards';
import { choicesOf } from './choices';
import { factorySums, flowSums, idleFactories, menSum, politicsSum, storeSums, supplySum } from './ledgerSums';
import { lineUpNews, stayFor } from './toasts';

await loadMap();
const [peace, war] = [worldOf('world1936'), worldOf('world1941')];
const atPeace = createCampaign(peace, 1);
const atWar = applyOrder(createCampaign(war, 1), war, 'ussr', { type: 'organize' }).state;

/** With some factories of a side taken off their lines, and nobody of the staff to put them back. */
function withIdle(state: CampaignState, side: string): CampaignState {
  const free = applyOrder(state, war, side, { type: 'staff', lines: false }).state;
  const [line] = Object.entries(free.industry[side]!.lines).toSorted(([, a], [, b]) => b.factories - a.factories)[0]!;
  return applyOrder(free, war, side, { type: 'lines', factories: { [line]: 0 } }).state;
}
const lamp = (state: CampaignState, world: World, side: string, id: string) => alarmsOf(state, world, side).find((one) => one.id === id)!;

describe('the ledger', () => {
  it('counts every factory once: on a line or idle', () => {
    for (const state of [atWar, withIdle(atWar, 'ussr')]) {
      const { all, idle, lines } = factorySums(state, war, 'ussr');
      expect(idle + lines.reduce((sum, { factories }) => sum + factories, 0)).toBe(all);
    }
    expect(idleFactories(withIdle(atWar, 'ussr'), war, 'ussr')).toBeGreaterThan(0);
  });

  it('has a sum for every kind of equipment and every resource', () => {
    expect(storeSums(atWar, war, 'ussr').map(({ id }) => id)).toEqual(Object.keys(war.rules.industry.equipment));
    for (const { have, need, short } of flowSums(atWar, war, 'germany')) expect(short).toBe(have < need - 0.05);
  });

  it('says how many units a country has, and may have in peace and in war', () => {
    const { field, training, most, inWar, atWar: fights } = menSum(atPeace, peace, 'germany');
    expect(field).toBe(atPeace.units.filter(({ side }) => side === 'germany').length);
    expect(training).toBe(atPeace.training.filter(({ region }) => atPeace.owners[region] === 'germany').length);
    expect(fights).toBe(false);
    expect(inWar).toBeGreaterThanOrEqual(most);
  });

  it('finds everybody without supply', () => {
    const { units, cut } = supplySum(atWar, war, 'ussr');
    const supplied = suppliedProvinces(atWar, war, 'ussr');
    const own = atWar.units.filter(({ side }) => side === 'ussr');
    expect(units).toBe(own.length);
    expect(cut.reduce((sum, [, count]) => sum + count, 0)).toBe(own.filter(({ province }) => !supplied.has(province)).length);
  });

  it('knows the focuses and the wars', () => {
    const { done, all, enemies } = politicsSum(atPeace, peace, 'germany');
    expect(all).toBeGreaterThan(done);
    expect(enemies).toBe(0);
    expect(politicsSum(atWar, war, 'ussr').enemies).toBeGreaterThan(0);
  });
});

describe('the alarm lamps', () => {
  it('are always the same ones in the same order, with somewhere to go when they are lit', () => {
    for (const [state, world, side] of [[atPeace, peace, 'germany'], [atWar, war, 'ussr']] as const) {
      const alarms = alarmsOf(state, world, side);
      expect(alarms.map(({ id }) => id)).toEqual([...alarmIds]);
      for (const { count, spots } of alarms) expect(spots.length > 0).toBe(count > 0);
    }
  });

  it('light up for idle factories', () => {
    expect(lamp(withIdle(atWar, 'ussr'), war, 'ussr', 'factories').spots).toEqual(['production']);
  });

  it('show units that nobody leads in war, but not in peace', () => {
    expect(looseUnits(atPeace, peace, 'germany').size).toBe(0);
    const group = atWar.groups.find(({ side }) => side === 'ussr')!;
    const units = atWar.units.filter((unit) => unit.group === group.id && unit.path.length === 0);
    const before = lamp(atWar, war, 'ussr', 'units').count;
    const left = applyOrder(atWar, war, 'ussr', { type: 'disband', group: group.id }).state;
    expect(lamp(left, war, 'ussr', 'units').count).toBeGreaterThanOrEqual(before + units.length);
  });

  it('show a town at the front once its defenders are gone, and not before', () => {
    const [town] = [...new Set(atWar.units.filter(({ side }) => side === 'ussr').map(({ province }) => province))]
      .filter((id) => openTowns({ ...atWar, units: atWar.units.filter(({ province }) => province !== id) }, war, 'ussr').includes(id));
    expect(town).toBeDefined();
    expect(openTowns(atWar, war, 'ussr')).not.toContain(town);
  });

  it('show worn-out armies, the worst first', () => {
    const groups = atWar.groups.filter(({ side }) => side === 'ussr').slice(0, 2).map(({ id }) => id);
    const units = atWar.units.map((unit) => (unit.group === groups[0] ? { ...unit, org: 30 } : unit.group === groups[1] ? { ...unit, org: 10 } : unit));
    expect(lamp({ ...atWar, units }, war, 'ussr', 'worn').spots).toEqual([{ group: groups[1] }, { group: groups[0] }]);
  });
});

describe('the in-tray', () => {
  const kinds = (state: CampaignState, world: World, side: string) => choicesOf(state, world, side).map(({ kind }) => kind);

  it('asks for a focus while none is under way, unless the staff picks', () => {
    const free = { ...atPeace, focus: { ...atPeace.focus, germany: { ...atPeace.focus.germany!, current: null } } };
    const own = applyOrder(free, peace, 'germany', { type: 'staff', focuses: false }).state;
    expect(kinds(own, peace, 'germany')).toContain('focus');
    expect(kinds(applyOrder(own, peace, 'germany', { type: 'staff', focuses: true }).state, peace, 'germany')).not.toContain('focus');
  });

  it('asks about idle factories only when the player runs them', () => {
    const idle = withIdle(atWar, 'ussr');
    expect(kinds(idle, war, 'ussr')).toContain('factories');
    expect(kinds(applyOrder(idle, war, 'ussr', { type: 'staff', lines: true }).state, war, 'ussr')).not.toContain('factories');
  });

  it('holds a plan until its army is let go', () => {
    const group = atWar.groups.find(({ side, front }) => side === 'ussr' && front.length > 0)!;
    const target = Object.keys(atWar.holders).find((id) => atWar.holders[id] === 'germany')!;
    const groups = atWar.groups.map((one) => (one.id === group.id ? { ...one, plan: { type: 'line' as const, provinces: [target] }, running: false } : one));
    const planned = { ...atWar, groups };
    expect(choicesOf(planned, war, 'ussr')).toContainEqual(expect.objectContaining({ kind: 'plan', group: group.id }));
    expect(kinds({ ...planned, groups: groups.map((one) => ({ ...one, running: true })) }, war, 'ussr')).not.toContain('plan');
  });

  it('says that a majority wants another government, first of all', () => {
    const own = atPeace.politics.germany!;
    const crisis = { to: 'democratic', way: 'coup', until: atPeace.tick + 40 } as const;
    const [first] = choicesOf({ ...atPeace, politics: { ...atPeace.politics, germany: { ...own, crisis } } }, peace, 'germany');
    expect(first).toMatchObject({ kind: 'crisis', to: 'democratic', until: crisis.until });
  });

  it('asks for an adviser only while the government is weak and a seat is empty', () => {
    const own = atPeace.politics.germany!;
    const asks = (fascist: number, ids: readonly string[] = [], unrest = 0) => choicesOf({
      ...atPeace, politics: { ...atPeace.politics, germany: { ...own, unrest, support: { democratic: 95 - fascist, fascist, communist: 3, neutral: 2 }, advisers: ids.map((id) => ({ id, since: 0 })) } },
    }, peace, 'germany').some(({ kind }) => kind === 'adviser');
    expect([asks(54.9), asks(55), asks(40, ['press']), asks(40, ['press', 'mediator'])]).toEqual([true, false, true, false]);
    // Everybody is busy with the change.
    expect(asks(40, [], atPeace.tick + 10)).toBe(false);
  });

  it('never has two slips with the same key', () => {
    const keys = choicesOf(withIdle(atWar, 'ussr'), war, 'ussr').map(({ key }) => key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('news that wait their turn', () => {
  const news = (kind: NewsKind, text: string): News => ({ kind, text, province: null });

  it('let the urgent go first, and each kind in the order it came', () => {
    const line = lineUpNews([news('unit', '1'), news('factory', '2')], [news('war', '3'), news('unit', '4'), news('regionLost', '5')]);
    expect(line.map(({ text }) => text)).toEqual(['3', '5', '1', '2', '4']);
  });

  it('lose the oldest of the others when there are too many', () => {
    const many = Array.from({ length: 20 }, (_, i) => news('unit', String(i)));
    const line = lineUpNews(many, [news('war', 'war')]);
    expect(line).toHaveLength(12);
    expect(line[0]!.text).toBe('war');
    expect(line.at(-1)!.text).toBe('19');
  });

  it('stay a shorter time the more there are behind them', () => {
    const times = [0, 1, 3, 7, 12].map(stayFor);
    expect(times).toEqual(times.toSorted((a, b) => b - a));
    expect(times.at(-1)).toBeGreaterThanOrEqual(2000);
  });
});

describe('the cards of the armies', () => {
  it('have everybody on one of them', () => {
    const cards = rackOf(atWar, war, 'ussr');
    const own = atWar.units.filter(({ side }) => side === 'ussr');
    expect(new Set(cards.flatMap(({ units }) => units.map(({ id }) => id))).size).toBe(own.length);
    expect(cards.filter(({ kind }) => kind === 'army').map(({ group }) => group!.number)).toEqual(
      atWar.groups.filter(({ side }) => side === 'ussr').map(({ number }) => number).toSorted((a, b) => a - b),
    );
  });

  it('have one for troops at sea', () => {
    const coast = Object.entries(war.scenario.provinces).find(([, { sea = [] }]) => sea.length > 0)!;
    const units = atWar.units.map((unit, i) => (i === atWar.units.findIndex(({ side, type }) => side === 'ussr' && type === 'infantry')
      ? { ...unit, province: coast[0], path: [coast[1].sea![0]!] } : unit));
    const card = rackOf({ ...atWar, units }, war, 'ussr').find(({ kind }) => kind === 'sea')!;
    expect(card.units).toHaveLength(1);
    expect(isAtSea(war, card.units[0]!)).toBe(true);
    expect(doingOf({ ...atWar, battles: {} }, card.units)).toEqual({ battles: 0, marching: 1 });
  });

  it('are in the hand for each army that has somebody among the picked', () => {
    const [a, b] = atWar.groups.filter(({ side }) => side === 'ussr') as [typeof atWar.groups[number], typeof atWar.groups[number]];
    const inA = atWar.units.filter(({ group }) => group === a.id);
    const inB = atWar.units.filter(({ group }) => group === b.id);
    expect(handOf(atWar, war, a, []).map(({ key, units }) => [key, units.length])).toEqual([[a.id, inA.length]]);
    const hand = handOf(atWar, war, null, [...inA, inB[0]!]);
    expect(hand.map(({ key, units, all }) => [key, units.length, all])).toEqual([[a.id, inA.length, inA.length], [b.id, 1, inB.length]]);
    expect(handOf(atWar, war, null, [])).toEqual([]);
  });
});

describe('officers', () => {
  it('are there for every country that can be played', () => {
    const sides = new Set(worlds.flatMap(({ scenario }) => scenario.playable ?? scenario.sides));
    expect([...sides].filter((side) => !hasOfficers(side))).toEqual([]);
  });

  it('are the same for the same army, and others for the next one', () => {
    expect(officerOf('germany', 3)).toEqual(officerOf('germany', 3));
    expect(new Set([1, 2, 3, 4, 5, 6].map((number) => officerOf('germany', number).name)).size).toBe(6);
  });
});

it('every lamp, slip and plate has its words', () => {
  const wanted = [
    ...alarmIds.flatMap((id) => [`alarm.${id}`, `alarm.${id}.text`, `alarm.${id}.dark`]),
    ...['crisis', 'adviser', 'offer', 'pocket', 'focus', 'join', 'battle', 'plan', 'factories', 'units'].map((kind) => `tray.${kind}.answer`),
  ];
  expect(wanted.filter((key) => !(key in texts))).toEqual([]);
});
