import type { BattleState } from '../../core/types';
import { hexToPoint, type Point } from '../../core/hex';
import { HEX_SIZE } from '../camera';
import { hash } from './random';

/* What an army makes of the ground: trenches that grow with every quiet turn, and marks for units that are cut off or pinned. */

/** How far from the middle of its hex a unit digs. The ground is seen at an angle, so circles are flat. */
const RADIUS = 28.5;
const FLAT = 0.78;
/** How much of the circle the trench takes at each level, in radians to either side. */
const REACH = [0, 0.6, 1.05, 1.45];

/**
 * The works around a unit that has dug in, open to the back. Level 1 is a row of foxholes, level 2 a trench with its wall of earth,
 * and level 3 has sandbags and wire in front of it.
 */
export function drawWorks(ctx: CanvasRenderingContext2D, center: Point, level: number, facing: number, seed: number): void {
  if (level <= 0) return;
  const reach = REACH[Math.min(level, 3)]!;
  const spot = (angle: number, radius: number): Point => ({
    x: center.x + Math.cos(facing + angle) * radius, y: center.y + 5 + Math.sin(facing + angle) * radius * FLAT,
  });
  const arc = (radius: number, from = -reach, to = reach): void => {
    ctx.beginPath();
    for (let i = 0; i <= 14; i++) {
      const { x, y } = spot(from + ((to - from) * i) / 14, radius + (hash(seed, i, 3) - 0.5) * 1.6);
      ctx.lineTo(x, y);
    }
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (level === 1) {
    for (const angle of [-0.55, -0.18, 0.18, 0.55]) {
      const { x, y } = spot(angle, RADIUS);
      const { x: ex, y: ey } = spot(angle, RADIUS + 2.6);
      ctx.beginPath();
      ctx.ellipse(ex, ey, 4.4, 2.9, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(150, 120, 78, 0.95)';
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x, y, 3.2, 2, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(38, 28, 17, 0.95)';
      ctx.fill();
    }
    ctx.restore();
    return;
  }
  // The wall in front of the trench, lit from above, and the trench itself
  for (const [radius, width, color] of [
    [RADIUS + 3.4, 7.4, 'rgba(52, 38, 22, 0.55)'], [RADIUS + 3, 5.4, '#8d7048'], [RADIUS + 2.4, 2.2, '#b8986a'], [RADIUS - 1, 4.4, '#2a1f13'], [RADIUS - 1.9, 1.2, '#5d482d'],
  ] as const) {
    arc(radius);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  if (level >= 3) {
    for (let i = 0; i < 12; i++) {
      const { x, y } = spot(-reach + (2 * reach * (i + 0.5)) / 12, RADIUS + 3.4);
      ctx.beginPath();
      ctx.ellipse(x, y - 1.4, 2.9, 1.9, 0, 0, Math.PI * 2);
      ctx.fillStyle = i % 2 ? '#c9b283' : '#b9a173';
      ctx.fill();
      ctx.strokeStyle = 'rgba(58, 44, 24, 0.85)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
    arc(RADIUS + 10.5);
    ctx.setLineDash([1.6, 1.8]);
    ctx.strokeStyle = 'rgba(28, 28, 26, 0.9)';
    ctx.lineWidth = 2.3;
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < 6; i++) {
      const { x, y } = spot(-reach + (2 * reach * i) / 5, RADIUS + 10.5);
      ctx.beginPath();
      ctx.moveTo(x, y + 2);
      ctx.lineTo(x, y - 4);
      ctx.strokeStyle = '#3a2e1c';
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Which way the works of a side look: away from its own edge of the map. */
export function facingOf({ home, map, units }: BattleState, side: string): number {
  if (home) return home[side] === 'left' ? 0 : Math.PI;
  const own = units.filter((unit) => unit.side === side);
  const middle = own.reduce((sum, { hex }) => sum + hexToPoint(hex, HEX_SIZE).x, 0) / own.length;
  return middle < hexToPoint({ q: map.cols / 2, r: 0 }, HEX_SIZE).x ? 0 : Math.PI;
}

/** A small red plate with a broken arrow at the shoulder of a unit that has no way out. */
export function drawCutOff(ctx: CanvasRenderingContext2D, { x, y }: Point): void {
  ctx.save();
  ctx.translate(x + 21, y - 23);
  ctx.beginPath();
  ctx.arc(0, 0, 7.6, 0, Math.PI * 2);
  ctx.fillStyle = '#a93422';
  ctx.fill();
  ctx.strokeStyle = 'rgba(24, 6, 3, 0.95)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 220, 204, 0.95)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  // An arrow back that runs into a wall
  ctx.beginPath();
  for (const [ax, ay, bx, by] of [[4.4, 0, -1.6, 0], [-1.6, 0, 0.9, -2.6], [-1.6, 0, 0.9, 2.6], [-4.2, -4, -4.2, 4]] as const) {
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.7;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

/** An arrow from a friend that pins the target down from another side. */
export function drawPin(ctx: CanvasRenderingContext2D, from: Point, to: Point): void {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  ctx.save();
  ctx.translate((from.x + to.x) / 2, (from.y + to.y) / 2);
  ctx.rotate(angle);
  ctx.beginPath();
  for (const [x, y] of [[-5, -8], [6, 0], [-5, 8], [-1.5, 0]] as const) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(20, 18, 8, 0.85)';
  ctx.lineWidth = 3.4;
  ctx.stroke();
  ctx.fillStyle = '#ffe14d';
  ctx.fill();
  ctx.restore();
}
