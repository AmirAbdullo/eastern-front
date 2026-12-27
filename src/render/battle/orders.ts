import type { Forecast } from '../../core/combat';
import { hexCorners, hexKey, hexToPoint, neighbors, type Hex, type Point } from '../../core/hex';
import type { Reach } from '../../core/movement';
import { HEX_SIZE, type Rect } from '../camera';
import { drawFlag } from '../flags';
import { trace } from '../trace';
import { smoothLine } from './layout';

/* What helps the player to decide, drawn over the ground: how far a unit gets, the way there, whom it can attack and how that would go. */

export const DISPLAY = '"League Gothic Variable", "Sofia Sans Condensed Variable", sans-serif';
const PENCIL = '#ffe14d';
const INK = 'rgba(20, 18, 8, 0.8)';
const RED = '#ec7a5f';

const at = (hex: Hex): Point => hexToPoint(hex, HEX_SIZE);

function traceHex(ctx: CanvasRenderingContext2D, center: Point, size: number, back = false): void {
  const corners = hexCorners(center, size);
  (back ? corners.reverse() : corners).forEach(({ x, y }, i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

/** The land that the selected unit cannot get to lies in the dark. A pencil line runs around the rest. */
export function drawReach(ctx: CanvasRenderingContext2D, reach: Reach, area: Rect, home: Hex | null): void {
  const inside = [...reach.values()];
  ctx.beginPath();
  ctx.rect(area.x, area.y, area.width, area.height);
  for (const { hex } of inside) traceHex(ctx, at(hex), HEX_SIZE + 0.2, true);
  if (home && !reach.has(hexKey(home))) traceHex(ctx, at(home), HEX_SIZE + 0.2, true);
  ctx.fillStyle = 'rgba(10, 14, 12, 0.46)';
  ctx.fill('nonzero');

  // The hexes themselves are easier to see here.
  ctx.beginPath();
  for (const { hex } of inside) traceHex(ctx, at(hex), HEX_SIZE);
  ctx.fillStyle = 'rgba(255, 244, 190, 0.09)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 250, 222, 0.34)';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Where it can stop
  ctx.beginPath();
  for (const { hex, canStop } of inside) {
    if (!canStop || (hex.q === home?.q && hex.r === home.r)) continue;
    const { x, y } = at(hex);
    ctx.moveTo(x + 2.3, y);
    ctx.arc(x, y, 2.3, 0, Math.PI * 2);
  }
  ctx.strokeStyle = 'rgba(20, 18, 8, 0.45)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 241, 176, 0.92)';
  ctx.fill();

  ctx.beginPath();
  for (const { hex } of inside) {
    const corners = hexCorners(at(hex), HEX_SIZE);
    neighbors(hex).forEach((neighbor, i) => {
      if (reach.has(hexKey(neighbor))) return;
      const [from, to] = [corners[i]!, corners[(i + 1) % 6]!];
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
    });
  }
  for (const [color, width] of [['rgba(255, 225, 77, 0.2)', 11], [INK, 5], [PENCIL, 2.4]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

/** An arrow to where the unit would go. Its dashes run along it. `time` is in seconds. */
export function drawPath(ctx: CanvasRenderingContext2D, path: readonly Hex[], time: number): void {
  const line = smoothLine(path.map(at), 8);
  // It starts at the base of the unit and ends short of the middle of the hex.
  const far = (point: Point, from: Point) => Math.hypot(point.x - from.x, (point.y - from.y) * 1.5);
  const [start, end] = [line[0]!, line.at(-1)!];
  const shown = line.filter((point) => far(point, start) > 25);
  if (shown.length < 2) return;
  const body = shown.filter((point) => far(point, end) > 9);
  if (body.length < 2) body.push(end);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath();
  trace(ctx, body);
  ctx.strokeStyle = 'rgba(20, 18, 8, 0.55)';
  ctx.lineWidth = 8.5;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 225, 77, 0.38)';
  ctx.lineWidth = 5.4;
  ctx.stroke();
  ctx.setLineDash([7, 8]);
  ctx.lineDashOffset = -time * 24;
  ctx.strokeStyle = PENCIL;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
  const back = body.at(-1)!;
  const before = body.at(-2)!;
  const angle = Math.atan2(end.y - before.y, end.x - before.x);
  ctx.save();
  ctx.translate(back.x, back.y);
  ctx.rotate(angle);
  ctx.beginPath();
  for (const [x, y] of [[13, 0], [-3, -9.5], [0.5, 0], [-3, 9.5]] as const) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.4;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.fillStyle = PENCIL;
  ctx.fill();
  ctx.restore();
}

/** The hex under the mouse or the cursor, and the lines of the hexes around it. */
export function drawFocus(ctx: CanvasRenderingContext2D, hex: Hex, exists: (hex: Hex) => boolean, strong: boolean): void {
  const near = neighbors(hex);
  const rings = [[hex, ...near], near.flatMap(neighbors)];
  rings.forEach((ring, i) => {
    ctx.beginPath();
    for (const other of ring) if (exists(other)) traceHex(ctx, at(other), HEX_SIZE);
    ctx.strokeStyle = `rgba(255, 252, 232, ${i ? 0.08 : 0.17})`;
    ctx.lineWidth = 0.9;
    ctx.stroke();
  });
  const center = at(hex);
  ctx.beginPath();
  traceHex(ctx, center, HEX_SIZE - 1.6);
  ctx.fillStyle = 'rgba(255, 252, 226, 0.12)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(16, 16, 10, 0.6)';
  ctx.lineWidth = 3.2;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 253, 240, 0.95)';
  ctx.lineWidth = 1.7;
  ctx.stroke();
  if (!strong) return;
  // The keyboard cursor and a picked hex have firm corners.
  ctx.beginPath();
  const corners = hexCorners(center, HEX_SIZE - 1.6);
  corners.forEach((corner, i) => {
    for (const other of [corners[(i + 1) % 6]!, corners[(i + 5) % 6]!]) {
      ctx.moveTo(corner.x, corner.y);
      ctx.lineTo(corner.x + (other.x - corner.x) * 0.2, corner.y + (other.y - corner.y) * 0.2);
    }
  });
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.6;
  ctx.stroke();
}

/* ---------- Attacks ---------- */

/** A range has no minus sign, because next to the dash it would look like a second one. */
const span = ([low, high]: readonly [number, number]): string => (high === 0 ? '0' : low === high ? `−${low}` : `${low}–${high}`);

/** Four corners around an enemy that can be attacked. They breathe slowly, and close in on the one that is picked. */
export function drawTarget(ctx: CanvasRenderingContext2D, hex: Hex, picked: boolean, time: number): void {
  const { x, y } = at(hex);
  const reach = (picked ? 24 : 27 + Math.sin(time * 2.6)) - 0.5;
  const length = picked ? 11 : 8;
  ctx.beginPath();
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    const [cx, cy] = [x + sx * reach, y + 1 + sy * reach];
    ctx.moveTo(cx - sx * length, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy - sy * length);
  }
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.strokeStyle = 'rgba(24, 8, 4, 0.85)';
  ctx.lineWidth = picked ? 6.4 : 5;
  ctx.stroke();
  ctx.strokeStyle = picked ? '#ffd9cc' : RED;
  ctx.lineWidth = picked ? 3 : 2.4;
  ctx.stroke();
}

/** A burst: this would be the end of the unit. Only an outline when it may be. */
function burst(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, sure: boolean): void {
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const [angle, far] = [(i / 16) * Math.PI * 2 + 0.2, i % 2 ? r * 0.52 : r];
    ctx.lineTo(x + Math.cos(angle) * far, y + Math.sin(angle) * far);
  }
  ctx.closePath();
  if (sure) {
    ctx.fillStyle = '#ffd98a';
    ctx.fill();
  } else {
    ctx.strokeStyle = '#ffd98a';
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }
}

/**
 * A small iron plate below the enemy with what an attack would cost it, where it hides no HP of its neighbors. When it is
 * picked, the plate stands above it, and also says what it would cost the attacker.
 */
export function drawForecast(ctx: CanvasRenderingContext2D, hex: Hex, { dealt, taken, destroys }: Forecast, picked: boolean, attacker: string, target: string): void {
  const { x, y } = at(hex);
  const size = picked ? 1.22 : 0.95;
  ctx.save();
  ctx.translate(x, picked ? y - 41 : y + 38);
  ctx.scale(size, size);
  ctx.font = `400 14px ${DISPLAY}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const parts = [{ nation: target, text: span(dealt), color: '#ffb39d', end: destroys }];
  if (picked) parts.push({ nation: attacker, text: span(taken), color: '#ece6d6', end: 'no' });
  /** The flag is only needed where two numbers stand side by side. */
  const flag = picked ? 15 : 0;
  const widths = parts.map(({ text, end }) => flag + 3 + ctx.measureText(text).width + (end === 'no' ? 0 : 12));
  const wide = widths.reduce((sum, width) => sum + width, 0) + 6 + (parts.length - 1) * 7;
  const [left, high] = [-wide / 2, 17];
  ctx.beginPath();
  // Cut corners, like every plate in the game
  const tip = picked ? [[4, high / 2], [0, high / 2 + 4], [-4, high / 2]] as const : [];
  for (const [px, py] of [[left + 3, -high / 2], [-left - 3, -high / 2], [-left, -high / 2 + 3], [-left, high / 2 - 3], [-left - 3, high / 2], ...tip, [left + 3, high / 2], [left, high / 2 - 3], [left, -high / 2 + 3]] as const) ctx.lineTo(px, py);
  ctx.closePath();
  ctx.fillStyle = 'rgba(18, 21, 20, 0.94)';
  ctx.fill();
  ctx.strokeStyle = picked ? '#e2c27c' : 'rgba(236, 122, 95, 0.8)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  let from = left + 4;
  parts.forEach(({ nation, text, color, end }, i) => {
    if (picked) drawFlag(ctx, nation, from, -4, 12, 8);
    ctx.font = `400 14px ${DISPLAY}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = color;
    ctx.fillText(text, from + flag, 0.9);
    if (end !== 'no') burst(ctx, from + flag + ctx.measureText(text).width + 7, 0, 5.2, end === 'yes');
    from += widths[i]!;
    if (i < parts.length - 1) {
      ctx.fillStyle = 'rgba(226, 194, 124, 0.4)';
      ctx.fillRect(from + 2, -5.5, 0.8, 11);
      from += 7;
    }
  });
  ctx.restore();
}

/* ---------- Numbers ---------- */

/**
 * HP that were lost. Those of the enemy are plain numbers that jump up. Those of the player stand on a red tag with a notch,
 * so that the two can be told apart without color.
 */
export function drawLoss(ctx: CanvasRenderingContext2D, spot: Point, text: string, weight: number, own: boolean, part: number, still: boolean): void {
  const grow = Math.min(0.82 + weight * 0.085, 1.7);
  const pop = still ? 1 : 1 + 0.75 * Math.max(1 - part / 0.09, 0) ** 2;
  const rise = still ? 0 : 26 * (1 - (1 - part) ** 3);
  ctx.save();
  ctx.translate(spot.x, spot.y - 40 - rise);
  ctx.globalAlpha = still ? 1 : Math.min(1, 4 * (1 - part));
  ctx.scale(grow * pop, grow * pop);
  ctx.font = `400 23px ${DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  if (own) {
    ctx.rotate(-0.06);
    const half = ctx.measureText(text).width / 2 + 7;
    ctx.beginPath();
    for (const [x, y] of [[-half, -12], [half, -12], [half - 4, 0], [half, 12], [-half, 12], [-half + 4, 0]] as const) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fillStyle = '#a93422';
    ctx.fill();
    ctx.strokeStyle = 'rgba(24, 6, 3, 0.95)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 214, 196, 0.85)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, 0, 1.5);
  } else {
    ctx.strokeStyle = 'rgba(16, 14, 8, 0.92)';
    ctx.lineWidth = 5;
    ctx.strokeText(text, 0, 1.5);
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText(text, 0, 1.5);
  }
  ctx.restore();
}

/** A stamp over a unit that is gone */
export function drawGone(ctx: CanvasRenderingContext2D, spot: Point, text: string, own: boolean, part: number): void {
  const pop = 1 + 0.5 * Math.max(1 - part / 0.1, 0) ** 2;
  ctx.save();
  ctx.translate(spot.x, spot.y + 30);
  ctx.globalAlpha = Math.min(1, part * 14, 3.5 * (1 - part));
  ctx.scale(pop, pop);
  ctx.font = `400 13.5px ${DISPLAY}`;
  ctx.letterSpacing = '0.8px';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const half = ctx.measureText(text).width / 2 + 6;
  ctx.fillStyle = own ? 'rgba(122, 30, 18, 0.95)' : 'rgba(18, 21, 20, 0.92)';
  ctx.fillRect(-half, -8.5, 2 * half, 17);
  ctx.strokeStyle = own ? '#ffc6b4' : '#e2c27c';
  ctx.lineWidth = 0.9;
  ctx.strokeRect(-half + 1.2, -7.3, 2 * half - 2.4, 14.6);
  ctx.fillStyle = own ? '#ffffff' : '#f3dfae';
  ctx.fillText(text, 0, 1);
  ctx.restore();
}
