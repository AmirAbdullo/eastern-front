import type { World } from '../core/campaign/types';
import type { Point } from '../core/hex';
import type { Rect } from './camera';
import { share } from './lod';
import { isFar } from './overview';
import { SIGN, SIGN_HIGH, SIGN_TOP } from './pieces';
import { gather, pieceSize, type Counter } from './stands';
import { countersOn, type WorldScene } from './worldView';

/*
 * Close up, an army is more than one model: a company of them stands on the land, more of them the larger the army is, and of
 * the kinds that it has. All sizes are those of a counter, see pieces.ts.
 */

/** One model of a formation. */
export interface Figure {
  readonly model: string;
  readonly nation: string;
}

interface Formation {
  /** How large its models are, next to that of a counter that has only one. */
  readonly size: number;
  /** Where each stands. The first one is where the army is, and the others are behind it and beside it, so that its plate has room. */
  readonly spots: readonly Point[];
}

const spots = (...list: readonly (readonly [number, number])[]): Point[] => list.map(([x, y]) => ({ x, y }));

/** One model for a single unit, and two more for each step up to nine. */
const FORMATIONS: readonly (readonly [units: number, formation: Formation])[] = [
  [1, { size: 0.95, spots: spots([0, 0]) }],
  [4, { size: 0.78, spots: spots([0, 0], [-15, -7], [15, -7]) }],
  [9, { size: 0.7, spots: spots([0, 0], [-11, -8.5], [11, -8.5], [-22, -1], [22, -1]) }],
  [16, { size: 0.66, spots: spots([0, 0], [-10.5, -8], [10.5, -8], [-21, -1], [21, -1], [-21, -15], [21, -15]) }],
  [Infinity, { size: 0.62, spots: spots([0, 0], [-10, -7.5], [10, -7.5], [-20, -1], [20, -1], [-20, -14.5], [20, -14.5], [-10, -21], [10, -21]) }],
];

export const formationOf = (units: number): Formation => FORMATIONS.find(([most]) => units <= most)![1];

/** Tanks drive in front, and guns stay behind. */
const PLACE: Readonly<Record<string, number>> = { tank: 0, infantry: 1, artillery: 2 };

/**
 * Which models an army shows, in the order of the spots: first the one that also stands for all of it, then of each kind as many
 * as it has a share in the army, but at least one as long as there is room. Its planes fly beside it.
 */
export function figuresOf({ rules: { battle: { unitTypes } } }: World, { units }: Pick<Counter, 'units'>, main: Figure): Figure[] {
  const { spots: places } = formationOf(units.length);
  if (main.model === 'ship') return places.map(() => main);
  const isFlying = unitTypes[main.model]!.air;
  const kinds = new Map<string, { figure: Figure; units: number; shown: number }>();
  for (const { type, nation } of units) {
    if (unitTypes[type]!.air !== isFlying) continue;
    const kind = kinds.get(type);
    if (kind) kind.units++;
    else kinds.set(type, { figure: type === main.model ? main : { model: type, nation }, units: 1, shown: 0 });
  }
  kinds.get(main.model)!.shown = 1;
  const others: Figure[] = [];
  while (others.length < places.length - 1) {
    // Whoever has waited the longest for its next model
    const next = [...kinds.values()].reduce((a, b) => (b.units / (b.shown + 0.5) > a.units / (a.shown + 0.5) ? b : a));
    next.shown++;
    others.push(next.figure);
  }
  return [main, ...others.toSorted((a, b) => (PLACE[a.model] ?? 0) - (PLACE[b.model] ?? 0))];
}

/** How the counters of a zoom are put together. */
export interface Build {
  /** Map units for each unit of the drawings in pieces.ts. */
  readonly size: number;
  /** How far the formations have spread, from 0 for single models to 1. */
  readonly open: number;
  /** Size of the sign next to that of the rest. Close up it is smaller, because there is more to see. */
  readonly sign: number;
}

export function buildAt(scale: number, formations: boolean): Build {
  const close = share('formations', scale);
  return { size: pieceSize(scale), open: formations ? close : 0, sign: 1 - 0.15 * close };
}

/** How large the models of an army are, and where the feet of each are, next to the middle of its counter. */
export function placesOf(units: number, { open }: Build): { readonly size: number; readonly spots: readonly Point[] } {
  const [alone, own] = [formationOf(1), formationOf(units)];
  if (open === 0) return alone;
  // All of them come out from behind the first one as the map gets closer.
  return { size: alone.size + (own.size - alone.size) * open, spots: own.spots.map(({ x, y }) => ({ x: x * open, y: y * open })) };
}

/** The rooms of the sign of a counter and of each of its models, around its middle, before they are made as large as the build says. */
export function partsOf(units: number, build: Build): Rect[] {
  const { size, spots: feet } = placesOf(units, build);
  const { sign } = build;
  return [
    { x: (-SIGN / 2) * sign, y: SIGN_TOP, width: SIGN * sign, height: SIGN_HIGH * sign },
    ...feet.map(({ x, y }) => ({ x: x - 15 * size, y: y - 19 * size, width: 30 * size, height: 26 * size })),
  ];
}

const rooms = new WeakMap<readonly Counter[], { readonly scale: number; readonly formations: boolean; readonly rects: readonly Rect[] }>();

/** The room of every counter with a number, in map units, as gl/armies.ts draws them. */
export function roomsOn(scene: WorldScene, formations: boolean): readonly Rect[] {
  const { scale } = scene.camera;
  if (isFar(scene.camera)) return countersOn(scene);
  const counters = gather(scene.stands, scale);
  const known = rooms.get(counters);
  if (known?.scale === scale && known.formations === formations) return known.rects;
  const build = buildAt(scale, formations);
  const bySize = new Map<number, Rect>();
  const rects = counters.map(({ at, units }) => {
    let room = bySize.get(units.length);
    if (!room) {
      const parts = partsOf(units.length, build);
      const [left, top] = [Math.min(...parts.map(({ x }) => x)), Math.min(...parts.map(({ y }) => y))];
      const [right, bottom] = [Math.max(...parts.map(({ x, width }) => x + width)), Math.max(...parts.map(({ y, height }) => y + height))];
      bySize.set(units.length, (room = { x: left, y: top, width: right - left, height: bottom - top }));
    }
    const { size } = build;
    return { x: at.x + room.x * size, y: at.y + room.y * size, width: room.width * size, height: room.height * size };
  });
  rooms.set(counters, { scale, formations, rects });
  return rects;
}
