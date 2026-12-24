import { sideLook, terrainLook } from '../../data/look';
import type { CampaignState, CampaignUnit, World } from '../core/campaign/types';
import { areEnemies } from '../core/campaign/world';
import type { Hex, Point } from '../core/hex';
import { t } from '../text';
import type { Camera, Rect, Size } from './camera';
import { drawFlash } from './effects';
import { AT_EASE, FONT, PIECE, drawPiece, drawWings, muzzlesOf, type Piece } from './pieces';
import { createLayer, meet } from './layer';
import { COLOR, strokePencil } from './mapView';
import { drawPattern, stampPattern } from './terrain';
import { boxOf, isInside, seenFrom, wayThrough, type RegionShape, type WorldShapes } from './regionShapes';
import { drawGoalLine, drawPlan, drawSectors } from './plans';
import { drawCountries, drawDots, goalCities, isFar } from './overview';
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
  /** Milliseconds that flicker the fire of battles, or null when nothing should move. */
  readonly fire?: number | null;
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
  const far = isFar(camera);
  const seen = { x: -camera.x / camera.scale, y: -camera.y / camera.scale, width: view.width / camera.scale, height: view.height / camera.scale };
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
  land.draw(ctx, scene, pixelRatio, bounds, [shapes, scene.world, far], (layer, pixels, area) => {
    layer.fillStyle = LAND_OUTSIDE;
    layer.fillRect(0, 0, shapes.width, shapes.height);
    for (const [id, shape] of regionsIn(shapes, area)) drawRegion(layer, scene, id, shape, pixels, far);
  });
  politics.draw(ctx, scene, pixelRatio, bounds, [shapes, state.owners, state.wars, state.groups, scene.player, far], (layer, _, area) => {
    const regions = regionsIn(shapes, area);
    drawOwners(layer, state, regions, far);
    drawSectors(layer, state, shapes, scene.player, trace);
    drawFrontLine(layer, state, regions, camera.scale);
  });
  outlineRegion(ctx, shapes, scene.focus, () => {
    ctx.strokeStyle = COLOR.focus;
    ctx.lineWidth = far ? 1.5 / camera.scale : 3;
    ctx.stroke();
  });
  water.draw(ctx, scene, pixelRatio, bounds, [shapes], (layer, pixels) => drawWater(layer, scene, pixels));
  ctx.restore();

  const names = far ? drawCountries(ctx, state, shapes, scene.world, camera) : [];
  // Seen from far away, lines and arrows would be too thin.
  const zoom = far ? 0.5 / camera.scale : 1;
  for (const group of state.groups) {
    if (group.side === scene.player) drawPlan(ctx, state, shapes, group, group.id === scene.group, zoom);
  }
  const shown = scene.stands.filter(({ at }) => meet(seen, { x: at.x - 60, y: at.y - 60, width: 120, height: 120 }));
  for (const stand of far ? scene.stands : [...new Set([...shown, ...scene.stands.filter(({ side }) => side === scene.player)])]) {
    drawOrders(ctx, scene, stand, zoom);
  }
  if (scene.drawn.length > 0) drawGoalLine(ctx, wayThrough(shapes, scene.drawn), COLOR.pencil, true, zoom);
  if (scene.path.length > 1) drawMarch(ctx, wayThrough(shapes, scene.path), zoom);
  if (far) {
    drawDots(ctx, scene, names, pixelRatio);
    return;
  }
  const crowded = new Set(scene.stands.filter(({ next }) => next === null).map(({ region }) => region));
  const goals = goalCities(scene.world);
  for (const [id, { center }] of regionsIn(shapes, seen)) drawPlace(ctx, scene, id, center, crowded.has(id), goals.has(id));
  // Whoever is further down stands in front, and the picked ones before all others.
  const picked = ({ units }: Stand) => units.some(({ id }) => scene.chosen.has(id));
  const pixels = camera.scale * pixelRatio;
  for (const stand of shown.toSorted((a, b) => Number(picked(a)) - Number(picked(b)) || a.at.y - b.at.y)) drawArmy(ctx, scene, stand, pixels);
  for (const id of Object.keys(state.battles)) drawBattle(ctx, scene, id);
}

/** The regions of which something is in an area. */
function regionsIn(shapes: WorldShapes, area: Rect): [string, RegionShape][] {
  return [...shapes.regions].filter(([, shape]) => meet(boxOf(shape), area));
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
  far: boolean,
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
  if (far) {
    ctx.restore();
    return;
  }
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
function drawOwners(
  ctx: CanvasRenderingContext2D, { owners }: CampaignState, regions: readonly (readonly [string, RegionShape])[], far: boolean,
): void {
  ctx.globalAlpha = far ? 0.85 : 0.45;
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
function drawFrontLine(
  ctx: CanvasRenderingContext2D, state: CampaignState, regions: readonly (readonly [string, RegionShape])[], scale: number,
): void {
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
    ctx.lineWidth = Math.max(5, 1.2 / scale);
    ctx.stroke();
    ctx.beginPath();
    for (const { line } of front) trace(ctx, line);
    ctx.lineWidth = Math.max(14, 4 / scale);
    ctx.stroke();
    ctx.strokeStyle = COLOR.focus;
    ctx.lineWidth = Math.max(3, 1.2 / scale);
    ctx.stroke();
    ctx.restore();
  }
}

/** A canvas as big as the one of a context, that draws at the same place. */
function sheetLike(ctx: CanvasRenderingContext2D, scale = 1): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(ctx.canvas.width * scale);
  canvas.height = Math.ceil(ctx.canvas.height * scale);
  const sheet = canvas.getContext('2d')!;
  sheet.setTransform(new DOMMatrix().scale(scale).multiply(ctx.getTransform()));
  return sheet;
}

/** Leaves only what is water, or only what is land, of a sheet that is full of it. */
function cutOut(sheet: CanvasRenderingContext2D, { base, layers, width, height }: WorldShapes, keep: 'land' | 'water'): void {
  sheet.save();
  if (base !== keep) sheet.clearRect(-width, -height, 3 * width, 3 * height);
  for (const { is, shapes } of layers) {
    sheet.globalCompositeOperation = is === keep ? 'source-over' : 'destination-out';
    sheet.beginPath();
    for (const shape of shapes) {
      trace(sheet, shape);
      sheet.closePath();
    }
    sheet.fill();
  }
  sheet.restore();
}

/** The seas go over the land. */
function drawWater(ctx: CanvasRenderingContext2D, { shapes, world, camera }: WorldScene, pixels: number): void {
  const { width, height, layers, regions } = shapes;
  // The coast line first: the water covers its wet half, and the seams between two seas.
  ctx.beginPath();
  for (const { shapes: outlines } of layers) {
    for (const shape of outlines) {
      trace(ctx, shape);
      ctx.closePath();
    }
  }
  ctx.strokeStyle = COAST;
  ctx.lineWidth = Math.max(4, 1.6 / camera.scale);
  ctx.stroke();

  const sea = sheetLike(ctx);
  sea.lineCap = 'round';
  sea.fillStyle = SEA;
  sea.fillRect(0, 0, width, height);
  cutOut(sea, shapes, 'water');
  sea.globalCompositeOperation = 'source-atop';
  drawShallows(sea, shapes, pixels);
  // Sea lanes are only drawn on the water, from one region's middle to the other's.
  sea.beginPath();
  for (const [id, { sea: lanes = [] }] of Object.entries(world.scenario.regions)) {
    for (const to of lanes) {
      const [a, b] = [regions.get(id)!.center, regions.get(to)!.center];
      // One that leaves the map is drawn from both ends.
      const seen = seenFrom(shapes, a, b);
      if (id < to || seen !== b) trace(sea, [a, seen]);
    }
  }
  sea.setLineDash([3, 11]);
  sea.strokeStyle = SEA_LANE;
  sea.lineWidth = camera.scale < 0.3 ? 2.5 : 4;
  // From far away the lanes would only be a haze.
  if (isFar(camera)) sea.globalAlpha = 0.35;
  sea.stroke();
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(sea.canvas, 0, 0);
  ctx.restore();
}

/** The sea gets lighter toward the land: a glow around the shape of everything that is not water. */
function drawShallows(ctx: CanvasRenderingContext2D, shapes: WorldShapes, pixels: number): void {
  // A glow has no fine detail, so a small picture of it will do, and that is much faster.
  const small = Math.min(0.5 / pixels, 1);
  const dry = sheetLike(ctx, small);
  dry.fillRect(0, 0, shapes.width, shapes.height);
  cutOut(dry, shapes, 'land');
  const soft = sheetLike(ctx, small);
  soft.setTransform(1, 0, 0, 1, 0, 0);
  soft.shadowColor = SHALLOWS;
  soft.globalAlpha = 0.75;
  for (const width of [34, 12]) {
    soft.shadowBlur = width * pixels * small;
    soft.drawImage(dry.canvas, 0, 0);
  }
  // Only the glow counts: there is no sea to draw on where the land is.
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(soft.canvas, 0, 0, soft.canvas.width / small, soft.canvas.height / small);
  ctx.restore();
}

function drawMarch(ctx: CanvasRenderingContext2D, points: readonly Point[], zoom: number): void {
  ctx.beginPath();
  trace(ctx, points);
  strokePencil(ctx, 5 * zoom);
  const end = points.at(-1)!;
  ctx.beginPath();
  ctx.arc(end.x, end.y, 9 * zoom, 0, Math.PI * 2);
  strokePencil(ctx, 2 * zoom);
  ctx.fillStyle = COLOR.pencil;
  ctx.fill();
}

/** Where a stand is going: every attack, and the marches of the player's own side. */
function drawOrders(ctx: CanvasRenderingContext2D, scene: WorldScene, stand: Stand, zoom: number): void {
  const { shapes, player, chosen } = scene;
  if (stand.next === null || !(stand.fighting || stand.side === player)) return;
  const picked = stand.units.some(({ id }) => chosen.has(id));
  if (zoom > 1 && !picked) return;
  const longest = stand.units.reduce((a, b) => (b.path.length > a.path.length ? b : a));
  const steps = stand.fighting ? [stand.next] : longest.path;
  const points = wayThrough(shapes, steps, stand.at);
  drawArrow(ctx, points, picked ? COLOR.pencil : sideLook[stand.side]!.color, (stand.fighting ? 9 : 5) * zoom, !stand.fighting);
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

function drawPlace(ctx: CanvasRenderingContext2D, scene: WorldScene, id: string, center: Point, crowded: boolean, isGoal: boolean): void {
  const { state, camera } = scene;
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
  const name = `${isGoal ? '★ ' : ''}${t(`region.${id}`)}`;
  ctx.font = `${factories > 0 ? 750 : 550} ${isGoal ? size * 1.15 : size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const y = center.y - (crowded ? PIECE / 2 + 7 : factories > 0 ? 17 : -size / 3);
  ctx.strokeStyle = LABEL_HALO;
  ctx.lineWidth = 4;
  ctx.strokeText(name, center.x, y);
  ctx.fillStyle = LABEL;
  ctx.fillText(name, center.x, y);
  drawFactories(ctx, center, crowded ? PIECE / 2 + 15 : 19, factories);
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

/** How much larger pieces are drawn than the map would have them, so that they can still be told apart. */
export const pieceSize = (scale: number): number => Math.min(Math.max((0.9 / scale) ** 0.65, 1), 1.55);

/** An army as a piece: the model of the type that makes up most of its worth, and how strong all of it is. */
export function pieceOf({ world, chosen }: Pick<WorldScene, 'world' | 'chosen'>, { units, side, atSea, heading, step }: Stand): Piece {
  const { unitTypes } = world.rules.battle;
  const ground = units.filter(({ type }) => !unitTypes[type]!.air);
  const worth = new Map<string, number>();
  for (const { type } of ground.length > 0 ? ground : units) worth.set(type, (worth.get(type) ?? 0) + unitTypes[type]!.cost);
  const [main] = [...worth].toSorted((a, b) => b[1] - a[1])[0]!;
  const sum = (list: readonly CampaignUnit[], pick: (unit: CampaignUnit) => number) => list.reduce((total, unit) => total + pick(unit), 0);
  return {
    side,
    // The country that the model is from
    nation: (units.find(({ type }) => type === main) ?? units[0]!).nation,
    model: atSea ? 'ship' : main,
    pose: step,
    heading,
    text: String(units.length),
    health: sum(units, ({ hp }) => hp) / sum(units, ({ type }) => unitTypes[type]!.hp),
    order: sum(units, ({ org }) => org) / (100 * units.length),
    pile: units.length,
    selected: units.some(({ id }) => chosen.has(id)),
  };
}

function drawArmy(ctx: CanvasRenderingContext2D, scene: WorldScene, stand: Stand, pixels: number): void {
  const { key, side, units, at } = stand;
  const { unitTypes } = scene.world.rules.battle;
  const wings = units.filter(({ type }) => unitTypes[type]!.air);
  const size = pieceSize(scene.camera.scale);
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(size, size);
  const middle = { x: 0, y: 0 };
  const piece = pieceOf(scene, stand);
  drawPiece(ctx, middle, piece, pixels * size);
  if (stand.fighting && scene.fire != null && !stand.atSea) drawFire(ctx, piece, key, scene.fire);
  if (wings.length > 0 && wings.length < units.length) drawWings(ctx, middle, side, wings[0]!.nation, wings.length, pixels * size);
  if (scene.hungry.has(key)) drawBadge(ctx, { x: 20, y: -13 }, '!', COLOR.pencil);
  ctx.restore();
}

/** Now and then the muzzles of an army that attacks flash. */
function drawFire(ctx: CanvasRenderingContext2D, { model, nation, side, heading }: Piece, key: string, now: number): void {
  const beat = 520 + (key.length % 5) * 90;
  const age = (now + key.charCodeAt(0) * 37) % beat;
  if (age > 90) return;
  const muzzles = muzzlesOf(model, nation ?? side, heading ?? AT_EASE);
  drawFlash(ctx, muzzles[Math.floor((now / beat) % muzzles.length)]!, heading ?? AT_EASE, 5.5, 1 - age / 90);
}

/** Where the mark of a battle is: between the attackers and the region they attack. */
export function battleSpot({ stands, shapes }: Pick<WorldScene, 'stands' | 'shapes'>, region: string): Point {
  const { center } = shapes.regions.get(region)!;
  const from = stands.filter(({ next, fighting }) => fighting && next === region).map(({ at }) => seenFrom(shapes, center, at));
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
