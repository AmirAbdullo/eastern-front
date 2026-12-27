import type { Point } from '../core/hex';
import { toScreen, type Rect } from './camera';
import { drawBase, drawFort, drawPort, drawShip, MARKS } from './markSigns';
import { fortPips, isAtSea, isMain, isManned, markShare, placeMarks, presenceOf, watersOf, type MarkKind, type Wish } from './marks';
import { FAR } from './overview';
import { gather } from './stands';
import type { WorldScene } from './worldView';

/*
 * Which marks of marks.ts show in a picture, and where. They come after everything else on the map and take what room is left: they
 * keep clear of counters, names and each other, and one that finds no place waits until the map is closer. Both maps use this.
 */

export interface PlacedMark {
  readonly key: string;
  readonly kind: MarkKind;
  /** Its picture. The same text is the same picture. */
  readonly look: string;
  readonly paint: (ctx: CanvasRenderingContext2D) => void;
  /** Its middle on the screen, and how much of it shows. */
  readonly x: number;
  readonly y: number;
  readonly alpha: number;
}

type Offsets = readonly (readonly [x: number, y: number])[];
/** Beside a town: below it, at its sides, above it, and then a little farther away. */
const BY_TOWN: Offsets = [[0, 15], [-18, 1], [18, 1], [0, -15], [15, 13], [-15, 13], [15, -13], [-15, -13], [0, 27], [-29, 3], [29, 3], [0, -28]];
/** Right where the ships leave, or a little farther out. */
const BY_COAST: Offsets = [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9], [9, 9], [-9, 9], [9, -9], [-9, -9], [17, 0], [-17, 0], [0, 17], [0, -17]];
/** Around a small model or a dot. */
const BY_ARMY: Offsets = [[0, 0], [24, -9], [-24, -9], [0, -25], [27, 8], [-27, 8], [0, 26], [22, -24], [-22, -24], [25, 24], [-25, 24], [40, 0], [-40, 0]];
/** On the open sea, near its name. */
const BY_SEA: Offsets = [[0, 0], ...[24, 40, 58, 80].flatMap((far) => [90, 270, 60, 120, 240, 300, 0, 180, 30, 150, 210, 330].map((turn): readonly [number, number] =>
  [Math.cos((turn * Math.PI) / 180) * far, Math.sin((turn * Math.PI) / 180) * far * 0.8]))];
/** No fort is farther than this from its town, in map units, or it would lie on another province. */
const ASTRAY = 48;

/** Which place each mark had the last time, by its key. Whoever draws keeps it for the next picture. */
export type Places = ReadonlyMap<string, number>;

interface Wanted extends Wish {
  readonly kind: MarkKind;
  readonly look: string;
  readonly paint: (ctx: CanvasRenderingContext2D) => void;
}

/** All marks that have room. `taken` is where nothing may lie, in pixels of the screen. */
export function marksIn(scene: WorldScene, taken: readonly Rect[], before: Places): { readonly marks: readonly PlacedMark[]; readonly places: Places } {
  const { state, world, shapes, camera, view, mode = 'political' } = scene;
  const { scale } = camera;
  const { provinces } = world.scenario;
  const shareFor = (kind: MarkKind): number => markShare(kind, mode, scale);
  const wanted: Wanted[] = [];
  const want = (kind: MarkKind, key: string, at: Point, look: string, paint: Wanted['paint'], size: readonly [number, number], offsets: Offsets, isWet = false): void => {
    const { x, y } = toScreen(camera, at);
    if (x < -60 || y < -60 || x > view.width + 60 || y > view.height + 60) return;
    /** All of it is on the water, and not only its middle. A port may touch the coast. */
    const ends = kind === 'port' ? [0] : [0, -size[0] / 2, size[0] / 2];
    const isWater = ([dx, dy]: Offsets[number]): boolean => ends.every((end) => isAtSea(shapes, { x: at.x + (dx + end) / scale, y: at.y + dy / scale }));
    const spots = (isWet ? offsets.filter(isWater) : offsets).map(([dx, dy]) => ({ x: x + dx, y: y + dy }));
    wanted.push({ kind, key: `${kind} ${key}`, spots, width: size[0], height: size[1], look, paint });
  };

  // What the mode is about comes first, and then the few before the many.
  if (scale < FAR && shareFor('base') > 0) {
    const { unitTypes } = world.rules.battle;
    const bases = gather(scene.stands, scale).map(({ key, side, at, units }) => ({ key, side, at, wings: units.filter(({ type }) => unitTypes[type]!.air).length }));
    for (const { key, side, at, wings } of bases.filter((base) => base.wings > 0).toSorted((a, b) => b.wings - a.wings || (a.key < b.key ? -1 : 1))) {
      want('base', key, at, `base ${side} ${wings}`, (ctx) => drawBase(ctx, side, wings), MARKS.base, BY_ARMY);
    }
  }
  if (shareFor('ship') > 0) {
    for (const { zone, side, rival, ports } of presenceOf(state, world, shapes).toSorted((a, b) => b.ports - a.ports)) {
      // A single port says little about an ocean, unless somebody asks.
      if (ports < 2 && !isMain('ship', mode)) continue;
      want('ship', zone.id, zone.at, `ship ${side} ${rival}`, (ctx) => drawShip(ctx, side, rival), rival === null ? MARKS.ship : MARKS.disputed, BY_SEA, true);
    }
  }
  if (shareFor('fort') > 0) {
    const near = BY_TOWN.filter(([x, y], i) => i < 4 || Math.hypot(x, y) / scale < ASTRAY);
    const forts = [...shapes.provinces].flatMap(([id, { town }]) => {
      const pips = fortPips(provinces[id]?.fort);
      return pips > 0 ? [{ id, town, pips }] : [];
    });
    for (const { id, town, pips } of forts.toSorted((a, b) => b.pips - a.pips)) {
      const manned = isManned(state, world, id);
      want('fort', id, town, `fort ${pips} ${manned}`, (ctx) => drawFort(ctx, pips, manned), [MARKS.fort[0] - (3 - pips) * 4, MARKS.fort[1]], near);
    }
  }
  if (shareFor('port') > 0) for (const { province, at } of watersOf(world, shapes).ports) want('port', province, at, 'port', drawPort, MARKS.port, BY_COAST, true);

  const places = placeMarks(wanted, taken, before);
  const marks = wanted.flatMap(({ key, kind, look, paint, spots }): PlacedMark[] => {
    const place = places.get(key);
    return place === undefined ? [] : [{ key, kind, look, paint, ...spots[place]!, alpha: shareFor(kind) * (kind === 'ship' && !isMain(kind, mode) ? 0.85 : 1) }];
  });
  return { marks, places };
}
