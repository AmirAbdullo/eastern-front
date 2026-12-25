import { sideLook } from '../../../data/look';
import { hexCorners, type Point } from '../../core/hex';
import { HEX_SIZE } from '../camera';
import { drawFlag, whenFlagLoads } from '../flags';

/* The hexes that decide a battle: a ring in the color of whoever holds them, and their flag on a pole, waving. */

const FREE = '#6d6a5c';
const [WIDE, HIGH, SHARP] = [21.75, 14.5, 5];
const cloths = new Map<string, HTMLCanvasElement>();
whenFlagLoads(() => cloths.clear());

function clothOf(owner: string): HTMLCanvasElement {
  let cloth = cloths.get(owner);
  if (!cloth) {
    cloth = document.createElement('canvas');
    [cloth.width, cloth.height] = [WIDE * SHARP, HIGH * SHARP];
    const ctx = cloth.getContext('2d')!;
    ctx.fillStyle = sideLook[owner]!.color;
    ctx.fillRect(0, 0, cloth.width, cloth.height);
    ctx.scale(SHARP, SHARP);
    drawFlag(ctx, owner, 0, 0, WIDE, HIGH);
    cloths.set(owner, cloth);
  }
  return cloth;
}

export function drawObjectiveRing(ctx: CanvasRenderingContext2D, center: Point, owner: string | null): void {
  const color = owner === null ? FREE : sideLook[owner]!.color;
  const ring = (size: number, style: string, width: number): void => {
    ctx.beginPath();
    for (const { x, y } of hexCorners(center, size)) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  ctx.lineJoin = 'miter';
  ring(HEX_SIZE - 3.2, 'rgba(14, 14, 10, 0.55)', 7);
  ring(HEX_SIZE - 3.2, 'rgba(255, 250, 232, 0.95)', 4.8);
  ring(HEX_SIZE - 3.2, color, 3);
  // Short marks at the corners, as on a sight
  ctx.beginPath();
  for (const { x, y } of hexCorners(center, HEX_SIZE - 3.2)) {
    const [dx, dy] = [center.x - x, center.y - y];
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx * 0.16, y + dy * 0.16);
  }
  ctx.strokeStyle = 'rgba(255, 250, 232, 0.95)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** `time` is in seconds. */
export function drawObjectiveFlag(ctx: CanvasRenderingContext2D, center: Point, owner: string | null, time: number): void {
  // At the back corner of the hex, so that a unit does not hide it
  const [x, foot] = [center.x - 10, center.y - HEX_SIZE + 11];
  const top = foot - 32;
  ctx.fillStyle = 'rgba(16, 20, 16, 0.4)';
  ctx.beginPath();
  ctx.ellipse(x + 7, foot + 2, 11, 2.2, 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#241c12';
  ctx.fillRect(x - 1.5, top - 1, 3, foot - top + 2);
  ctx.fillStyle = '#d9b76c';
  ctx.fillRect(x - 0.9, top - 0.5, 1, foot - top + 1);
  ctx.beginPath();
  ctx.arc(x, top - 1.6, 2, 0, Math.PI * 2);
  ctx.fillStyle = '#f0d491';
  ctx.fill();
  ctx.strokeStyle = '#241c12';
  ctx.lineWidth = 0.7;
  ctx.stroke();
  if (owner === null) {
    // Nobody's: the pole is bare but for a short pale cloth.
    ctx.beginPath();
    for (const [px, py] of [[x + 1.5, top + 1], [x + 14, top + 4.6], [x + 1.5, top + 8]] as const) ctx.lineTo(px, py);
    ctx.closePath();
    ctx.fillStyle = '#d8d2c0';
    ctx.fill();
    ctx.stroke();
    return;
  }
  const cloth = clothOf(owner);
  const SLICES = 14;
  const wide = WIDE / SLICES;
  const wave = (i: number): number => Math.sin(time * 3.1 - i * 0.55 + center.x) * 1.7 * (i / SLICES);
  ctx.beginPath();
  for (let i = 0; i <= SLICES; i++) ctx.lineTo(x + 1.5 + i * wide, top + 1 + wave(i));
  for (let i = SLICES; i >= 0; i--) ctx.lineTo(x + 1.5 + i * wide, top + 1 + HIGH + wave(i));
  ctx.closePath();
  ctx.strokeStyle = 'rgba(14, 12, 8, 0.9)';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (let i = 0; i < SLICES; i++) {
    const y = top + 1 + wave(i);
    ctx.drawImage(cloth, (i * cloth.width) / SLICES, 0, cloth.width / SLICES, cloth.height, x + 1.5 + i * wide, y, wide + 0.3, HIGH);
    const light = Math.cos(time * 3.1 - i * 0.55 + center.x) * (i / SLICES);
    ctx.fillStyle = light > 0 ? `rgba(255, 255, 255, ${0.2 * light})` : `rgba(0, 0, 0, ${-0.3 * light})`;
    ctx.fillRect(x + 1.5 + i * wide, y, wide + 0.3, HIGH);
  }
}
