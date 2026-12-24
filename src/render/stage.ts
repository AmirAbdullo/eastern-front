import { unitById, unitTypeDef, wingById } from '../core/battle';
import { hexDistance, hexKey, hexToPoint, type Hex, type Point } from '../core/hex';
import type { BattleEvent, BattleState, Ruleset, Unit } from '../core/types';
import { HEX_SIZE } from './camera';

/*
 * Plays what happens in a battle. The rules are done with an action at once; the stage takes its time to show it:
 * units drive, turn, fire and get hit, and wrecks stay where they were left. It never changes the battle.
 */

/** A unit as it is seen right now, which may be a moment behind the rules. */
export interface Actor {
  readonly unit: Unit;
  readonly at: Point;
  readonly heading: number;
  readonly pose: number;
  /** Away from its base: the kick of its gun, or the blow of a hit. */
  readonly shift: Point;
  readonly hp: number;
}

export interface Wreck {
  readonly at: Point;
  readonly type: string;
  readonly nation: string;
  readonly heading: number;
}

/** Something that lasts for a moment. `part` goes from 0 to 1. */
export type Effect = { readonly at: Point; readonly part: number; readonly seed: number } & (
  | { readonly kind: 'flash'; readonly unit: Unit; readonly heading: number }
  | { readonly kind: 'shell'; readonly to: Point; readonly arc: boolean }
  | { readonly kind: 'blast'; readonly size: number }
  | { readonly kind: 'smoke' | 'dust'; readonly size: number }
  | { readonly kind: 'plane'; readonly to: Point; readonly nation: string; readonly heading: number }
  | { readonly kind: 'text'; readonly text: string }
);

export interface StageFrame {
  readonly actors: readonly Actor[];
  readonly wrecks: readonly Wreck[];
  readonly effects: readonly Effect[];
  /** Whether the next moment looks different. */
  readonly busy: boolean;
}

export interface Stage {
  /** Another battle, or another state of it that nothing led to. */
  reset(state: BattleState): void;
  /** Plays what an action did. Returns how long that takes, in milliseconds. */
  show(before: BattleState, after: BattleState, events: readonly BattleEvent[], now: number, how: 'play' | 'still' | 'skip'): number;
  frame(state: BattleState, now: number): StageFrame;
}

const MOVE_MS = 190;
const TURN_MS = 140;
/** The hit back comes this long after the hit. */
const ANSWER_MS = 330;
const FLOAT_MS = 1300;
const KICK_MS = 260;
const SHAKE_MS = 260;
const FLASH_MS = 130;
const WRECK_SMOKE_MS = 5200;
const PLANE_MS = 1250;
/** How far out a plane comes in, in map units. */
const RUN = 330;

const point = (hex: Hex): Point => hexToPoint(hex, HEX_SIZE);
const headingOf = (from: Point, to: Point): number => (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
const between = (a: number, b: number): number => ((((b - a) % 360) + 540) % 360) - 180;
const ease = (part: number): number => part * part * (3 - 2 * part);

type Timed = { readonly start: number; readonly end: number };
interface Track extends Timed {
  readonly points: readonly Point[];
}

export function createStage(ruleset: Ruleset): Stage {
  /** Where units look: one way after the other, and when they begin to turn there. */
  let looks = new Map<string, { to: number; start: number }[]>();
  let tracks = new Map<string, Track>();
  let kicks: (Timed & { id: string; heading: number; size: number })[] = [];
  /** The HP a unit shows until a shell arrives, and after each one. Units that are gone stay until the last. */
  let losses = new Map<string, { unit: Unit; was: number; hits: { at: number; hp: number }[] }>();
  let effects: (Timed & { make: (part: number) => Effect })[] = [];
  /** By the hex they lie on. They last as long as the map of their battle does. */
  const fields = new WeakMap<object, Map<string, Wreck & { from: number }>>();
  /** Everything that lies there has done so for long. */
  const settle = (state: BattleState) => wrecksOf(state).forEach((wreck, key, all) => all.set(key, { ...wreck, from: -Infinity }));
  let serial = 0;

  const wrecksOf = (state: BattleState) => {
    let found = fields.get(state.map);
    if (!found) fields.set(state.map, (found = new Map()));
    return found;
  };

  /** A unit that nobody has turned yet looks at the closest enemy. */
  function atFirst(state: BattleState, unit: Unit): number {
    let [best, least]: [Unit | null, number] = [null, Infinity];
    for (const other of state.units) {
      const away = hexDistance(unit.hex, other.hex);
      if (other.side !== unit.side && away < least) [best, least] = [other, away];
    }
    return best ? headingOf(point(unit.hex), point(best.hex)) : 0;
  }

  function headingAt(state: BattleState, unit: Unit, now: number): number {
    let ways = looks.get(unit.id);
    if (!ways) looks.set(unit.id, (ways = [{ to: atFirst(state, unit), start: -Infinity }]));
    let heading = ways[0]!.to;
    ways.forEach(({ to, start }, i) => {
      const until = Math.min(now, ways[i + 1]?.start ?? Infinity);
      heading += between(heading, to) * Math.min(Math.max((until - start) / TURN_MS, 0), 1);
    });
    return heading;
  }

  function turn(state: BattleState, unit: Unit, to: number, start: number): void {
    // Whatever it has turned to before counts from the start.
    headingAt(state, unit, start);
    const ways = looks.get(unit.id)!;
    if (start === -Infinity) looks.set(unit.id, [{ to, start }]);
    else ways.push({ to, start });
  }

  const add = (start: number, length: number, make: (part: number, seed: number) => Effect): void => {
    const seed = ++serial;
    effects.push({ start, end: start + length, make: (part) => make(part, seed) });
  };

  return {
    reset(state) {
      looks = new Map();
      tracks = new Map();
      kicks = [];
      losses = new Map();
      effects = [];
      settle(state);
      for (const unit of state.units) headingAt(state, unit, 0);
    },

    show(before, after, events, now, how) {
      const play = how === 'play';
      const wrecks = wrecksOf(after);
      // What is still moving comes first.
      const start = play ? Math.max(now, ...[...tracks.values()].map(({ end }) => end)) : now;
      let last = start;
      /** When each unit was hit, to know when it breaks. */
      const struck = new Map<string, number>();

      const drive = (id: string, points: readonly Point[], from: number): void => {
        const unit = unitById(before, id)!;
        const end = headingOf(points.at(-2)!, points.at(-1)!);
        if (!play) {
          turn(before, unit, end, -Infinity);
          return;
        }
        tracks.set(id, { points, start: from, end: from + (points.length - 1) * MOVE_MS });
        points.slice(1).forEach((to, i) => {
          const way = headingOf(points[i]!, to);
          turn(before, unit, way, from + i * MOVE_MS);
          for (const half of [0.2, 0.7]) {
            const spot = { x: points[i]!.x + (to.x - points[i]!.x) * half, y: points[i]!.y + (to.y - points[i]!.y) * half + 5 };
            add(from + (i + half) * MOVE_MS, 520, (part, seed) => ({ kind: 'dust', at: spot, part, seed, size: 15 }));
          }
        });
        last = Math.max(last, from + (points.length - 1) * MOVE_MS);
      };

      const float = (at: Point, damage: number, when: number): void => {
        if (how === 'skip') return;
        add(when, FLOAT_MS, (part, seed) => ({ kind: 'text', at, part, seed, text: `−${damage}` }));
      };
      const lose = (unit: Unit, damage: number, when: number): void => {
        if (!play) return;
        const known = losses.get(unit.id) ?? { unit, was: unit.hp, hits: [] };
        known.hits.push({ at: when, hp: Math.max((known.hits.at(-1)?.hp ?? known.was) - damage, 0) });
        losses.set(unit.id, known);
      };
      const blow = (target: Unit, when: number, size: number, from: number): void => {
        add(when, 620, (part, seed) => ({ kind: 'blast', at: point(target.hex), part, seed, size }));
        kicks.push({ id: target.id, start: when, end: when + SHAKE_MS, heading: from, size: 3 });
      };

      for (const event of events) {
        if (event.type === 'moved') drive(event.unitId, event.path.map(point), start);
        else if (event.type === 'hit') {
          const target = unitById(before, event.unitId)!;
          const by = unitById(before, event.byId);
          const to = point(event.hex);
          const begin = event.counter ? (struck.get(event.byId) ?? start) + ANSWER_MS : start;
          let impact = begin;
          if (by) {
            const from = point(by.hex);
            const heading = headingOf(from, to);
            turn(before, by, heading, play ? begin : -Infinity);
            if (play) {
              const guns = unitTypeDef(ruleset, by.type).range[1] > 1;
              const tank = by.type === 'tank';
              const away = Math.hypot(to.x - from.x, to.y - from.y);
              // Flat shots begin at the muzzle, or half of the way would be over the unit itself.
              const muzzle = guns ? from : { x: from.x + (to.x - from.x) * 0.45, y: from.y + (to.y - from.y) * 0.45 };
              const flight = guns ? 420 + away * 2.2 : tank ? 130 : 110;
              const shots = guns || tank ? 1 : 4;
              for (let i = 0; i < shots; i++) {
                const fire = begin + TURN_MS + i * 85;
                add(fire, FLASH_MS, (part, seed) => ({ kind: 'flash', at: from, part, seed: seed + i, unit: by, heading }));
                add(fire, flight, (part, seed) => ({ kind: 'shell', at: muzzle, to, part, seed, arc: guns }));
                kicks.push({ id: by.id, start: fire, end: fire + (shots > 1 ? 70 : KICK_MS), heading: heading + 180, size: guns ? 5 : tank ? 4 : 1 });
                impact = fire + flight;
              }
              if (guns || tank) add(begin + TURN_MS, 700, (part, seed) => ({ kind: 'smoke', at: from, part, seed, size: 9 }));
              blow(target, impact, guns ? 21 : tank ? 17 : 11, heading);
            }
          } else {
            const wing = wingById(before, event.byId);
            if (wing && play) {
              const own = before.units.filter(({ side }) => side === wing.side).map(({ hex }) => point(hex));
              const middle = own.reduce((sum, at) => ({ x: sum.x + at.x / own.length, y: sum.y + at.y / own.length }), { x: 0, y: 0 });
              const heading = headingOf(middle, to);
              const [dx, dy] = [Math.cos((heading * Math.PI) / 180) * RUN, Math.sin((heading * Math.PI) / 180) * RUN];
              add(begin, PLANE_MS, (part, seed) => ({
                kind: 'plane', at: { x: to.x - dx, y: to.y - dy }, to: { x: to.x + dx, y: to.y + dy }, part, seed, nation: wing.nation ?? wing.side, heading,
              }));
              impact = begin + PLANE_MS * 0.56;
              blow(target, impact, 23, heading);
            }
          }
          struck.set(target.id, impact);
          lose(target, event.damage, impact);
          float(to, event.damage, impact);
          last = Math.max(last, impact + 260);
        } else if (event.type === 'trapped') {
          const when = (struck.get(event.unitId) ?? start) + (play ? 160 : 0);
          lose(unitById(before, event.unitId)!, event.damage, when);
          float({ x: point(event.hex).x + 14, y: point(event.hex).y }, event.damage, when);
        } else if (event.type === 'retreated') {
          const from = (struck.get(event.unitId) ?? start) + 220;
          drive(event.unitId, [event.from, event.to].map(point), from);
        } else if (event.type === 'destroyed') {
          const unit = unitById(before, event.unitId);
          if (!unit) continue;
          const when = struck.get(unit.id) ?? start;
          wrecks.set(hexKey(unit.hex), {
            at: point(unit.hex), type: unit.type, nation: unit.nation ?? unit.side, heading: headingAt(before, unit, when), from: play ? when : -Infinity,
          });
          if (!play) continue;
          add(when, 760, (part, seed) => ({ kind: 'blast', at: point(unit.hex), part, seed, size: 30 }));
          for (let i = 0; i < 7; i++) {
            add(when + (i * WRECK_SMOKE_MS) / 8, WRECK_SMOKE_MS / 4, (part, seed) => ({ kind: 'smoke', at: point(unit.hex), part, seed, size: 15 }));
          }
          last = Math.max(last, when + 500);
        }
      }
      return last - now;
    },

    frame(state, now) {
      effects = effects.filter(({ end }) => end > now);
      kicks = kicks.filter(({ end }) => end > now);
      for (const [id, { hits }] of losses) if (hits.at(-1)!.at <= now) losses.delete(id);
      for (const [id, { end }] of tracks) if (end <= now) tracks.delete(id);
      for (const ways of looks.values()) while (ways.length > 1 && ways[1]!.start + TURN_MS <= now) ways.shift();

      const shown = new Map(state.units.map((unit) => [unit.id, { unit, hp: unit.hp }]));
      for (const [id, { unit, was, hits }] of losses) {
        shown.set(id, { unit: shown.get(id)?.unit ?? unit, hp: hits.findLast(({ at }) => at <= now)?.hp ?? was });
      }

      const actors = [...shown.values()].map(({ unit, hp }): Actor => {
        let at = point(unit.hex);
        let pose = 0;
        const track = tracks.get(unit.id);
        if (track) {
          const all = ease(Math.min(Math.max((now - track.start) / (track.end - track.start), 0), 1)) * (track.points.length - 1);
          const step = Math.min(Math.floor(all), track.points.length - 2);
          const [a, b] = [track.points[step]!, track.points[step + 1]!];
          at = { x: a.x + (b.x - a.x) * (all - step), y: a.y + (b.y - a.y) * (all - step) };
          if (now >= track.start) pose = 1 + (Math.floor(all * 5) % 2);
        }
        const shift = { x: 0, y: 0 };
        for (const kick of kicks) {
          if (kick.id !== unit.id || now < kick.start) continue;
          const part = (now - kick.start) / (kick.end - kick.start);
          const force = kick.size * Math.sin(Math.PI * Math.min(part * 4, 1) * 0.5) * (1 - part);
          shift.x += Math.cos((kick.heading * Math.PI) / 180) * force;
          shift.y += Math.sin((kick.heading * Math.PI) / 180) * force * 0.7;
        }
        return { unit, at, heading: headingAt(state, unit, now), pose, shift, hp };
      });
      return {
        actors,
        wrecks: [...wrecksOf(state).values()].filter(({ from }) => now >= from),
        effects: effects.filter(({ start }) => now >= start).map(({ start, end, make }) => make((now - start) / (end - start))),
        busy: effects.length > 0 || kicks.length > 0 || losses.size > 0 || tracks.size > 0,
      };
    },
  };
}
