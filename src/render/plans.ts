import { groupColors } from '../../data/look';
import type { ArmyGroup, CampaignState } from '../core/campaign/types';
import { areEnemies, areFriends } from '../core/campaign/world';
import type { Point } from '../core/hex';
import { FONT } from './pieces';
import { COLOR } from './mapView';
import { wayThrough, type WorldShapes } from './regionShapes';
import { trace, traceRings } from './trace';

export const colorOf = ({ number }: Pick<ArmyGroup, 'number'>): string => groupColors[(number - 1) % groupColors.length]!;

/** The stretches of border where an army faces the enemy. */
export function frontLines(state: CampaignState, { provinces }: WorldShapes, group: ArmyGroup): Point[][] {
  const faced = facedBy(state, provinces, group);
  return group.front.flatMap((id) => (provinces.get(id)?.borders ?? []).filter(({ to, dry }) => dry && faced(to)).map(({ line }) => [...line]));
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
    const points = wayThrough(shapes, plan.provinces);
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
  if (middle) drawBadge(ctx, middle, String(group.number), color, picked, zoom);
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

/** Where the number of an army is on the map, for taps on it. */
export function badgeSpot(state: CampaignState, shapes: WorldShapes, group: ArmyGroup): Point | null {
  return middleOf(frontLines(state, shapes, group));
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
