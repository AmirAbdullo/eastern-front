import { sideLook, terrainLook, type TerrainLook } from '../../data/look';
import { terrainAt } from '../core/battle';
import {
  allHexes, DIRECTIONS, hexCorners, hexKey, hexToPoint, neighbors, type Hex, type Point,
} from '../core/hex';
import type { Reach } from '../core/movement';
import type { BattleState } from '../core/types';
import { ruleset } from '../../data/ruleset';
import { HEX_SIZE, mapBounds, type Camera, type Size } from './camera';
import { PIECE, FONT, drawModel, drawPiece, muzzlesOf } from './pieces';
import { drawBlast, drawDust, drawFlash, drawShell, drawSmoke } from './effects';
import { createLayer } from './layer';
import type { Effect, StageFrame } from './stage';
import { drawPattern, noise } from './terrain';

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
  /** The units, wrecks, fire and smoke of this moment. */
  readonly stage: StageFrame;
  /** Hexes with an enemy the selected unit can attack. */
  readonly targets: readonly Hex[];
  /** Units of the active side with nothing left to do this turn. */
  readonly spent: ReadonlySet<string>;
  /** Numbers and smoke stay where they are, for players who want less motion. */
  readonly still: boolean;
}

export const COLOR = {
  table: '#30382f',
  grid: 'rgba(70, 66, 40, 0.3)',
  pencil: '#ffe14d',
  pencilEdge: 'rgba(38, 36, 10, 0.75)',
  outOfReach: 'rgba(35, 42, 34, 0.34)',
  focus: '#ffffff',
  freeFlag: '#4a4d45',
} as const;
/** Pieces fill their hexes. */
const BIG = 1.2;
const ground = createLayer();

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
  ground.draw(ctx, scene, pixelRatio, mapBounds(state.map), [state.map], (layer) => {
    for (const hex of hexes) drawTerrain(layer, state, hex);
  });
  if (reach) drawReach(ctx, hexes, reach);
  for (const { hex, owner } of state.objectives) drawFlag(ctx, hexToPoint(hex, HEX_SIZE), owner);
  if (scene.path.length > 1) drawPath(ctx, scene.path);
  if (scene.focus) {
    traceHex(ctx, hexToPoint(scene.focus, HEX_SIZE), HEX_SIZE - 2);
    ctx.strokeStyle = COLOR.focus;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  const pixels = camera.scale * pixelRatio;
  const { actors, wrecks, effects } = scene.stage;
  for (const { at, type, nation, heading } of wrecks) {
    // Up in its hex, so that it can be seen behind whoever comes there next
    drawScorch(ctx, { x: at.x, y: at.y - 5 });
    drawModel(ctx, { x: at.x, y: at.y - 5 }, type, nation, 'wreck', heading, pixels, BIG * 0.95);
  }
  const draw = (kinds: readonly Effect['kind'][]) => effects.filter(({ kind }) => kinds.includes(kind)).forEach((effect) => drawEffect(ctx, effect, pixels, scene.still));
  draw(['dust']);
  // Whoever is further down stands in front.
  for (const { unit, at, heading, pose, shift, hp } of actors.toSorted((a, b) => a.at.y - b.at.y)) {
    const health = hp / ruleset.unitTypes[unit.type as keyof typeof ruleset.unitTypes].hp;
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.scale(BIG, BIG);
    drawPiece(ctx, { x: 0, y: -2 }, {
      side: unit.side,
      nation: unit.nation,
      model: unit.type,
      pose,
      heading,
      shift,
      text: String(hp),
      health,
      selected: unit.id === scene.selectedId,
      spent: scene.spent.has(unit.id),
    }, pixels * BIG);
    // Machines that are nearly done for smoke.
    if (health <= 0.4 && unit.type !== 'infantry') drawSmoke(ctx, { x: -4, y: -4 }, 9, 0.55, unit.number);
    ctx.restore();
  }
  for (const hex of scene.targets) drawTarget(ctx, hexToPoint(hex, HEX_SIZE));
  draw(['smoke', 'flash', 'shell', 'blast', 'plane']);
  draw(['text']);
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
  // No two hexes in quite the same shade
  ctx.fillStyle = `rgba(255, 250, 220, ${noise(hex, 60) * 0.13})`;
  ctx.fill();
  ctx.save();
  ctx.clip();
  drawWater(ctx, state, hex, center, look);
  drawPattern(ctx, hex, center, look);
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
  if (look.pattern === 'sea') drawCoast(ctx, state, hex, center, look);
  if (!isWater && look.pattern !== 'houses') return;
  const around = neighbors(hex).map((neighbor) => lookAt(state, neighbor));
  const water = around.find((other) => other?.pattern === 'water') ?? (isWater ? look : undefined);
  let sides = DIRECTIONS.flatMap((_, i) => (around[i]?.pattern === 'water' ? [i] : []));
  if (isWater) {
    // Flow on under a neighboring city or into the sea, and off the edge of the map.
    if (sides.length < 2) sides.push(...DIRECTIONS.flatMap((_, i) => (around[i]?.pattern === 'houses' || around[i]?.pattern === 'sea' ? [i] : [])));
    const only = sides.length === 1 ? sides[0]! : -1;
    const exit = [3, 2, 4].map((turn) => (only + turn) % 6).find((i) => around[i] === undefined);
    if (only >= 0 && exit !== undefined) sides.push(exit);
  } else if (sides.filter((i) => !sides.includes((i + 1) % 6)).length < 2) {
    // Water on one side only runs past it.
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
  // The bank, the water, and the light on it
  for (const [color, width] of [[water.light, 0.78], [water.ink, 0.6], ['rgba(255, 255, 255, 0.16)', 0.2]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = HEX_SIZE * width;
    ctx.stroke();
  }
}

/** The sea is brighter where it is shallow, and has a line of surf where it meets the land. */
function drawCoast(ctx: CanvasRenderingContext2D, state: BattleState, hex: Hex, center: Point, look: TerrainLook): void {
  const corners = hexCorners(center, HEX_SIZE);
  ctx.beginPath();
  neighbors(hex).forEach((neighbor, i) => {
    const other = lookAt(state, neighbor);
    if (other === undefined || other.pattern === 'sea') return;
    ctx.moveTo(corners[i]!.x, corners[i]!.y);
    ctx.lineTo(corners[(i + 1) % 6]!.x, corners[(i + 1) % 6]!.y);
  });
  for (const [color, width] of [[look.light, 0.7], ['#d9cfa0', 0.28], ['rgba(255, 255, 255, 0.55)', 0.06]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = HEX_SIZE * width;
    ctx.stroke();
  }
}

/** A point just past the middle of edge i, so that joined strokes leave no gap. */
function edgePoint(center: Point, i: number): Point {
  const to = hexToPoint(DIRECTIONS[i]!, HEX_SIZE);
  return { x: center.x + to.x * 0.52, y: center.y + to.y * 0.52 };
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
  const outer = PIECE / 2 + 7;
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

/** Burnt ground under a wreck */
function drawScorch(ctx: CanvasRenderingContext2D, { x, y }: Point): void {
  for (const [size, alpha] of [[1, 0.2], [0.72, 0.26]] as const) {
    ctx.beginPath();
    ctx.ellipse(x, y, 21 * size, 12 * size, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(38, 32, 24, ${alpha})`;
    ctx.fill();
  }
}

function drawEffect(ctx: CanvasRenderingContext2D, effect: Effect, pixels: number, still: boolean): void {
  const { at, part, seed } = effect;
  switch (effect.kind) {
    case 'flash': {
      const muzzles = muzzlesOf(effect.unit.type, effect.unit.nation ?? effect.unit.side, effect.heading);
      const { x, y } = muzzles[seed % muzzles.length]!;
      drawFlash(ctx, { x: at.x + x * BIG, y: at.y + (y - 2) * BIG }, effect.heading, effect.unit.type === 'infantry' ? 5 : 11, 1 - part);
      return;
    }
    case 'shell': return drawShell(ctx, { x: at.x, y: at.y - 5 }, effect.to, part, effect.arc);
    case 'blast': return drawBlast(ctx, at, effect.size, part, seed);
    case 'smoke': return drawSmoke(ctx, at, effect.size, part, seed);
    case 'dust': return drawDust(ctx, at, effect.size, part);
    case 'plane': {
      const spot = { x: at.x + (effect.to.x - at.x) * part, y: at.y + (effect.to.y - at.y) * part + 10 };
      // It comes out of the haze and goes back into it.
      ctx.globalAlpha = Math.min(1, 6 * part, 6 * (1 - part));
      drawModel(ctx, spot, 'air', effect.nation, Math.floor(part * 40) % 3, effect.heading, pixels, 1.25);
      ctx.globalAlpha = 1;
      if (part > 0.42 && part < 0.56) {
        const fall = (part - 0.42) / 0.14;
        const goal = { x: (at.x + effect.to.x) / 2, y: (at.y + effect.to.y) / 2 };
        ctx.fillStyle = '#2c2f28';
        ctx.beginPath();
        ctx.ellipse(goal.x + (spot.x - goal.x) * (1 - fall), goal.y - 26 * (1 - fall * fall), 2, 3.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }
    case 'text': {
      // Above the unit, so its new HP stays readable
      const y = at.y - 34 - (still ? 0 : 22 * part);
      drawFloat(ctx, effect.text, { x: at.x, y }, still ? 1 : Math.min(1, 3 * (1 - part)));
    }
  }
}

function drawFloat(ctx: CanvasRenderingContext2D, text: string, at: Point, alpha: number): void {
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
