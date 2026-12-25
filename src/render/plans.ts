import { groupColors } from '../../data/look';
import type { ArmyGroup, CampaignState } from '../core/campaign/types';
import { areEnemies, areFriends } from '../core/campaign/world';
import type { Point } from '../core/hex';
import { FONT } from './pieces';
import { COLOR } from './mapView';
import { wayThrough, type WorldShapes } from './regionShapes';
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
    marches.push({ side: stand.side, points: evened(way), count: stand.units.length, picked, attacks, joins: main !== null });
  }
  // Of those that nobody has picked, only the largest.
  const least = marches.filter(({ picked, attacks }) => !picked && attacks === null).toSorted((a, b) => b.count - a.count).slice(MOST);
  return marches.filter((march) => !least.includes(march));
}

/** The plan of an army: a broad arrow, and the line it is to reach. Pale until it is carried out. */
export function drawPlan(
  ctx: CanvasRenderingContext2D, state: CampaignState, shapes: WorldShapes, group: ArmyGroup, picked: boolean, zoom = 1,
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
  const spot = badgeSpot(state, shapes, group);
  if (spot) drawBadge(ctx, spot, String(group.number), color, picked, zoom);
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
  // Never bigger on the screen than close up
  const size = 26 * zoom;
  ctx.beginPath();
  ctx.roundRect(x - size / 2, y - size / 2, size, size, 5 * zoom);
  ctx.fillStyle = '#1d231b';
  ctx.fill();
  ctx.strokeStyle = picked ? COLOR.pencil : color;
  ctx.lineWidth = (picked ? 5 : 3.5) * zoom;
  ctx.stroke();
  ctx.fillStyle = COLOR.focus;
  ctx.font = `800 ${17 * zoom}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + zoom);
}

/** Where the number of an army is on the map, for taps on it. It keeps clear of battles, which have marks of their own. */
export function badgeSpot(state: CampaignState, shapes: WorldShapes, group: ArmyGroup): Point | null {
  return middleOf(frontLines(state, shapes, group, true)) ?? middleOf(frontLines(state, shapes, group));
}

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
