import { terrainAt } from '../../core/battle';
import { allHexes, hexCorners, hexToPoint, neighbors, type Point } from '../../core/hex';
import type { BattleState } from '../../core/types';
import { HEX_SIZE } from '../camera';
import { trace } from '../trace';
import { farmed, hedgeAt, sample, type Fields } from './ground';
import { churchOf, drawHouse, drawHouseShade, houseOf, inSnow, worksOf, type House } from './houses';
import { RIVER, type Bridge, type Layout } from './layout';
import { nursery, plant, type Stamp } from './plants';
import { hash, valueNoise } from './random';
import { mixTint, SUMMER, type Season, type Tint } from './season';

/* Everything that stands on the ground of a battle or is built on it. It is drawn once, on top of the painted ground. */

type Ground = Pick<BattleState, 'map' | 'objectives'>;

/** Something that stands: whatever is further down is drawn later. */
interface Standing extends Point {
  readonly stamp?: Stamp;
  readonly size?: number;
  readonly shade?: Stamp;
  readonly house?: House;
}

const distanceTo = (lines: readonly (readonly Point[])[], { x, y }: Point): { away: number; angle: number } => {
  let [away, angle] = [Infinity, 0];
  for (const line of lines) {
    for (let i = 0; i < line.length - 1; i++) {
      const [a, b] = [line[i]!, line[i + 1]!];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const t = Math.min(Math.max(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0), 1);
      const now = Math.hypot(x - a.x - t * dx, y - a.y - t * dy);
      if (now < away) [away, angle] = [now, Math.atan2(dy, dx)];
    }
  }
  return { away, angle };
};

/** A side street through every hex of a town */
function streetsOf(state: Ground, { roads, rivers, seed }: Layout): Point[][] {
  return allHexes(state.map).filter((hex) => terrainAt(state as BattleState, hex) === 'city').map((hex) => {
    const center = hexToPoint(hex, HEX_SIZE);
    const road = distanceTo(roads, center);
    const angle = (road.away < 20 ? road.angle + Math.PI / 2 : hash(hex.q, hex.r, seed) * Math.PI) + (hash(hex.r, hex.q, seed) - 0.5) * 0.4;
    const line = [-24, -12, 0, 12, 24].map((far) => ({ x: center.x + Math.cos(angle) * far, y: center.y + Math.sin(angle) * far }));
    return line.filter((point) => distanceTo(rivers, point).away > RIVER + 5);
  }).filter((line) => line.length > 1);
}

function townOf(state: Ground, fields: Fields, layout: Layout, streets: readonly Point[][]): House[] {
  const { seed, roads } = layout;
  const ways = [...roads, ...streets];
  const houses: House[] = [];
  const cities = allHexes(state.map).filter((hex) => terrainAt(state as BattleState, hex) === 'city');
  const free = (at: Point, room: number): boolean =>
    houses.every((other) => Math.hypot(other.at.x - at.x, (other.at.y - at.y) * 1.25) > room + other.long * 0.42) && sample(fields, fields.city, at) > 0.4 && sample(fields, fields.river, at) > RIVER + 5;
  /** The first hex of a town has its church, the third one its factory. */
  const known = new Set<string>();
  for (const [index, hex] of cities.entries()) {
    const center = hexToPoint(hex, HEX_SIZE);
    const beside = neighbors(hex).some(({ q, r }) => known.has(`${q},${r}`));
    known.add(`${hex.q},${hex.r}`);
    const special = !beside ? churchOf : index % 2 === 0 ? worksOf : null;
    if (special) {
      const spots = Array.from({ length: 14 }, (_, i) => {
        const angle = -0.6 - i * 0.45;
        return { x: center.x + Math.cos(angle) * 15, y: center.y + Math.sin(angle) * 15 };
      });
      const at = spots.find((point) => distanceTo(ways, point).away > 6 && free(point, 5));
      if (at) houses.push(special(at, distanceTo(ways, at).angle + (special === churchOf ? 0 : 0)));
    }
    for (let n = 0; n < 90; n++) {
      const at = {
        x: center.x + (hash(hex.q * 31 + n, hex.r, seed + 1) - 0.5) * 60,
        y: center.y + (hash(hex.r * 37 + n, hex.q, seed + 2) - 0.5) * 66,
      };
      const { away, angle } = distanceTo(ways, at);
      const id = Math.floor(hash(n, hex.q * 13 + hex.r, seed) * 1e6);
      // They stand along the closest street, some with the gable toward it.
      const gable = hash(id, 3) > 0.62;
      if (away < (gable ? 8.4 : 6) || !free(at, 4.4)) continue;
      houses.push(houseOf(at, angle + (gable ? Math.PI / 2 : 0) + (hash(id, 4) - 0.5) * 0.16, id));
    }
  }
  return houses;
}

function plantsOf(fields: Fields, layout: Layout, streets: readonly Point[][], season: Season): Standing[] {
  const { seed, roads } = layout;
  const { firs, leafy, bushes, rocks, hay, reeds, tallShade, shortShade, spotShade } = nursery(season);
  const { area, forest, hills, city, sea, river } = fields;
  const plants: Standing[] = [];
  const pick = (from: readonly Stamp[], n: number): Stamp => from[Math.floor(n * from.length)]!;
  /** In autumn, trees of a kind stand together, or a wood would be confetti. */
  const tree = (at: Point, n: number): Stamp =>
    pick(leafy, season.autumn > 0 ? (n * 0.5 + 0.999 * Math.min(Math.max(1.6 * valueNoise(at.x / 46, at.y / 46, seed + 9) - 0.3, 0), 1) * 0.5) : n);
  /** Where roads run, on a coarse grid, because asking every road for every tree takes too long. */
  const CELL = 6;
  const paved = new Set<string>();
  for (const road of [...roads, ...streets]) {
    for (let i = 0; i < road.length - 1; i++) {
      for (let p = 0; p < 1; p += 0.25) {
        const [x, y] = [road[i]!.x + (road[i + 1]!.x - road[i]!.x) * p, road[i]!.y + (road[i + 1]!.y - road[i]!.y) * p];
        for (const [dx, dy] of [[-4, 0], [4, 0], [0, -3], [0, 4]] as const) paved.add(`${Math.floor((x + dx) / CELL)} ${Math.floor((y + dy) / CELL)}`);
      }
    }
  }
  const open = ({ x, y }: Point) => !paved.has(`${Math.floor(x / CELL)} ${Math.floor(y / CELL)}`);

  // Woods
  const [dx, dy] = [7.4, 5.6];
  for (let j = 0; j * dy < area.height; j++) {
    for (let i = 0; i * dx < area.width; i++) {
      const at = {
        x: area.x + (i + (j % 2 ? 0.5 : 0) + (hash(i, j, seed) - 0.5) * 0.8) * dx,
        y: area.y + (j + 0.6 + (hash(i, j, seed + 1) - 0.5) * 0.8) * dy,
      };
      const wood = sample(fields, forest, at);
      const n = hash(i, j, seed + 2);
      if (wood < 0.47) {
        // A few trees stand in front of the wood.
        if (wood > 0.12 && n > 0.72 && open(at) && sample(fields, river, at) > RIVER + 3 && sample(fields, sea, at) < 0.2) plants.push({ ...at, stamp: n > 0.86 ? tree(at, hash(i, j, 3)) : pick(bushes, hash(i, j, 3)), shade: n > 0.86 ? shortShade : spotShade, size: 0.8 });
        continue;
      }
      if (sample(fields, river, at) < RIVER + 2 || sample(fields, sea, at) > 0.4 || !open(at)) continue;
      const needles = valueNoise(at.x / 75, at.y / 75, seed + 8) > 0.45;
      const fir = needles ? n > 0.12 : n > 0.8;
      plants.push({ ...at, stamp: fir ? pick(firs, hash(i, j, 4)) : tree(at, hash(i, j, 4)), shade: fir ? tallShade : shortShade, size: 0.86 + 0.34 * hash(i, j, 5) });
    }
  }

  // Hedges, and what grows here and there
  const step = 3.4;
  for (let j = 0; j * step < area.height; j++) {
    for (let i = 0; i * step < area.width; i++) {
      const at = { x: area.x + (i + hash(i, j, seed + 11)) * step, y: area.y + (j + hash(i, j, seed + 12)) * step };
      const n = hash(i, j, seed + 13);
      const farm = farmed(fields, at);
      if (farm > 0.8) {
        if (hedgeAt(at.x, at.y, seed)) {
          if (!open(at)) continue;
          const tall = n > 0.975;
          plants.push({ ...at, stamp: pick(tall ? leafy : bushes, hash(i, j, 14)), shade: tall ? shortShade : spotShade, size: tall ? 0.85 : 0.8 + 0.5 * n });
        } else if (n > 0.99965 && hay[0] && open(at)) {
          // Hay stands in a row.
          for (let k = 0; k < 4; k++) plants.push({ x: at.x + k * 6.4, y: at.y + k * 1.1, stamp: hay[0], shade: spotShade, size: 0.92 });
        }
        continue;
      }
      if (n < 0.9) continue;
      const stream = sample(fields, river, at);
      if (stream > RIVER + 1 && stream < RIVER + 6 && n > 0.93) plants.push({ ...at, stamp: pick(n > 0.98 ? leafy : n > 0.96 ? bushes : reeds, hash(i, j, 15)), ...(n > 0.96 && { shade: spotShade }), size: 0.9 });
      const hill = sample(fields, hills, at);
      if (hill > 0.25 && n > 0.955 && stream > RIVER + 4 && open(at)) plants.push({ ...at, stamp: pick(n > 0.982 ? bushes : rocks, hash(i, j, 16)), shade: spotShade, size: 0.7 + 0.5 * hash(i, j, 17) });
      if (sample(fields, city, at) > 0.45 && n > 0.95 && open(at) && stream > RIVER + 3) plants.push({ ...at, stamp: pick(leafy, hash(i, j, 18)), shade: spotShade, size: 0.62 });
    }
  }
  return plants;
}

/* ---------- Drawing ---------- */

function drawRoads(ctx: CanvasRenderingContext2D, layout: Layout, streets: readonly Point[][], { snow, mud }: Season): void {
  const { roads } = layout;
  // Wheels turn a road to mud long before the fields are.
  const wet = Math.min(1.8 * mud, 1) * (1 - snow);
  /** Dry, soaked or in snow */
  const css = (dry: Tint, soaked: Tint, white: Tint): string => `rgb(${mixTint(mixTint(dry, soaked, wet), white, snow).map(Math.round).join(', ')})`;
  const all = (lines: readonly (readonly Point[])[], color: string, width: number): void => {
    ctx.beginPath();
    for (const line of lines) trace(ctx, line);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  if (wet > 0) drawChurned(ctx, layout, wet);
  all(streets, 'rgba(66, 54, 38, 0.45)', 5.4);
  all(roads, 'rgba(60, 48, 28, 0.42)', 6.6);
  all(streets, css([189, 177, 150], [132, 112, 86], [201, 199, 192]), 4);
  all(roads, css([205, 185, 138], [118, 94, 67], [183, 172, 152]), 5);
  all(roads, css([220, 203, 159], [150, 125, 92], [207, 200, 186]), 2.8);
  // Ruts of wheels
  ctx.save();
  const ruts = (color: string, width: number, dash: readonly number[]): void => {
    ctx.setLineDash([...dash]);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    for (const side of [-1.1, 1.1]) {
      ctx.beginPath();
      for (const road of roads) {
        trace(ctx, road.map((point, i) => {
          const [a, b] = [road[Math.max(i - 1, 0)]!, road[Math.min(i + 1, road.length - 1)]!];
          const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          return { x: point.x - ((b.y - a.y) / long) * side, y: point.y + ((b.x - a.x) / long) * side };
        }));
      }
      ctx.stroke();
    }
  };
  ruts(`rgba(${112 - 50 * wet}, ${88 - 44 * wet}, ${52 - 22 * wet}, ${0.5 + 0.1 * wet})`, 0.7 + 0.4 * wet, wet > 0.3 ? [17, 1.4, 26, 1] : [5, 2.4, 9, 1.8]);
  ctx.restore();
  if (wet > 0) drawPuddles(ctx, layout, wet);
}

/** Earth that wheels have thrown up beside the roads, where carts drive around the worst of it */
function drawChurned(ctx: CanvasRenderingContext2D, { seed, roads }: Layout, wet: number): void {
  roads.forEach((road, r) => {
    for (let i = 1; i < road.length; i++) {
      const [a, b] = [road[i - 1]!, road[i]!];
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      for (const side of [-1, 1]) {
        const n = hash(i, r * 2 + side, seed + 80);
        if (n > 0.75) continue;
        const aside = side * (2.6 + 2.2 * n);
        ctx.fillStyle = `rgba(82, 62, 42, ${(0.2 + 0.3 * hash(i, r + side, seed + 81)) * wet})`;
        ctx.beginPath();
        ctx.ellipse(b.x - Math.sin(angle) * aside, b.y + Math.cos(angle) * aside, 3 + 4 * hash(i, r - side, seed + 82), 1 + 1.3 * n, angle + (n - 0.4) * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

/** Rain that stands in the ruts */
function drawPuddles(ctx: CanvasRenderingContext2D, { seed, roads }: Layout, wet: number): void {
  roads.forEach((road, r) => {
    for (let i = 1; i < road.length; i++) {
      if (hash(i, r, seed + 89) > 0.3 * wet) continue;
      const [a, b] = [road[i - 1]!, road[i]!];
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const side = hash(i, r, 90) < 0.5 ? -1.1 : 1.1;
      const [x, y, long, wide] = [b.x - Math.sin(angle) * side, b.y + Math.cos(angle) * side, 1.6 + 2.2 * hash(i, r, 91), 0.55 + 0.35 * hash(i, r, 92)];
      for (const [size, color] of [[1.35, 'rgba(62, 47, 33, 0.6)'], [1, 'rgba(132, 139, 139, 0.9)'], [0.6, 'rgba(172, 181, 183, 0.7)']] as const) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(x, y, long * size, wide * size, angle, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

/** Stone piers, planks and rails */
function drawBridge(ctx: CanvasRenderingContext2D, { at, angle }: Bridge): void {
  const half = RIVER + 7;
  const wide = 4.3;
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.save();
  ctx.translate(3.6, 5);
  ctx.rotate(angle);
  ctx.fillStyle = 'rgba(12, 28, 36, 0.42)';
  ctx.fillRect(-half + 3, -wide, 2 * half - 6, 2 * wide);
  ctx.restore();
  ctx.rotate(angle);
  ctx.fillStyle = '#77705f';
  for (const pier of [-5, 5]) ctx.fillRect(pier - 1.6, -wide - 1.6, 3.2, 2 * wide + 3.2);
  ctx.fillStyle = '#4a3f2e';
  ctx.fillRect(-half, -wide - 0.7, 2 * half, 2 * wide + 1.4);
  ctx.fillStyle = '#b79f75';
  ctx.fillRect(-half, -wide, 2 * half, 2 * wide);
  ctx.fillStyle = 'rgba(70, 52, 30, 0.5)';
  for (let x = -half + 1.4; x < half; x += 1.9) ctx.fillRect(x, -wide, 0.45, 2 * wide);
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#6a604f';
    ctx.fillRect(-half - 0.5, side * wide - 0.9, 2 * half + 1, 1.8);
    ctx.fillStyle = '#cfc4a8';
    ctx.fillRect(-half - 0.5, side * wide - 0.9, 2 * half + 1, 0.7);
    for (const end of [-half, half]) {
      ctx.fillStyle = '#8c826d';
      ctx.fillRect(end - 1.4, side * wide - 1.4, 2.8, 2.8);
    }
  }
  ctx.restore();
}

/** The hexes: fine lines pressed into the ground, a dark and a light one side by side. */
function drawGrid(ctx: CanvasRenderingContext2D, state: Ground): void {
  for (const [shift, color, width] of [[0.45, 'rgba(255, 246, 214, 0.13)', 0.6], [0, 'rgba(24, 26, 14, 0.27)', 0.75]] as const) {
    ctx.beginPath();
    for (const hex of allHexes(state.map)) {
      const corners = hexCorners(hexToPoint(hex, HEX_SIZE), HEX_SIZE);
      // Three sides each, and all six where nobody comes after
      const all = neighbors(hex).map((other) => terrainAt(state as BattleState, other) === undefined);
      corners.forEach((corner, i) => {
        if (i >= 3 && !all[i]) return;
        const next = corners[(i + 1) % 6]!;
        ctx.moveTo(corner.x + shift, corner.y + shift);
        ctx.lineTo(next.x + shift, next.y + shift);
      });
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

/** The land around the hexes, where nobody can go, lies in the shade of the tray. */
function drawRim(ctx: CanvasRenderingContext2D, state: Ground, { area }: Fields): void {
  ctx.beginPath();
  ctx.rect(area.x, area.y, area.width, area.height);
  for (const hex of allHexes(state.map)) {
    hexCorners(hexToPoint(hex, HEX_SIZE), HEX_SIZE + 0.4).toReversed().forEach(({ x, y }, i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  }
  ctx.fillStyle = 'rgba(24, 24, 16, 0.5)';
  ctx.fill('nonzero');
}

export function* paintScenery(ctx: CanvasRenderingContext2D, state: Ground, fields: Fields, layout: Layout, season: Season = SUMMER): Generator<void> {
  ctx.lineCap = ctx.lineJoin = 'round';
  const streets = streetsOf(state, layout);
  drawRoads(ctx, layout, streets, season);
  for (const bridge of layout.bridges) drawBridge(ctx, bridge);
  yield;
  const houses = townOf(state, fields, layout, streets);
  yield;
  const standing: Standing[] = [...plantsOf(fields, layout, streets, season), ...houses.map((house) => ({ ...house.at, house: inSnow(house, season.snow) }))];
  standing.sort((a, b) => a.y - b.y);
  yield;
  ctx.fillStyle = 'rgba(20, 26, 24, 0.4)';
  for (const [i, { x, y, shade, size, house }] of standing.entries()) {
    if (shade) plant(ctx, shade, x, y, size);
    if (house) drawHouseShade(ctx, house);
    if (i % 900 === 899) yield;
  }
  for (const [i, { x, y, stamp, size, house }] of standing.entries()) {
    if (stamp) plant(ctx, stamp, x, y, size);
    if (house) drawHouse(ctx, house, i);
    if (i % 500 === 499) yield;
  }
  drawRim(ctx, state, fields);
  drawGrid(ctx, state);
}
