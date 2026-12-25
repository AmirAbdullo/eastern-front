import { describe, expect, it } from 'vitest';
import { riverCrossing } from '../../data/battles/riverCrossing';
import { ruleset } from '../../data/ruleset';
import { applyAction } from '../core/actions';
import { createBattle } from '../core/battle';
import { hexKey, hexToPoint, neighbors, inGrid, type Hex } from '../core/hex';
import type { BattleEvent, BattleState, Unit } from '../core/types';
import { HEX_SIZE } from './camera';
import { createStage, type StageFrame } from './stage';

const battle = createBattle(riverCrossing, ruleset, 3);
const [mine, foe] = [battle.units.find(({ side }) => side === battle.sides[0])!, battle.units.find(({ side }) => side === battle.sides[1])!];
const free = (from: Hex) => neighbors(from).find((hex) => inGrid(battle.map, hex) && !battle.units.some((unit) => hexKey(unit.hex) === hexKey(hex)))!;
const point = (hex: Hex) => hexToPoint(hex, HEX_SIZE);
const withUnit = (state: BattleState, id: string, change: Partial<Unit> | null): BattleState => ({
  ...state, units: state.units.flatMap((unit) => (unit.id !== id ? [unit] : change ? [{ ...unit, ...change }] : [])),
});
const actor = (frame: StageFrame, id: string) => frame.actors.find(({ unit }) => unit.id === id);
const kinds = (frame: StageFrame) => frame.effects.map(({ kind }) => kind);

/** An army of guns, tanks or men that hits the other unit. */
const shot = (type: string, damage: number) => {
  const before = withUnit(battle, mine.id, { type });
  const gone = damage >= foe.hp;
  const events: BattleEvent[] = [
    { type: 'hit', unitId: foe.id, byId: mine.id, hex: foe.hex, damage, counter: false }, ...(gone ? [{ type: 'destroyed', unitId: foe.id } as const] : []),
  ];
  return { before, after: withUnit(before, foe.id, gone ? null : { hp: foe.hp - damage }), events };
};

describe('stage', () => {
  it('lets units look at the enemy before anything happens', () => {
    const stage = createStage(ruleset);
    stage.reset(battle);
    const { actors, busy } = stage.frame(battle, 0);
    expect(actors).toHaveLength(battle.units.length);
    expect(busy).toBe(false);
    const { heading, at, unit } = actors.find(({ unit: { id } }) => id === mine.id)!;
    const enemies = battle.units.filter(({ side }) => side !== unit.side).map(({ hex }) => point(hex).x - at.x);
    expect(Math.sign(Math.cos((heading * Math.PI) / 180))).toBe(Math.sign(enemies.reduce((a, b) => a + b, 0)));
  });

  it('drives units along their way and leaves them facing where they went', () => {
    const stage = createStage(ruleset);
    stage.reset(battle);
    const to = free(mine.hex);
    const after = withUnit(battle, mine.id, { hex: to });
    const takes = stage.show(battle, after, [{ type: 'moved', unitId: mine.id, path: [mine.hex, to] }], 1000, 'play');
    expect(takes).toBeGreaterThan(100);
    expect(actor(stage.frame(after, 1000), mine.id)!.at).toEqual(point(mine.hex));
    const half = actor(stage.frame(after, 1000 + takes / 2), mine.id)!;
    expect(half.at.x).toBeCloseTo((point(mine.hex).x + point(to).x) / 2);
    expect(half.pose).toBeGreaterThan(0);
    const end = actor(stage.frame(after, 1000 + takes + 1000), mine.id)!;
    expect(end.at).toEqual(point(to));
    const way = Math.atan2(point(to).y - point(mine.hex).y, point(to).x - point(mine.hex).x);
    expect(Math.cos((end.heading * Math.PI) / 180 - way)).toBeCloseTo(1);
  });

  it('shows the damage when the shell arrives, and not before', () => {
    const stage = createStage(ruleset);
    const { before, after, events } = shot('artillery', 3);
    stage.reset(before);
    stage.show(before, after, events, 0, 'play');
    const early = stage.frame(after, 300);
    expect(kinds(early)).toContain('shell');
    expect(early.effects.find(({ kind }) => kind === 'shell')).toMatchObject({ arc: true });
    expect(actor(early, foe.id)!.hp).toBe(foe.hp);
    expect(kinds(early)).not.toContain('text');
    let now = 300;
    while (!kinds(stage.frame(after, now)).includes('blast') && now < 5000) now += 10;
    const late = stage.frame(after, now + 10);
    expect(kinds(late)).toContain('text');
    expect(actor(late, foe.id)!.hp).toBe(foe.hp - 3);
    expect(stage.frame(after, 20_000)).toMatchObject({ busy: false, effects: [] });
  });

  it('fires flat with everything but guns, with a flash and a kick', () => {
    for (const type of ['tank', 'infantry']) {
      const stage = createStage(ruleset);
      const { before, after, events } = shot(type, 2);
      stage.reset(before);
      stage.show(before, after, events, 0, 'play');
      const frame = stage.frame(after, 175);
      expect(kinds(frame)).toContain('flash');
      expect(frame.effects.find(({ kind }) => kind === 'shell')).toMatchObject({ arc: false });
      expect(Math.hypot(...Object.values(actor(frame, mine.id)!.shift))).toBeGreaterThan(0.2);
    }
  });

  it('leaves a wreck on the hex, which stays when the player comes back to the battle', () => {
    const stage = createStage(ruleset);
    const { before, after, events } = shot('tank', foe.hp);
    stage.reset(before);
    stage.show(before, after, events, 0, 'play');
    const early = stage.frame(after, 50);
    expect(actor(early, foe.id)).toBeDefined();
    expect(early.wrecks).toHaveLength(0);
    const late = stage.frame(after, 30_000);
    expect(actor(late, foe.id)).toBeUndefined();
    expect(late.wrecks).toMatchObject([{ type: foe.type, at: point(foe.hex) }]);
    stage.reset(battle);
    stage.reset(after);
    expect(stage.frame(after, 0).wrecks).toHaveLength(1);
  });

  it('moves nothing for players who want less motion, but keeps the numbers and the wrecks', () => {
    const { before, after, events } = shot('artillery', foe.hp);
    const still = createStage(ruleset);
    const map = { ...before.map };
    const [a, b] = [{ ...before, map }, { ...after, map }];
    still.reset(a);
    expect(still.show(a, b, events, 0, 'still')).toBeLessThan(400);
    const frame = still.frame(b, 1);
    expect(new Set(kinds(frame))).toEqual(new Set(['text']));
    expect(frame.wrecks).toHaveLength(1);
    expect(frame.actors.every(({ shift }) => shift.x === 0 && shift.y === 0)).toBe(true);
  });

  it('follows a whole battle without losing a unit', () => {
    const stage = createStage(ruleset);
    let state = battle;
    stage.reset(state);
    for (let i = 0; i < 6; i++) {
      const result = applyAction(state, ruleset, { type: 'endTurn' });
      const takes = stage.show(state, result.state, result.events, i * 10_000, 'play');
      state = result.state;
      expect(stage.frame(state, i * 10_000 + takes + 5000).actors.map(({ unit }) => unit.id).toSorted()).toEqual(state.units.map(({ id }) => id).toSorted());
    }
  });

  it('brings both armies onto the map one after the other, and then they stand where they belong', () => {
    const stage = createStage(ruleset);
    stage.reset(battle);
    const takes = stage.enter(battle, 1000);
    expect(takes).toBeLessThan(1500);
    expect(stage.frame(battle, 1000).actors.length).toBeLessThan(battle.units.length);
    const half = stage.frame(battle, 1000 + takes / 2);
    expect(half.acting).toBe(true);
    const end = stage.frame(battle, 1000 + takes + 1);
    expect(end.acting).toBe(false);
    expect(end.actors.map(({ unit, at, alpha }) => [unit.id, at, alpha])).toEqual(battle.units.map((unit) => [unit.id, point(unit.hex), 1]));
  });

  it('says when the player is hit and when a unit of theirs dies, and only then', () => {
    const { before, after, events } = shot('tank', foe.hp);
    const cues = (player: string) => {
      const stage = createStage(ruleset);
      stage.reset(before);
      const takes = stage.show(before, after, events, 0, 'play', player);
      expect(takes).toBeLessThan(1200);
      return Array.from({ length: 20 }, (_, i) => stage.frame(after, i * 100).cues).flat().filter(({ kind }) => kind === 'hurt');
    };
    expect(cues(foe.side)).toMatchObject([{ damage: foe.hp, gone: false }, { gone: true }]);
    expect(cues(mine.side)).toEqual([]);
  });

  it('gives each cue only once', () => {
    const { before, after, events } = shot('tank', 2);
    const stage = createStage(ruleset);
    stage.reset(before);
    stage.show(before, after, events, 0, 'play');
    expect(stage.frame(after, 200).cues.length).toBeGreaterThan(0);
    expect(stage.frame(after, 201).cues).toEqual([]);
  });

  it('drops the cues that nobody was there for, instead of giving all of them at once', () => {
    const { before, after, events } = shot('tank', 2);
    const stage = createStage(ruleset);
    stage.reset(before);
    stage.show(before, after, events, 0, 'play');
    stage.show(after, after, events, 4900, 'play');
    // Only the shot is new. Everything of the first attack is long past.
    expect(stage.frame(after, 5060).cues).toEqual([{ kind: 'sound', moment: 'cannon' }]);
    expect(stage.frame(after, 20_000)).toMatchObject({ cues: [], busy: false });
  });

  it('keeps craters and wrecks for as long as the battle lasts', () => {
    const { before, after, events } = shot('artillery', foe.hp);
    const stage = createStage(ruleset);
    stage.reset(before);
    stage.show(before, after, events, 0, 'play');
    const { marks, wrecks } = stage.frame(after, 60_000);
    expect(new Set(marks.map(({ kind }) => kind))).toEqual(new Set(['crater', 'scorch']));
    expect(wrecks).toHaveLength(1);
    stage.reset(after);
    expect(stage.frame(after, 60_001).marks).toHaveLength(marks.length);
  });
});
