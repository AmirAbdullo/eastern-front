import { sideLook, terrainLook, unitLook, type TerrainLook } from '../../data/look';
import { terrainAt } from '../core/battle';
import {
  allHexes, DIRECTIONS, hexCorners, hexKey, hexToPoint, neighbors, type Hex, type Point,
} from '../core/hex';
import type { Reach } from '../core/movement';
import type { BattleState } from '../core/types';
import { HEX_SIZE, type Camera, type Size } from './camera';

/** Everything one frame needs. Drawing never changes any of it. */
export interface MapScene {
  readonly state: BattleState;
  readonly camera: Camera;
  readonly view: Size;
  readonly selectedId: string | null;
  readonly reach: Reach | null;
  readonly path: readonly Hex[];
  /** The hex under the mouse or the keyboard cursor. */
  readonly focus: Hex | null;
  /** A unit drawn away from its hex while it slides to it. */
  readonly sliding: { readonly unitId: string; readonly at: Point } | null;
  /** Hexes with an enemy the selected unit can attack. */
  readonly targets: readonly Hex[];
  /** Units of the active side with nothing left to do this turn. */
  readonly spent: ReadonlySet<string>;
  readonly floats: readonly FloatingText[];
}

/** A short text over a hex, such as the HP a unit just lost. */
export interface FloatingText {
  readonly text: string;
  readonly at: Point;
  readonly alpha: number;
}

export const COLOR = {
  table: '#30382f',
  grid: 'rgba(48, 56, 36, 0.28)',
  pencil: '#ffe14d',
  pencilEdge: 'rgba(38, 36, 10, 0.75)',
  outOfReach: 'rgba(35, 42, 34, 0.34)',
  focus: '#ffffff',
  freeFlag: '#4a4d45',
  shadow: 'rgba(25, 28, 18, 0.45)',
} as const;
export const FONT = '"Sofia Sans Condensed Variable", sans-serif';
export const COUNTER = 37;

export function drawMap(ctx: CanvasRenderingContext2D, scene: MapScene, pixelRatio: number): void {
  const { state, camera, view, reach } = scene;
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  ctx.fillStyle = COLOR.table;
  ctx.fillRect(0, 0, view.width, view.height);
  ctx.translate(camera.x, camera.y);
  ctx.scale(camera.scale, camera.scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const hexes = allHexes(state.map);
  for (const hex of hexes) drawTerrain(ctx, state, hex);
  if (reach) drawReach(ctx, hexes, reach);
  for (const { hex, owner } of state.objectives) drawFlag(ctx, hexToPoint(hex, HEX_SIZE), owner);
  if (scene.path.length > 1) drawPath(ctx, scene.path);
  if (scene.focus) {
    traceHex(ctx, hexToPoint(scene.focus, HEX_SIZE), HEX_SIZE - 2);
    ctx.strokeStyle = COLOR.focus;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  const top = scene.sliding?.unitId ?? scene.selectedId;
  const ordered = state.units.toSorted((a, b) => Number(a.id === top) - Number(b.id === top));
  for (const unit of ordered) {
    const at = scene.sliding?.unitId === unit.id ? scene.sliding.at : hexToPoint(unit.hex, HEX_SIZE);
    drawCounter(ctx, at, {
      side: unit.side,
      unitType: unit.type,
      text: String(unit.hp),
      selected: unit.id === scene.selectedId,
      spent: scene.spent.has(unit.id),
    });
  }
  for (const hex of scene.targets) drawTarget(ctx, hexToPoint(hex, HEX_SIZE));
  for (const float of scene.floats) drawFloat(ctx, float);
}

function traceHex(ctx: CanvasRenderingContext2D, center: Point, size: number): void {
  ctx.beginPath();
  for (const corner of hexCorners(center, size)) ctx.lineTo(corner.x, corner.y);
  ctx.closePath();
}

/* ---------- Terrain ---------- */

function drawTerrain(ctx: CanvasRenderingContext2D, state: BattleState, hex: Hex): void {
  const look = lookAt(state, hex)!;
  const center = hexToPoint(hex, HEX_SIZE);
  traceHex(ctx, center, HEX_SIZE);
  ctx.fillStyle = look.ground;
  ctx.fill();
  ctx.save();
  ctx.clip();
  drawWater(ctx, state, hex, center, look);
  if (look.pattern === 'trees') drawTrees(ctx, hex, center, look.ink);
  if (look.pattern === 'ridges') drawRidges(ctx, hex, center, look.ink);
  if (look.pattern === 'blocks') drawBlocks(ctx, center, look);
  ctx.restore();
  traceHex(ctx, center, HEX_SIZE);
  ctx.strokeStyle = COLOR.grid;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function lookAt(state: BattleState, hex: Hex): TerrainLook | undefined {
  const id = terrainAt(state, hex);
  return id === undefined ? undefined : terrainLook[id];
}

/** Joins water hexes into one river, which also runs under a city that has water on two sides. */
function drawWater(
  ctx: CanvasRenderingContext2D,
  state: BattleState,
  hex: Hex,
  center: Point,
  look: TerrainLook,
): void {
  const isWater = look.pattern === 'water';
  if (!isWater && look.pattern !== 'blocks') return;
  const around = neighbors(hex).map((neighbor) => lookAt(state, neighbor));
  const water = around.find((other) => other?.pattern === 'water') ?? (isWater ? look : undefined);
  let sides = DIRECTIONS.flatMap((_, i) => (around[i]?.pattern === 'water' ? [i] : []));
  if (isWater) {
    // Flow on under a neighboring city, and off the edge of the map.
    sides.push(...DIRECTIONS.flatMap((_, i) => (around[i]?.pattern === 'blocks' ? [i] : [])));
    const only = sides.length === 1 ? sides[0]! : -1;
    const exit = [3, 2, 4].map((turn) => (only + turn) % 6).find((i) => around[i] === undefined);
    if (only >= 0 && exit !== undefined) sides.push(exit);
  } else if (sides.length < 2) {
    sides = [];
  }
  if (!water || sides.length === 0) return;

  ctx.beginPath();
  for (let i = 0; i < sides.length; i++) {
    const from = edgePoint(center, sides[i]!);
    const to = edgePoint(center, sides[(i + 1) % sides.length]!);
    ctx.moveTo(from.x, from.y);
    ctx.quadraticCurveTo(center.x, center.y, to.x, to.y);
  }
  ctx.strokeStyle = water.ink;
  ctx.lineWidth = HEX_SIZE * 0.62;
  ctx.stroke();
}

/** A point just past the middle of edge i, so that joined strokes leave no gap. */
function edgePoint(center: Point, i: number): Point {
  const to = hexToPoint(DIRECTIONS[i]!, HEX_SIZE);
  return { x: center.x + to.x * 0.52, y: center.y + to.y * 0.52 };
}

/** The same "random" number from 0 to 1 every time for a hex, so the map does not flicker. */
function noise(hex: Hex, n: number): number {
  const value = Math.sin(hex.q * 127.1 + hex.r * 311.7 + n * 74.7) * 43758.5453;
  return value - Math.floor(value);
}

export function drawTrees(ctx: CanvasRenderingContext2D, hex: Hex, center: Point, ink: string): void {
  ctx.fillStyle = ink;
  // Back to front in three rows, so nearer trees overlap the ones behind them.
  const spots = [[-9, -17], [9, -17], [-18, -4], [0, -4], [18, -4], [-9, 10], [9, 10], [0, 23]] as const;
  spots.forEach(([dx, dy], n) => {
    const x = center.x + dx + (noise(hex, n) - 0.5) * 7;
    const y = center.y + dy + (noise(hex, n + 20) - 0.5) * 5;
    const height = 12 + noise(hex, n + 40) * 4;
    ctx.beginPath();
    ctx.moveTo(x, y - height);
    ctx.lineTo(x + 5.5, y);
    ctx.lineTo(x - 5.5, y);
    ctx.fill();
  });
}

/** Hachures: short strokes running downhill from a crest line. */
export function drawRidges(ctx: CanvasRenderingContext2D, hex: Hex, center: Point, ink: string): void {
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (const [n, dx, dy, width] of [[0, -4, -10, 34], [1, 5, 9, 32]] as const) {
    const x = center.x + dx + (noise(hex, n) - 0.5) * 6;
    const y = center.y + dy;
    ctx.moveTo(x - width / 2, y + 5);
    ctx.quadraticCurveTo(x, y - 9, x + width / 2, y + 5);
    for (let i = 1; i < 7; i++) {
      const along = i / 7;
      const crest = y + 5 - 28 * along * (1 - along);
      const px = x - width / 2 + width * along;
      ctx.moveTo(px, crest);
      ctx.lineTo(px + (along - 0.5) * 6, crest + 7);
    }
  }
  ctx.stroke();
}

export function drawBlocks(ctx: CanvasRenderingContext2D, center: Point, look: TerrainLook): void {
  const blocks = [
    [-19, -14, 11, 9], [-5, -19, 10, 14], [8, -14, 11, 9], [-20, -2, 12, 13],
    [-5, -2, 10, 9], [8, -2, 12, 13], [-13, 14, 9, 7], [-1, 10, 13, 10],
  ] as const;
  ctx.fillStyle = look.ink;
  ctx.strokeStyle = look.ground;
  ctx.lineWidth = 2;
  for (const [x, y, w, h] of blocks) {
    ctx.strokeRect(center.x + x, center.y + y, w, h);
    ctx.fillRect(center.x + x, center.y + y, w, h);
  }
}

/* ---------- Orders: range, path ---------- */

/** Dims what is out of reach and draws one pencil line around the rest. */
function drawReach(ctx: CanvasRenderingContext2D, hexes: readonly Hex[], reach: Reach): void {
  ctx.beginPath();
  for (const hex of hexes) {
    if (reach.has(hexKey(hex))) continue;
    const corners = hexCorners(hexToPoint(hex, HEX_SIZE), HEX_SIZE);
    corners.forEach((corner, i) => (i === 0 ? ctx.moveTo(corner.x, corner.y) : ctx.lineTo(corner.x, corner.y)));
    ctx.closePath();
  }
  ctx.fillStyle = COLOR.outOfReach;
  ctx.fill();

  ctx.beginPath();
  for (const { hex } of reach.values()) {
    const corners = hexCorners(hexToPoint(hex, HEX_SIZE), HEX_SIZE);
    neighbors(hex).forEach((neighbor, i) => {
      if (reach.has(hexKey(neighbor))) return;
      const from = corners[i]!;
      const to = corners[(i + 1) % 6]!;
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
    });
  }
  strokePencil(ctx, 4);
}

function drawPath(ctx: CanvasRenderingContext2D, path: readonly Hex[]): void {
  const points = path.map((hex) => hexToPoint(hex, HEX_SIZE));
  ctx.beginPath();
  for (const point of points) ctx.lineTo(point.x, point.y);
  strokePencil(ctx, 5);
  const end = points.at(-1)!;
  ctx.beginPath();
  ctx.arc(end.x, end.y, 8, 0, Math.PI * 2);
  strokePencil(ctx, 2);
  ctx.fillStyle = COLOR.pencil;
  ctx.fill();
}

export function strokePencil(ctx: CanvasRenderingContext2D, width: number): void {
  ctx.strokeStyle = COLOR.pencilEdge;
  ctx.lineWidth = width + 2.5;
  ctx.stroke();
  ctx.strokeStyle = COLOR.pencil;
  ctx.lineWidth = width;
  ctx.stroke();
}

/* ---------- Objectives, targets, damage ---------- */

function drawFlag(ctx: CanvasRenderingContext2D, center: Point, owner: string | null): void {
  const color = owner === null ? COLOR.freeFlag : sideLook[owner]!.color;
  traceHex(ctx, center, HEX_SIZE - 3);
  ctx.strokeStyle = COLOR.focus;
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.5;
  ctx.stroke();

  const x = center.x - 6;
  const y = center.y - HEX_SIZE - 7;
  ctx.fillStyle = COLOR.pencilEdge;
  ctx.fillRect(x - 2, y - 1, 2.5, 20);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 17, 11);
  ctx.strokeStyle = COLOR.focus;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(x, y, 17, 11);
}

/** Corner brackets around an enemy that can be attacked. */
export function drawTarget(ctx: CanvasRenderingContext2D, center: Point): void {
  const outer = COUNTER / 2 + 4;
  const length = 10;
  ctx.beginPath();
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    const x = center.x + sx * outer;
    const y = center.y + sy * outer;
    ctx.moveTo(x - sx * length, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y - sy * length);
  }
  strokePencil(ctx, 3.5);
}

export function drawFloat(ctx: CanvasRenderingContext2D, { text, at, alpha }: FloatingText): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `800 30px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = COLOR.pencilEdge;
  ctx.lineWidth = 6;
  ctx.strokeText(text, at.x, at.y);
  ctx.fillStyle = COLOR.focus;
  ctx.fillText(text, at.x, at.y);
  ctx.restore();
}

/* ---------- Counters ---------- */

export interface Counter {
  readonly side: string;
  readonly unitType: string;
  /** Below the symbol: HP for a unit, the number of units for an army. */
  readonly text: string;
  readonly selected: boolean;
  /** Nothing left to do this turn. */
  readonly spent: boolean;
}

export function drawCounter(
  ctx: CanvasRenderingContext2D,
  center: Point,
  { side: sideId, unitType, text, selected, spent }: Counter,
): void {
  const side = sideLook[sideId]!;
  const look = unitLook[unitType]!;
  const left = center.x - COUNTER / 2;
  const top = center.y - COUNTER / 2;

  ctx.fillStyle = COLOR.shadow;
  ctx.fillRect(left + 2, top + 3, COUNTER, COUNTER);
  ctx.fillStyle = side.color;
  ctx.fillRect(left, top, COUNTER, COUNTER);
  ctx.strokeStyle = selected ? COLOR.pencil : 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = selected ? 4 : 1;
  ctx.strokeRect(left, top, COUNTER, COUNTER);

  ctx.save();
  ctx.globalAlpha = spent ? 0.45 : 1;
  ctx.strokeStyle = side.ink;
  ctx.fillStyle = side.ink;
  ctx.font = `700 14px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, center.x, top + 34);
  ctx.translate(center.x - 12, top + 4.5);
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'butt';
  ctx.strokeRect(0, 0, 24, 16);
  const symbol = new Path2D(look.symbol);
  if (look.filled) ctx.fill(symbol);
  else ctx.stroke(symbol);
  ctx.restore();
}
