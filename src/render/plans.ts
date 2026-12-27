import { groupColors } from '../../data/look';
import type { ArmyGroup, CampaignState } from '../core/campaign/types';
import { areEnemies, areFriends } from '../core/campaign/world';
import type { Point } from '../core/hex';
import { BANNER_STEPS, bannerRoom, bannersOf, drawBanner, type Banner } from './banners';
import type { Rect } from './camera';
import { meet, sharedArea } from './layer';
import { FONT, numberIn, plateIn } from './pieces';
import { COLOR } from './mapView';
import { isFar } from './overview';
import { provinceAtSpot } from './provinceFinder';
import { boundsOf, wayThrough, type WorldShapes } from './regionShapes';
import type { Stand } from './stands';
import { trace, traceRings } from './trace';
import type { WorldScene } from './worldView';

export const colorOf = ({ number }: Pick<ArmyGroup, 'number'>): string => groupColors[(number - 1) % groupColors.length]!;

/** The stretches of border where an army faces the enemy, or only those where nobody fights. */
export function frontLines(state: CampaignState, { provinces }: WorldShapes, group: ArmyGroup, calm = false): Point[][] {
  const faced = facedBy(state, provinces, group);
  const counts = (id: string | null) => !calm || id === null || !state.battles[id];
  return group.front.filter(counts).flatMap((id) => (provinces.get(id)?.borders ?? []).filter(({ to, dry }) => dry && faced(to) && counts(to)).map(({ line }) => [...line]));
}

/** What an army looks out for: its enemies, or in peace everybody across the border. */
export function facedBy(
  state: CampaignState, provinces: WorldShapes['provinces'], { side, front }: ArmyGroup,
): (to: string | null) => boolean {
  const enemy = (to: string | null) => to !== null && areEnemies(state, side, state.holders[to]!);
  if (front.some((id) => provinces.get(id)?.borders.some(({ to, dry }) => dry && enemy(to)))) return enemy;
  return (to) => to !== null && !areFriends(state, side, state.holders[to]!);
}

/** A band behind the front line in the color of the army that holds it. */
export function drawSectors(
  ctx: CanvasRenderingContext2D, state: CampaignState, shapes: WorldShapes, player: string | null,
): void {
  for (const group of state.groups) {
    if (group.side !== player) continue;
    const faced = facedBy(state, shapes.provinces, group);
    for (const id of group.front) {
      const { outline, borders } = shapes.provinces.get(id)!;
      ctx.save();
      ctx.beginPath();
      traceRings(ctx, outline);
      ctx.clip();
      ctx.beginPath();
      for (const { to, line, dry } of borders) {
        if (dry && faced(to)) trace(ctx, line);
      }
      ctx.strokeStyle = colorOf(group);
      ctx.lineWidth = 27;
      ctx.stroke();
      ctx.restore();
    }
  }
}

/** Takes the zigzag out of a way from province to province. It starts and ends where it did. */
export function evened(points: readonly Point[]): readonly Point[] {
  let line = points;
  for (let round = Math.min(points.length - 2, 4); round > 0; round--) {
    line = line.map((at, i) => {
      const [before, after] = [line[i - 1], line[i + 1]];
      return before && after ? { x: (before.x + 2 * at.x + after.x) / 4, y: (before.y + 2 * at.y + after.y) / 4 } : at;
    });
  }
  return line;
}

/** An arrow for everybody who goes the same way. */
export interface March {
  /** The one of its stands that has the longest way. */
  readonly key: string;
  readonly side: string;
  readonly points: readonly Point[];
  /** How many units go there. */
  readonly count: number;
  readonly picked: boolean;
  /** The province they attack, or null for those that only march. */
  readonly attacks: string | null;
  /** Whether it ends where it meets a longer march to the same place. */
  readonly joins: boolean;
}

/** Whoever starts and ends this close to the way of a longer march goes with it, in pixels. */
const ALONG = 60;
/** More marches than this at once are only noise. */
const MOST = 10;

/**
 * Where everybody is going: every attack, and the marches of the player's own side. Hundreds of arrows would say nothing, so
 * whoever joins a longer march on its way shares its arrow. From far away only attacks and the picked units have any.
 */
export function marchesOf({ shapes, stands, player, chosen, camera: { scale } }: WorldScene, far: boolean): March[] {
  const marches: (March & { count: number })[] = [];
  const isPicked = ({ units }: Stand) => units.some(({ id }) => chosen.has(id));
  const wayOf = ({ units }: Stand) => units.reduce((a, b) => (b.path.length > a.path.length ? b : a)).path;
  const going = stands.filter((stand) => stand.next !== null && (stand.fighting || (stand.side === player && (!far || isPicked(stand)))));
  for (const stand of going.toSorted((a, b) => wayOf(b).length - wayOf(a).length)) {
    const picked = isPicked(stand);
    const attacks = stand.fighting ? stand.next : null;
    const points = wayThrough(shapes, stand.fighting ? [stand.next!] : wayOf(stand), stand.at);
    const goal = points.at(-1)!;
    // Where it comes to a march that goes on to about the same place, it joins that one, like a river.
    let [meets, main]: [number, (typeof marches)[number] | null] = [Infinity, null];
    for (const march of marches) {
      if (march.joins || march.side !== stand.side || march.picked !== picked || march.attacks !== attacks) continue;
      const end = march.points.findLastIndex((at) => distance(at, goal) * scale < ALONG);
      const at = points.findIndex((point) => march.points.some((other, i) => i < end && distance(point, other) * scale < ALONG));
      if (at >= 0 && at < meets) [meets, main] = [at, march];
    }
    if (main) main.count += stand.units.length;
    if (main && meets === 0) continue;
    const meeting = main && main.points.reduce((best, at) => (distance(at, points[meets]!) < distance(best, points[meets]!) ? at : best));
    const way = meeting ? [...points.slice(0, meets), meeting] : points;
    marches.push({ key: stand.key, side: stand.side, points: evened(way), count: stand.units.length, picked, attacks, joins: main !== null });
  }
  // Of those that nobody has picked, only the largest.
  const least = marches.filter(({ picked, attacks }) => !picked && attacks === null).toSorted((a, b) => b.count - a.count).slice(MOST);
  return marches.filter((march) => !least.includes(march));
}

/** The plan of an army: a broad arrow, and the line it is to reach. Pale until it is carried out. */
export function drawPlan(
  ctx: CanvasRenderingContext2D, state: CampaignState, shapes: WorldShapes, group: ArmyGroup, zoom = 1,
): void {
  const { plan, running } = group;
  const lines = frontLines(state, shapes, group);
  const color = colorOf(group);
  const middle = middleOf(lines);
  ctx.save();
  if (plan) {
    ctx.globalAlpha = running ? 0.95 : 0.7;
    const points = evened(wayThrough(shapes, plan.provinces));
    if (plan.type === 'line') {
      drawGoalLine(ctx, points, color, running, zoom);
      if (middle) drawBroadArrow(ctx, [middle, meanOf(points)], color, running, zoom);
    } else {
      const start = lines.map((line) => line[Math.floor(line.length / 2)]!)
        .toSorted((a, b) => distance(a, points[0]!) - distance(b, points[0]!))[0] ?? middle;
      if (start) drawBroadArrow(ctx, [start, ...points], color, running, zoom);
    }
  }
  ctx.restore();
}

/** The numbers of the player's armies, as large as the room that was kept for them. They come after the counters, because a tap on them counts first as well. */
export function drawBadges(ctx: CanvasRenderingContext2D, { state, shapes, player, group: open, camera: { scale } }: WorldScene): void {
  const zoom = badgeSize(scale) / scale;
  const banners = bannersAt(shapes);
  for (const group of state.groups) {
    const spot = group.side === player && badgeSpot(state, shapes, group);
    if (!spot) continue;
    const banner = banners.get(group.id);
    if (!banner) {
      drawBadge(ctx, spot, String(group.number), colorOf(group), group.id === open, zoom);
      continue;
    }
    ctx.save();
    ctx.translate(spot.x, spot.y);
    ctx.scale(1 / scale, 1 / scale);
    drawBanner(ctx, group, colorOf(group), banner, group.id === open);
    ctx.restore();
  }
}

export function drawGoalLine(ctx: CanvasRenderingContext2D, points: readonly Point[], color: string, solid: boolean, zoom = 1): void {
  const line = points.length > 1 ? points : [{ x: points[0]!.x, y: points[0]!.y - 26 }, { x: points[0]!.x, y: points[0]!.y + 26 }];
  for (const [stroke, width] of [[COLOR.focus, 11], [color, 7]] as const) {
    ctx.beginPath();
    curve(ctx, line);
    ctx.setLineDash(solid ? [] : [16 * zoom, 13 * zoom]);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width * zoom;
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

function drawBroadArrow(ctx: CanvasRenderingContext2D, points: readonly Point[], color: string, solid: boolean, zoom: number): void {
  const end = points.at(-1)!;
  const before = points.at(-2)!;
  const length = Math.max(distance(end, before), 1);
  const [dx, dy] = [(end.x - before.x) / length, (end.y - before.y) / length];
  const head = Math.min(34 * zoom, length * 0.6);
  const neck = { x: end.x - dx * head, y: end.y - dy * head };
  for (const [stroke, extra] of [[COLOR.focus, 5], [color, 0]] as const) {
    ctx.beginPath();
    curve(ctx, [...points.slice(0, -1), neck]);
    ctx.setLineDash(solid ? [] : [18 * zoom, 14 * zoom]);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = (13 + extra) * zoom;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(end.x, end.y);
    ctx.lineTo(neck.x - dy * 21 * zoom, neck.y + dx * 21 * zoom);
    ctx.lineTo(neck.x + dy * 21 * zoom, neck.y - dx * 21 * zoom);
    ctx.closePath();
    ctx.lineWidth = (1 + extra) * zoom;
    ctx.stroke();
    ctx.fillStyle = stroke;
    ctx.fill();
  }
}

/** A smooth line through all points. */
function curve(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.moveTo(points[0]!.x, points[0]!.y);
  for (let i = 1; i < points.length; i++) {
    const [a, b, c, d] = [points[Math.max(i - 2, 0)]!, points[i - 1]!, points[i]!, points[Math.min(i + 1, points.length - 1)]!];
    ctx.bezierCurveTo(b.x + (c.x - a.x) / 6, b.y + (c.y - a.y) / 6, c.x - (d.x - b.x) / 6, c.y - (d.y - b.y) / 6, c.x, c.y);
  }
}

function drawBadge(ctx: CanvasRenderingContext2D, { x, y }: Point, text: string, color: string, picked: boolean, zoom: number): void {
  const size = BADGE * zoom;
  ctx.beginPath();
  ctx.roundRect(x - size / 2, y - size / 2, size, size, 5 * zoom);
  ctx.fillStyle = '#1d231b';
  ctx.fill();
  ctx.strokeStyle = picked ? COLOR.pencil : color;
  ctx.lineWidth = (picked ? RIM : 3.5) * zoom;
  ctx.stroke();
  ctx.fillStyle = COLOR.focus;
  ctx.font = `800 ${17 * zoom}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + zoom);
}

/** Points of a front closer together than this are as good as one. */
const APART = 8;

interface Way {
  readonly from: readonly unknown[];
  readonly spots: readonly Point[];
  /** What the spots lie in. */
  readonly box: Rect;
  /** From each spot one step to the army's own side of the front. */
  readonly inward: ReadonlyMap<Point, Point>;
  /** The last spots behind the front that somebody asked for. */
  behind?: { readonly away: number; readonly spots: readonly Point[] };
}

const ways = new WeakMap<ArmyGroup, Way>();

/** Where the number of an army could be: on its front, from the middle outward. First where nobody fights, because battles have marks of their own. */
function numberWay(state: CampaignState, shapes: WorldShapes, group: ArmyGroup): Way {
  const from = [state.holders, state.wars, shapes, Object.keys(state.battles).join()];
  const known = ways.get(group);
  if (known && from.every((part, i) => part === known.from[i])) return known;
  const all = frontLines(state, shapes, group);
  const spots = [frontLines(state, shapes, group, true), all].flatMap((lines) => {
    const middle = middleOf(lines);
    if (!middle) return [];
    const some = lines.flatMap((line) => {
      let last: Point | null = null;
      return line.filter((point) => (last === null || distance(point, last) >= APART) && (last = point));
    });
    return [middle, ...some.toSorted((a, b) => distance(a, middle) - distance(b, middle))];
  });
  const way = { from, spots, box: boundsOf(spots), inward: new Map(all.flatMap(inwardOf)) };
  ways.set(group, way);
  return way;
}

/** Borders are crooked, so which way they run is seen from this many points before to as many after. */
const AROUND = 3;

/** From every point of a border one step into the province it belongs to, which always lies to the left. */
const inwardOf = (line: readonly Point[]): [Point, Point][] => line.map((at, i) => {
  const [before, after] = [line[Math.max(i - AROUND, 0)]!, line[Math.min(i + AROUND, line.length - 1)]!];
  const length = distance(before, after) || 1;
  return [at, { x: (after.y - before.y) / length, y: (before.x - after.x) / length }];
});

/** Spots a little behind the front, for one that is full of counters: always in the army's own land, and the closest first. */
function behindFront(state: CampaignState, shapes: WorldShapes, { side }: ArmyGroup, way: Way, away: number): readonly Point[] {
  if (way.behind?.away === away) return way.behind.spots;
  const isOurs = (at: Point) => {
    const id = provinceAtSpot(shapes, at);
    return id !== null && areFriends(state, side, state.holders[id]!);
  };
  const spots = [1, 1.6].flatMap((times) => [...new Set(way.spots)].flatMap((at) => {
    const { x, y } = way.inward.get(at)!;
    const spot = { x: at.x + x * away * times, y: at.y + y * away * times };
    return isOurs(spot) ? [spot] : [];
  }));
  way.behind = { away, spots };
  return spots;
}

/** Width of the number of an army on the screen, in pixels, and of its rim at its widest. Half of that is outside. */
export const BADGE = 26;
const RIM = 5;
export const badgeSize = (scale: number): number => (isFar({ scale }) ? 0.72 : Math.min(Math.max(scale, 0.85), 1.3));

/** The room that the number of an army takes on the map, with its rim. */
export function badgeBox({ x, y }: Point, scale: number): Rect {
  const wide = ((BADGE + RIM) * badgeSize(scale)) / scale;
  return { x: x - wide / 2, y: y - wide / 2, width: wide, height: wide };
}

/** How bad it is to hide the soldiers of a counter, its flag and bars, and a number. */
const HIDES = { soldiers: 0.1, plate: 1, number: 20 };
/** A number stays where it is while another place is not better by this share of its own size, or it would twitch while others march by. */
const TWITCH = 0.15;

/** Where the numbers of the armies were drawn last. */
const placed = new WeakMap<WorldShapes, { readonly scale: number; readonly spots: ReadonlyMap<string, Point>; readonly banners: ReadonlyMap<string, Banner> }>();
const NONE: ReadonlyMap<string, Banner> = new Map();
/** The armies that show as banners, as they were placed last. All others have their number on their front. */
export const bannersAt = (shapes: WorldShapes): ReadonlyMap<string, Banner> => placed.get(shapes)?.banners ?? NONE;

/** The room that an army takes at its spot on the map: that of its number, or from far away of its banner. */
export const armyRoom = (shapes: WorldShapes, { id }: Pick<ArmyGroup, 'id'>, spot: Point, scale: number): Rect =>
  (bannersAt(shapes).has(id) ? bannerRoom(spot, 1 / scale) : badgeBox(spot, scale));

/** Which of its places each banner had the last time. */
const steps = new WeakMap<WorldShapes, Map<string, number>>();
/** How bad it is for a banner to hide a sign or a battle, or another banner, and to be a step farther from its army. */
const BANNER_HIDES = { sign: 1, other: 8, step: 0.012 };

/** Puts banners where most of each army is, or next to that when something else is there. Those of armies side by side make room for each other. */
function placeBanners({ state, shapes, camera: { scale } }: WorldScene, banners: ReadonlyMap<string, Banner>, counters: readonly Rect[], marks: readonly Rect[]): Map<string, Point> {
  let last = steps.get(shapes);
  if (!last) steps.set(shapes, (last = new Map()));
  const spots = new Map<string, Point>();
  const others: Rect[] = [];
  const plates = [...counters.map(plateIn), ...marks];
  for (const { id } of state.groups) {
    const banner = banners.get(id);
    if (!banner) continue;
    const places = BANNER_STEPS.map(({ x, y }) => ({ x: banner.at.x + x / scale, y: banner.at.y + y / scale }));
    const near = { x: banner.at.x - 130 / scale, y: banner.at.y - 150 / scale, width: 260 / scale, height: 260 / scale };
    const [close, rivals] = [plates.filter((box) => meet(box, near)), others.filter((box) => meet(box, near))];
    const harm = (at: Point, i: number): number => {
      const own = bannerRoom(at, 1 / scale);
      const hidden = (boxes: readonly Rect[]) => boxes.reduce((sum, box) => sum + sharedArea(box, own), 0) / (own.width * own.height);
      return hidden(close) * BANNER_HIDES.sign + hidden(rivals) * BANNER_HIDES.other + i * BANNER_HIDES.step;
    };
    const harms = places.map(harm);
    const best = harms.indexOf(Math.min(...harms));
    const known = last.get(id);
    const chosen = known !== undefined && harms[known]! <= harms[best]! + TWITCH ? known : best;
    last.set(id, chosen);
    spots.set(id, places[chosen]!);
    others.push(bannerRoom(places[chosen]!, 1 / scale));
  }
  return spots;
}

/**
 * Puts the numbers of the player's armies where they hide nothing, each as close to the middle of its front as there is room.
 * On a front that is full of counters, they leave at least the plates with their numbers free, if need be from a little behind
 * it. When there is no such place either, they go to where they hide the least, and the number of a counter last of all. As
 * long as the zoom is the same, one stays where it is while it can, or it would jump about whenever somebody marches by.
 */
export function placeBadges(
  scene: WorldScene, counters: readonly Rect[], marks: readonly Rect[] = [],
): ReadonlyMap<string, Point> {
  const { state, shapes, player, camera: { scale } } = scene;
  const last = placed.get(shapes);
  const banners = isFar({ scale }) ? bannersOf(scene) : NONE;
  const spots = placeBanners(scene, banners, counters, marks);
  const boxAt = (at: Point): Rect => badgeBox(at, scale);
  const { width: wide } = boxAt({ x: 0, y: 0 });
  const signs = [...marks];
  for (const group of state.groups) {
    if (group.side !== player || banners.has(group.id)) continue;
    const way = numberWay(state, shapes, group);
    const { spots: along, box: { x, y, width, height } } = way;
    if (along.length === 0) continue;
    // Also what is around the spots behind it
    const front = { x: x - 2.5 * wide, y: y - 2.5 * wide, width: width + 5 * wide, height: height + 5 * wide };
    const near = counters.filter((box) => meet(box, front));
    const plates = near.map(plateIn);
    const known = last?.scale === scale ? last.spots.get(group.id) : undefined;
    const findFree = (places: readonly Point[], others: readonly Rect[]): Point | undefined => {
      const hidden = [...others, ...signs];
      const isFree = (at: Point) => !hidden.some((box) => meet(box, boxAt(at)));
      return known && places.includes(known) && isFree(known) ? known : places.find(isFree);
    };
    const findBest = (places: readonly Point[]): Point => {
      const hidden = [
        ...near.map((box) => [box, HIDES.soldiers] as const), ...plates.map((box) => [box, HIDES.plate] as const),
        ...[...near.map(numberIn), ...signs].map((box) => [box, HIDES.number] as const),
      ];
      const harm = (at: Point) => {
        const own = boxAt(at);
        return hidden.reduce((sum, [box, weight]) => sum + weight * sharedArea(box, own), 0);
      };
      let [best, least] = [places[0]!, Infinity];
      for (const at of places) {
        const now = harm(at);
        if (now < least) [best, least] = [at, now];
      }
      return known && places.includes(known) && harm(known) <= least + TWITCH * wide * wide ? known : best;
    };
    const behind = () => behindFront(state, shapes, group, way, wide);
    const spot = findFree(along, near) ?? findFree(along, plates) ?? findFree(behind(), near) ?? findFree(behind(), plates)
      ?? findBest([...along, ...behind()]);
    spots.set(group.id, spot);
    signs.push(boxAt(spot));
  }
  placed.set(shapes, { scale, spots, banners });
  return spots;
}

/** Where the number of an army is on the map, for taps on it: where it was drawn, or for a new army in the middle of its front. */
export const badgeSpot = (state: CampaignState, shapes: WorldShapes, group: ArmyGroup): Point | null =>
  placed.get(shapes)?.spots.get(group.id) ?? numberWay(state, shapes, group).spots[0] ?? null;

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

export function meanOf(points: readonly Point[]): Point {
  const sum = points.reduce((a, b) => ({ x: a.x + b.x, y: a.y + b.y }), { x: 0, y: 0 });
  return { x: sum.x / points.length, y: sum.y / points.length };
}

/** The spot on some lines that is closest to the middle of them all. */
export function middleOf(lines: readonly (readonly Point[])[]): Point | null {
  const all = lines.flat();
  if (all.length === 0) return null;
  const middle = meanOf(all);
  return all.reduce((best, point) => (distance(point, middle) < distance(best, middle) ? point : best));
}
