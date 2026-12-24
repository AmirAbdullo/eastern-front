import { sideLook, terrainLook } from '../../data/look';
import type { CampaignState, CampaignUnit, World } from '../core/campaign/types';
import { areEnemies } from '../core/campaign/world';
import type { Hex, Point } from '../core/hex';
import { t } from '../text';
import type { Camera, Size } from './camera';
import { COUNTER, FONT, drawCounter, drawWings } from './counters';
import { createLayer } from './layer';
import { COLOR, strokePencil } from './mapView';
import { drawPattern, stampPattern } from './terrain';
import { isInside, type RegionShape, type WorldShapes } from './regionShapes';
import { drawGoalLine, drawPlan, drawSectors } from './plans';
import type { Stand } from './stands';

/** Everything one frame of the campaign map needs. Drawing never changes any of it. */
export interface WorldScene {
  readonly state: CampaignState;
  readonly world: World;
  readonly shapes: WorldShapes;
  readonly camera: Camera;
  readonly view: Size;
  /** Everything that stands or marches on the map. */
  readonly stands: readonly Stand[];
  /** The side the person plays. Its marches show, and battles are colored by how they go for it. */
  readonly player: string | null;
  /** The picked region, and the picked units. */
  readonly selected: string | null;
  readonly chosen: ReadonlySet<string>;
  /** The picked army, and the regions of what is being drawn for it. */
  readonly group: string | null;
  readonly drawn: readonly string[];
  /** The way the picked units would take to the region under the cursor. */
  readonly path: readonly string[];
  /** The region under the mouse or the keyboard cursor. */
  readonly focus: string | null;
  /** Keys of the stands that get no supply. */
  readonly hungry: ReadonlySet<string>;
  /** How each battle leans, from 0 to 1 for the attackers. */
  readonly balances: ReadonlyMap<string, number>;
}

const LAND_OUTSIDE = '#aaa78f';
const BORDER = 'rgba(84, 66, 38, 0.42)';
const SEA = '#5f93ab';
const SHALLOWS = '#b9dbe0';
const land = createLayer();
const politics = createLayer();
const water = createLayer();
const SEA_LANE = 'rgba(255, 255, 255, 0.75)';
const COAST = 'rgba(40, 62, 70, 0.75)';
const LABEL = '#23281b';
const LABEL_HALO = 'rgba(236, 235, 205, 0.85)';
/** Labels keep about this many screen pixels at every zoom. */
const LABEL_PIXELS = 13;

export function drawWorld(ctx: CanvasRenderingContext2D, scene: WorldScene, pixelRatio: number): void {
  const { state, shapes, camera, view } = scene;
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
  land.draw(ctx, scene, pixelRatio, bounds, [shapes, scene.world], (layer, pixels) => {
    layer.fillStyle = LAND_OUTSIDE;
    layer.fillRect(0, 0, shapes.width, shapes.height);
    for (const [id, shape] of shapes.regions) drawRegion(layer, scene, id, shape, pixels);
  });
  politics.draw(ctx, scene, pixelRatio, bounds, [shapes, state.owners, state.wars, state.groups, scene.player], (layer) => {
    drawOwners(layer, state, shapes);
    drawSectors(layer, state, shapes, scene.player, trace);
    drawFrontLine(layer, state, shapes);
  });
  outlineRegion(ctx, shapes, scene.focus, () => {
    ctx.strokeStyle = COLOR.focus;
    ctx.lineWidth = 3;
    ctx.stroke();
  });
  water.draw(ctx, scene, pixelRatio, bounds, [shapes], (layer, pixels) => drawWater(layer, scene, pixels));
  ctx.restore();

  for (const group of state.groups) {
    if (group.side === scene.player) drawPlan(ctx, state, shapes, group, group.id === scene.group);
  }
  for (const stand of scene.stands) drawOrders(ctx, scene, stand);
  if (scene.drawn.length > 0) drawGoalLine(ctx, scene.drawn.map((id) => shapes.regions.get(id)!.center), COLOR.pencil, true);
  if (scene.path.length > 1) drawMarch(ctx, scene.path.map((id) => shapes.regions.get(id)!.center));
  const crowded = new Set(scene.stands.filter(({ next }) => next === null).map(({ region }) => region));
  for (const [id, { center }] of shapes.regions) drawPlace(ctx, scene, id, center, crowded.has(id));
  for (const stand of scene.stands) drawArmy(ctx, scene, stand);
  for (const id of Object.keys(state.battles)) drawBattle(ctx, scene, id);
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
  { world, shapes }: WorldScene,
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

/** Every side's land in its color, over the ground. */
function drawOwners(ctx: CanvasRenderingContext2D, { owners }: CampaignState, { regions }: WorldShapes): void {
  ctx.globalAlpha = 0.45;
  for (const [id, { outline }] of regions) {
    ctx.beginPath();
    trace(ctx, outline);
    ctx.closePath();
    ctx.fillStyle = sideLook[owners[id]!]!.land;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Where enemies meet: a white line, edged in each side's color. Other borders only get the color. */
function drawFrontLine(ctx: CanvasRenderingContext2D, state: CampaignState, { regions }: WorldShapes): void {
  const { owners } = state;
  for (const [id, { borders, outline }] of regions) {
    const abroad = borders.filter(({ to }) => to !== null && owners[to] !== owners[id]);
    if (abroad.length === 0) continue;
    const front = abroad.filter(({ to }) => areEnemies(state, owners[id]!, owners[to!]!));
    ctx.save();
    ctx.beginPath();
    trace(ctx, outline);
    ctx.closePath();
    ctx.clip();
    ctx.strokeStyle = sideLook[owners[id]!]!.color;
    ctx.beginPath();
    for (const { line } of abroad) trace(ctx, line);
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.beginPath();
    for (const { line } of front) trace(ctx, line);
    ctx.lineWidth = 14;
    ctx.stroke();
    ctx.strokeStyle = COLOR.focus;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }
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

/** Where a stand is going: every attack, and the marches of the player's own side. */
function drawOrders(ctx: CanvasRenderingContext2D, scene: WorldScene, stand: Stand): void {
  const { shapes, player, chosen } = scene;
  if (stand.next === null || !(stand.fighting || stand.side === player)) return;
  const picked = stand.units.some(({ id }) => chosen.has(id));
  const longest = stand.units.reduce((a, b) => (b.path.length > a.path.length ? b : a));
  const steps = stand.fighting ? [stand.next] : longest.path;
  const points = [stand.at, ...steps.map((id) => shapes.regions.get(id)!.center)];
  drawArrow(ctx, points, picked ? COLOR.pencil : sideLook[stand.side]!.color, stand.fighting ? 9 : 5, !stand.fighting);
}

function drawArrow(ctx: CanvasRenderingContext2D, points: readonly Point[], color: string, width: number, dashed: boolean): void {
  const end = points.at(-1)!;
  const before = points.at(-2)!;
  const length = Math.hypot(end.x - before.x, end.y - before.y);
  if (length < 1) return;
  const [dx, dy] = [(end.x - before.x) / length, (end.y - before.y) / length];
  const head = width * 2.6;
  // The point stays clear of the piece that may stand there.
  const tip = { x: end.x - dx * 14, y: end.y - dy * 14 };
  const neck = { x: tip.x - dx * head, y: tip.y - dy * head };
  ctx.save();
  for (const [stroke, extra] of [[COLOR.focus, 3], [color, 0]] as const) {
    ctx.beginPath();
    trace(ctx, [...points.slice(0, -1), neck]);
    ctx.setLineDash(dashed ? [10, 9] : []);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width + extra;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    trace(ctx, [
      tip, { x: neck.x - dy * width * 1.5, y: neck.y + dx * width * 1.5 },
      { x: neck.x + dy * width * 1.5, y: neck.y - dx * width * 1.5 },
    ]);
    ctx.closePath();
    ctx.lineWidth = 1 + extra;
    ctx.stroke();
    ctx.fillStyle = stroke;
    ctx.fill();
  }
  ctx.restore();
}

/* ---------- Names, cities, armies ---------- */

function drawPlace(ctx: CanvasRenderingContext2D, scene: WorldScene, id: string, center: Point, crowded: boolean): void {
  const { state, world, camera } = scene;
  const factories = state.factories[id] ?? 0;
  if (!crowded && factories > 0) {
    ctx.save();
    ctx.translate(center.x, center.y);
    ctx.scale(0.62, 0.62);
    drawPattern(ctx, { q: 0, r: 0 }, { x: 0, y: 0 }, terrainLook.city!);
    ctx.restore();
  }
  if (scene.selected === id && !crowded) {
    ctx.beginPath();
    ctx.arc(center.x, center.y, 20, 0, Math.PI * 2);
    strokePencil(ctx, 3.5);
  }

  const size = Math.min(Math.max(LABEL_PIXELS / camera.scale, 12), 19);
  const isGoal = Object.values(world.scenario.goals).flat().includes(id);
  const name = `${isGoal ? '★ ' : ''}${t(`region.${id}`)}`;
  ctx.font = `${factories > 0 ? 750 : 550} ${isGoal ? size * 1.15 : size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const y = center.y - (crowded ? COUNTER / 2 + 9 : factories > 0 ? 17 : -size / 3);
  ctx.strokeStyle = LABEL_HALO;
  ctx.lineWidth = 4;
  ctx.strokeText(name, center.x, y);
  ctx.fillStyle = LABEL;
  ctx.fillText(name, center.x, y);
  drawFactories(ctx, center, crowded ? COUNTER / 2 + 8 : 19, factories);
  const coming = state.training.filter((order) => order.region === id).length;
  if (coming > 0) drawBadge(ctx, { x: center.x + 25, y: center.y + 12 }, `+${coming}`, COLOR.focus);
}

/** One small square for each factory, in rows of six. */
function drawFactories(ctx: CanvasRenderingContext2D, center: Point, below: number, factories: number): void {
  ctx.strokeStyle = LABEL_HALO;
  ctx.fillStyle = LABEL;
  ctx.lineWidth = 2.5;
  for (let i = 0; i < Math.min(factories, 18); i++) {
    const row = Math.floor(i / 6);
    const x = center.x + ((i % 6) - (Math.min(factories - row * 6, 6) - 1) / 2) * 9 - 3;
    const y = center.y + below - 3 + row * 9;
    ctx.strokeRect(x, y, 6, 6);
    ctx.fillRect(x, y, 6, 6);
  }
}

function drawArmy(ctx: CanvasRenderingContext2D, { world, chosen, hungry }: WorldScene, { key, side, units, at }: Stand): void {
  const { unitTypes } = world.rules.battle;
  const ground = units.filter(({ type }) => !unitTypes[type]!.air);
  const wings = units.length - ground.length;
  // The symbol of the type that makes up most of the army's worth.
  const worth = new Map<string, number>();
  for (const { type } of ground.length > 0 ? ground : units) worth.set(type, (worth.get(type) ?? 0) + unitTypes[type]!.cost);
  const [main] = [...worth].toSorted((a, b) => b[1] - a[1])[0]!;
  const sum = (list: readonly CampaignUnit[], pick: (unit: CampaignUnit) => number) => list.reduce((total, unit) => total + pick(unit), 0);
  drawCounter(ctx, at, {
    side,
    nation: (ground[0] ?? units[0]!).nation,
    unitType: main,
    text: String(units.length),
    health: sum(units, ({ hp }) => hp) / sum(units, ({ type }) => unitTypes[type]!.hp),
    order: sum(units, ({ org }) => org) / (100 * units.length),
    pile: units.length,
    selected: units.some(({ id }) => chosen.has(id)),
    spent: false,
  });
  if (ground.length > 0 && wings > 0) drawWings(ctx, at, side, wings);
  if (hungry.has(key)) drawBadge(ctx, { x: at.x + 20, y: at.y - 17 }, '!', COLOR.pencil);
}

/** Where the mark of a battle is: between the attackers and the region they attack. */
export function battleSpot({ stands, shapes }: Pick<WorldScene, 'stands' | 'shapes'>, region: string): Point {
  const { center } = shapes.regions.get(region)!;
  const from = stands.filter(({ next, fighting }) => fighting && next === region).map(({ at }) => at);
  if (from.length === 0) return { x: center.x + 26, y: center.y - 26 };
  const x = from.reduce((sum, at) => sum + at.x, 0) / from.length - center.x;
  const y = from.reduce((sum, at) => sum + at.y, 0) / from.length - center.y;
  const length = Math.max(Math.hypot(x, y), 1);
  return { x: center.x + (x / length) * 36, y: center.y + (y / length) * 36 };
}

/** Green when it goes well for the player, red when it goes badly, with the odds in it. */
function drawBattle(ctx: CanvasRenderingContext2D, scene: WorldScene, region: string): void {
  const { state, player, balances } = scene;
  const balance = balances.get(region);
  if (balance === undefined) return;
  const { attacker, defender } = state.battles[region]!;
  const ours = player === attacker || (player !== null && player !== defender && !areEnemies(state, player, attacker));
  const lean = player === null || ours ? balance : 1 - balance;
  const at = battleSpot(scene, region);
  ctx.beginPath();
  ctx.arc(at.x, at.y, 13, 0, Math.PI * 2);
  ctx.fillStyle = lean > 0.57 ? '#2f6b32' : lean < 0.43 ? '#a3271c' : '#7a5a10';
  ctx.fill();
  ctx.strokeStyle = COLOR.focus;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = COLOR.focus;
  ctx.font = `800 14px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(Math.min(Math.max(Math.round(lean * 100), 1), 99)), at.x, at.y + 1);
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
