import { sideLook } from '../../data/look';
import type { CampaignState, World } from '../core/campaign/types';
import type { Point } from '../core/hex';
import { t } from '../text';
import type { Camera, Rect } from './camera';
import { drawSmallPiece, FONT, PIECE } from './pieces';
import { meet } from './layer';
import { COLOR } from './mapView';
import type { WorldShapes } from './regionShapes';
import { gather, type Counter } from './stands';
import { battleMarks, pieceOf, type WorldScene } from './worldView';

/*
 * The map from far away: names of countries in place of provinces, and small models or dots in place of armies. Everything here has
 * the same size on the screen at every zoom.
 */

/** Below this zoom there is no room for the names of provinces and for counters. */
export const FAR = 0.46;

export const isFar = ({ scale }: Pick<Camera, 'scale'>): boolean => scale < FAR;

/** The cities that decide a campaign. */
export function goalCities({ scenario: { goals, victory } }: World): ReadonlySet<string> {
  return new Set(Object.values(victory ?? goals).flat());
}

export interface Land {
  readonly side: string;
  readonly at: Point;
  /** The regions it is made of. */
  readonly ids: readonly string[];
  /** Whether it is where the country is, and not some land far away. */
  readonly main: boolean;
}

const lands = new WeakMap<CampaignState['owners'], readonly Land[]>();
const nextTo = new WeakMap<WorldShapes, ReadonlyMap<string, ReadonlySet<string>>>();

/** The regions next to each region. */
function neighborsIn(shapes: WorldShapes): ReadonlyMap<string, ReadonlySet<string>> {
  let near = nextTo.get(shapes);
  if (!near) {
    const found = new Map([...shapes.regions.keys()].map((id) => [id, new Set<string>()]));
    for (const { region, borders } of shapes.provinces.values()) {
      for (const { to } of borders) if (to !== null) found.get(region)!.add(shapes.provinces.get(to)!.region);
    }
    nextTo.set(shapes, (near = found));
  }
  return near;
}

/** Every piece of land that hangs together and has one owner: the countries themselves first, and the biggest first. Counted in whole regions. */
export function landsOf({ owners }: CampaignState, shapes: WorldShapes, { scenario: { capitals = {} } }: World): readonly Land[] {
  const known = lands.get(owners);
  if (known) return known;
  const found: Land[] = [];
  const seen = new Set<string>();
  const { regions } = shapes;
  const near = neighborsIn(shapes);
  for (const start of regions.keys()) {
    if (seen.has(start)) continue;
    const side = owners[start]!;
    const piece = new Set([start]);
    for (const id of piece) {
      seen.add(id);
      for (const to of near.get(id)!) if (owners[to] === side) piece.add(to);
    }
    const centers = [...piece].map((id) => regions.get(id)!.center);
    const mean = { x: 0, y: 0 };
    for (const { x, y } of centers) [mean.x, mean.y] = [mean.x + x / centers.length, mean.y + y / centers.length];
    const far = (point: Point) => Math.hypot(point.x - mean.x, point.y - mean.y);
    // Specks of land far away stay without a name.
    const main = piece.has(capitals[side] ?? '');
    if (!main && piece.size < 3) continue;
    found.push({ side, main, ids: [...piece], at: centers.reduce((best, point) => (far(point) < far(best) ? point : best)) });
  }
  found.sort((a, b) => Number(b.main) - Number(a.main) || b.ids.length - a.ids.length);
  lands.set(owners, found);
  return found;
}

/** The names of the countries, as many as there is room for, and the cities that decide the campaign. Says where they are, also without writing them. */
export function drawCountries(ctx: CanvasRenderingContext2D, { state, shapes, world, camera: { scale } }: WorldScene, visible = true): Rect[] {
  const taken: Rect[] = [];
  const write = (text: string, at: Point, pixels: number, weight: number): void => {
    const size = pixels / scale;
    ctx.font = `${weight} ${size}px ${FONT}`;
    const width = ctx.measureText(text).width;
    const box = { x: at.x - width / 2, y: at.y - size * 0.6, width, height: size * 1.2 };
    if (taken.some((other) => meet(other, box))) return;
    taken.push(box);
    if (!visible) return;
    ctx.strokeStyle = 'rgba(236, 235, 205, 0.8)';
    ctx.lineWidth = 3 / scale;
    ctx.strokeText(text, at.x, at.y);
    ctx.fillStyle = '#23281b';
    ctx.fillText(text, at.x, at.y);
  };
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // With the whole world on the screen there is only room for countries.
  if (scale > 0.1) for (const id of goalCities(world)) {
    const { city } = shapes.regions.get(id)!;
    write(`★ ${t(`region.${id}`)}`, { x: city.x, y: city.y - 11 / scale }, 12, 750);
  }
  for (const { side, at, ids } of landsOf(state, shapes, world)) {
    write(t(`side.${side}`), at, Math.min(11 + 1.6 * Math.sqrt(ids.length - 1), 22), ids.length > 3 ? 700 : 600);
  }
  return taken;
}

/** How far from its middle a dot can be picked, on the screen. */
export const DOT_REACH = 11;
/** Below this zoom there is only room for dots. */
export const DOTS_ONLY = 0.13;
/** Width of a small model on the screen. */
export const SMALL = 28;

const modeled = new WeakMap<readonly Counter[], { readonly from: readonly unknown[]; readonly models: ReadonlySet<Counter> }>();

/** The armies that show as models: the picked ones first, then those that fight, then the largest, as long as there is room. */
export function modelsFor(scene: WorldScene, counters: readonly Counter[]): ReadonlySet<Counter> {
  const from = [scene.camera.scale, scene.chosen, scene.player];
  const known = modeled.get(counters);
  if (known && from.every((part, i) => part === known.from[i])) return known.models;
  const models = chooseModels(scene, counters, []);
  modeled.set(counters, { from, models });
  return models;
}

function chooseModels(
  { camera: { scale }, chosen, player }: WorldScene, counters: readonly Counter[], taken: readonly Rect[],
): ReadonlySet<Counter> {
  const found = new Set<Counter>();
  if (scale < DOTS_ONLY) return found;
  const boxes = [...taken];
  const rank = ({ units, fighting, side }: Counter) =>
    (units.some(({ id }) => chosen.has(id)) ? 1000 : 0) + (fighting ? 12 : 0) + (side === player ? 4 : 0) + units.length;
  const size = SMALL / scale;
  for (const stand of counters.toSorted((a, b) => rank(b) - rank(a))) {
    const box = { x: stand.at.x - size * 0.5, y: stand.at.y - size * 0.45, width: size, height: size };
    if (boxes.some((other) => meet(other, box))) continue;
    boxes.push(box);
    found.add(stand);
  }
  return found;
}

/** A small model for the larger armies, a dot for every other one, and a ring where they fight. */
export function drawDots(ctx: CanvasRenderingContext2D, scene: WorldScene, taken: readonly Rect[], pixelRatio: number): void {
  const { camera: { scale }, chosen } = scene;
  const stands = gather(scene.stands, scale);
  const models = chooseModels(scene, stands, taken);
  const circle = (at: Point, pixels: number): void => {
    ctx.beginPath();
    ctx.arc(at.x, at.y, pixels / scale, 0, Math.PI * 2);
  };
  // Smaller when all of Europe is only a finger wide
  const small = Math.min(Math.max(scale / 0.12, 0.55), 1);
  for (const stand of stands) {
    if (models.has(stand)) continue;
    const { at, side, units } = stand;
    circle(at, (1.8 + Math.min(units.length, 12) * 0.22) * small);
    ctx.fillStyle = sideLook[side]!.color;
    ctx.fill();
    ctx.strokeStyle = COLOR.focus;
    ctx.lineWidth = 0.8 / scale;
    ctx.stroke();
    if (!units.some(({ id }) => chosen.has(id))) continue;
    circle(at, 7);
    ctx.strokeStyle = COLOR.pencil;
    ctx.lineWidth = 2.5 / scale;
    ctx.stroke();
  }
  const size = SMALL / PIECE / scale;
  for (const stand of [...models].toSorted((a, b) => a.at.y - b.at.y)) {
    ctx.save();
    ctx.translate(stand.at.x, stand.at.y);
    ctx.scale(size, size);
    drawSmallPiece(ctx, { x: 0, y: 0 }, pieceOf(scene, stand), scale * size * pixelRatio);
    ctx.restore();
  }
  for (const at of battleMarks(scene).values()) {
    circle(at, 5);
    ctx.strokeStyle = '#a3271c';
    ctx.lineWidth = 1.8 / scale;
    ctx.stroke();
  }
}
