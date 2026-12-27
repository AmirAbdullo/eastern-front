import { provinceFacts } from '../../data/map/provinces';
import { groundLook, sideLook, terrainLook } from '../../data/look';
import { laneLook, laneRim } from '../../data/lensLook';
import { laneKind, lensFor, type Lens } from './lens';
import type { MapMode } from './mapMode';
import type { CampaignState, CampaignUnit, World } from '../core/campaign/types';
import { areEnemies } from '../core/campaign/world';
import type { Point } from '../core/hex';
import { t } from '../text';
import { beside, toScreen, type Camera, type Rect, type Size } from './camera';
import { badgesOf, WINGS_HIGH, WINGS_WIDE } from './badges';
import { looseStands, shownFar } from './banners';
import { drawFlash } from './effects';
import { placeName } from './placeNames';
import { AT_EASE, FONT, PIECE, drawCounter, muzzlesOf, outlineOf, plateIn, smallOutlineOf, type Piece } from './pieces';
import { createLayer, meet, sharedArea } from './layer';
import { COLOR, strokePencil } from './mapView';
import { drawPattern, stampPattern } from './terrain';
import { boundsOf, boxOf, seenFrom, wayThrough, type ProvinceShape, type WorldShapes } from './regionShapes';
import { trace, traceRings } from './trace';
import { convoysOf, isMain, markShare, starSize, starsOf, veteransOf, type StarSize } from './marks';
import { marksIn, type Places } from './markPlaces';
import { drawBase, drawStar, MARKS } from './markSigns';
import { armyRoom, badgeSpot, drawBadges, drawGoalLine, drawPlan, drawSectors, evened, marchesOf, placeBadges } from './plans';
import { DOT_REACH, DOTS_ONLY, drawCountries, drawDots, FAR, goalCities, isFar, modelsFor, SMALL } from './overview';
import { gather, pieceSize, type Counter, type Stand } from './stands';
import type { When } from './when';

export { pieceSize };

/** Everything one frame of the campaign map needs. Drawing never changes any of it. */
export interface WorldScene {
  readonly state: CampaignState;
  readonly world: World;
  readonly shapes: WorldShapes;
  readonly camera: Camera;
  readonly view: Size;
  /** For the seasons and the light. */
  readonly when: When;
  /** Everything that stands or marches on the map. */
  readonly stands: readonly Stand[];
  /** The side the person plays. Its marches show, and battles are colored by how they go for it. */
  readonly player: string | null;
  /** The picked province, and the picked units. */
  readonly selected: string | null;
  readonly chosen: ReadonlySet<string>;
  /** The picked army, and the provinces of what is being drawn for it. */
  readonly group: string | null;
  readonly drawn: readonly string[];
  /** The way the picked units would take to the province under the cursor. */
  readonly path: readonly string[];
  /** The province under the mouse or the keyboard cursor. */
  readonly focus: string | null;
  /** Keys of the stands that get no supply. */
  readonly hungry: ReadonlySet<string>;
  /** How each battle leans, from 0 to 1 for the attackers. */
  readonly balances: ReadonlyMap<string, number>;
  /** Milliseconds that flicker the fire of battles, or null when nothing should move. */
  readonly fire?: number | null;
  /** What the colors of the land say. Without it, who holds what. */
  readonly mode?: MapMode;
}

const LAND_OUTSIDE = '#aaa78f';
const BORDER = 'rgba(70, 52, 28, 0.6)';
const BORDER_OUTSIDE = 'rgba(90, 84, 62, 0.55)';
const RIVER = '#5f93ab';
const BANK = 'rgba(233, 232, 205, 0.55)';
const SEA = '#5f93ab';
const SHALLOWS = '#b9dbe0';
const land = createLayer();
const politics = createLayer();
const water = createLayer();
const SEA_LANE = 'rgba(255, 255, 255, 0.75)';
const COAST = 'rgba(40, 62, 70, 0.75)';
const LABEL = '#23281b';
const LABEL_ABROAD = 'rgba(66, 62, 44, 0.75)';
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
  const lens = lensFor(scene);
  land.draw(ctx, scene, pixelRatio, bounds, [shapes, scene.world, far], (layer, pixels, area) => {
    drawGround(layer, shapes, area, pixels, far);
    drawOutside(layer, shapes, area, camera.scale);
  });
  politics.draw(ctx, scene, pixelRatio, bounds, [shapes, state.holders, state.homes, state.wars, state.groups, scene.player, far, lens], (layer, _, area) => {
    const provinces = provincesIn(shapes, area);
    drawOwners(layer, state, provinces, camera.scale, lens);
    drawSectors(layer, state, shapes, scene.player);
    drawFrontLine(layer, state, provinces, camera.scale);
  });
  for (const [id, color] of [[scene.focus, COLOR.focus], [scene.selected, COLOR.pencil]] as const) {
    if (id === null) continue;
    const province = shapes.provinces.get(id)!;
    // The province, and thinner the state around it
    for (const [{ outline }, width] of [[shapes.regions.get(province.region)!, 1.2], [province, 3]] as const) {
      ctx.beginPath();
      traceRings(ctx, outline);
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(width, (width * 0.6) / camera.scale);
      ctx.stroke();
    }
  }
  const lanes = lens?.mode === 'naval' ? lens : null;
  water.draw(ctx, scene, pixelRatio, bounds, [shapes, far, lanes, convoysOf(state, scene.world, shapes), scene.mode], (layer, pixels, area) => drawWater(layer, scene, pixels, area, lanes));
  ctx.restore();

  // Seen from far away, lines and arrows would be too thin.
  const zoom = far ? 0.5 / camera.scale : 1;
  placeBadges(scene, countersOn(scene), marksOn(scene));
  for (const group of state.groups) {
    if (group.side === scene.player) drawPlan(ctx, state, shapes, group, zoom);
  }
  for (const { side, points, picked, attacks } of marchesOf(scene, far)) {
    drawArrow(ctx, points, picked ? COLOR.pencil : sideLook[side]!.color, (attacks !== null ? 9 : 3.5) * zoom, attacks === null);
  }
  if (scene.drawn.length > 0) drawGoalLine(ctx, evened(wayThrough(shapes, scene.drawn)), COLOR.pencil, true, zoom);
  if (scene.path.length > 1) drawMarch(ctx, evened(wayThrough(shapes, scene.path)), zoom);
  if (far) {
    // The names stand on top of the dots, and the models beside the names.
    const names = drawCountries(ctx, scene, false);
    drawMarks(ctx, scene, [...names, ...countersOn(scene)]);
    drawDots(ctx, scene, names, pixelRatio);
    drawCountries(ctx, scene);
    drawBadges(ctx, scene);
    return;
  }
  const counters = gather(scene.stands, camera.scale);
  const shown = counters.filter(({ at }) => meet(seen, { x: at.x - 60, y: at.y - 60, width: 120, height: 120 }));
  const crowded = new Set(counters.filter(({ next }) => next === null).map(({ province }) => province));
  const goals = goalCities(scene.world);
  const cities = provincesIn(shapes, seen).filter(([id, { region }]) => id === region);
  // Names that would cover others stay away: those of the smallest places first.
  const written: Rect[] = shown.map(({ at }) => outlineOf(at, pieceSize(camera.scale)));
  const weight = (id: string) => (goals.has(id) ? 100 : 0) + (crowded.has(id) ? 50 : 0) + (state.factories[id] ?? 0);
  for (const [id, shape] of cities.toSorted(([a], [b]) => weight(b) - weight(a))) drawPlace(ctx, scene, id, shape, crowded.has(id), goals.has(id), written);
  drawAbroad(ctx, scene, seen, written);
  drawMarks(ctx, scene, written);
  // Whoever is further down stands in front, and the picked ones before all others.
  const picked = ({ units }: Counter) => units.some(({ id }) => scene.chosen.has(id));
  const pixels = camera.scale * pixelRatio;
  // Under all counters, or how many planes one has would be read as the number of another one.
  for (const stand of shown) drawAirWings(ctx, scene, stand);
  for (const stand of shown.toSorted((a, b) => Number(picked(a)) - Number(picked(b)) || a.at.y - b.at.y)) drawArmy(ctx, scene, stand, pixels);
  drawBadges(ctx, scene);
  for (const [id, at] of battleMarks(scene)) drawBattle(ctx, scene, id, at);
}

/** The provinces of which something is in an area. */
function provincesIn(shapes: WorldShapes, area: Rect): [string, ProvinceShape][] {
  return [...shapes.provinces].filter(([, shape]) => meet(boxOf(shape), area));
}

/* ---------- Land ---------- */

/** Map units to a pixel of the picture that has the colors of the ground, and between two clumps of trees or hills. */
const WASH = 16;
const STEP = 30;

const washes = new WeakMap<WorldShapes, HTMLCanvasElement>();

/** A color like #aabbcc the way pictures keep it: opaque, then blue, green and red. */
function pixelOf(color: string): number {
  const rgb = parseInt(color.slice(1), 16);
  return (0xff000000 | ((rgb & 0xff) << 16) | (rgb & 0xff00) | (rgb >> 16)) >>> 0;
}

/** A small picture of the whole map, green where there are forests and yellow in the desert. Drawn large, its colors run into each other. */
function washOf({ width, height, groundAt }: WorldShapes): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width / WASH);
  canvas.height = Math.ceil(height / WASH);
  const ctx = canvas.getContext('2d')!;
  const picture = ctx.createImageData(canvas.width, canvas.height);
  const colors = new Uint32Array(picture.data.buffer);
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const ground = groundAt({ x: (x + 0.5) * WASH, y: (y + 0.5) * WASH });
      colors[y * canvas.width + x] = pixelOf(groundLook[ground === 'water' ? 'plains' : ground].ground);
    }
  }
  ctx.putImageData(picture, 0, 0);
  return canvas;
}

/** What the land is like, with trees, hills and mountains where they really are. */
function drawGround(ctx: CanvasRenderingContext2D, shapes: WorldShapes, area: Rect, pixels: number, far: boolean): void {
  let wash = washes.get(shapes);
  if (!wash) washes.set(shapes, (wash = washOf(shapes)));
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(wash, 0, 0, wash.width * WASH, wash.height * WASH);
  if (far) return;
  const middles = provincesIn(shapes, area).map(([, { center }]) => center);
  const [firstRow, firstCol] = [Math.floor(area.y / STEP / 0.8) - 1, Math.floor(area.x / STEP) - 1];
  for (let row = firstRow; row * STEP * 0.8 < area.y + area.height + STEP; row++) {
    // Under a counter and a name, trees would only make a mess.
    const y = row * STEP * 0.8;
    const close = middles.filter((middle) => y - middle.y > -40 && y - middle.y < 26);
    for (let col = firstCol; col * STEP < area.x + area.width + STEP; col++) {
      const x = col * STEP + (row % 2 ? STEP / 2 : 0);
      const ground = shapes.groundAt({ x, y });
      if (ground === 'water' || close.some((middle) => Math.abs(x - middle.x) < 32)) continue;
      const look = groundLook[ground];
      ctx.globalAlpha = look.pattern === 'fields' ? 0.4 : 1;
      stampPattern(ctx, { q: col, r: row }, { x, y }, look, 0.5, pixels);
    }
  }
  ctx.globalAlpha = 1;
}

/** Lands that are not in the war, pale, with the borders of their countries. */
function drawOutside(ctx: CanvasRenderingContext2D, { outside, outsideBorders }: WorldShapes, area: Rect, scale: number): void {
  ctx.fillStyle = LAND_OUTSIDE;
  ctx.globalAlpha = 0.72;
  for (const rings of outside) {
    ctx.beginPath();
    traceRings(ctx, rings.filter((ring) => meet(boundsOf(ring), area)));
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.beginPath();
  for (const line of outsideBorders) if (meet(boundsOf(line), area)) trace(ctx, line);
  ctx.strokeStyle = BORDER_OUTSIDE;
  ctx.lineWidth = Math.max(2.4, 1 / scale);
  ctx.stroke();
}

const stripes = new Map<string, HTMLCanvasElement>();

/** A tile with a slanted stripe in a color, to be repeated. */
function stripeOf(color: string): HTMLCanvasElement {
  let tile = stripes.get(color);
  if (!tile) {
    stripes.set(color, (tile = document.createElement('canvas')));
    tile.width = tile.height = 12;
    const ctx = tile.getContext('2d')!;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.4;
    for (const x of [-12, 0, 12]) trace(ctx, [{ x: x - 2, y: 14 }, { x: x + 14, y: -2 }]);
    ctx.stroke();
  }
  return tile;
}

/** Every side's land in its color, over the ground, with stripes where it belongs to another country. Or what another map mode says. */
function drawOwners(
  ctx: CanvasRenderingContext2D, { holders, homes }: CampaignState, provinces: readonly (readonly [string, ProvinceShape])[], scale: number, lens: Lens | null,
): void {
  const far = isFar({ scale });
  const strength = far ? 0.85 : 0.45;
  for (const [id, { outline, region }] of provinces) {
    ctx.beginPath();
    traceRings(ctx, outline);
    const paint = lens?.paints.get(id);
    ctx.globalAlpha = paint ? paint.share * (far ? 0.95 : 0.8) : strength;
    ctx.fillStyle = paint?.color ?? sideLook[holders[id]!]!.land;
    ctx.fill();
    if (paint) continue;
    const home = homes[region]!;
    if (home === holders[id]) continue;
    const pattern = ctx.createPattern(stripeOf(sideLook[home]!.color), 'repeat')!;
    pattern.setTransform(new DOMMatrix().scale(1 / scale));
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = pattern;
    ctx.fill();
  }
  // Borders of states show from everywhere, those of provinces only close up.
  ctx.strokeStyle = BORDER;
  for (const states of far ? [true] : [false, true]) {
    ctx.beginPath();
    for (const [id, { borders, region }] of provinces) {
      for (const { to, line, dry } of borders) {
        if (dry && (to === null || id < to) && (to === null || provinceFacts[to]!.region !== region) === states) trace(ctx, line);
      }
    }
    ctx.globalAlpha = states ? 1 : 0.7;
    ctx.lineWidth = states ? Math.max(2.4, 0.9 / scale) : 1;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** Where enemies meet: a white line, edged in each side's color. Other borders only get the color. */
function drawFrontLine(
  ctx: CanvasRenderingContext2D, state: CampaignState, provinces: readonly (readonly [string, ProvinceShape])[], scale: number,
): void {
  const { holders } = state;
  for (const [id, { borders, outline }] of provinces) {
    const abroad = borders.filter(({ to, dry }) => dry && (to === null || holders[to] !== holders[id]));
    if (abroad.length === 0) continue;
    const front = abroad.filter(({ to }) => to !== null && areEnemies(state, holders[id]!, holders[to]!));
    ctx.save();
    ctx.beginPath();
    traceRings(ctx, outline);
    ctx.clip();
    ctx.strokeStyle = sideLook[holders[id]!]!.color;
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
function cutOut(sheet: CanvasRenderingContext2D, { layers, width, height }: WorldShapes, keep: 'land' | 'water', area: Rect): void {
  sheet.save();
  if (keep === 'land') sheet.clearRect(-width, -height, 3 * width, 3 * height);
  for (const { is, shapes } of layers) {
    sheet.globalCompositeOperation = is === keep ? 'source-over' : 'destination-out';
    sheet.beginPath();
    traceRings(sheet, shapes.filter((shape) => meet(boundsOf(shape), area)));
    sheet.fill();
  }
  sheet.restore();
}

/** Rivers this small only show close up. */
const BROOK = 6;

/** Rivers, wider the bigger they are, with a light bank so that they show on every color. */
function drawRivers(ctx: CanvasRenderingContext2D, { rivers }: WorldShapes, area: Rect, scale: number, far: boolean): void {
  const shown = rivers.filter(({ rank, line }) => (rank < (far ? BROOK : scale < CLOSE * 0.7 ? BROOK + 1 : 99)) && meet(boundsOf(line), area));
  const widthOf = (rank: number) => Math.max(5.4 - rank * 0.55, (far ? 1.7 : 2.2 - rank * 0.12) / scale) * (far ? Math.min(scale / 0.12, 1) : 1);
  for (const bank of [true, false]) {
    if (bank && far) continue;
    for (const { rank, line } of shown) {
      ctx.beginPath();
      trace(ctx, line);
      ctx.strokeStyle = bank ? BANK : RIVER;
      ctx.lineWidth = widthOf(rank) + (bank ? 1.8 : 0);
      ctx.stroke();
    }
  }
}

/** The seas go over the land. */
function drawWater(ctx: CanvasRenderingContext2D, scene: WorldScene, pixels: number, area: Rect, lens: Lens | null): void {
  const { shapes, world, camera } = scene;
  const { width, height, layers, provinces } = shapes;
  drawRivers(ctx, shapes, area, camera.scale, isFar(camera));
  // The coast line next: the water covers its wet half.
  ctx.beginPath();
  for (const { shapes: outlines } of layers) traceRings(ctx, outlines.filter((shape) => meet(boundsOf(shape), area)));
  ctx.strokeStyle = COAST;
  ctx.lineWidth = isFar(camera) ? 1.3 / camera.scale : 3.2;
  ctx.stroke();

  const sea = sheetLike(ctx);
  sea.lineCap = 'round';
  sea.fillStyle = SEA;
  sea.fillRect(0, 0, width, height);
  cutOut(sea, shapes, 'water', area);
  sea.globalCompositeOperation = 'source-atop';
  drawShallows(sea, shapes, pixels, area);
  // Sea lanes are only drawn on the water, from one province's middle to the other's.
  for (const kind of lens ? (['others', 'enemy', 'own'] as const) : [null]) {
    sea.beginPath();
    for (const [id, { sea: lanes = [] }] of Object.entries(world.scenario.provinces)) {
      for (const to of lanes) {
        if (lens && laneKind(lens, id, to) !== kind) continue;
        const [a, b] = [provinces.get(id)!.center, provinces.get(to)!.center];
        // One that leaves the map is drawn from both ends.
        const seen = seenFrom(shapes, a, b);
        if (id < to || seen !== b) trace(sea, [a, seen]);
      }
    }
    if (kind) {
      const wide = Math.max(3, 1.6 / camera.scale);
      sea.strokeStyle = laneRim;
      sea.lineWidth = wide * 2.2;
      sea.stroke();
      sea.setLineDash([wide * 4, wide * 2.5]);
      sea.strokeStyle = laneLook[kind];
      sea.lineWidth = wide;
      sea.stroke();
      sea.setLineDash([]);
      continue;
    }
    sea.setLineDash([3, 11]);
    sea.strokeStyle = SEA_LANE;
    sea.lineWidth = camera.scale < 0.3 ? 2.5 : 4;
    // From far away the lanes would only be a haze.
    if (isFar(camera)) sea.globalAlpha = 0.35;
    sea.stroke();
  }
  drawConvoys(sea, scene);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(sea.canvas, 0, 0);
  ctx.restore();
}

/** The sea gets lighter toward the land: a glow around the shape of everything that is not water. */
function drawShallows(ctx: CanvasRenderingContext2D, shapes: WorldShapes, pixels: number, area: Rect): void {
  // A glow has no fine detail, so a small picture of it will do, and that is much faster.
  const small = Math.min(0.5 / pixels, 1);
  const dry = sheetLike(ctx, small);
  cutOut(dry, shapes, 'land', area);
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

/** Farther than this from where the armies stand, a city has its name for itself. */
const APART = 30;

/** The mark of a town: its star, as large on the screen at every zoom, or a dot where there are no victory points. */
function drawDot(ctx: CanvasRenderingContext2D, { x, y }: Point, star: StarSize, isGoal: boolean, radius: number, scale: number): void {
  if (star > 0 || isGoal) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1 / scale, 1 / scale);
    drawStar(ctx, star, isGoal);
    ctx.restore();
    return;
  }
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = LABEL_HALO;
  ctx.fill();
  ctx.strokeStyle = LABEL;
  ctx.lineWidth = radius * 0.53;
  ctx.stroke();
}

/** Lanes that somebody uses, as dashes in the color of the side. Here they stand still, because the picture of the sea is kept. */
function drawConvoys(ctx: CanvasRenderingContext2D, { state, world, shapes, camera: { scale }, mode = 'political' }: WorldScene): void {
  const shown = markShare('convoy', mode, scale);
  if (shown === 0) return;
  const size = (isMain('convoy', mode) ? 1.25 : 1) / scale;
  ctx.save();
  ctx.lineCap = 'butt';
  for (const { lane: { from, to }, side, forward } of convoysOf(state, world, shapes)) {
    ctx.beginPath();
    trace(ctx, forward ? [from, to] : [to, from]);
    for (const [color, width, alpha, dash] of [['#f4f1de', 4, 0.5, []], [sideLook[side]!.color, 2.4, 1, [9 * size, 6 * size]]] as const) {
      ctx.setLineDash(dash);
      ctx.globalAlpha = alpha * shown;
      ctx.strokeStyle = color;
      ctx.lineWidth = width * size;
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Where the marks of each map were, or they would hop about. */
const lastPlaces = new WeakMap<WorldShapes, Places>();

/** Ports, fortresses, air bases and whose sea it is, where `taken` leaves room for them, in map units. */
function drawMarks(ctx: CanvasRenderingContext2D, scene: WorldScene, taken: readonly Rect[]): void {
  const { state, shapes, player, camera } = scene;
  const { scale } = camera;
  const numbers = state.groups.flatMap((group) => {
    const spot = group.side === player && badgeSpot(state, shapes, group);
    return spot ? [armyRoom(shapes, group, spot, scale)] : [];
  });
  const rooms = [...taken, ...marksOn(scene), ...numbers].map(({ x, y, width, height }) => ({ ...toScreen(camera, { x, y }), width: width * scale, height: height * scale }));
  const { marks, places } = marksIn(scene, rooms, lastPlaces.get(shapes) ?? new Map());
  lastPlaces.set(shapes, places);
  for (const { at, dx, dy, alpha, paint } of marks) {
    ctx.save();
    ctx.translate(at.x + dx / scale, at.y + dy / scale);
    ctx.scale(1 / scale, 1 / scale);
    ctx.globalAlpha = alpha;
    paint(ctx);
    ctx.restore();
  }
}

function drawPlace(ctx: CanvasRenderingContext2D, scene: WorldScene, id: string, shape: ProvinceShape, crowded: boolean, isGoal: boolean, names: Rect[]): void {
  const { state, camera } = scene;
  const factories = state.factories[id] ?? 0;
  const apart = Math.hypot(shape.town.x - shape.center.x, shape.town.y - shape.center.y) > APART;
  const center = apart ? shape.town : shape.center;
  if (apart) crowded = false;
  if (!crowded && factories > 0) {
    ctx.save();
    ctx.translate(center.x, center.y);
    ctx.scale(0.62, 0.62);
    drawPattern(ctx, { q: 0, r: 0 }, { x: 0, y: 0 }, terrainLook.city!);
    ctx.restore();
  } else if (!crowded) {
    drawDot(ctx, shape.town, starSize(scene.world.scenario.provinces[id]?.points), isGoal, 3, camera.scale);
  }
  if (scene.selected === id && !crowded) {
    ctx.beginPath();
    ctx.arc(center.x, center.y, 20, 0, Math.PI * 2);
    strokePencil(ctx, 3.5);
  }

  const size = Math.min(Math.max(LABEL_PIXELS / camera.scale, 12), 19);
  const name = `${isGoal ? '★ ' : ''}${placeName(id)}`;
  ctx.font = `${factories > 0 ? 750 : 550} ${isGoal ? size * 1.15 : size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const { y: top, height } = outlineOf({ x: 0, y: 0 }, pieceSize(camera.scale));
  const foot = crowded ? top + height + 5 : 19;
  const above = center.y - (crowded ? PIECE / 2 + 7 : factories > 0 ? 17 : 8);
  // Above the place or, when that is taken, below its factories
  const below = center.y + foot + Math.ceil(Math.min(factories, 18) / 6) * 9 + size * 0.7;
  const write = (way: number, always = false) => writeName(ctx, name, { x: center.x, y: way }, size, names, always);
  const y = write(above) ? above : factories > 0 && write(below) ? below : (isGoal || scene.selected === id) && write(above, true) ? above : null;
  if (y !== null) {
    ctx.strokeStyle = LABEL_HALO;
    ctx.lineWidth = 4;
    ctx.strokeText(name, center.x, y);
    ctx.fillStyle = LABEL;
    ctx.fillText(name, center.x, y);
  }
  drawFactories(ctx, center, foot, factories);
  const coming = state.training.filter((order) => order.region === id).length;
  if (coming > 0) drawBadge(ctx, { x: center.x + 25, y: center.y + 12 }, `+${coming}`, COLOR.focus);
}

/** Takes the room for a name, or says that there is none. Some have to be there anyway. */
function writeName(ctx: CanvasRenderingContext2D, name: string, at: Point, size: number, names: Rect[], always = false): boolean {
  const width = ctx.measureText(name).width;
  const box = { x: at.x - width / 2, y: at.y - size * 0.8, width, height: size };
  if (!always && names.some((other) => meet(other, box))) return false;
  names.push(box);
  return true;
}

/** From these zooms on there is room for the towns that matter, and for all of them. */
const [CLOSE, CLOSER] = [0.95, 1.35];

/** Countries that are not in the campaign, and close up the places where something happened that people still know. */
function drawAbroad(ctx: CanvasRenderingContext2D, { world, shapes, camera }: WorldScene, seen: Rect, names: Rect[]): void {
  const isSeen = ({ at }: { readonly at: Point }) => at.x > seen.x && at.x < seen.x + seen.width && at.y > seen.y && at.y < seen.y + seen.height;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = LABEL_ABROAD;
  const large = Math.min(Math.max(15 / camera.scale, 15), 26);
  ctx.font = `600 ${large}px ${FONT}`;
  for (const { country, at } of shapes.abroad.filter((land) => land.country in sideLook && isSeen(land))) {
    const name = t(`side.${country}`);
    if (writeName(ctx, name, at, large, names)) ctx.fillText(name, at.x, at.y);
  }
  if (camera.scale < CLOSE) return;
  const small = LABEL_PIXELS * 0.92 / Math.max(camera.scale, 1.1);
  ctx.font = `italic 550 ${small}px ${FONT}`;
  const starAt = starsOf(world, shapes);
  for (const { name, at } of shapes.towns.filter((town) => (town.important || camera.scale > CLOSER) && isSeen(town))) {
    if (!writeName(ctx, name, { x: at.x, y: at.y - 5 }, small, names)) continue;
    drawDot(ctx, at, starAt(at), false, 1.9, camera.scale);
    ctx.fillStyle = LABEL;
    ctx.strokeStyle = LABEL_HALO;
    ctx.lineWidth = 3;
    ctx.strokeText(name, at.x, at.y - 5);
    ctx.fillText(name, at.x, at.y - 5);
  }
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

/** An army as a piece: the model of the type that makes up most of its worth, and how strong all of it is. */
export function pieceOf({ world, chosen, state }: Pick<WorldScene, 'world' | 'chosen' | 'state'>, { units, side, atSea, heading, step }: Stand): Piece {
  let facts = known.get(units);
  if (!facts) known.set(units, (facts = factsOf(world, units)));
  const { main, nation, text, health, order } = facts;
  return {
    side, nation, text, health, order, heading, model: atSea ? 'ship' : main, pose: step, pile: units.length,
    kind: main, pips: veteransOf(state, world, side),
    selected: chosen.size > 0 && units.some(({ id }) => chosen.has(id)),
  };
}

/** What the units of an army come to. Between two ticks it is the same for each picture. */
interface Facts {
  /** The type that makes up most of its worth, and the country that this model is from. */
  readonly main: string;
  readonly nation: string;
  readonly text: string;
  readonly health: number;
  readonly order: number;
}

const known = new WeakMap<readonly CampaignUnit[], Facts>();

function factsOf(world: World, units: readonly CampaignUnit[]): Facts {
  const { unitTypes } = world.rules.battle;
  const ground = units.filter(({ type }) => !unitTypes[type]!.air);
  const worth = new Map<string, number>();
  for (const { type } of ground.length > 0 ? ground : units) worth.set(type, (worth.get(type) ?? 0) + unitTypes[type]!.cost);
  const [main] = [...worth].toSorted((a, b) => b[1] - a[1])[0]!;
  const sum = (list: readonly CampaignUnit[], pick: (unit: CampaignUnit) => number) => list.reduce((total, unit) => total + pick(unit), 0);
  return {
    main,
    nation: (units.find(({ type }) => type === main) ?? units[0]!).nation,
    text: String(units.length),
    health: sum(units, ({ hp }) => hp) / sum(units, ({ type }) => unitTypes[type]!.hp),
    order: sum(units, ({ org }) => org) / (100 * units.length),
  };
}

const flying = new WeakMap<readonly CampaignUnit[], readonly CampaignUnit[]>();

/** The air wings that show beside a counter: those of an army that also has others. */
export function wingsOf({ world }: Pick<WorldScene, 'world'>, { units }: Counter): readonly CampaignUnit[] {
  let wings = flying.get(units);
  if (!wings) {
    wings = units.filter(({ type }) => world.rules.battle.unitTypes[type]!.air);
    if (wings.length === units.length) wings = [];
    flying.set(units, wings);
  }
  return wings;
}

/** A counter as it was drawn, for clicks on it: where each of its parts is, in map units. */
export interface SeenCounter {
  readonly counter: Counter;
  /** Where it stands on the map in this picture, which is not yet `counter.at` while it slides there. */
  readonly at: Point;
  /** The first one is its sign, which lies above the models of all others. */
  readonly parts: () => readonly Rect[];
}

const seen = new WeakMap<readonly Stand[], { readonly scale: number; readonly counters: readonly SeenCounter[] }>();

/** Whoever draws the counters says where they are, from the one at the back to the one in front. */
export function keepSeen(stands: readonly Stand[], scale: number, counters: readonly SeenCounter[]): void {
  seen.set(stands, { scale, counters });
}

/** A click so close to a counter still counts, in pixels. */
const CLOSE_TO = 2;

/**
 * The counter that is seen at a point of the map: of those that lie on each other, the one in front. From far away there are dots
 * as well. They are small, so whatever is closest counts, and the player's own come first.
 */
export function counterAt(stands: readonly Stand[], point: Point, camera: Camera, player: string | null): Counter | null {
  const { scale } = camera;
  const drawn = seen.get(stands);
  const all = gather(isFar({ scale }) ? shownFar(stands) : stands, scale);
  const isIn = (spot: Point, { x, y, width, height }: Rect, rim = 0): boolean =>
    spot.x > x - rim && spot.y > y - rim && spot.x < x + width + rim && spot.y < y + height + rim;
  const inFront = (counters: readonly SeenCounter[]) => {
    const list = counters.map(({ counter, at, parts }) => ({ counter, spot: beside(camera, point, at), parts }));
    return list.findLast(({ spot, parts }) => isIn(spot, parts()[0]!)) ?? list.findLast(({ spot, parts }) => parts().some((box) => isIn(spot, box)))
      ?? list.findLast(({ spot, parts }) => parts().some((box) => isIn(spot, box, CLOSE_TO / scale)));
  };
  const front = drawn?.scale === scale ? inFront(drawn.counters)?.counter
    : isFar({ scale }) ? undefined : all.toSorted((a, b) => a.at.y - b.at.y).findLast(({ at }) => isIn(beside(camera, point, at), outlineOf(at, pieceSize(scale)), CLOSE_TO / scale));
  if (front || !isFar({ scale })) return front ?? null;
  const away = ({ at }: Counter) => {
    const spot = beside(camera, point, at);
    return Math.hypot(at.x - spot.x, at.y - spot.y);
  };
  const [dot] = all.filter((counter) => away(counter) < DOT_REACH / scale)
    .toSorted((a, b) => Number(b.side === player) - Number(a.side === player) || away(a) - away(b));
  return dot ?? null;
}

function drawAirWings(ctx: CanvasRenderingContext2D, scene: WorldScene, stand: Counter): void {
  const wings = wingsOf(scene, stand);
  if (wings.length === 0) return;
  const size = pieceSize(scene.camera.scale);
  ctx.save();
  ctx.translate(stand.at.x, stand.at.y);
  ctx.scale(size, size);
  ctx.translate(-15, -12);
  ctx.scale(WINGS_WIDE / MARKS.base[0], WINGS_HIGH / MARKS.base[1]);
  drawBase(ctx, stand.side, wings.length);
  ctx.restore();
}

function drawArmy(ctx: CanvasRenderingContext2D, scene: WorldScene, stand: Counter, pixels: number): void {
  const { key, at, parts } = stand;
  const size = pieceSize(scene.camera.scale);
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(size, size);
  const piece = pieceOf(scene, stand);
  drawCounter(ctx, piece, pixels * size);
  if (stand.fighting && scene.fire != null && !stand.atSea) drawFire(ctx, piece, key, scene.fire);
  if (parts.some((part) => scene.hungry.has(part.key))) drawBadge(ctx, { x: 18, y: -13 }, '!', COLOR.pencil);
  ctx.restore();
}

/** Now and then the muzzles of an army that attacks flash. */
function drawFire(ctx: CanvasRenderingContext2D, { model, nation, side, heading }: Piece, key: string, now: number): void {
  const beat = 520 + (key.length % 5) * 90;
  const age = (now + key.charCodeAt(0) * 37) % beat;
  if (age > 90) return;
  const muzzles = muzzlesOf(model, nation ?? side, heading ?? AT_EASE, 0);
  drawFlash(ctx, muzzles[Math.floor((now / beat) % muzzles.length)]!, heading ?? AT_EASE, 5.5, 1 - age / 90);
}

/** Where the mark of a battle may be: turned so far from the way to the attackers, and so far from the middle of the province. The first is the best. */
const AROUND: readonly (readonly [turn: number, away: number])[] =
  [[0, 36], [0, 46], [22, 40], [-22, 40], [45, 42], [-45, 42], [70, 44], [-70, 44]];
/** How much better another place has to be for a mark to go there, as a share of its own size. While armies march, it would jump about. */
const STAYS = 0.18;

/** Which of those places each mark had the last time. */
const lastSpots = new WeakMap<WorldShapes, Map<string, number>>();

/** The mark of a battle is between the attackers and the province they attack, where it hides the least of the counters. */
function battleSpot(stands: readonly Stand[], rooms: readonly Rect[], shapes: WorldShapes, province: string): Point {
  const { center } = shapes.provinces.get(province)!;
  const from = stands.map(({ at }) => seenFrom(shapes, center, at));
  const x = from.length === 0 ? 1 : from.reduce((sum, at) => sum + at.x, 0) / from.length - center.x;
  const y = from.length === 0 ? -1 : from.reduce((sum, at) => sum + at.y, 0) / from.length - center.y;
  const angle = Math.atan2(y, x);
  const places = AROUND.map(([turn, away]) => {
    const way = angle + (turn * Math.PI) / 180;
    return { x: center.x + Math.cos(way) * away, y: center.y + Math.sin(way) * away };
  });
  const near = rooms.filter((box) => Math.abs(box.x + box.width / 2 - center.x) < 90 && Math.abs(box.y + box.height / 2 - center.y) < 90);
  const harms = places.map((at, i) => {
    const own = { x: at.x - MARK / 2, y: at.y - MARK / 2, width: MARK, height: MARK };
    // The number of an army counts twice.
    const hidden = near.reduce((sum, box) => sum + sharedArea(box, own) + sharedArea(plateIn(box), own), 0);
    return hidden / (MARK * MARK) + i * 0.02;
  });
  let last = lastSpots.get(shapes);
  if (!last) lastSpots.set(shapes, (last = new Map()));
  const best = harms.indexOf(Math.min(...harms));
  const known = last.get(province);
  const chosen = known !== undefined && harms[known]! <= harms[best]! + STAYS ? known : best;
  last.set(province, chosen);
  return places[chosen]!;
}

/** Width of the mark of a battle in pixels, before it is made smaller or larger. */
const MARK = 34;
/** How large marks are from far away with only dots around them, from far away, and close up at least and at most. */
const [TINY, LITTLE, LEAST, MOST] = [0.42, 0.62, 0.7, 1.2];
/** In between they grow with the map, but not quite as large as it would have them. */
const GROWS = 0.8;
export const markSize = (scale: number): number => (isFar({ scale }) ? (scale < DOTS_ONLY ? TINY : LITTLE) : Math.min(Math.max(scale * GROWS, LEAST), MOST));

/**
 * From which zoom on two marks do not touch, however much closer the map comes. They are `centers` apart from far away and
 * `spots` close up, in map units. Marks jump in size and place on the way in, so two that are clear of each other can touch
 * again a little closer. Such a gap does not count, or one of them would go away once more.
 */
function clearFrom(centers: number, spots: number): number {
  if (spots < MARK * GROWS) return (MARK * MOST) / spots;
  const close = (MARK * LEAST) / spots;
  if (close > FAR) return close;
  const far = (MARK * LITTLE) / centers;
  if (far > DOTS_ONLY) return Math.min(far, FAR);
  return Math.min((MARK * TINY) / centers, DOTS_ONLY);
}

interface Mark {
  readonly id: string;
  /** Where it is from far away, and close up. */
  readonly center: Point;
  readonly spot: Point;
  /** The zoom from which there is room for it. */
  readonly from: number;
}

const marks = new WeakMap<readonly Stand[], { readonly from: readonly unknown[]; readonly marks: readonly Mark[] }>();

/** What decides which battles have a mark. */
export type BattleScene = Pick<WorldScene, 'stands' | 'shapes' | 'balances' | 'selected' | 'player' | 'camera'> & { readonly state: Pick<CampaignState, 'battles'> };

/**
 * The battles that have a mark, and where it is. Close together on the screen only the most important one has: the one that is
 * picked, then those of the player, then the largest. Others show up as the map comes closer, and none goes away again.
 */
export function battleMarks(scene: BattleScene): ReadonlyMap<string, Point> {
  const far = isFar(scene.camera);
  return new Map(allMarks(scene).filter(({ from }) => from <= scene.camera.scale).map(({ id, center, spot }) => [id, far ? center : spot]));
}

/** The battle whose mark is at a point of the map, if there is one. */
export function battleAt(scene: BattleScene, point: Point): string | null {
  const reach = (MARK / 2) * (markSize(scene.camera.scale) / scene.camera.scale);
  return [...(isFar(scene.camera) ? battleMarks(scene) : clearMarks(scene))].find(([, at]) => {
    const spot = beside(scene.camera, point, at);
    return Math.hypot(at.x - spot.x, at.y - spot.y) <= reach;
  })?.[0] ?? null;
}

function allMarks({ state: { battles }, stands, shapes, balances, selected, player }: BattleScene): readonly Mark[] {
  const from = [battles, shapes, balances, selected, player];
  const known = marks.get(stands);
  if (known && from.every((part, i) => part === known.from[i])) return known.marks;
  const attackers = new Map<string, Stand[]>();
  const units = new Map<string, number>();
  for (const stand of stands) {
    const { province, next, fighting } = stand;
    const where = fighting ? next! : province;
    if (!battles[where]) continue;
    units.set(where, (units.get(where) ?? 0) + stand.units.length);
    if (fighting) attackers.set(where, [...(attackers.get(where) ?? []), stand]);
  }
  // As they are at the zoom at which pieces have their natural size, so that the marks stay where they are while the map zooms
  const fights = Object.keys(battles).map((id) => shapes.provinces.get(id)!.center);
  const close = stands.filter(({ at }) => fights.some(({ x, y }) => Math.abs(at.x - x) < 130 && Math.abs(at.y - y) < 130));
  const rooms = close.length === 0 ? [] : gather(close, 1).map(({ at }) => outlineOf(at, 1));
  const found = Object.entries(battles).filter(([id]) => balances.has(id)).map(([id, { attacker, defender, since }]) => ({
    id, since,
    center: shapes.provinces.get(id)!.center, spot: battleSpot(attackers.get(id) ?? [], rooms, shapes, id),
    weight: (id === selected ? 1e6 : 0) + (player === attacker || player === defender ? 1e4 : 0) + (units.get(id) ?? 0),
  })).toSorted((a, b) => b.weight - a.weight || a.since - b.since || (a.id < b.id ? -1 : 1));
  const placed: Mark[] = [];
  for (const { id, center, spot } of found) {
    // It waits for the more important ones that are there before the two are clear of each other.
    const room = placed.reduce((least, other) => {
      const clear = clearFrom(Math.hypot(other.center.x - center.x, other.center.y - center.y), Math.hypot(other.spot.x - spot.x, other.spot.y - spot.y));
      return other.from < clear ? Math.max(least, clear) : least;
    }, 0);
    placed.push({ id, center, spot, from: room });
  }
  marks.set(stands, { from, marks: placed });
  return placed;
}

/** The counters of a map. From far away, the units of the player's armies are not among them, because they have banners. */
export const countersAt = (scene: WorldScene): readonly Counter[] =>
  gather(isFar(scene.camera) ? looseStands(scene) : scene.stands, scene.camera.scale);

/** The room of every counter that has a number, in map units. */
export function countersOn(scene: WorldScene): readonly Rect[] {
  const { scale } = scene.camera;
  const counters = countersAt(scene);
  if (!isFar(scene.camera)) return counters.map(({ at }) => outlineOf(at, pieceSize(scale)));
  return [...modelsFor(scene, counters)].map(({ at }) => smallOutlineOf(at, SMALL / PIECE / scale));
}

/** No mark goes farther from its battle than this many times its own width. */
const ASTRAY = 1.6;

/**
 * Marks that lie on a plate, with its flag and its number, make way for it, but never for so much that they would lie on another
 * one. `last` is where they were a moment ago: one that is still clear there stays, or it would hop about while armies march by.
 */
function makeWay(marks: ReadonlyMap<string, Point>, plates: readonly Rect[], wide: number, last?: ReadonlyMap<string, Point>): ReadonlyMap<string, Point> {
  const placed = new Map(marks);
  for (const [id, at] of marks) {
    const near = plates.filter(({ x, y, width, height }) => x < at.x + 3 * wide && x + width > at.x - 3 * wide && y < at.y + 3 * wide && y + height > at.y - 3 * wide);
    const isClear = (spot: Point) => near.every(({ x, y, width, height }) => {
      const [right, down] = [Math.max(x - spot.x, 0, spot.x - x - width), Math.max(y - spot.y, 0, spot.y - y - height)];
      return Math.hypot(right, down) >= (wide / 2) * 0.999;
    });
    if (isClear(at)) continue;
    const others = [...placed].filter(([other]) => other !== id).map(([, spot]) => spot);
    const awayFrom = (point: Point) => ({ x: point.x, y: point.y, away: Math.hypot(point.x - at.x, point.y - at.y) });
    const hasRoom = (point: ReturnType<typeof awayFrom>) =>
      point.away <= ASTRAY * wide && isClear(point) && others.every((other) => Math.hypot(other.x - point.x, other.y - point.y) >= wide);
    // Right above, below or beside one of the plates, whichever is the closest
    const [spot] = near.flatMap(({ x, y, width, height }): Point[] => [
      { x: at.x, y: y - wide / 2 }, { x: at.x, y: y + height + wide / 2 }, { x: x - wide / 2, y: at.y }, { x: x + width + wide / 2, y: at.y },
    ]).map(awayFrom).filter(hasRoom).toSorted((a, b) => a.away - b.away);
    if (!spot) continue;
    const before = last?.get(id) && awayFrom(last.get(id)!);
    const { x, y } = before && before.away <= spot.away + STAYS * wide && hasRoom(before) ? before : spot;
    placed.set(id, { x, y });
  }
  return placed;
}

const cleared = new WeakMap<readonly Stand[], { readonly scale: number; readonly marks: readonly Mark[]; readonly placed: ReadonlyMap<string, Point> }>();
/** Where the marks of each map went the last time. */
const lastCleared = new WeakMap<WorldShapes, { readonly scale: number; readonly placed: ReadonlyMap<string, Point> }>();

/** The marks where counters have their plates. From further out they are larger on the map than where their places were chosen. */
function clearMarks(scene: BattleScene): ReadonlyMap<string, Point> {
  const { stands, shapes, camera: { scale } } = scene;
  const all = allMarks(scene);
  const known = cleared.get(stands);
  if (known?.scale === scale && known.marks === all) return known.placed;
  const last = lastCleared.get(shapes);
  const plates = gather(stands, scale).map(({ at }) => plateIn(outlineOf(at, pieceSize(scale))));
  const placed = makeWay(battleMarks(scene), plates, (MARK * markSize(scale)) / scale, last?.scale === scale ? last.placed : undefined);
  cleared.set(stands, { scale, marks: all, placed });
  lastCleared.set(shapes, { scale, placed });
  return placed;
}

/**
 * Where the marks of battles are drawn. From far away that is the middle of the land that is fought over, and there mostly stands
 * an army, and closer by it is beside the province. Either way they leave the plates of armies free where there is room.
 */
export function placedMarks(scene: WorldScene): ReadonlyMap<string, Point> {
  const { scale } = scene.camera;
  if (!isFar(scene.camera)) return clearMarks(scene);
  const marks = battleMarks(scene);
  return marks.size === 0 ? marks : makeWay(marks, countersOn(scene).map(plateIn), (MARK * markSize(scale)) / scale);
}

/** The room of every mark of a battle, in map units, and then that of the small signs over armies. */
export function marksOn(scene: WorldScene, formations = true): Rect[] {
  const battles = battlesOn(scene);
  return [...battles, ...badgesOf(scene, battles, formations).map(({ room }) => room)];
}

export function battlesOn(scene: WorldScene): Rect[] {
  const { scale } = scene.camera;
  const wide = (MARK * markSize(scale)) / scale;
  return [...placedMarks(scene).values()].map(({ x, y }) => ({ x: x - wide / 2, y: y - wide / 2, width: wide, height: wide }));
}

/** Green when it goes well for the player, red when it goes badly, with the odds in it. */
export function drawBattle(ctx: CanvasRenderingContext2D, scene: WorldScene, province: string, at: Point): void {
  const { state, player, balances } = scene;
  const balance = balances.get(province);
  if (balance === undefined) return;
  const { attacker, defender } = state.battles[province]!;
  const ours = player === attacker || (player !== null && player !== defender && !areEnemies(state, player, attacker));
  const lean = player === null || ours ? balance : 1 - balance;
  // As large as the room that is kept for it
  const zoom = markSize(scene.camera.scale) / scene.camera.scale;
  ctx.beginPath();
  ctx.arc(at.x, at.y, (MARK / 2 - 1) * zoom, 0, Math.PI * 2);
  ctx.fillStyle = lean > 0.57 ? '#2f6b32' : lean < 0.43 ? '#a3271c' : '#7a5a10';
  ctx.fill();
  ctx.strokeStyle = COLOR.focus;
  ctx.lineWidth = 2 * zoom;
  ctx.stroke();
  ctx.fillStyle = COLOR.focus;
  ctx.font = `800 ${16 * zoom}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(Math.min(Math.max(Math.round(lean * 100), 1), 99)), at.x, at.y + zoom);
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
