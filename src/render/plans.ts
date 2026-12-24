import { groupColors } from '../../data/look';
import type { ArmyGroup, CampaignState } from '../core/campaign/types';
import { areEnemies } from '../core/campaign/world';
import type { Point } from '../core/hex';
import { FONT } from './counters';
import { COLOR } from './mapView';
import type { WorldShapes } from './regionShapes';

export const colorOf = ({ number }: Pick<ArmyGroup, 'number'>): string => groupColors[(number - 1) % groupColors.length]!;

/** The stretches of border where an army faces the enemy. */
function frontLines(state: CampaignState, { regions }: WorldShapes, { side, front }: ArmyGroup): Point[][] {
  return front.flatMap((id) =>
    (regions.get(id)?.borders ?? [])
      .filter(({ to }) => to !== null && areEnemies(state, side, state.owners[to]!))
      .map(({ line }) => [...line]));
}

/** A band behind the front line in the color of the army that holds it. */
export function drawSectors(
  ctx: CanvasRenderingContext2D, state: CampaignState, shapes: WorldShapes, player: string | null,
  trace: (ctx: CanvasRenderingContext2D, points: readonly Point[]) => void,
): void {
  for (const group of state.groups) {
    if (group.side !== player) continue;
    for (const id of group.front) {
      const { outline, borders } = shapes.regions.get(id)!;
      ctx.save();
      ctx.beginPath();
      trace(ctx, outline);
      ctx.closePath();
      ctx.clip();
      ctx.beginPath();
      for (const { to, line } of borders) {
        if (to !== null && areEnemies(state, group.side, state.owners[to]!)) trace(ctx, line);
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
  ctx: CanvasRenderingContext2D, state: CampaignState, shapes: WorldShapes, group: ArmyGroup, picked: boolean,
): void {
  const { plan, running } = group;
  const lines = frontLines(state, shapes, group);
  const color = colorOf(group);
  const middle = middleOf(lines);
  ctx.save();
  if (plan) {
    ctx.globalAlpha = running ? 0.95 : 0.7;
    const points = plan.regions.map((id) => shapes.regions.get(id)!.center);
    if (plan.type === 'line') {
      drawGoalLine(ctx, points, color, running);
      if (middle) drawBroadArrow(ctx, [middle, meanOf(points)], color, running);
    } else {
      const start = lines.map((line) => line[Math.floor(line.length / 2)]!)
        .toSorted((a, b) => distance(a, points[0]!) - distance(b, points[0]!))[0] ?? middle;
      if (start) drawBroadArrow(ctx, [start, ...points], color, running);
    }
  }
  ctx.restore();
  if (middle) drawBadge(ctx, middle, String(group.number), color, picked);
}

export function drawGoalLine(ctx: CanvasRenderingContext2D, points: readonly Point[], color: string, solid: boolean): void {
  const line = points.length > 1 ? points : [{ x: points[0]!.x, y: points[0]!.y - 26 }, { x: points[0]!.x, y: points[0]!.y + 26 }];
  for (const [stroke, width] of [[COLOR.focus, 11], [color, 7]] as const) {
    ctx.beginPath();
    curve(ctx, line);
    ctx.setLineDash(solid ? [] : [16, 13]);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

function drawBroadArrow(ctx: CanvasRenderingContext2D, points: readonly Point[], color: string, solid: boolean): void {
  const end = points.at(-1)!;
  const before = points.at(-2)!;
  const length = Math.max(distance(end, before), 1);
  const [dx, dy] = [(end.x - before.x) / length, (end.y - before.y) / length];
  const head = Math.min(34, length * 0.6);
  const neck = { x: end.x - dx * head, y: end.y - dy * head };
  for (const [stroke, extra] of [[COLOR.focus, 5], [color, 0]] as const) {
    ctx.beginPath();
    curve(ctx, [...points.slice(0, -1), neck]);
    ctx.setLineDash(solid ? [] : [18, 14]);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 13 + extra;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(end.x, end.y);
    ctx.lineTo(neck.x - dy * 21, neck.y + dx * 21);
    ctx.lineTo(neck.x + dy * 21, neck.y - dx * 21);
    ctx.closePath();
    ctx.lineWidth = 1 + extra;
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

function drawBadge(ctx: CanvasRenderingContext2D, { x, y }: Point, text: string, color: string, picked: boolean): void {
  ctx.beginPath();
  ctx.roundRect(x - 13, y - 13, 26, 26, 5);
  ctx.fillStyle = '#1d231b';
  ctx.fill();
  ctx.strokeStyle = picked ? COLOR.pencil : color;
  ctx.lineWidth = picked ? 5 : 3.5;
  ctx.stroke();
  ctx.fillStyle = COLOR.focus;
  ctx.font = `800 17px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 1);
}

/** Where the number of an army is on the map, for taps on it. */
export function badgeSpot(state: CampaignState, shapes: WorldShapes, group: ArmyGroup): Point | null {
  return middleOf(frontLines(state, shapes, group));
}

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

function meanOf(points: readonly Point[]): Point {
  const sum = points.reduce((a, b) => ({ x: a.x + b.x, y: a.y + b.y }), { x: 0, y: 0 });
  return { x: sum.x / points.length, y: sum.y / points.length };
}

/** The spot on some lines that is closest to the middle of them all. */
function middleOf(lines: readonly (readonly Point[])[]): Point | null {
  const all = lines.flat();
  if (all.length === 0) return null;
  const middle = meanOf(all);
  return all.reduce((best, point) => (distance(point, middle) < distance(best, middle) ? point : best));
}
