import { hexToPoint, fromOffset, type GridSize } from '../../core/hex';
import { HEX_SIZE, type Rect, type Size } from '../camera';
import { FONT } from '../pieces';
import { FRAME, groundArea, trayArea } from './layout';
import { hash, layeredNoise } from './random';

/* The wooden tray that the diorama lies in, and the table under it in the light of one lamp. */

/** Boards with a grain that runs along them */
function woodTile(size: number, along: 'x' | 'y', dark: readonly number[], light: readonly number[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [u, v] = along === 'x' ? [x, y] : [y, x];
      const bend = layeredNoise((u / size) * 4, (v / size) * 8, 2, 5, 4) * 1.6;
      const grain = layeredNoise((u / size) * 4, (v / size) * 48, 3, 6, 4) * 0.7 + 0.3 * (0.5 + 0.5 * Math.sin(((v / size) * 16 + bend) * Math.PI * 2)) + (hash(u >> 2, v, 7) - 0.5) * 0.1;
      const at = (y * size + x) * 4;
      for (let i = 0; i < 3; i++) image.data[at + i] = dark[i]! + (light[i]! - dark[i]!) * grain;
      image.data[at + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** Draws the frame around the ground, with its shadow on the ground, brass corners and the numbers of the rows and columns. */
export function drawFrame(ctx: CanvasRenderingContext2D, grid: GridSize): void {
  const [inner, outer] = [groundArea(grid), trayArea(grid)];
  const [right, bottom] = [inner.x + inner.width, inner.y + inner.height];
  // The sides toward the sun throw a shadow on the ground. The others catch the light.
  for (const [x, y, w, h, dx, dy, alpha] of [
    [inner.x, inner.y, inner.width, 13, 0, 13, 0.62], [inner.x, inner.y, 13, inner.height, 13, 0, 0.62],
    [inner.x, bottom - 5, inner.width, 5, 0, -5, 0.35], [right - 5, inner.y, 5, inner.height, -5, 0, 0.35],
  ] as const) {
    const soft = ctx.createLinearGradient(dx < 0 ? x + w : x, dy < 0 ? y + h : y, dx < 0 ? x : x + dx, dy < 0 ? y : y + dy);
    soft.addColorStop(0, `rgba(10, 10, 8, ${alpha})`);
    soft.addColorStop(1, 'rgba(10, 10, 8, 0)');
    ctx.fillStyle = soft;
    ctx.fillRect(x, y, w, h);
  }

  const wood = { x: woodTile(256, 'x', [44, 28, 17], [104, 70, 43]), y: woodTile(256, 'y', [40, 26, 16], [96, 64, 40]) };
  const side = (tile: HTMLCanvasElement, light: number, ...points: readonly (readonly [number, number])[]): void => {
    ctx.save();
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.clip();
    const pattern = ctx.createPattern(tile, 'repeat')!;
    pattern.setTransform(new DOMMatrix().scale(0.42));
    ctx.fillStyle = pattern;
    ctx.fillRect(outer.x, outer.y, outer.width, outer.height);
    ctx.fillStyle = light > 0 ? `rgba(255, 224, 170, ${light})` : `rgba(8, 6, 4, ${-light})`;
    ctx.fillRect(outer.x, outer.y, outer.width, outer.height);
    ctx.restore();
  };
  const [ox, oy] = [outer.x + outer.width, outer.y + outer.height];
  side(wood.x, 0.1, [outer.x, outer.y], [ox, outer.y], [right, inner.y], [inner.x, inner.y]);
  side(wood.y, 0.05, [outer.x, outer.y], [inner.x, inner.y], [inner.x, bottom], [outer.x, oy]);
  side(wood.x, -0.2, [outer.x, oy], [inner.x, bottom], [right, bottom], [ox, oy]);
  side(wood.y, -0.28, [ox, outer.y], [ox, oy], [right, bottom], [right, inner.y]);

  const line = ({ x, y, width, height }: Rect, by: number, color: string, wide: number): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = wide;
    ctx.strokeRect(x - by, y - by, width + 2 * by, height + 2 * by);
  };
  line(outer, -0.5, 'rgba(255, 226, 176, 0.22)', 0.8);
  line(outer, 0, 'rgba(6, 5, 3, 0.9)', 0.8);
  line(inner, 1.7, '#5e471f', 1.5);
  line(inner, 1.9, '#d9b76c', 0.7);
  line(inner, 0.5, 'rgba(8, 7, 5, 0.85)', 1);

  // Like on any map: columns above and below, rows at the sides
  ctx.font = `700 5.6px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(233, 205, 142, 0.82)';
  for (let col = 0; col < grid.cols; col++) {
    const { x } = hexToPoint(fromOffset(col, 0), HEX_SIZE);
    for (const y of [inner.y - FRAME / 2 - 0.4, bottom + FRAME / 2 + 0.9]) ctx.fillText(String(col + 1), x + 13.9, y);
  }
  for (let row = 0; row < grid.rows; row++) {
    const { y } = hexToPoint(fromOffset(0, row), HEX_SIZE);
    for (const x of [inner.x - FRAME / 2 - 0.6, right + FRAME / 2 + 0.6]) ctx.fillText(String(row + 1), x, y);
  }

  // Brass plates hold the corners together.
  for (const [cx, cy, sx, sy] of [[outer.x, outer.y, 1, 1], [ox, outer.y, -1, 1], [ox, oy, -1, -1], [outer.x, oy, 1, -1]] as const) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sx, sy);
    ctx.beginPath();
    for (const [x, y] of [[0.6, 0.6], [25, 0.6], [22, FRAME - 2.6], [FRAME - 2.6, FRAME - 2.6], [FRAME - 2.6, 22], [0.6, 25]] as const) ctx.lineTo(x, y);
    ctx.closePath();
    const metal = ctx.createLinearGradient(0, 0, sy > 0 ? 18 : -4, 25);
    metal.addColorStop(0, sy > 0 ? '#f0d491' : '#8f6e33');
    metal.addColorStop(0.5, '#b98f47');
    metal.addColorStop(1, sy > 0 ? '#7f6129' : '#cda75c');
    ctx.fillStyle = metal;
    ctx.fill();
    ctx.strokeStyle = 'rgba(30, 20, 8, 0.85)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    for (const [x, y] of [[18.5, 4.6], [4.6, 18.5]] as const) {
      ctx.beginPath();
      ctx.arc(x, y, 1.7, 0, Math.PI * 2);
      ctx.fillStyle = '#6a4f22';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x - 0.3 * sx, y - 0.35 * sy, 1.25, 0, Math.PI * 2);
      ctx.fillStyle = '#e4c47c';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - 1, y - 0.6);
      ctx.lineTo(x + 0.9, y + 0.5);
      ctx.strokeStyle = 'rgba(50, 34, 12, 0.9)';
      ctx.lineWidth = 0.45;
      ctx.stroke();
    }
    ctx.restore();
  }
}

/* ---------- The table ---------- */

let boards: HTMLCanvasElement | null = null;
let lamp: { key: string; canvas: HTMLCanvasElement } | null = null;

/** Fills the screen with the table. It moves with the map, because the map lies on it. */
export function drawTable(ctx: CanvasRenderingContext2D, area: Rect, { width, height }: Size, shift: { x: number; y: number; scale: number }): void {
  boards ??= woodTile(512, 'x', [18, 17, 14], [44, 38, 30]);
  const pattern = ctx.createPattern(boards, 'repeat')!;
  pattern.setTransform(new DOMMatrix([shift.scale * 0.9, 0, 0, shift.scale * 0.9, shift.x, shift.y]));
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, width, height);
  // The gaps between the boards
  const gap = 118 * shift.scale;
  ctx.fillStyle = 'rgba(4, 4, 3, 0.62)';
  for (let y = ((shift.y % gap) + gap) % gap; y < height; y += gap) ctx.fillRect(0, y, width, 1.6 * shift.scale);
  // The lamp hangs over the middle of the tray.
  const [x, y] = [shift.x + (area.x + area.width / 2) * shift.scale, shift.y + (area.y + area.height / 2) * shift.scale];
  const light = ctx.createRadialGradient(x, y, 0, x, y, Math.max(area.width, area.height) * shift.scale * 0.72);
  light.addColorStop(0, 'rgba(255, 206, 128, 0.32)');
  light.addColorStop(0.7, 'rgba(230, 170, 90, 0.12)');
  light.addColorStop(1, 'rgba(0, 0, 0, 0.1)');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, width, height);
  const [left, top] = [shift.x + (area.x + 9) * shift.scale, shift.y + (area.y + 13) * shift.scale];
  const soft = 30 * shift.scale;
  drawSoftBox(ctx, left - soft, top - soft, area.width * shift.scale + 2 * soft, area.height * shift.scale + 2 * soft, soft);
}

let box: HTMLCanvasElement | null = null;
/** The shadow of the tray: a small blurred picture, of which the edges keep their width. */
function drawSoftBox(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, soft: number): void {
  const [part, size] = [32, 80];
  if (!box) {
    box = document.createElement('canvas');
    box.width = box.height = size;
    const own = box.getContext('2d')!;
    const image = own.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const edge = (v: number): number => Math.min(v, size - 1 - v, part) / part;
      const [u, v] = [edge(i % size), edge(Math.floor(i / size))];
      const part_ = u * u * (3 - 2 * u) * v * v * (3 - 2 * v);
      image.data[i * 4 + 3] = 225 * part_;
    }
    own.putImageData(image, 0, 0);
  }
  const from = [0, part, size - part, size] as const;
  const [xs, ys] = [[x, x + 2 * soft, x + width - 2 * soft, x + width], [y, y + 2 * soft, y + height - 2 * soft, y + height]] as const;
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      if (i === 1 && j === 1) continue;
      ctx.drawImage(box, from[i]!, from[j]!, from[i + 1]! - from[i]!, from[j + 1]! - from[j]!, xs[i]!, ys[j]!, xs[i + 1]! - xs[i]!, ys[j + 1]! - ys[j]!);
    }
  }
}

/** The corners of the screen are further from the lamp. */
export function drawVignette(ctx: CanvasRenderingContext2D, { width, height }: Size): void {
  const key = `${width} ${height}`;
  if (lamp?.key !== key) {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [Math.ceil(width / 4), Math.ceil(height / 4)];
    const own = canvas.getContext('2d')!;
    own.scale(canvas.width, canvas.height);
    const soft = own.createRadialGradient(0.5, 0.46, 0.36, 0.5, 0.5, 0.78);
    soft.addColorStop(0, 'rgba(6, 7, 6, 0)');
    soft.addColorStop(0.55, 'rgba(6, 7, 6, 0.2)');
    soft.addColorStop(1, 'rgba(6, 7, 6, 0.72)');
    own.fillStyle = soft;
    own.fillRect(0, 0, 1, 1);
    lamp = { key, canvas };
  }
  ctx.drawImage(lamp.canvas, 0, 0, width, height);
}
