import { armyHp, unitById, wingById } from '../../core/battle';
import type { BattleEvent, BattleState } from '../../core/types';
import { storage } from '../../storage';

/*
 * Counts what happens in a battle, for the report after it. The rules know nothing of it: it only watches the events and
 * the state before them. It is plain JSON, so that it can be kept while the page is closed.
 */

export interface Fighter {
  readonly id: string;
  readonly side: string;
  readonly nation: string;
  readonly type: string;
  readonly number: number;
}

export interface Tally {
  /** Everyone who was there at the start, with their HP. */
  readonly start: readonly (Fighter & { readonly hp: number })[];
  /** HP that each unit or wing took from the enemy. */
  readonly dealt: Readonly<Record<string, number>>;
  /** Whom each unit or wing destroyed. */
  readonly kills: Readonly<Record<string, readonly string[]>>;
  /** Units and wings that are gone. */
  readonly gone: readonly string[];
  /** Flags each side took from the other. */
  readonly flags: Readonly<Record<string, number>>;
  readonly firstTurn: number;
  /** HP that each side took as prisoners. */
  readonly prisoners: Readonly<Record<string, number>>;
}

export function startTally(state: BattleState): Tally {
  return {
    start: [...state.units, ...state.wings, ...state.reserve].map(({ id, side, nation, type, number, hp }) => ({ id, side, nation: nation ?? side, type, number, hp })),
    dealt: {}, kills: {}, gone: [], flags: {}, firstTurn: state.turn, prisoners: {},
  };
}

/** Adds what an action caused. */
export function count(tally: Tally, events: readonly BattleEvent[]): Tally {
  const dealt = { ...tally.dealt };
  const kills = { ...tally.kills };
  const flags = { ...tally.flags };
  const gone = [...tally.gone];
  const prisoners = { ...tally.prisoners };
  const sides = [...new Set(tally.start.map(({ side }) => side))];
  /** Who hit a unit last in this action. */
  const by = new Map<string, string>();
  const credit = (id: string, damage: number): void => {
    dealt[id] = (dealt[id] ?? 0) + damage;
  };
  for (const event of events) {
    if (event.type === 'hit') {
      credit(event.byId, event.damage);
      by.set(event.unitId, event.byId);
    } else if (event.type === 'trapped' || event.type === 'routed') {
      // Whoever hit it has driven it into the corner.
      const last = by.get(event.unitId);
      if (last !== undefined) credit(last, event.damage);
      const loser = tally.start.find(({ id }) => id === event.unitId)?.side;
      const taker = sides.find((side) => side !== loser);
      if (event.type === 'routed' && taker !== undefined) prisoners[taker] = (prisoners[taker] ?? 0) + event.damage;
    } else if (event.type === 'destroyed') {
      gone.push(event.unitId);
      const last = by.get(event.unitId);
      if (last !== undefined) kills[last] = [...(kills[last] ?? []), event.unitId];
    } else if (event.type === 'captured') flags[event.side] = (flags[event.side] ?? 0) + 1;
  }
  return { ...tally, dealt, kills, gone, flags, prisoners };
}

export interface ArmyReport {
  readonly side: string;
  readonly hpBefore: number;
  readonly hpLost: number;
  readonly units: number;
  readonly unitsLost: number;
  /** HP that it took as prisoners. */
  readonly prisoners: number;
  /** Units and wings by type, how many there were and how many are gone. */
  readonly types: readonly { readonly type: string; readonly count: number; readonly lost: number }[];
}

export interface BattleReport {
  readonly won: boolean;
  /** The player's army first. */
  readonly armies: readonly [ArmyReport, ArmyReport];
  /** Turns that were played, the last one included. */
  readonly turns: number;
  /** The player's unit that took the most HP, or null when nobody took any. */
  readonly best: (Fighter & { readonly dealt: number; readonly kills: number }) | null;
}

export function reportOf(tally: Tally, end: BattleState, player: string): BattleReport {
  const army = (side: string): ArmyReport => {
    const all = tally.start.filter((unit) => unit.side === side);
    const hpBefore = all.reduce((sum, { hp }) => sum + hp, 0);
    const left = armyHp(end.units, side) + [...end.wings, ...end.reserve].reduce((sum, one) => (one.side === side ? sum + one.hp : sum), 0);
    const lost = all.filter(({ id }) => !unitById(end, id) && !wingById(end, id) && !end.reserve.some((unit) => unit.id === id));
    const types = [...new Set(all.map(({ type }) => type))].map((type) => ({
      type, count: all.filter((unit) => unit.type === type).length, lost: lost.filter((unit) => unit.type === type).length,
    }));
    return { side, hpBefore, hpLost: Math.max(hpBefore - left, 0), units: all.length, unitsLost: lost.length, prisoners: tally.prisoners[side] ?? 0, types };
  };
  const enemy = end.sides.find((side) => side !== player)!;
  const killsOf = (id: string): number => tally.kills[id]?.length ?? 0;
  const [first] = tally.start.filter(({ side, id }) => side === player && (tally.dealt[id] ?? 0) > 0)
    .toSorted((a, b) => tally.dealt[b.id]! - tally.dealt[a.id]! || killsOf(b.id) - killsOf(a.id));
  // The turn goes up when both sides have moved, even if the battle ends just then: time runs out, or the side that
  // moves first has held every flag for a whole turn.
  const by = end.victory?.by;
  const last = by === 'time' || (by === 'objectives' && end.activeSide === end.sides[0]) ? end.turn - 1 : end.turn;
  return {
    won: end.victory?.side === player,
    armies: [army(player), army(enemy)],
    turns: Math.max(last, 1),
    best: first ? { ...first, dealt: tally.dealt[first.id]!, kills: killsOf(first.id) } : null,
  };
}

/* ---------- Kept while the page is closed ---------- */

const KEY = 'eastern-front.battle-tally';

/** What the tally belongs to: the same units on the same ground. */
const nameOf = (state: BattleState): string => {
  const { terrain } = state.map;
  return `${state.scenarioId} ${terrain.length} ${terrain.join().length} ${JSON.stringify(state.home)}`;
};

export function keepTally(tally: Tally, state: BattleState): void {
  try {
    storage.setItem(KEY, JSON.stringify({ name: nameOf(state), tally }));
  } catch {
    // Without storage, a battle that goes on after a reload counts from there.
  }
}

/** The tally of a battle that was left open, if it is still there and makes sense. */
export function keptTally(state: BattleState): Tally | null {
  try {
    const { name, tally } = JSON.parse(storage.getItem(KEY) ?? 'null') as { name: string; tally: Tally };
    if (name !== nameOf(state) || !Array.isArray(tally.start) || !Array.isArray(tally.gone)) return null;
    if (typeof tally.dealt !== 'object' || typeof tally.kills !== 'object' || typeof tally.flags !== 'object' || typeof tally.prisoners !== 'object') return null;
    const known = new Set(tally.start.map(({ id }) => id));
    return [...state.units, ...state.wings, ...state.reserve].every(({ id }) => known.has(id)) ? tally : null;
  } catch {
    return null;
  }
}
