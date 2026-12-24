import type { TerrainLook } from '../../data/look';
import type { Hex, Point } from '../core/hex';

/* What stands on the ground. Each drawing fills about one hex of the battle map. */

type Drawing = (ctx: CanvasRenderingContext2D, seed: Hex, center: Point, look: TerrainLook) => void;

/** The same "random" number from 0 to 1 every time for a hex, so the map does not flicker. */
export function noise(hex: Hex, n: number): number {
  const value = Math.sin(hex.q * 127.1 + hex.r * 311.7 + n * 74.7) * 43758.5453;
  return value - Math.floor(value);
}

function polygon(ctx: CanvasRenderingContext2D, ...points: readonly (readonly [number, number])[]): void {
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
}

/** Firs in three rows, back to front, each with a shadow and a side in the sun. */
const drawTrees: Drawing = (ctx, seed, center, look) => {
  const spots = [[-9, -16], [10, -16], [-19, -3], [0, -3], [19, -3], [-9, 11], [10, 11], [0, 24]] as const;
  for (const [n, [dx, dy]] of spots.entries()) {
    const x = center.x + dx + (noise(seed, n) - 0.5) * 7;
    const y = center.y + dy + (noise(seed, n + 20) - 0.5) * 5;
    const height = 15 + noise(seed, n + 40) * 5;
    const width = 6.2;
    ctx.beginPath();
    ctx.ellipse(x + 3.5, y, width, 2.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(40, 52, 30, 0.28)';
    ctx.fill();
    ctx.beginPath();
    polygon(ctx, [x, y - height * 0.72], [x + width, y], [x - width, y]);
    polygon(ctx, [x, y - height], [x + width * 0.75, y - height * 0.4], [x - width * 0.75, y - height * 0.4]);
    ctx.fillStyle = look.ink;
    ctx.fill();
    ctx.beginPath();
    polygon(ctx, [x, y - height * 0.45], [x - 0.6, y - 1], [x - width + 1, y - 0.6]);
    polygon(ctx, [x, y - height], [x - 0.6, y - height * 0.42], [x - width * 0.75, y - height * 0.4]);
    ctx.fillStyle = look.light;
    ctx.fill();
  }
};

/** Rounded hills, lit from the left. */
const drawHills: Drawing = (ctx, seed, center, look) => {
  for (const [n, dx, dy, width, height] of [[0, -6, -7, 36, 14], [1, 8, 5, 34, 12], [2, -8, 17, 32, 11]] as const) {
    const x = center.x + dx + (noise(seed, n) - 0.5) * 6;
    const y = center.y + dy + (noise(seed, n + 5) - 0.5) * 4;
    const [left, right, top] = [x - width / 2, x + width / 2, y - height];
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.bezierCurveTo(left + width * 0.16, y - height * 0.2, x - width * 0.3, top, x, top);
    ctx.bezierCurveTo(x + width * 0.3, top, right - width * 0.16, y - height * 0.2, right, y);
    ctx.closePath();
    ctx.fillStyle = look.light;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.quadraticCurveTo(x + width * 0.02, y - height * 0.4, x + width * 0.12, y);
    ctx.lineTo(right, y);
    ctx.lineTo(right, top);
    ctx.closePath();
    ctx.globalAlpha *= 0.34;
    ctx.fillStyle = look.ink;
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.bezierCurveTo(left + width * 0.16, y - height * 0.2, x - width * 0.3, top, x, top);
    ctx.bezierCurveTo(x + width * 0.3, top, right - width * 0.16, y - height * 0.2, right, y);
    ctx.strokeStyle = look.ink;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
};

/** A few furrows here and there, and else some grass. */
const drawFields: Drawing = (ctx, seed, center, look) => {
  ctx.lineWidth = 1.2;
  if (noise(seed, 1) > 0.62) {
    const turn = noise(seed, 2) * Math.PI;
    const x = center.x + (noise(seed, 3) - 0.5) * 16;
    const y = center.y + (noise(seed, 4) - 0.5) * 16;
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const at = (along: number, across: number) => [x + along * cos - across * sin, y + (along * sin + across * cos) * 0.75] as const;
    ctx.beginPath();
    polygon(ctx, at(-13, -8), at(13, -8), at(13, 8), at(-13, 8));
    ctx.fillStyle = look.light;
    ctx.fill();
    ctx.beginPath();
    for (let row = -8; row <= 8; row += 4) {
      ctx.moveTo(...at(-13, row));
      ctx.lineTo(...at(13, row));
    }
  } else {
    ctx.beginPath();
    for (let n = 0; n < 3; n++) {
      const x = center.x + (noise(seed, n + 10) - 0.5) * 38;
      const y = center.y + (noise(seed, n + 14) - 0.5) * 38;
      ctx.moveTo(x - 2.5, y - 3.5);
      ctx.lineTo(x, y);
      ctx.lineTo(x + 2.5, y - 3.5);
    }
  }
  ctx.strokeStyle = look.ink;
  ctx.stroke();
};

/** Houses with pitched roofs around a church. */
const drawHouses: Drawing = (ctx, _seed, center, look) => {
  const houses = [
    [-17, -9, 13, 6], [13, -11, 12, 6], [-20, 5, 12, 6], [18, 4, 13, 7],
    [-10, 18, 13, 6], [8, 19, 14, 7], [-4, 7, 11, 6],
  ] as const;
  const outline = 'rgba(62, 44, 34, 0.75)';
  ctx.lineWidth = 1;
  ctx.strokeStyle = outline;
  const house = (x: number, y: number, width: number, height: number, roof: number) => {
    ctx.beginPath();
    ctx.rect(x - width / 2, y - height, width, height);
    ctx.fillStyle = look.light;
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    polygon(ctx, [x - width / 2 - 1.5, y - height], [x - width / 2 + 2, y - height - roof], [x + width / 2 - 2, y - height - roof], [x + width / 2 + 1.5, y - height]);
    ctx.fillStyle = look.ink;
    ctx.fill();
    ctx.stroke();
  };
  for (const [dx, dy, width, height] of houses.slice(0, 2)) house(center.x + dx, center.y + dy, width, height, 5);
  // The church stands in the middle, behind the front rows.
  const [x, y] = [center.x + 3, center.y - 1];
  ctx.beginPath();
  ctx.rect(x - 3.5, y - 14, 7, 14);
  ctx.fillStyle = look.light;
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  polygon(ctx, [x - 4.5, y - 14], [x, y - 25], [x + 4.5, y - 14]);
  ctx.fillStyle = '#5d6a72';
  ctx.fill();
  ctx.stroke();
  for (const [dx, dy, width, height] of houses.slice(2)) house(center.x + dx, center.y + dy, width, height, 5);
};

const drawings: Readonly<Record<TerrainLook['pattern'], Drawing>> = {
  trees: drawTrees,
  hills: drawHills,
  fields: drawFields,
  houses: drawHouses,
  water: () => {},
};

export const drawPattern: Drawing = (ctx, seed, center, look) => drawings[look.pattern](ctx, seed, center, look);

/** Half the width and height of a drawing, with room for the tallest tree. */
const REACH = 38;
const VARIANTS = 8;
let stamps: { readonly pixels: number; readonly made: Map<string, HTMLCanvasElement> } = { pixels: 0, made: new Map() };

/**
 * The same drawing for the campaign map, which needs a thousand of them at once: a few are drawn
 * and then copied. Pixels is how sharp they have to be, per unit of the drawing.
 */
export function stampPattern(
  ctx: CanvasRenderingContext2D,
  seed: Hex,
  center: Point,
  look: TerrainLook,
  scale: number,
  pixels: number,
): void {
  if (stamps.pixels !== pixels) stamps = { pixels, made: new Map() };
  const variant = Math.floor(noise(seed, 90) * VARIANTS);
  const key = `${look.pattern} ${variant}`;
  let stamp = stamps.made.get(key);
  if (!stamp) {
    stamp = document.createElement('canvas');
    stamp.width = stamp.height = Math.ceil(2 * REACH * scale * pixels);
    const inside = stamp.getContext('2d')!;
    inside.scale(scale * pixels, scale * pixels);
    inside.translate(REACH, REACH);
    inside.lineCap = inside.lineJoin = 'round';
    drawPattern(inside, { q: variant, r: variant * 3 }, { x: 0, y: 0 }, look);
    stamps.made.set(key, stamp);
  }
  const size = stamp.width / pixels;
  ctx.drawImage(stamp, center.x - REACH * scale, center.y - REACH * scale, size, size);
}
