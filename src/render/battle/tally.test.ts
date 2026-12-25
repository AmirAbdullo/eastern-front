import { describe, expect, it } from 'vitest';
import { riverCrossing } from '../../../data/battles/riverCrossing';
import { ruleset } from '../../../data/ruleset';
import { createBattle } from '../../core/battle';
import type { BattleEvent, BattleState } from '../../core/types';
import { medalsFor } from './medals';
import { count, reportOf, startTally } from './tally';

const start = createBattle(riverCrossing, ruleset, 1);
const [player, enemy] = start.sides as [string, string];
const of = (side: string, type?: string) => start.units.filter((unit) => unit.side === side && (type === undefined || unit.type === type));
const hit = (byId: string, unitId: string, damage: number, counter = false): BattleEvent => ({ type: 'hit', byId, unitId, damage, counter, hex: { q: 0, r: 0 } });

/** The battle as it is when it is over: some units gone, others hurt. */
const over = (side: string, by: 'objectives' | 'destruction' | 'rout' | 'time', gone: readonly string[], hurt: Readonly<Record<string, number>> = {}, turn = 4): BattleState => ({
  ...start, turn, victory: { side, by },
  units: start.units.filter(({ id }) => !gone.includes(id)).map((unit) => ({ ...unit, hp: unit.hp - (hurt[unit.id] ?? 0) })),
});

describe('tally', () => {
  const [a, b] = of(player);
  const [x, y] = of(enemy);

  it('credits damage and kills to whoever caused them', () => {
    let tally = startTally(start);
    tally = count(tally, [hit(a!.id, x!.id, 4), hit(x!.id, a!.id, 2, true)]);
    tally = count(tally, [hit(b!.id, x!.id, 6), { type: 'destroyed', unitId: x!.id }]);
    expect(tally.dealt).toEqual({ [a!.id]: 4, [x!.id]: 2, [b!.id]: 6 });
    expect(tally.kills).toEqual({ [b!.id]: [x!.id] });
    expect(tally.gone).toEqual([x!.id]);
  });

  it('counts the damage to a unit that cannot fall back for the attacker', () => {
    const tally = count(startTally(start), [hit(a!.id, x!.id, 3), { type: 'trapped', unitId: x!.id, damage: 2, hex: x!.hex }]);
    expect(tally.dealt[a!.id]).toBe(5);
  });

  it('survives being kept as text', () => {
    const tally = count(startTally(start), [hit(a!.id, x!.id, 3)]);
    expect(JSON.parse(JSON.stringify(tally))).toEqual(tally);
  });

  it('reports the losses of both sides and the best unit', () => {
    let tally = count(startTally(start), [hit(a!.id, x!.id, 10), { type: 'destroyed', unitId: x!.id }]);
    tally = count(tally, [hit(b!.id, y!.id, 3), hit(y!.id, b!.id, 5, true)]);
    const report = reportOf(tally, over(player, 'rout', [x!.id], { [y!.id]: 3, [b!.id]: 5 }), player);
    expect(report.won).toBe(true);
    expect(report.armies[0]).toMatchObject({ side: player, hpLost: 5, unitsLost: 0 });
    expect(report.armies[1]).toMatchObject({ side: enemy, hpLost: 13, unitsLost: 1 });
    expect(report.armies[1].types.find(({ type }) => type === x!.type)!.lost).toBe(1);
    expect(report.best).toMatchObject({ id: a!.id, dealt: 10, kills: 1 });
    expect(report.turns).toBe(4);
  });

  it('counts the turns that were fought, also when the turn has gone up just before the end', () => {
    const turns = (by: 'objectives' | 'time' | 'rout', activeSide: string) =>
      reportOf(startTally(start), { ...over(player, by, [], {}, 6), activeSide }, player).turns;
    const [first, second] = start.sides as [string, string];
    expect(turns('objectives', first)).toBe(5);
    expect(turns('objectives', second)).toBe(6);
    expect(turns('time', first)).toBe(5);
    expect(turns('rout', first)).toBe(6);
  });

  it('knows no best unit when nobody fired', () => {
    expect(reportOf(startTally(start), over(enemy, 'objectives', []), player).best).toBeNull();
  });
});

describe('medals', () => {
  const [a] = of(player);
  const medals = (tally: ReturnType<typeof startTally>, end: BattleState) => medalsFor(reportOf(tally, end, player), tally, end, ruleset, player);
  const lossy = over(player, 'destruction', [of(player)[1]!.id], {}, 9);

  it('gives the plain one to a winner who earned nothing else', () => {
    expect(medals(startTally(start), lossy)).toEqual(['service']);
  });

  it('knows a win without a loss, and a quick one', () => {
    expect(medals(startTally(start), over(player, 'rout', [], {}, 3))).toEqual(['flawless', 'quick']);
  });

  it('sees tank hunters by whom they destroyed', () => {
    const tanks = of(enemy, 'tank').slice(0, 2);
    expect(tanks).toHaveLength(2);
    let tally = startTally(start);
    for (const { id } of tanks) tally = count(tally, [hit(a!.id, id, 10), { type: 'destroyed', unitId: id }]);
    expect(medals(tally, lossy)).toContain('tankHunters');
  });

  it('gives a stronger enemy its due', () => {
    const tally = startTally(start);
    const many = { ...tally, start: tally.start.map((unit) => (unit.side === enemy ? { ...unit, hp: unit.hp * 2 } : unit)) };
    expect(medals(many, lossy)).toContain('outnumbered');
  });

  it('never gives more than three', () => {
    let tally = startTally(start);
    for (const { id } of of(enemy)) tally = count(tally, [hit(a!.id, id, 10), { type: 'destroyed', unitId: id }]);
    expect(medals(tally, over(player, 'objectives', of(enemy).map(({ id }) => id), {}, 2)).length).toBe(3);
  });

  it('gives nothing for a plain defeat, but something for a hard fight', () => {
    expect(medals(startTally(start), over(enemy, 'rout', []))).toEqual([]);
    expect(medals(startTally(start), over(enemy, 'objectives', [], { [of(enemy)[0]!.id]: 4 }))).toEqual(['dearly']);
  });
});
