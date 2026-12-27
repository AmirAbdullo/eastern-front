import { sideLook } from '../../data/look';
import { drawFlag } from './flags';
import { linesOf, type IconName } from './icons';
import type { StarSize } from './marks';
import { FONT } from './pieces';

/*
 * How the marks on the map look: brass and enamel with a rim of ink, each around the middle of its picture and in pixels of the
 * screen. Both maps draw with these. What they stand for is in marks.ts.
 */

export const BRASS = '#d0a75c';
const [INK, IRON, CREAM] = ['#1c170b', '#1b1e19', '#fff6df'];

/** How wide each kind of mark is, and how high. Counters are larger than any of them. */
export const MARKS = { port: [15, 15], fort: [19, 14], base: [25, 16], ship: [31, 17], disputed: [42, 17] } as const;

const paths = new Map<string, Path2D>();
const pathOf = (lines: string): Path2D => {
  let path = paths.get(lines);
  if (!path) paths.set(lines, (path = new Path2D(lines)));
  return path;
};

/** An icon around a spot, so many pixels wide, as thick lines or filled where it has a shape of its own. */
function stamp(ctx: CanvasRenderingContext2D, name: IconName, x: number, y: number, wide: number, color: string, weight: number, filled = false): void {
  const [line, tint] = linesOf(name);
  ctx.save();
  ctx.translate(x - wide / 2, y - wide / 2);
  ctx.scale(wide / 24, wide / 24);
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = weight;
  ctx.stroke(pathOf(line));
  if (filled && tint) ctx.fill(pathOf(tint));
  ctx.restore();
}

/** Radius of the points of a star, by its size. The last one is that of a city that decides the campaign. */
const STARS = [0, 4.4, 5.9, 7.3, 8.4] as const;
/** How wide the room of a star is, by its size. */
export const starRoom = (size: StarSize, goal = false): number => (goal ? 16 : size === 0 ? 8 : 2 * STARS[size] + 1);

/** The star of a town with victory points: brass, and the brightest and largest where the campaign is decided. */
export function drawStar(ctx: CanvasRenderingContext2D, size: StarSize, goal: boolean): void {
  const radius = STARS[goal ? 4 : size];
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const [r, turn] = [i % 2 === 0 ? radius : radius * 0.44, (i * Math.PI) / 5 - Math.PI / 2];
    ctx.lineTo(Math.cos(turn) * r, Math.sin(turn) * r);
  }
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = goal ? 3 : 2.4;
  ctx.stroke();
  ctx.fillStyle = goal ? '#f2c865' : BRASS;
  ctx.fill();
}

/** An anchor where ships leave the coast. */
export function drawPort(ctx: CanvasRenderingContext2D): void {
  stamp(ctx, 'anchor', 0, 0, 14, 'rgba(12, 18, 20, 0.92)', 6.4);
  stamp(ctx, 'anchor', 0, 0, 14, '#eadcb4', 2.5);
}

/** A wall with one square for each step of its strength, or only its outline when nobody there may use it. */
export function drawFort(ctx: CanvasRenderingContext2D, pips: number, isManned: boolean): void {
  const [wide, high] = [5 + pips * 4.4, 8];
  const [left, top] = [-wide / 2, -high / 2 + 1.4];
  ctx.save();
  if (!isManned) ctx.globalAlpha *= 0.55;
  ctx.beginPath();
  ctx.moveTo(left, top + high);
  ctx.lineTo(left, top - 2.8);
  // The teeth of the wall: one more than it has squares
  const tooth = wide / (2 * pips + 1);
  for (let i = 0; i <= pips; i++) {
    const x = left + 2 * i * tooth;
    ctx.lineTo(x, top - 2.8);
    ctx.lineTo(x + tooth, top - 2.8);
    ctx.lineTo(x + tooth, top);
    if (i < pips) ctx.lineTo(x + 2 * tooth, top);
  }
  ctx.lineTo(left + wide, top - 2.8);
  ctx.lineTo(left + wide, top + high);
  ctx.closePath();
  ctx.lineJoin = 'round';
  // A dark line around a pale one, so that it stands out from dark land and from snow
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = isManned ? '#f2dca6' : '#c4bda6';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.fillStyle = IRON;
  ctx.fill();
  for (let i = 0; i < pips; i++) {
    const x = (i - (pips - 1) / 2) * 4.4;
    ctx.beginPath();
    ctx.rect(x - 1.5, top + 2.4, 3, 3);
    ctx.fillStyle = isManned ? '#f0d596' : '#77725f';
    ctx.fill();
  }
  ctx.restore();
}

/** An air base: a plane on a round plate in the color of its side, and how many wings it has. */
export function drawBase(ctx: CanvasRenderingContext2D, side: string, wings: number): void {
  const [wide, high] = MARKS.base;
  const { color } = sideLook[side]!;
  const round = (high - 1) / 2;
  const middle = -wide / 2 + round + 0.5;
  // The number hangs on the plate.
  ctx.beginPath();
  ctx.roundRect(middle, -5.5, wide - round - 1, 11, [0, 3, 3, 0]);
  ctx.fillStyle = IRON;
  ctx.fill();
  ctx.strokeStyle = CREAM;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(middle, 0, round, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(middle, 0, round - 0.7, 0, Math.PI * 2);
  ctx.fillStyle = CREAM;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(middle, 0, round - 1.7, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  stamp(ctx, 'air', middle, 0.2, 11, '#ffffff', 0.8, true);
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${wings > 9 ? 8.6 : 10.5}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(wings), wide / 2 - (wide - 2 * round) / 2 - 0.4, 0.5);
}

/** Whose ports lie around a sea: a ship and a flag, and a second one after a red cut where an enemy has ports there as well. */
export function drawShip(ctx: CanvasRenderingContext2D, side: string, rival: string | null): void {
  const [wide, high] = rival === null ? MARKS.ship : MARKS.disputed;
  ctx.beginPath();
  ctx.roundRect(-wide / 2 + 0.6, -high / 2 + 0.6, wide - 1.2, high - 1.2, 3);
  ctx.fillStyle = 'rgba(16, 26, 32, 0.93)';
  ctx.fill();
  ctx.strokeStyle = rival === null ? '#c9a25a' : '#e0503a';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  stamp(ctx, 'ship', -wide / 2 + 9, -0.8, 13, '#eadcb4', 1.9, true);
  const flag = rival === null ? 12 : 10.5;
  drawFlag(ctx, side, -wide / 2 + 16.3, -4, flag, 8);
  if (rival !== null) drawFlag(ctx, rival, -wide / 2 + 28.6, -4, flag, 8);
}
