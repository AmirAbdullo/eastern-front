import { sideLook, terrainLook } from '../../data/look';
import type { MarchTarget } from '../core/campaign/march';
import type { CampaignState, CampaignUnit, World } from '../core/campaign/types';
import type { Hex, Point } from '../core/hex';
import { t } from '../text';
import type { Camera, Size } from './camera';
import { COUNTER, FONT, drawCounter, drawWings } from './counters';
import { createLayer } from './layer';
import { COLOR, drawFloat, drawTarget, strokePencil, type FloatingText } from './mapView';
import { drawPattern, stampPattern } from './terrain';
import { isInside, type RegionShape, type WorldShapes } from './regionShapes';

/** Everything one frame of the campaign map needs. Drawing never changes any of it. */
export interface WorldScene {
  readonly state: CampaignState;
  readonly world: World;
  readonly shapes: WorldShapes;
  readonly camera: Camera;
  readonly view: Size;
  readonly selected: string | null;
  /** Where the chosen units can march, or null when none are chosen. */
  readonly reach: ReadonlyMap<string, MarchTarget> | null;
  readonly path: readonly string[];
  /** The region under the mouse or the keyboard cursor. */
  readonly focus: string | null;
  readonly targets: readonly string[];
  /** Regions whose army has nothing left to do this turn. */
  readonly spent: ReadonlySet<string>;
  /** Regions with an army that gets no supply. */
  readonly hungry: ReadonlySet<string>;
  /** Units drawn on their way instead of where they already are. */
  readonly sliding: { readonly unitIds: readonly string[]; readonly at: Point } | null;
  readonly floats: readonly FloatingText[];
}

const LAND_OUTSIDE = '#aaa78f';
const BORDER = 'rgba(84, 66, 38, 0.42)';
const SEA = '#5f93ab';
const SHALLOWS = '#b9dbe0';
const land = createLayer();
const water = createLayer();
const SEA_LANE = 'rgba(255, 255, 255, 0.75)';
const COAST = 'rgba(40, 62, 70, 0.75)';
const LABEL = '#23281b';
const LABEL_HALO = 'rgba(236, 235, 205, 0.85)';
/** Labels keep about this many screen pixels at every zoom. */
const LABEL_PIXELS = 13;

export function drawWorld(ctx: CanvasRenderingContext2D, scene: WorldScene, pixelRatio: number): void {
  const { state, shapes, camera, view, reach } = scene;
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  ctx.fillStyle = COLOR.table;
  ctx.fillRect(0, 0, view.width, view.height);
  ctx.translate(camera.x, camera.y);
  ctx.scale(camera.scale, camera.scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, shapes.width, shapes.height);
  ctx.clip();
  const bounds = { x: 0, y: 0, width: shapes.width, height: shapes.height };
  land.draw(ctx, scene, pixelRatio, bounds, [shapes, state.owners], (layer, pixels) => {
    layer.fillStyle = LAND_OUTSIDE;
    layer.fillRect(0, 0, shapes.width, shapes.height);
    for (const [id, shape] of shapes.regions) drawRegion(layer, scene, id, shape, pixels);
    drawFrontLine(layer, state, shapes);
  });
  if (reach) drawReach(ctx, shapes, reach);
  outlineRegion(ctx, shapes, scene.focus, () => {
    ctx.strokeStyle = COLOR.focus;
    ctx.lineWidth = 3;
    ctx.stroke();
  });
  water.draw(ctx, scene, pixelRatio, bounds, [shapes], (layer, pixels) => drawWater(layer, scene, pixels));
  ctx.restore();

  if (scene.path.length > 1) drawMarch(ctx, scene.path.map((id) => shapes.regions.get(id)!.center));
  for (const [id, { center }] of shapes.regions) drawPlace(ctx, scene, id, center);
  for (const id of scene.targets) drawTarget(ctx, shapes.regions.get(id)!.center);
  if (scene.sliding) {
    const { unitIds, at } = scene.sliding;
    drawArmy(ctx, scene, state.units.filter((unit) => unitIds.includes(unit.id)), at, false, false);
  }
  for (const float of scene.floats) drawFloat(ctx, float);
}

function trace(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  points.forEach(({ x, y }, i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function outlineRegion(
  ctx: CanvasRenderingContext2D,
  shapes: WorldShapes,
  id: string | null,
  stroke: () => void,
): void {
  if (id === null) return;
  ctx.beginPath();
  trace(ctx, shapes.regions.get(id)!.outline);
  ctx.closePath();
  stroke();
}

/* ---------- Land ---------- */

function drawRegion(
  ctx: CanvasRenderingContext2D,
  { state, world, shapes }: WorldScene,
  id: string,
  shape: RegionShape,
  pixels: number,
): void {
  const look = terrainLook[world.scenario.regions[id]!.terrain]!;
  // A city is one spot in a region this big, so the land around it stays open ground.
  const ground = look.pattern === 'houses' ? terrainLook.plains! : look;
  ctx.save();
  ctx.beginPath();
  trace(ctx, shape.outline);
  ctx.closePath();
  ctx.fillStyle = ground.ground;
  ctx.fill();
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = sideLook[state.owners[id]!]!.land;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.clip();
  if (ground.pattern === 'fields') ctx.globalAlpha = 0.45;
  for (const spot of decorOf(shapes, id, shape)) {
    stampPattern(ctx, spot.noise, spot.at, ground, 0.62, pixels);
  }
  ctx.restore();

  ctx.beginPath();
  trace(ctx, shape.outline);
  ctx.closePath();
  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

interface Decor {
  readonly at: Point;
  /** Makes each clump of trees or hills look a little different. */
  readonly noise: Hex;
}

const decor = new WeakMap<RegionShape, readonly Decor[]>();

/** Spots for trees or hills, spread over the region but away from its counter and name. */
function decorOf(shapes: WorldShapes, id: string, shape: RegionShape): readonly Decor[] {
  const known = decor.get(shape);
  if (known) return known;
  const spots: Decor[] = [];
  const STEP = 40;
  const seed = [...shapes.regions.keys()].indexOf(id);
  const xs = shape.outline.map((point) => point.x);
  const ys = shape.outline.map((point) => point.y);
  let row = 0;
  for (let y = Math.min(...ys); y < Math.max(...ys); y += STEP * 0.8, row++) {
    let col = 0;
    for (let x = Math.min(...xs) + (row % 2) * STEP * 0.5; x < Math.max(...xs); x += STEP, col++) {
      const at = { x, y };
      const dx = Math.abs(x - shape.center.x);
      const dy = y - shape.center.y;
      const underCounter = dx < 48 && dy > -52 && dy < 38;
      if (!underCounter && isInside(shape.outline, at)) spots.push({ at, noise: { q: col + seed, r: row } });
    }
  }
  decor.set(shape, spots);
  return spots;
}

/** Where the two sides meet: a dark line, edged in each side's color. */
function drawFrontLine(
  ctx: CanvasRenderingContext2D,
  { owners }: CampaignState,
  { regions }: WorldShapes,
): void {
  for (const [id, { borders, outline }] of regions) {
    const front = borders.filter(({ to }) => to !== null && owners[to] !== owners[id]);
    if (front.length === 0) continue;
    ctx.save();
    ctx.beginPath();
    trace(ctx, outline);
    ctx.closePath();
    ctx.clip();
    ctx.beginPath();
    for (const { line } of front) trace(ctx, line);
    ctx.strokeStyle = sideLook[owners[id]!]!.color;
    ctx.lineWidth = 14;
    ctx.stroke();
    ctx.strokeStyle = COLOR.focus;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }
}

function drawReach(
  ctx: CanvasRenderingContext2D,
  { regions }: WorldShapes,
  reach: ReadonlyMap<string, MarchTarget>,
): void {
  ctx.beginPath();
  for (const [id, { outline }] of regions) {
    if (reach.has(id)) continue;
    trace(ctx, outline);
    ctx.closePath();
  }
  ctx.fillStyle = COLOR.outOfReach;
  ctx.fill();
  ctx.beginPath();
  for (const id of reach.keys()) {
    for (const { to, line } of regions.get(id)!.borders) {
      if (to === null || !reach.has(to)) trace(ctx, line);
    }
  }
  strokePencil(ctx, 4.5);
}

/** The seas go over the land, except where an island sticks out. */
function drawWater(ctx: CanvasRenderingContext2D, { shapes, world }: WorldScene, pixels: number): void {
  const { width, height, waters, islands, regions } = shapes;
  const path = (outlines: readonly (readonly Point[])[]) => {
    ctx.beginPath();
    for (const shape of outlines) {
      trace(ctx, shape);
      ctx.closePath();
    }
  };
  ctx.save();
  path(islands);
  ctx.rect(0, 0, width, height);
  ctx.clip('evenodd');
  path(waters);
  // The coast line first: the water covers its wet half, and the seams between two seas.
  ctx.strokeStyle = COAST;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = SEA;
  ctx.fill();

  // Sea lanes are only drawn on the water, from one region's middle to the other's.
  ctx.clip();
  drawShallows(ctx, shapes, pixels);
  ctx.beginPath();
  for (const [id, { sea = [] }] of Object.entries(world.scenario.regions)) {
    for (const to of sea) if (id < to) trace(ctx, [regions.get(id)!.center, regions.get(to)!.center]);
  }
  ctx.setLineDash([3, 11]);
  ctx.strokeStyle = SEA_LANE;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
  path(islands);
  ctx.strokeStyle = COAST;
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** The sea gets lighter toward the land: a glow around the shape of everything that is not water. */
function drawShallows(ctx: CanvasRenderingContext2D, { waters, islands }: WorldShapes, pixels: number): void {
  // A glow has no fine detail, so a small picture of it will do, and that is much faster.
  const small = Math.min(0.5 / pixels, 1);
  const mask = document.createElement('canvas');
  mask.width = Math.ceil(ctx.canvas.width * small);
  mask.height = Math.ceil(ctx.canvas.height * small);
  const glow = document.createElement('canvas');
  glow.width = mask.width;
  glow.height = mask.height;
  const dry = mask.getContext('2d')!;
  dry.fillRect(0, 0, mask.width, mask.height);
  dry.setTransform(new DOMMatrix().scale(small).multiply(ctx.getTransform()));
  const fill = (outlines: readonly (readonly Point[])[]) => {
    dry.beginPath();
    for (const shape of outlines) {
      trace(dry, shape);
      dry.closePath();
    }
    dry.fill();
  };
  dry.globalCompositeOperation = 'destination-out';
  fill(waters);
  dry.globalCompositeOperation = 'source-over';
  fill(islands);

  const soft = glow.getContext('2d')!;
  soft.shadowColor = SHALLOWS;
  soft.globalAlpha = 0.75;
  for (const width of [34, 12]) {
    soft.shadowBlur = width * pixels * small;
    soft.drawImage(mask, 0, 0);
  }
  // Only the glow counts: the land itself is outside the clip.
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(glow, 0, 0, glow.width / small, glow.height / small);
  ctx.restore();
}

function drawMarch(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  trace(ctx, points);
  strokePencil(ctx, 5);
  const end = points.at(-1)!;
  ctx.beginPath();
  ctx.arc(end.x, end.y, 9, 0, Math.PI * 2);
  strokePencil(ctx, 2);
  ctx.fillStyle = COLOR.pencil;
  ctx.fill();
}

/* ---------- Names, cities, armies ---------- */

function drawPlace(ctx: CanvasRenderingContext2D, scene: WorldScene, id: string, center: Point): void {
  const { state, world, camera, sliding } = scene;
  const { output = 0 } = world.scenario.regions[id]!;
  const army = state.units.filter(
    (unit) => unit.region === id && !sliding?.unitIds.includes(unit.id),
  );
  if (army.length > 0) {
    drawArmy(ctx, scene, army, center, scene.selected === id, scene.hungry.has(id));
  } else if (output > 0) {
    ctx.save();
    ctx.translate(center.x, center.y);
    ctx.scale(0.62, 0.62);
    drawPattern(ctx, { q: 0, r: 0 }, { x: 0, y: 0 }, terrainLook.city!);
    ctx.restore();
  }
  if (scene.selected === id && army.length === 0) {
    ctx.beginPath();
    ctx.arc(center.x, center.y, 20, 0, Math.PI * 2);
    strokePencil(ctx, 3.5);
  }

  const size = Math.min(Math.max(LABEL_PIXELS / camera.scale, 12), 19);
  const isGoal = Object.values(world.scenario.goals).flat().includes(id);
  const name = `${isGoal ? '★ ' : ''}${t(`region.${id}`)}`;
  ctx.font = `${output > 0 ? 750 : 550} ${isGoal ? size * 1.15 : size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const y = center.y - (army.length > 0 ? COUNTER / 2 + 9 : output > 0 ? 17 : -size / 3);
  ctx.strokeStyle = LABEL_HALO;
  ctx.lineWidth = 4;
  ctx.strokeText(name, center.x, y);
  ctx.fillStyle = LABEL;
  ctx.fillText(name, center.x, y);
  drawOutput(ctx, center, army.length > 0 ? COUNTER / 2 + 8 : 19, output);
  const coming = state.training.filter((order) => order.region === id).length;
  if (coming > 0) drawBadge(ctx, { x: center.x + 25, y: center.y + 12 }, `+${coming}`, COLOR.focus);
}

/** One small square for each production point a city makes. */
function drawOutput(ctx: CanvasRenderingContext2D, center: Point, below: number, output: number): void {
  ctx.strokeStyle = LABEL_HALO;
  ctx.fillStyle = LABEL;
  ctx.lineWidth = 2.5;
  for (let i = 0; i < output; i++) {
    const x = center.x + (i - (output - 1) / 2) * 9 - 3;
    ctx.strokeRect(x, center.y + below - 3, 6, 6);
    ctx.fillRect(x, center.y + below - 3, 6, 6);
  }
}

function drawArmy(
  ctx: CanvasRenderingContext2D,
  { world, state, spent }: WorldScene,
  army: readonly CampaignUnit[],
  at: Point,
  selected: boolean,
  hungry: boolean,
): void {
  const first = army[0];
  if (!first) return;
  const { unitTypes } = world.rules.battle;
  const ground = army.filter(({ type }) => !unitTypes[type]!.air);
  const wings = army.length - ground.length;
  // The symbol of the type that makes up most of the army's worth.
  const worth = new Map<string, number>();
  for (const { type } of ground.length > 0 ? ground : army) worth.set(type, (worth.get(type) ?? 0) + unitTypes[type]!.cost);
  const [main] = [...worth].toSorted((a, b) => b[1] - a[1])[0]!;
  const hp = army.reduce((sum, unit) => sum + unit.hp, 0);
  const full = army.reduce((sum, unit) => sum + unitTypes[unit.type]!.hp, 0);
  drawCounter(ctx, at, {
    side: first.side,
    nation: (ground[0] ?? first).nation,
    unitType: main,
    text: String(army.length),
    health: hp / full,
    pile: army.length,
    selected,
    spent: first.side === state.activeSide && spent.has(first.region),
  });

  if (ground.length > 0 && wings > 0) drawWings(ctx, at, first.side, wings);
  if (hungry) drawBadge(ctx, { x: at.x + 20, y: at.y - 17 }, '!', COLOR.pencil);
}

function drawBadge(ctx: CanvasRenderingContext2D, at: Point, text: string, color: string): void {
  ctx.beginPath();
  ctx.arc(at.x, at.y, 9, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = LABEL;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = LABEL;
  ctx.font = `800 13px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, at.x, at.y + 1);
}
