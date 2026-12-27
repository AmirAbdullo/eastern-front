import type { ArmyGroup, CampaignUnit } from '../core/campaign/types';
import type { Point } from '../core/hex';
import type { Rect } from './camera';
import { healthColor, FONT } from './pieces';
import { seenFrom, type WorldShapes } from './regionShapes';
import type { Stand } from './stands';
import type { WorldScene } from './worldView';

/*
 * From far away the units of an army gather under one standard: a banner in the color of the army, where most of them stand.
 * There is nothing on it but its number, how many units it has, and how well they are organized.
 */

export interface Banner {
  /** Where most of the army is, in map units. The pole stands there when there is room. */
  readonly at: Point;
  readonly units: number;
  /** Part of their organization that is left, from 0 to 1. */
  readonly order: number;
}

/** Width and height of a banner on the screen, in pixels, with its rim. */
export const [BANNER, BANNER_HIGH] = [29, 41];

/** Units so far apart still count as one mass, in map units. */
const MASS = 170;
/** A banner stays with its part of the army until another one is larger by this. */
const MORE = 1.2;

const lastMiddles = new WeakMap<WorldShapes, Map<string, Point>>();

/** The middle of the largest mass of some stands. `last` is where it was a moment ago. */
export function middleOfMass(stands: readonly { readonly at: Point; readonly weight: number }[], shapes: Pick<WorldShapes, 'around'>, last?: Point): Point {
  const massAt = (spot: Point): { sum: number; middle: Point } => {
    let [sum, x, y] = [0, 0, 0];
    for (const { at, weight } of stands) {
      const near = seenFrom(shapes as WorldShapes, spot, at);
      const share = weight * Math.exp(-(((near.x - spot.x) ** 2 + (near.y - spot.y) ** 2) / (2 * MASS * MASS)));
      [sum, x, y] = [sum + share, x + near.x * share, y + near.y * share];
    }
    return { sum, middle: sum > 0 ? { x: x / sum, y: y / sum } : spot };
  };
  const best = stands.map(({ at }) => massAt(at)).reduce((a, b) => (b.sum > a.sum ? b : a));
  const stays = last && massAt(last);
  return stays && stays.sum * MORE >= best.sum ? stays.middle : best.middle;
}

interface Gathered {
  readonly from: readonly unknown[];
  readonly banners: ReadonlyMap<string, Banner>;
}
const gathered = new WeakMap<readonly Stand[], Gathered>();

type Armies = Pick<WorldScene, 'state' | 'shapes' | 'stands' | 'player'>;

/** The banners of the player's armies, by the key of the army. One without any units has none. */
export function bannersOf({ state: { groups }, shapes, stands, player }: Armies): ReadonlyMap<string, Banner> {
  const from = [groups, player];
  const known = gathered.get(stands);
  if (known && from.every((part, i) => part === known.from[i])) return known.banners;
  const own = new Set(groups.filter(({ side }) => side === player).map(({ id }) => id));
  const members = new Map<string, { at: Point; weight: number }[]>();
  const order = new Map<string, number>();
  if (own.size > 0) for (const { at, side, units } of stands) {
    if (side !== player) continue;
    const counts = new Map<string, number>();
    for (const { group, org } of units) {
      if (group === null || !own.has(group)) continue;
      counts.set(group, (counts.get(group) ?? 0) + 1);
      order.set(group, (order.get(group) ?? 0) + org / 100);
    }
    for (const [group, weight] of counts) members.set(group, [...(members.get(group) ?? []), { at, weight }]);
  }
  let last = lastMiddles.get(shapes);
  if (!last) lastMiddles.set(shapes, (last = new Map()));
  const banners = new Map<string, Banner>();
  for (const [id, parts] of members) {
    const at = middleOfMass(parts, shapes, last.get(id));
    last.set(id, at);
    const units = parts.reduce((sum, { weight }) => sum + weight, 0);
    banners.set(id, { at, units, order: order.get(id)! / units });
  }
  gathered.set(stands, { from, banners });
  return banners;
}

const loose = new WeakMap<readonly Stand[], { readonly from: readonly unknown[]; readonly stands: readonly Stand[] }>();
/** The same list for the same units, so that others can remember what they found out about them. */
const rests = new WeakMap<readonly CampaignUnit[], { readonly from: readonly unknown[]; readonly units: readonly CampaignUnit[] }>();
/** What was drawn of some stands from far away, for clicks on it. */
const shown = new WeakMap<readonly Stand[], readonly Stand[]>();

/** Whoever stands on the map from far away: everybody that no banner stands for, and the units that are picked one by one. */
export function looseStands(scene: Armies & Pick<WorldScene, 'chosen' | 'group'>): readonly Stand[] {
  const { stands, state: { groups }, player, chosen, group: open } = scene;
  const from = [groups, player, chosen, open];
  const known = loose.get(stands);
  if (known && from.every((part, i) => part === known.from[i])) return known.stands;
  const banners = bannersOf(scene);
  const isLoose = ({ id, group }: CampaignUnit): boolean => group === null || !banners.has(group) || (open === null && chosen.has(id));
  const found = banners.size === 0 ? stands : stands.flatMap((stand): readonly Stand[] => {
    if (stand.side !== player) return [stand];
    let rest = rests.get(stand.units);
    if (!rest || from.some((part, i) => part !== rest!.from[i])) {
      const units = stand.units.filter(isLoose);
      rests.set(stand.units, (rest = { from, units: units.length === stand.units.length ? stand.units : units }));
    }
    const { units } = rest;
    return units.length === 0 ? [] : units === stand.units ? [stand] : [{ ...stand, units }];
  });
  loose.set(stands, { from, stands: found });
  shown.set(stands, found);
  return found;
}

/** The same for clicks, which only know what stands on the map: as it was drawn last. */
export const shownFar = (stands: readonly Stand[]): readonly Stand[] => shown.get(stands) ?? stands;

/** Where the middle of a banner may be, in pixels from where most of its army stands: the pole right there, or as close by as there is room. */
export const BANNER_STEPS: readonly Point[] = [{ x: 0, y: -BANNER_HIGH / 2 }, ...[14, 26, 38, 52, 68, 86].flatMap((far, ring) =>
  Array.from({ length: 12 }, (_, i) => {
    const turn = -Math.PI / 2 + ((i % 2 === 0 ? i : -i - 1) / 12) * Math.PI + (ring % 2) * 0.1;
    return { x: Math.cos(turn) * far, y: -BANNER_HIGH / 2 + Math.sin(turn) * far };
  }))];

export const bannerRoom = ({ x, y }: Point, size: number): Rect => ({ x: x - (BANNER * size) / 2, y: y - (BANNER_HIGH * size) / 2, width: BANNER * size, height: BANNER_HIGH * size });

/** A banner around its middle, in pixels: a rod with the cloth, a strip of iron with the number of units and their organization, and the pole below. */
export function drawBanner(ctx: CanvasRenderingContext2D, { number }: Pick<ArmyGroup, 'number'>, color: string, { units, order }: Pick<Banner, 'units' | 'order'>, picked: boolean): void {
  const [wide, top, cloth] = [24, -BANNER_HIGH / 2 + 3.4, 20];
  const [ink, rim] = ['#15180f', picked ? '#ffe14d' : '#d9b36a'];
  // The pole, and its foot on the map
  ctx.lineCap = 'round';
  for (const [paint, width] of [[ink, 4], [rim, 1.8]] as const) {
    ctx.beginPath();
    ctx.moveTo(0, top + cloth);
    ctx.lineTo(0, BANNER_HIGH / 2 - 2.4);
    ctx.strokeStyle = paint;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  // The cloth, with a rim all around it and the strip
  const outline = (grow: number): void => {
    ctx.beginPath();
    ctx.roundRect(-wide / 2 - grow, top - grow, wide + 2 * grow, cloth + 11.4 + 2 * grow, 1.5 + grow);
  };
  outline(2.3);
  ctx.fillStyle = ink;
  ctx.fill();
  outline(1.4);
  ctx.fillStyle = rim;
  ctx.fill();
  outline(0);
  ctx.fillStyle = ink;
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillRect(-wide / 2, top, wide, cloth);
  // Folds that hang from the rod
  const folds = ctx.createLinearGradient(-wide / 2, 0, wide / 2, 0);
  for (const [at, shade] of [[0, 0.2], [0.16, 0], [0.34, 0.16], [0.52, 0], [0.72, 0.18], [0.88, 0], [1, 0.24]] as const) folds.addColorStop(at, `rgba(12, 12, 6, ${shade})`);
  ctx.fillStyle = folds;
  ctx.fillRect(-wide / 2, top, wide, cloth);
  // The rod with its two ends
  ctx.fillStyle = ink;
  ctx.fillRect(-wide / 2 - 2.5, top - 3, wide + 5, 4);
  ctx.fillStyle = rim;
  ctx.fillRect(-wide / 2 - 1.8, top - 2.3, wide + 3.6, 2.4);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.font = `800 ${number > 9 ? 16 : 18}px ${FONT}`;
  ctx.strokeStyle = 'rgba(18, 18, 8, 0.85)';
  ctx.lineWidth = 3;
  ctx.strokeText(String(number), 0, top + cloth / 2 + 1.6);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(number), 0, top + cloth / 2 + 1.6);
  ctx.font = `750 9.5px ${FONT}`;
  ctx.fillStyle = '#f3ead2';
  ctx.fillText(String(units), 0, top + cloth + 4.6);
  ctx.fillStyle = '#3a3d33';
  ctx.fillRect(-wide / 2 + 1, top + cloth + 8.8, wide - 2, 2);
  ctx.fillStyle = healthColor(order);
  ctx.fillRect(-wide / 2 + 1, top + cloth + 8.8, (wide - 2) * Math.min(Math.max(order, 0), 1), 2);
}
