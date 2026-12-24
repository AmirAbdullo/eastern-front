import { nationLook, sideLook, unitLook } from '../../data/look';
import type { Point } from '../core/hex';

/** Width and height of the piece that stands for a unit or an army. */
export const COUNTER = 38;
export const FONT = '"Sofia Sans Condensed Variable", sans-serif';
const RADIUS = 5;
const RIM = 'rgba(255, 255, 255, 0.6)';
/** Height of the dark band with the flag and the number. */
const FOOT = 14;

export interface Counter {
  readonly side: string;
  readonly nation?: string | undefined;
  readonly unitType: string;
  /** Below the symbol: HP for a unit, the number of units for an army. */
  readonly text: string;
  /** Part of its strength that is left, from 0 to 1. */
  readonly health: number;
  /** Part of its organization that is left. Only armies on the campaign map have it. */
  readonly order?: number;
  readonly selected: boolean;
  /** Nothing left to do this turn. */
  readonly spent: boolean;
  /** How many lie on top of each other. */
  readonly pile?: number;
}

const symbols = new Map<string, Path2D>();
function symbolOf(unitType: string): Path2D {
  let path = symbols.get(unitType);
  if (!path) symbols.set(unitType, (path = new Path2D(unitLook[unitType]!.symbol)));
  return path;
}

function piece(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, COUNTER, COUNTER, RADIUS);
}

export function drawCounter(ctx: CanvasRenderingContext2D, center: Point, counter: Counter): void {
  const { side, nation = side, unitType, text, health, order, selected, spent, pile = 1 } = counter;
  const { color } = sideLook[side]!;
  const left = center.x - COUNTER / 2;
  const top = center.y - COUNTER / 2;

  // The edges of the pieces below show that there is more than one.
  const below = Math.min(pile - 1, 2);
  piece(ctx, left + below * 3 + 1.5, top + below * 3 + 3);
  ctx.fillStyle = 'rgba(25, 28, 18, 0.42)';
  ctx.fill();
  for (let i = below; i >= 0; i--) {
    piece(ctx, left + i * 3, top + i * 3);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = RIM;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  ctx.save();
  piece(ctx, left, top);
  ctx.clip();
  // Light from above, and a dark foot for the number
  ctx.fillStyle = 'rgba(255, 255, 255, 0.13)';
  ctx.fillRect(left, top, COUNTER, 9);
  ctx.fillStyle = 'rgba(14, 18, 12, 0.5)';
  ctx.fillRect(left, top + COUNTER - FOOT, COUNTER, FOOT);
  ctx.globalAlpha = spent ? 0.5 : 1;
  drawNation(ctx, nation, left + 4, top + COUNTER - FOOT + 2.5, 11, 7.5);
  ctx.fillStyle = '#ffffff';
  ctx.font = `750 13px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, left + 26.5, top + COUNTER - 3.6);
  ctx.fillStyle = health > 0.5 ? '#c9e08a' : health > 0.25 ? '#ffd24a' : '#ff8a66';
  ctx.fillRect(left, top + COUNTER - 2.5, COUNTER * health, 2.5);
  if (order !== undefined) {
    ctx.fillStyle = 'rgba(14, 18, 12, 0.6)';
    ctx.fillRect(left, top, COUNTER, 4);
    ctx.fillStyle = '#8fd06a';
    ctx.fillRect(left, top, COUNTER * order, 4);
  }
  ctx.translate(center.x - 14.4, top + 3.4);
  ctx.scale(0.9, 0.9);
  ctx.fillStyle = '#ffffff';
  ctx.fill(symbolOf(unitType));
  ctx.restore();

  if (!selected) return;
  piece(ctx, left, top);
  ctx.strokeStyle = 'rgba(38, 36, 10, 0.75)';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.strokeStyle = '#ffe14d';
  ctx.lineWidth = 3.5;
  ctx.stroke();
}

/** A tiny flag in the country's colors. */
function drawNation(ctx: CanvasRenderingContext2D, nation: string, x: number, y: number, width: number, height: number): void {
  const look = nationLook[nation];
  if (!look) return;
  const [kind, ...colors] = look;
  if (kind === 'cross') {
    ctx.fillStyle = colors[0]!;
    ctx.fillRect(x, y, width, height);
    colors.slice(1).forEach((color, i) => {
      const thick = i === 0 ? 2.8 : 1.2;
      ctx.fillStyle = color;
      ctx.fillRect(x, y + (height - thick) / 2, width, thick);
      ctx.fillRect(x + (width - thick) / 2, y, thick, height);
    });
  } else {
    colors.forEach((color, i) => {
      const part = i / colors.length;
      ctx.fillStyle = color;
      if (kind === 'down') ctx.fillRect(x, y + height * part, width, height * (1 - part));
      else ctx.fillRect(x + width * part, y, width * (1 - part), height);
    });
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 0.7;
  ctx.strokeRect(x, y, width, height);
}

/** A small plane at the corner of an army that has air wings, with how many. */
export function drawWings(ctx: CanvasRenderingContext2D, center: Point, side: string, count: number): void {
  const [x, y] = [center.x - COUNTER / 2 - 2, center.y - COUNTER / 2 - 1];
  for (let i = 0; i < count; i++) {
    ctx.beginPath();
    ctx.arc(x, y + i * 15, 8, 0, Math.PI * 2);
    ctx.fillStyle = sideLook[side]!.color;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.save();
    ctx.translate(x - 5.6, y + i * 15 - 3.5);
    ctx.scale(0.35, 0.35);
    ctx.fillStyle = '#ffffff';
    ctx.fill(symbolOf('air'));
    ctx.restore();
  }
}
