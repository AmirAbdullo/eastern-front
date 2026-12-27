import { sideLook, unitLook } from '../../data/look';
import { drawFlag } from './flags';
import type { Point } from '../core/hex';
import type { Rect } from './camera';
import { onScreen } from './models/bake';
import { modelOf } from './models';
import type { Job } from './models/job';
import { spriteOf } from './models/sprites';

/*
 * What stands for a unit or an army: a painted miniature on a round base in the color of its side, and in front of
 * it a plate with a flag, a number and a bar for its strength. STYLE.md says how it all goes together.
 */

/** Width and height of a piece in map units. */
export const PIECE = 38;
export const FONT = '"Sofia Sans Condensed Variable", sans-serif';
/** Map units for each meter of a model. */
const METER = 5;
/** The way a model looks that has nowhere to go: at the viewer's right. */
export const AT_EASE = 22;
const DARK = 'rgba(20, 24, 16, 0.9)';

export interface Piece {
  readonly side: string;
  readonly nation?: string | undefined;
  /** A type of unit, or a ship. */
  readonly model: string;
  readonly pose?: Job['pose'];
  /** Degrees on the screen, with 0 to the right and 90 down. */
  readonly heading?: number | null;
  /** HP for a unit, the number of units for an army. */
  readonly text: string;
  /** Part of its strength that is left, from 0 to 1. */
  readonly health: number;
  /** Part of its organization that is left. Only armies on the campaign map have it. */
  readonly order?: number | undefined;
  readonly selected: boolean;
  /** Nothing left to do this turn. */
  readonly spent?: boolean;
  /** How many units it stands for. */
  readonly pile?: number;
  /** The type of unit that makes up most of it, also when the model is a ship. Only for signs. */
  readonly kind?: string | undefined;
  /** How well the troops of its country fight, from 0 to 5, or nothing where the campaign does not say. Only for signs. */
  readonly pips?: number | undefined;
  /** Where the model is, away from the middle of its base: a kick, or a shiver. */
  readonly shift?: Point;
  /** From 0 to 1: how brightly a hit lights it up. */
  readonly glow?: number;
}

const symbols = new Map<string, Path2D>();
function symbolOf(unitType: string): Path2D {
  let path = symbols.get(unitType);
  if (!path) symbols.set(unitType, (path = new Path2D(unitLook[unitType]?.symbol ?? '')));
  return path;
}

/** Baked pictures with a gray wash, for units that are done. */
const washed = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
function wash(image: HTMLCanvasElement): HTMLCanvasElement {
  let gray = washed.get(image);
  if (!gray) {
    gray = document.createElement('canvas');
    gray.width = image.width;
    gray.height = image.height;
    // In main memory, like the picture itself
    const ctx = gray.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(image, 0, 0);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(128, 130, 118, 0.62)';
    ctx.fillRect(0, 0, gray.width, gray.height);
    washed.set(image, gray);
  }
  return gray;
}

/** Draws a model with its feet on a spot. `pixels` is how many pixels of the canvas make one unit of the context. */
export function drawModel(
  ctx: CanvasRenderingContext2D, { x, y }: Point, what: string, nation: string, pose: Job['pose'], heading: number, pixels: number, size = 1, spent = false,
): boolean {
  const sprite = spriteOf(what, nation, pose, heading, METER * size * pixels);
  if (!sprite) return false;
  const unit = (METER * size) / sprite.scale;
  ctx.drawImage(spent ? wash(sprite.image) : sprite.image, x - sprite.x * unit, y - sprite.y * unit, sprite.image.width * unit, sprite.image.height * unit);
  return true;
}

/** Where the fire of a piece comes out, from its middle. */
export const muzzlesOf = (what: string, nation: string, heading: number, foot = BASE): Point[] => modelOf(what, nation).muzzles.map((muzzle) => {
  const [x, y] = onScreen(muzzle, heading);
  return { x: x * METER, y: y * METER + foot };
});

/** Green, then yellow, then red. The length says the same. */
export const healthColor = (health: number): string => (health > 0.6 ? '#9bd35f' : health > 0.3 ? '#ffce3d' : '#ff7a55');

/** Where the middle of the base is, below the middle of the piece. */
const BASE = 5;
const [WIDE, HIGH] = [18.5, 10.5];

/**
 * The room that a counter takes around its middle, from the heads of its soldiers down to its lowest bar. Whatever is written
 * on a map keeps clear of it.
 */
export const outlineOf = ({ x, y }: Point, size: number): Rect => ({ x: x - 19 * size, y: y - 20 * size, width: 38 * size, height: 46.5 * size });
/** The same for a counter seen from far away, with its larger plate and only one bar. */
export const smallOutlineOf = ({ x, y }: Point, size: number): Rect => ({ x: x - 20.5 * size, y: y - 20 * size, width: 41 * size, height: 44.5 * size });
/** The part of either with the flag, the number and the bars: the lower half. */
export const plateIn = ({ x, y, width, height }: Rect): Rect => ({ x, y: y + height / 2, width, height: height / 2 });
/** The part of a plate that counts most: its right half, without the bars. */
export function numberIn(counter: Rect): Rect {
  const { x, y, width, height } = plateIn(counter);
  return { x: x + width / 2, y, width: width / 2, height: height * 0.75 };
}

export function drawPiece(ctx: CanvasRenderingContext2D, center: Point, piece: Piece, pixels: number): void {
  const { side, nation = side, model, pose = 0, heading, health, order, selected, spent = false, pile = 1, shift } = piece;
  const { color } = sideLook[side]!;
  const { x } = center;
  const y = center.y + BASE;
  const disc = (down: number, grow = 0): void => {
    ctx.beginPath();
    ctx.ellipse(x, y + down, WIDE + grow, HIGH + grow, 0, 0, Math.PI * 2);
  };

  // The more units, the thicker the base
  const thick = pile > 5 ? 6 : pile > 1 ? 4.5 : 3;
  disc(thick + 1, 1.2);
  ctx.fillStyle = 'rgba(25, 28, 18, 0.45)';
  ctx.fill();
  if (selected) {
    disc(thick / 2, 5);
    ctx.fillStyle = 'rgba(38, 36, 10, 0.8)';
    ctx.fill();
    disc(thick / 2, 3.6);
    ctx.fillStyle = '#ffe14d';
    ctx.fill();
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y + thick, WIDE, HIGH, 0, 0, Math.PI);
  ctx.ellipse(x, y, WIDE, HIGH, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.fill();
  disc(0);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.fillStyle = spent ? 'rgba(128, 130, 118, 0.55)' : 'rgba(255, 255, 255, 0.27)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  const spot = { x: x + (shift?.x ?? 0), y: y + (shift?.y ?? 0) };
  const there = drawModel(ctx, spot, model, nation, pose, heading ?? AT_EASE, pixels, 1, spent);
  if (there && piece.glow) {
    // The same picture again as light, which leaves its shadow dark
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha *= Math.min(piece.glow * 1.2, 1);
    drawModel(ctx, spot, model, nation, pose, heading ?? AT_EASE, pixels);
    ctx.restore();
  }
  if (!there) {
    // Its picture is still being made.
    ctx.save();
    ctx.translate(x - 13, y - 13);
    ctx.scale(0.82, 0.82);
    ctx.fillStyle = '#ffffff';
    ctx.fill(symbolOf(model));
    ctx.restore();
  }
  drawPlate(ctx, x, y + thick + 5, piece, nation);
  // Too thin to be seen from further away
  if (order !== undefined && pixels > 0.9) drawBar(ctx, x - 17, y + thick + 19, 34, 2, order, '#cfe3ee');
  drawBar(ctx, x - 17, y + thick + 14.6, 34, 4, health, healthColor(health));
}

function drawBar(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, part: number, color: string): void {
  ctx.fillStyle = DARK;
  ctx.fillRect(x - 0.8, y - 0.8, width + 1.6, height + 1.6);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width * Math.min(Math.max(part, 0), 1), height);
}

function drawPlate(ctx: CanvasRenderingContext2D, x: number, top: number, { side, text, spent }: Piece, nation: string): void {
  ctx.beginPath();
  ctx.roundRect(x - 17.4, top - 0.8, 34.8, 11, [2.5, 2.5, 0, 0]);
  ctx.fillStyle = sideLook[side]!.color;
  ctx.fill();
  ctx.strokeStyle = DARK;
  ctx.lineWidth = 1;
  ctx.stroke();
  const seen = ctx.globalAlpha;
  if (spent) ctx.globalAlpha = 0.6 * seen;
  drawFlag(ctx, nation, x - 16, top + 0.8, 12, 7.8);
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 11.5px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x + 7, top + 8.9);
  ctx.globalAlpha = seen;
}

/* ---------- Counters of the campaign ---------- */

/*
 * An army on the map of the campaign: a model that stands on the land itself, on a pane in the color of its side through which the
 * land shows, and in front of it a small enamel sign. Its middle, where the feet of the model are, is exactly where the army
 * stands. Each part is a picture of its own, because the same soldiers and the same signs are used again and again.
 */

/** The pane under a counter. */
const [PANE, PANE_HIGH] = [17, 9.5];
/** Where the sign begins, below the middle. */
export const SIGN_TOP = 6.5;
/** Width and height of the sign, with its rim. */
export const [SIGN, SIGN_HIGH] = [32, 19];

/** A soft shadow on the ground. The light comes from the upper left, so it lies to the lower right of what throws it. */
function drawShadow(ctx: CanvasRenderingContext2D, x: number, y: number, wide: number, high: number, strength: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(wide, high);
  const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  shadow.addColorStop(0, `rgba(12, 14, 8, ${strength})`);
  shadow.addColorStop(0.55, `rgba(12, 14, 8, ${strength * 0.62})`);
  shadow.addColorStop(1, 'rgba(12, 14, 8, 0)');
  ctx.fillStyle = shadow;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

/** What a counter stands on. The land shows through, and the rim says whose it is. */
export function drawPane(ctx: CanvasRenderingContext2D, side: string, solid = 0.25): void {
  const { color } = sideLook[side]!;
  drawShadow(ctx, 3.4, 3.2, PANE + 4.5, PANE_HIGH + 3.5, 0.5);
  const round = (grow: number): void => {
    ctx.beginPath();
    ctx.ellipse(0, 0, PANE + grow, PANE_HIGH + grow, 0, 0, Math.PI * 2);
  };
  const seen = ctx.globalAlpha;
  round(0);
  ctx.globalAlpha = solid * seen;
  ctx.fillStyle = color;
  ctx.fill();
  ctx.globalAlpha = seen;
  ctx.strokeStyle = 'rgba(16, 18, 10, 0.55)';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  // Brighter where the light meets the edge
  const rim = ctx.createLinearGradient(-PANE, -PANE_HIGH, PANE * 0.6, PANE_HIGH);
  rim.addColorStop(0, '#fffaf0');
  rim.addColorStop(0.45, light(color, 0.5));
  rim.addColorStop(1, light(color, 0.12));
  ctx.strokeStyle = rim;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/** A color with some white in it. */
function light(color: string, share: number): string {
  const rgb = parseInt(color.slice(1), 16);
  return `rgb(${[rgb >> 16, (rgb >> 8) & 255, rgb & 255].map((part) => Math.round(part + (255 - part) * share)).join()})`;
}

/** Around whoever is picked, as wide as the room of its models. */
export function drawRing(ctx: CanvasRenderingContext2D, wide: number, high: number): void {
  for (const [color, width] of [['rgba(38, 36, 10, 0.75)', 4.2], ['#ffe14d', 2.4]] as const) {
    ctx.beginPath();
    ctx.ellipse(0, 0, wide, high, 0, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

/** Half the width and the height of the ring around a single counter. */
export const [RING, RING_HIGH] = [PANE + 2.6, PANE_HIGH + 2.6];

/** How far the shadow of a model reaches, by what it is. Planes fly above theirs, and ships throw none on the water. */
const SHADOWS: Readonly<Record<string, readonly [number, number]>> = { tank: [18, 8.5], artillery: [16, 7.5], infantry: [14, 7] };

/** One model with its feet on the middle, and under it the shadow where it meets the ground. */
export function drawFigure(
  ctx: CanvasRenderingContext2D, model: string, nation: string, pose: Job['pose'], heading: number, pixels: number, size = 1,
): void {
  const [wide, high] = SHADOWS[model] ?? [0, 0];
  if (wide > 0) drawShadow(ctx, 2.6 * size, 1.8 * size, wide * size, high * size, 0.5);
  if (drawModel(ctx, { x: 0, y: 0 }, model, nation, pose, heading, pixels, size)) return;
  // Its picture is still being made.
  ctx.save();
  ctx.scale(size * 0.82, size * 0.82);
  ctx.translate(-16, -18);
  ctx.fillStyle = '#ffffff';
  ctx.fill(symbolOf(model));
  ctx.restore();
}

/** From so many pixels for each unit of the drawing on, a sign says this much. Smaller, it would only be dirt. */
const SAYS = { kind: 1, order: 0.75, pips: 1.2 } as const;
const [INK, CREAM] = ['#15180f', '#fff6df'];

/** The sign of a kind of unit, as on maps of staffs: crossed lines, a track, a gun seen from above, and wings. Around the middle of its tile. */
function drawKind(ctx: CanvasRenderingContext2D, kind: string, x: number, y: number, wide: number, high: number): void {
  const [left, top] = [x - wide / 2, y - high / 2];
  ctx.fillStyle = CREAM;
  ctx.fillRect(left, top, wide, high);
  ctx.strokeStyle = ctx.fillStyle = INK;
  ctx.lineWidth = 1;
  ctx.beginPath();
  if (kind === 'infantry') {
    for (const way of [1, -1]) {
      ctx.moveTo(left + 0.4, y - (way * high) / 2 + way * 0.4);
      ctx.lineTo(left + wide - 0.4, y + (way * high) / 2 - way * 0.4);
    }
    ctx.stroke();
  } else if (kind === 'tank') {
    ctx.lineWidth = 1.2;
    ctx.ellipse(x, y, wide * 0.34, high * 0.27, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (kind === 'artillery') {
    ctx.arc(x, y, high * 0.27, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'air') {
    // Two wings that meet in the middle
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x - wide * 0.2, y - high * 0.42, x - wide * 0.42, y - high * 0.36, x - wide * 0.42, y);
    ctx.bezierCurveTo(x - wide * 0.42, y + high * 0.36, x - wide * 0.2, y + high * 0.42, x, y);
    ctx.bezierCurveTo(x + wide * 0.2, y - high * 0.42, x + wide * 0.42, y - high * 0.36, x + wide * 0.42, y);
    ctx.bezierCurveTo(x + wide * 0.42, y + high * 0.36, x + wide * 0.2, y + high * 0.42, x, y);
    ctx.fill();
  }
}

/** How much of a sign can be read at so many pixels for each unit of the drawing. */
export const signSays = ({ kind, order, pips }: Pick<Piece, 'kind' | 'order' | 'pips'>, pixels: number): { kind: boolean; order: boolean; pips: boolean } => ({
  kind: kind !== undefined && pixels >= SAYS.kind, order: order !== undefined && pixels > SAYS.order, pips: pips !== undefined && pixels >= SAYS.pips,
});

/**
 * The sign of an army around the middle: whose it is, what kind of units it mostly has and how many, how well they fight, and
 * below that how strong they are and how well they are organized. From farther away it says less, first of all without the pips.
 */
export function drawSign(ctx: CanvasRenderingContext2D, piece: Piece, pixels: number): void {
  const { side, nation = side, text, health, order = 0, selected, kind, pips = 0 } = piece;
  const says = signSays(piece, pixels);
  const [left, top] = [-SIGN / 2, -SIGN_HIGH / 2];
  const { color } = sideLook[side]!;
  /** The enamel, then the bars below it. */
  const row = says.pips ? 12.4 : 10.2;
  const high = row + (says.order ? 6.6 : 4.2);
  ctx.save();
  ctx.shadowColor = 'rgba(8, 10, 4, 0.7)';
  ctx.shadowBlur = 2.6 * pixels;
  [ctx.shadowOffsetX, ctx.shadowOffsetY] = [0.9 * pixels, 1.1 * pixels];
  ctx.beginPath();
  ctx.roundRect(left, top, SIGN, high, 2);
  ctx.fillStyle = selected ? '#ffe14d' : INK;
  ctx.fill();
  ctx.restore();
  // The enamel, a little lighter toward the lamp
  const enamel = ctx.createLinearGradient(0, top, 0, top + row);
  enamel.addColorStop(0, light(color, 0.22));
  enamel.addColorStop(0.5, color);
  enamel.addColorStop(1, color);
  ctx.beginPath();
  ctx.roundRect(left + 0.9, top + 0.9, SIGN - 1.8, row, [1.3, 1.3, 0, 0]);
  ctx.fillStyle = enamel;
  ctx.fill();
  // The flag, what kind of units, and how many
  if (says.kind) {
    drawFlag(ctx, nation, left + 1.9, top + 2.1, 10, 6.8);
    drawKind(ctx, kind!, left + 16.6, top + 5.5, 8, 6.6);
  } else drawFlag(ctx, nation, left + 2.2, top + 2.2, 11.4, 7.6);
  ctx.fillStyle = '#ffffff';
  const size = says.kind ? (text.length > 2 ? 8.4 : text.length > 1 ? 11 : 11.6) : 12;
  ctx.font = `800 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, says.kind ? 10.6 : 7.2, top + 0.9 + row / 2 + size * 0.34);
  if (says.pips) {
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(left + 3.6 + i * 4, top + 11.2, 1.05, 0, Math.PI * 2);
      ctx.fillStyle = i < pips ? CREAM : 'rgba(14, 16, 8, 0.42)';
      ctx.fill();
    }
  }
  const bar = (y: number, tall: number, part: number, paint: string): void => {
    ctx.fillStyle = INK;
    ctx.fillRect(left + 0.9, top + y - 0.4, SIGN - 1.8, tall + 0.8);
    ctx.fillStyle = paint;
    ctx.fillRect(left + 0.9, top + y, (SIGN - 1.8) * Math.min(Math.max(part, 0), 1), tall);
  };
  bar(row + 1.4, 2.4, health, healthColor(health));
  if (says.order) bar(row + 4.4, 1.5, order, '#cfe3ee');
}

/** All of a counter at once, for the map without a graphics card. */
export function drawCounter(ctx: CanvasRenderingContext2D, piece: Piece, pixels: number): void {
  drawPane(ctx, piece.side);
  if (piece.selected) drawRing(ctx, RING, RING_HIGH);
  drawFigure(ctx, piece.model, piece.nation ?? piece.side, piece.pose ?? 0, piece.heading ?? AT_EASE, pixels, 0.95);
  ctx.save();
  ctx.translate(0, SIGN_TOP + SIGN_HIGH / 2);
  drawSign(ctx, piece, pixels);
  ctx.restore();
}

/** Armies seen from far away: the model, larger than the map would have it, and a sign that can still be read. */
export function drawSmallPiece(ctx: CanvasRenderingContext2D, center: Point, piece: Piece, pixels: number): void {
  ctx.save();
  ctx.translate(center.x, center.y);
  drawPane(ctx, piece.side, 0.5);
  if (piece.selected) drawRing(ctx, RING, RING_HIGH);
  drawFigure(ctx, piece.model, piece.nation ?? piece.side, 0, piece.heading ?? AT_EASE, pixels);
  ctx.translate(0, SIGN_TOP + (SIGN_HIGH / 2) * 1.2);
  ctx.scale(1.2, 1.2);
  drawSign(ctx, { ...piece, order: undefined, kind: undefined, pips: undefined }, pixels);
  ctx.restore();
}

/** A plane over the shoulder of an army that has air wings. How many there are is on a plate of its own. */
export function drawPlane(ctx: CanvasRenderingContext2D, nation: string, pixels: number): void {
  drawModel(ctx, { x: -17, y: -4 }, 'air', nation, 0, AT_EASE, pixels, 0.62);
}
