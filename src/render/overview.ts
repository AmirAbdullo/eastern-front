import { sideLook } from '../../data/look';
import type { CampaignState, World } from '../core/campaign/types';
import type { Point } from '../core/hex';
import { t } from '../text';
import type { Camera, Rect } from './camera';
import { FONT } from './counters';
import { meet } from './layer';
import { COLOR } from './mapView';
import type { WorldShapes } from './regionShapes';
import type { WorldScene } from './worldView';

/*
 * The map from far away: names of countries in place of regions, and dots in place of armies. Everything here has
 * the same size on the screen at every zoom.
 */

/** Below this zoom there is no room for the names of regions and for counters. */
const FAR = 0.36;

export const isFar = ({ scale }: Pick<Camera, 'scale'>): boolean => scale < FAR;

/** The cities that decide a campaign. */
export function goalCities({ scenario: { goals, victory } }: World): ReadonlySet<string> {
  return new Set(Object.values(victory ?? goals).flat());
}

interface Land {
  readonly side: string;
  readonly at: Point;
  readonly regions: number;
  /** Whether it is where the country is, and not some land far away. */
  readonly main: boolean;
}

const lands = new WeakMap<CampaignState['owners'], readonly Land[]>();

/** Every piece of land that hangs together and has one owner: the countries themselves first, and the biggest first. */
function landsOf({ owners }: CampaignState, { regions }: WorldShapes, { scenario: { capitals = {} } }: World): readonly Land[] {
  const known = lands.get(owners);
  if (known) return known;
  const found: Land[] = [];
  const seen = new Set<string>();
  for (const start of regions.keys()) {
    if (seen.has(start)) continue;
    const side = owners[start]!;
    const piece = new Set([start]);
    for (const id of piece) {
      seen.add(id);
      for (const { to } of regions.get(id)!.borders) if (to !== null && owners[to] === side) piece.add(to);
    }
    const centers = [...piece].map((id) => regions.get(id)!.center);
    const mean = { x: 0, y: 0 };
    for (const { x, y } of centers) [mean.x, mean.y] = [mean.x + x / centers.length, mean.y + y / centers.length];
    const far = (point: Point) => Math.hypot(point.x - mean.x, point.y - mean.y);
    // Specks of land far away stay without a name.
    const main = piece.has(capitals[side] ?? '');
    if (!main && piece.size < 3) continue;
    found.push({ side, main, regions: piece.size, at: centers.reduce((best, point) => (far(point) < far(best) ? point : best)) });
  }
  found.sort((a, b) => Number(b.main) - Number(a.main) || b.regions - a.regions);
  lands.set(owners, found);
  return found;
}

/** The names of the countries, as many as there is room for, and the cities that decide the campaign. */
export function drawCountries(ctx: CanvasRenderingContext2D, state: CampaignState, shapes: WorldShapes, world: World, { scale }: Camera): void {
  const taken: Rect[] = [];
  const write = (text: string, at: Point, pixels: number, weight: number): void => {
    const size = pixels / scale;
    ctx.font = `${weight} ${size}px ${FONT}`;
    const width = ctx.measureText(text).width;
    const box = { x: at.x - width / 2, y: at.y - size * 0.6, width, height: size * 1.2 };
    if (taken.some((other) => meet(other, box))) return;
    taken.push(box);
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
    const { center } = shapes.regions.get(id)!;
    write(`★ ${t(`region.${id}`)}`, { x: center.x, y: center.y - 11 / scale }, 12, 750);
  }
  for (const { side, at, regions } of landsOf(state, shapes, world)) {
    write(t(`side.${side}`), at, Math.min(11 + 1.6 * Math.sqrt(regions - 1), 22), regions > 3 ? 700 : 600);
  }
}

/** How far from its middle a dot can be picked, on the screen. */
export const DOT_REACH = 10;

/** A dot for every army, bigger for more units, and a ring where they fight. */
export function drawDots(ctx: CanvasRenderingContext2D, { camera: { scale }, stands, chosen, state, shapes, balances }: WorldScene): void {
  const circle = (at: Point, pixels: number): void => {
    ctx.beginPath();
    ctx.arc(at.x, at.y, pixels / scale, 0, Math.PI * 2);
  };
  // Smaller when all of Europe is only a finger wide
  const small = Math.min(Math.max(scale / 0.12, 0.55), 1);
  for (const { at, side, units } of stands) {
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
  for (const region of Object.keys(state.battles)) {
    if (!balances.has(region)) continue;
    circle(shapes.regions.get(region)!.center, 5);
    ctx.strokeStyle = '#a3271c';
    ctx.lineWidth = 1.8 / scale;
    ctx.stroke();
  }
}
