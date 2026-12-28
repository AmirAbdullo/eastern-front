import { sideLook } from '../../../data/look';
import { hexCorners, type Point } from '../../core/hex';
import { HEX_SIZE } from '../camera';
import { drawFlag, whenFlagLoads } from '../flags';

/* The hexes that decide a battle: a ring in the color of whoever holds them, and their flag on a pole, waving. */

const FREE = '#6d6a5c';
const [WIDE, HIGH, SHARP] = [21.75, 14.5, 6];
/** Room above and below for the waves, in map units */
const ROOM = 3;
/** Pictures of one wave, from its beginning to its end */
const PHASES = 24;
const cloths = new Map<string, HTMLCanvasElement[]>();
whenFlagLoads(() => cloths.clear());
/** Between two battles a country can have another government, and with it another flag. */
export const forgetFlags = (): void => cloths.clear();

/** The flag at one moment of its waving. Each column of it is moved up or down, and lit by how it slopes. */
function clothOf(owner: string, phase: number): HTMLCanvasElement {
  let own = cloths.get(owner);
  if (!own) cloths.set(owner, (own = []));
  if (own[phase]) return own[phase];
  const flat = document.createElement('canvas');
  [flat.width, flat.height] = [WIDE * SHARP, HIGH * SHARP];
  const from = flat.getContext('2d')!;
  from.fillStyle = sideLook[owner]!.color;
  from.fillRect(0, 0, flat.width, flat.height);
  from.scale(SHARP, SHARP);
  drawFlag(from, owner, 0, 0, WIDE, HIGH);

  const cloth = document.createElement('canvas');
  [cloth.width, cloth.height] = [flat.width + 2 * SHARP, (HIGH + 2 * ROOM) * SHARP];
  const ctx = cloth.getContext('2d')!;
  const way = (x: number): number => (phase / PHASES) * Math.PI * 2 - (x / flat.width) * 7.6;
  const columns = (draw: (x: number, y: number) => void): void => {
    for (let x = 0; x < flat.width; x++) draw(x + SHARP, ROOM * SHARP + Math.sin(way(x)) * 1.8 * SHARP * (x / flat.width));
  };
  ctx.fillStyle = 'rgba(14, 12, 8, 0.9)';
  columns((x, y) => ctx.fillRect(x - SHARP * 0.9, y - SHARP * 0.9, SHARP * 1.8, flat.height + SHARP * 1.8));
  columns((x, y) => {
    ctx.drawImage(flat, x - SHARP, 0, 1, flat.height, x, y, 1, flat.height);
    const light = Math.cos(way(x - SHARP)) * ((x - SHARP) / flat.width);
    ctx.fillStyle = light > 0 ? `rgba(255, 255, 255, ${0.24 * light})` : `rgba(0, 0, 0, ${-0.34 * light})`;
    ctx.fillRect(x, y, 1, flat.height);
  });
  return (own[phase] = cloth);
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
  const turn = ((time * 0.5 + center.x / 100) % 1 + 1) % 1;
  ctx.drawImage(clothOf(owner, Math.floor(turn * PHASES)), x + 0.5, top + 1 - ROOM, WIDE + 2, HIGH + 2 * ROOM);
}
