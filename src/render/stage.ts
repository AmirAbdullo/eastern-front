import { unitById, unitTypeDef, wingById } from '../core/battle';
import { hexDistance, hexKey, hexToPoint, type Hex, type Point } from '../core/hex';
import type { BattleEvent, BattleState, Ruleset, Unit } from '../core/types';
import type { Moment } from './battle/noise';
import { HEX_SIZE, mapBounds } from './camera';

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
  /** Less than 1 while it comes onto the map. */
  readonly alpha: number;
  /** How brightly a hit lights it up, from 0 to 1. */
  readonly glow: number;
}

export interface Wreck {
  readonly at: Point;
  readonly type: string;
  readonly nation: string;
  readonly heading: number;
  /** When it was hit. Minus infinity when that was long ago. */
  readonly from: number;
}

/** What stays on the ground after it happened. */
export interface Mark {
  readonly kind: 'crater' | 'scorch' | 'tracks';
  readonly at: Point;
  readonly to: Point;
  readonly size: number;
  readonly seed: number;
  readonly from: number;
}

/** Something that lasts for a moment. `part` goes from 0 to 1. */
export type Effect = { readonly at: Point; readonly part: number; readonly seed: number } & (
  | { readonly kind: 'flash'; readonly unit: Unit; readonly heading: number }
  | { readonly kind: 'shell'; readonly to: Point; readonly arc: boolean; readonly thin?: boolean }
  /** Dirt flies up from the ground, sparks from armor. `fire` is a unit that blows up. */
  | { readonly kind: 'blast'; readonly size: number; readonly on: 'ground' | 'armor' | 'fire' }
  | { readonly kind: 'smoke' | 'dust'; readonly size: number }
  | { readonly kind: 'flak' }
  | { readonly kind: 'plane'; readonly to: Point; readonly nation: string; readonly heading: number }
  /** HP that were lost. `own` when they are the player's. */
  | { readonly kind: 'text'; readonly text: string; readonly weight: number; readonly own: boolean }
  /** A unit is gone. */
  | { readonly kind: 'gone'; readonly own: boolean }
);

/** Something for others to do at a moment of the show. */
export type Cue =
  | { readonly kind: 'sound'; readonly moment: Moment }
  | { readonly kind: 'kick'; readonly size: number }
  /** The player lost HP, or a unit. */
  | { readonly kind: 'hurt'; readonly damage: number; readonly gone: boolean };

export interface StageFrame {
  readonly actors: readonly Actor[];
  readonly wrecks: readonly Wreck[];
  readonly marks: readonly Mark[];
  readonly effects: readonly Effect[];
  /** What has come up since the last frame, without what nobody was there to see. */
  readonly cues: readonly Cue[];
  /** Whether the next moment looks different. */
  readonly busy: boolean;
  /** Units still drive, fire or fall. What comes after that is only smoke. */
  readonly acting: boolean;
}

export interface Stage {
  /** Another battle, or another state of it that nothing led to. */
  reset(state: BattleState): void;
  /** Lets both armies come onto the map from their sides. Returns how long that takes, in milliseconds. */
  enter(state: BattleState, now: number): number;
  /** Plays what an action did. Returns how long that takes, in milliseconds. */
  show(before: BattleState, after: BattleState, events: readonly BattleEvent[], now: number, how: 'play' | 'still' | 'skip', player?: string | null): number;
  frame(state: BattleState, now: number): StageFrame;
}

const MOVE_MS = 190;
const TURN_MS = 140;
/** The hit back comes this long after the hit. */
const ANSWER_MS = 330;
const FLOAT_MS = 1350;
const KICK_MS = 260;
const SHAKE_MS = 260;
const FLASH_MS = 130;
/** Sounds and shakes that are later than this belong to something that was missed: no frame ran in a hidden tab. */
const STALE_MS = 300;
const GLOW_MS = 150;
/** The moment between the hit that destroys a unit and the blast. */
const HOLD_MS = 130;
const PLANE_MS = 1250;
/** How far out a plane comes in, in map units. */
const RUN = 330;
const ENTER_MS = 620;
const ENTER_APART = 46;
/** Units come from this far away at most. */
const ENTER_WAY = 170;
/** What the ground remembers. The oldest are forgotten by nobody but the next battle. */
const MOST_MARKS = 900;

const point = (hex: Hex): Point => hexToPoint(hex, HEX_SIZE);
const headingOf = (from: Point, to: Point): number => (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
const between = (a: number, b: number): number => ((((b - a) % 360) + 540) % 360) - 180;
const ease = (part: number): number => part * part * (3 - 2 * part);
const along = (a: Point, b: Point, part: number): Point => ({ x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part });
const FEET: Readonly<Record<string, Moment>> = { tank: 'tracks', artillery: 'wheels' };

type Timed = { readonly start: number; readonly end: number };
interface Track extends Timed {
  readonly points: readonly Point[];
  /** It was not on the map before. */
  readonly arrives: boolean;
}
interface Loss {
  readonly unit: Unit;
  readonly was: number;
  readonly hits: { at: number; hp: number }[];
  /** When it disappears. */
  gone: number;
}

export function createStage(ruleset: Ruleset): Stage {
  /** Where units look: one way after the other, and when they begin to turn there. */
  let looks = new Map<string, { to: number; start: number }[]>();
  let tracks = new Map<string, Track>();
  let kicks: (Timed & { id: string; heading: number; size: number })[] = [];
  let glows: (Timed & { id: string })[] = [];
  /** The HP a unit shows until a shell arrives, and after each one. Units that are gone stay until the last. */
  let losses = new Map<string, Loss>();
  let effects: (Timed & { make: (part: number) => Effect })[] = [];
  let cues: { at: number; cue: Cue }[] = [];
  /** Wrecks by the hex they lie on, and marks. They last as long as the map of their battle does. */
  const fields = new WeakMap<object, { wrecks: Map<string, Wreck>; marks: Mark[] }>();
  let serial = 0;
  let until = -Infinity;

  const fieldOf = (state: BattleState) => {
    let found = fields.get(state.map);
    if (!found) fields.set(state.map, (found = { wrecks: new Map(), marks: [] }));
    return found;
  };
  /** Everything that lies there has done so for long. */
  const rest = (state: BattleState): void => {
    const { wrecks, marks } = fieldOf(state);
    wrecks.forEach((wreck, key) => wrecks.set(key, { ...wreck, from: -Infinity }));
    marks.forEach((mark, i) => (marks[i] = { ...mark, from: -Infinity }));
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
  const cue = (at: number, what: Cue): void => {
    cues.push({ at, cue: what });
  };
  const noise = (at: number, moment: Moment): void => cue(at, { kind: 'sound', moment });

  function clear(): void {
    tracks = new Map();
    kicks = [];
    glows = [];
    losses = new Map();
    effects = [];
    cues = [];
    until = -Infinity;
  }

  return {
    reset(state) {
      looks = new Map();
      clear();
      rest(state);
      for (const unit of state.units) headingAt(state, unit, 0);
    },

    enter(state, now) {
      const { x, width } = mapBounds(state.map);
      let last = 0;
      for (const side of state.sides) {
        const units = state.units.filter((unit) => unit.side === side);
        const middle = units.reduce((sum, { hex }) => sum + point(hex).x, 0) / units.length;
        const left = middle < x + width / 2;
        // From the top to the bottom, those in front first
        for (const [i, unit] of units.toSorted((a, b) => a.hex.r - b.hex.r || (left ? b.hex.q - a.hex.q : a.hex.q - b.hex.q)).entries()) {
          const to = point(unit.hex);
          const way = Math.min(left ? to.x - x + 40 : x + width + 40 - to.x, ENTER_WAY);
          const from = { x: to.x + (left ? -way : way), y: to.y };
          const start = now + i * ENTER_APART;
          const final = atFirst(state, unit);
          looks.set(unit.id, [{ to: headingOf(from, to), start: -Infinity }, { to: final, start: start + ENTER_MS - TURN_MS / 2 }]);
          tracks.set(unit.id, { points: [from, to], start, end: start + ENTER_MS, arrives: true });
          for (const part of [0.35, 0.6, 0.8]) {
            add(start + part * ENTER_MS, 600, (p, seed) => ({ kind: 'dust', at: { ...along(from, to, ease(part)), y: to.y + 7 }, part: p, seed, size: unit.type === 'infantry' ? 9 : 15 }));
          }
          if (i % 3 === 0) noise(start, FEET[unit.type] ?? 'march');
          last = Math.max(last, start + ENTER_MS - now);
        }
      }
      until = now + last;
      return last;
    },

    show(before, after, events, now, how, player = null) {
      const play = how === 'play';
      const { wrecks, marks } = fieldOf(after);
      // What is still moving comes first.
      const start = play ? Math.max(now, ...[...tracks.values()].map(({ end }) => end)) : now;
      let last = start;
      /** When each unit was hit, to know when it breaks. */
      const struck = new Map<string, number>();
      const mark = (kind: Mark['kind'], at: Point, to: Point, size: number, from: number): void => {
        if (marks.length < MOST_MARKS) marks.push({ kind, at, to, size, seed: ++serial, from: play ? from : -Infinity });
      };

      const drive = (id: string, points: readonly Point[], from: number): void => {
        const unit = unitById(before, id)!;
        const end = headingOf(points.at(-2)!, points.at(-1)!);
        if (unit.type !== 'infantry') points.slice(1).forEach((to, i) => mark('tracks', points[i]!, to, unit.type === 'tank' ? 1 : 0.6, from + (i + 1) * MOVE_MS));
        if (!play) {
          turn(before, unit, end, -Infinity);
          return;
        }
        noise(from, FEET[unit.type] ?? 'march');
        tracks.set(id, { points, start: from, end: from + (points.length - 1) * MOVE_MS, arrives: false });
        points.slice(1).forEach((to, i) => {
          const way = headingOf(points[i]!, to);
          turn(before, unit, way, from + i * MOVE_MS);
          for (const half of [0.1, 0.4, 0.7, 0.95]) {
            const spot = along(points[i]!, to, half);
            add(from + (i + half) * MOVE_MS, 620, (part, seed) => ({ kind: 'dust', at: { x: spot.x, y: spot.y + 7 }, part, seed, size: unit.type === 'infantry' ? 8 : 15 }));
          }
        });
        last = Math.max(last, from + (points.length - 1) * MOVE_MS);
      };

      const float = (at: Point, damage: number, when: number, own: boolean): void => {
        if (how === 'skip') return;
        add(when, FLOAT_MS, (part, seed) => ({ kind: 'text', at, part, seed, text: `−${damage}`, weight: damage, own }));
      };
      const lose = (unit: Unit, damage: number, when: number): void => {
        if (how !== 'skip' && unit.side === player) cue(when, { kind: 'hurt', damage, gone: false });
        if (!play) return;
        const known = losses.get(unit.id) ?? { unit, was: unit.hp, hits: [], gone: 0 };
        known.hits.push({ at: when, hp: Math.max((known.hits.at(-1)?.hp ?? known.was) - damage, 0) });
        known.gone = when;
        losses.set(unit.id, known);
      };
      const blow = (target: Unit, when: number, size: number, from: number): void => {
        const at = point(target.hex);
        const armor = target.type === 'tank' && size < 18;
        add(when, armor ? 700 : 950, (part, seed) => ({ kind: 'blast', at, part, seed, size, on: armor ? 'armor' : 'ground' }));
        kicks.push({ id: target.id, start: when, end: when + SHAKE_MS, heading: from, size: 3 });
        glows.push({ id: target.id, start: when, end: when + GLOW_MS });
        noise(when, 'impact');
      };
      /** A shell that lands next to the target */
      const burst = (at: Point, when: number, size: number): void => {
        add(when, 950, (part, seed) => ({ kind: 'blast', at, part, seed, size, on: 'ground' }));
        mark('crater', at, at, size, when);
        noise(when, 'blast');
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
            const guns = unitTypeDef(ruleset, by.type).range[1] > 1;
            const tank = by.type === 'tank';
            if (play) {
              const away = Math.hypot(to.x - from.x, to.y - from.y);
              // Flat shots begin at the muzzle, or half of the way would be over the unit itself.
              const muzzle = guns ? from : along(from, to, 0.45);
              const flight = guns ? 390 + away * 2 : tank ? 130 : 100;
              const shots = guns ? 3 : tank ? 1 : 6;
              const apart = guns ? 85 : 62;
              for (let i = 0; i < shots; i++) {
                const fire = begin + TURN_MS + i * apart;
                const wide = { x: to.x + (guns ? [0, -15, 13][i]! : tank ? 0 : ((i * 7) % 5) * 4 - 8), y: to.y + (guns ? [0, 9, 13][i]! : tank ? 0 : ((i * 3) % 4) * 3 - 5) };
                add(fire, tank || guns ? FLASH_MS + 40 : 70, (part, seed) => ({ kind: 'flash', at: from, part, seed: seed + i, unit: by, heading }));
                add(fire, flight, (part, seed) => ({ kind: 'shell', at: muzzle, to: wide, part, seed, arc: guns, thin: !guns && !tank }));
                kicks.push({ id: by.id, start: fire, end: fire + (shots > 3 ? 60 : KICK_MS), heading: heading + 180, size: guns ? 5 : tank ? 4.5 : 1 });
                if (guns && i > 0) burst(wide, fire + flight, 15);
                // The numbers come with the first shell, or in the middle of a burst of fire.
                if (i === 0 || (!guns && !tank && i === 3)) impact = fire + flight;
              }
              noise(begin + TURN_MS, guns ? 'howitzer' : tank ? 'cannon' : 'rifles');
              if (guns || tank) {
                add(begin + TURN_MS, 900, (part, seed) => ({ kind: 'smoke', at: along(from, to, 16 / away), part, seed, size: guns ? 11 : 9 }));
                add(begin + TURN_MS, 520, (part, seed) => ({ kind: 'dust', at: { x: from.x, y: from.y + 9 }, part, seed, size: 17 }));
                cue(impact, { kind: 'kick', size: guns ? 2.6 : 1.8 });
              }
              blow(target, impact, guns ? 21 : tank ? 17 : 10, heading);
            }
            if (guns) mark('crater', { x: to.x + 4, y: to.y + 6 }, to, 17, impact);
          } else {
            const wing = wingById(before, event.byId);
            if (wing && play) {
              const own = before.units.filter(({ side }) => side === wing.side).map(({ hex }) => point(hex));
              const middle = own.reduce((sum, at) => ({ x: sum.x + at.x / own.length, y: sum.y + at.y / own.length }), { x: 0, y: 0 });
              const heading = headingOf(middle, to);
              const [ux, uy] = [Math.cos((heading * Math.PI) / 180), Math.sin((heading * Math.PI) / 180)];
              noise(begin, 'plane');
              // Three of them, one behind the other and to the side
              for (const [back, aside] of [[0, 0], [46, 34], [52, -36]] as const) {
                const [sx, sy] = [-ux * back - uy * aside, -uy * back + ux * aside * 0.7];
                add(begin, PLANE_MS, (part, seed) => ({
                  kind: 'plane', at: { x: to.x - ux * RUN + sx, y: to.y - uy * RUN + sy }, to: { x: to.x + ux * RUN + sx, y: to.y + uy * RUN + sy }, part, seed,
                  nation: wing.nation ?? wing.side, heading,
                }));
              }
              impact = begin + PLANE_MS * 0.56;
              for (const [i, far] of [-30, -14, 17].entries()) burst({ x: to.x + ux * far + (i - 1) * uy * 9, y: to.y + uy * far - (i - 1) * ux * 9 + 4 }, impact + (i - 2) * 55, 16);
              blow(target, impact, 23, heading);
              cue(impact, { kind: 'kick', size: 3.4 });
            }
            mark('crater', { x: to.x - 3, y: to.y + 7 }, to, 20, impact);
          }
          struck.set(target.id, impact);
          lose(target, event.damage, impact);
          float(to, event.damage, impact, target.side === player);
          last = Math.max(last, impact + 260);
        } else if (event.type === 'shotAt') {
          if (how === 'skip') continue;
          const at = point(event.hex);
          const own = wingById(before, event.wingId)?.side === player;
          if (play) {
            for (let i = 0; i < 5; i++) {
              add(start + 330 + i * 95, 1100, (part, seed) => ({ kind: 'flak', at: { x: at.x + Math.sin(seed * 5.1) * 70, y: at.y - 46 + Math.cos(seed * 3.7) * 26 }, part, seed }));
            }
            noise(start + 330, 'flak');
          }
          float({ x: at.x + 58, y: at.y - 40 }, event.damage, start + (play ? PLANE_MS * 0.66 : 0), own);
        } else if (event.type === 'trapped' || event.type === 'routed') {
          const when = (struck.get(event.unitId) ?? start) + (play ? 160 : 0);
          const unit = unitById(before, event.unitId) ?? unitById(after, event.unitId)!;
          lose(unit, event.damage, when);
          float({ x: point(event.hex).x + 24, y: point(event.hex).y + 6 }, event.damage, when, unit.side === player);
        } else if (event.type === 'committed') {
          const unit = unitById(after, event.unitId)!;
          const to = point(event.hex);
          const from = { x: to.x + (after.home?.[unit.side] === 'left' ? -ENTER_WAY : ENTER_WAY) / 2, y: to.y };
          looks.set(unit.id, [{ to: headingOf(from, to), start: -Infinity }]);
          noise(start, FEET[unit.type] ?? 'march');
          if (!play) continue;
          tracks.set(unit.id, { points: [from, to], start, end: start + ENTER_MS, arrives: true });
          for (const part of [0.3, 0.6, 0.85]) {
            add(start + part * ENTER_MS, 620, (p, seed) => ({ kind: 'dust', at: { ...along(from, to, ease(part)), y: to.y + 7 }, part: p, seed, size: unit.type === 'infantry' ? 9 : 15 }));
          }
          last = Math.max(last, start + ENTER_MS);
        } else if (event.type === 'heldBack') noise(start, 'march');
        else if (event.type === 'retreated') {
          const from = (struck.get(event.unitId) ?? start) + 220;
          drive(event.unitId, [event.from, event.to].map(point), from);
        } else if (event.type === 'destroyed') {
          const unit = unitById(before, event.unitId);
          if (!unit) continue;
          const at = point(unit.hex);
          const when = (struck.get(unit.id) ?? start) + (play ? HOLD_MS : 0);
          wrecks.set(hexKey(unit.hex), {
            at, type: unit.type, nation: unit.nation ?? unit.side, heading: headingAt(before, unit, when), from: play ? when : -Infinity,
          });
          mark('scorch', at, at, unit.type === 'infantry' ? 20 : 30, when);
          if (how !== 'skip') {
            if (unit.side === player) cue(when, { kind: 'hurt', damage: unit.hp, gone: true });
            noise(when, 'destroyed');
          }
          if (!play) continue;
          const loss = losses.get(unit.id);
          if (loss) loss.gone = when + 40;
          glows.push({ id: unit.id, start: when - HOLD_MS, end: when + 60 });
          add(when, 1500, (part, seed) => ({ kind: 'blast', at, part, seed, size: unit.type === 'infantry' ? 25 : 34, on: 'fire' }));
          add(when + 120, 1500, (part, seed) => ({ kind: 'gone', at, part, seed, own: unit.side === player }));
          cue(when, { kind: 'kick', size: unit.type === 'infantry' ? 3.5 : 6 });
          last = Math.max(last, when + 520);
        } else if (event.type === 'captured' && how !== 'skip') noise(last, 'flag');
      }
      until = last;
      return last - now;
    },

    frame(state, now) {
      effects = effects.filter(({ end }) => end > now);
      kicks = kicks.filter(({ end }) => end > now);
      glows = glows.filter(({ end }) => end > now);
      for (const [id, { gone }] of losses) if (gone <= now) losses.delete(id);
      for (const [id, { end }] of tracks) if (end <= now) tracks.delete(id);
      for (const ways of looks.values()) while (ways.length > 1 && ways[1]!.start + TURN_MS <= now) ways.shift();
      const due = cues.filter(({ at }) => at <= now).toSorted((a, b) => a.at - b.at);
      if (due.length > 0) cues = cues.filter(({ at }) => at > now);

      const shown = new Map(state.units.map((unit) => [unit.id, { unit, hp: unit.hp }]));
      for (const [id, { unit, was, hits }] of losses) {
        shown.set(id, { unit: shown.get(id)?.unit ?? unit, hp: hits.findLast(({ at }) => at <= now)?.hp ?? was });
      }

      const actors = [...shown.values()].flatMap(({ unit, hp }): Actor[] => {
        let at = point(unit.hex);
        let pose = 0;
        let alpha = 1;
        const track = tracks.get(unit.id);
        if (track) {
          const part = Math.min(Math.max((now - track.start) / (track.end - track.start), 0), 1);
          if (track.arrives) {
            if (now < track.start) return [];
            alpha = Math.min(part * 4, 1);
          }
          const all = (track.arrives ? 1 - (1 - part) ** 2 : ease(part)) * (track.points.length - 1);
          const step = Math.min(Math.floor(all), track.points.length - 2);
          at = along(track.points[step]!, track.points[step + 1]!, all - step);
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
        let glow = 0;
        for (const { id, start, end } of glows) if (id === unit.id && now >= start) glow = Math.max(glow, 1 - (now - start) / (end - start));
        return [{ unit, at, heading: headingAt(state, unit, now), pose, shift, hp, alpha, glow }];
      });
      const { wrecks, marks } = fieldOf(state);
      return {
        actors,
        wrecks: [...wrecks.values()].filter(({ from }) => now >= from),
        marks: marks.filter(({ from }) => now >= from),
        effects: effects.filter(({ start }) => now >= start).map(({ start, end, make }) => make((now - start) / (end - start))),
        cues: due.filter(({ at }) => at > now - STALE_MS).map(({ cue: what }) => what),
        busy: effects.length > 0 || kicks.length > 0 || losses.size > 0 || tracks.size > 0 || glows.length > 0 || cues.length > 0,
        acting: now < until,
      };
    },
  };
}
