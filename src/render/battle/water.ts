import type { Point } from '../../core/hex';
import type { Diorama } from './diorama';
import { sample, type Fields } from './ground';
import { groundArea, RIVER } from './layout';
import { hash, valueNoise } from './random';
import { sprites } from './sprites';

/* What moves on the ground while nobody does anything: surf on the beach, light on the water, and the shadows of clouds. */

/** Lines along the coast, from far out to the beach. */
const LEVELS = [0.74, 0.68, 0.625, 0.58, 0.545, 0.52, 0.5, 0.486] as const;
/** Parts of the coast with waves of their own */
const PARTS = 4;
const STEP = 2;

interface Water {
  /** For each part of the coast, the lines at all levels. */
  readonly surf: readonly (readonly Path2D[])[];
  readonly shore: Path2D | null;
  readonly glints: readonly (Point & { seed: number })[];
}

const known = new WeakMap<Fields, Water>();

/** The line on which a field has a value, in short pieces. */
function* contour({ area, cols, rows }: Fields, field: Float32Array, level: number): Generator<readonly [Point, Point]> {
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const at = j * cols + i;
      const [a, b, c, d] = [field[at]! - level, field[at + 1]! - level, field[at + cols + 1]! - level, field[at + cols]! - level];
      if ((a > 0) === (b > 0) && (b > 0) === (c > 0) && (c > 0) === (d > 0)) continue;
      const [x, y] = [area.x + i * STEP, area.y + j * STEP];
      const cuts: Point[] = [];
      if ((a > 0) !== (b > 0)) cuts.push({ x: x + (a / (a - b)) * STEP, y });
      if ((b > 0) !== (c > 0)) cuts.push({ x: x + STEP, y: y + (b / (b - c)) * STEP });
      if ((c > 0) !== (d > 0)) cuts.push({ x: x + (d / (d - c)) * STEP, y: y + STEP });
      if ((d > 0) !== (a > 0)) cuts.push({ x, y: y + (a / (a - d)) * STEP });
      if (cuts.length >= 2) yield [cuts[0]!, cuts[1]!];
    }
  }
}

function waterOf(fields: Fields, seed: number): Water {
  let water = known.get(fields);
  if (water) return water;
  const coast = fields.sea.some((value) => value > 0.5);
  const surf = Array.from({ length: PARTS }, () => LEVELS.map(() => new Path2D()));
  const shore = coast ? new Path2D() : null;
  if (coast) {
    LEVELS.forEach((level, n) => {
      for (const [a, b] of contour(fields, fields.sea, level)) {
        const part = Math.min(Math.floor(valueNoise(a.x / 60, a.y / 60, seed + 40) * PARTS), PARTS - 1);
        // Gaps, so that no wave is one long line
        if (valueNoise(a.x / 13, a.y / 13, seed + 41 + n) < 0.33) continue;
        surf[part]![n]!.moveTo(a.x, a.y);
        surf[part]![n]!.lineTo(b.x, b.y);
      }
    });
    for (const [a, b] of contour(fields, fields.sea, 0.474)) {
      shore!.moveTo(a.x, a.y);
      shore!.lineTo(b.x, b.y);
    }
  }
  const glints: (Point & { seed: number })[] = [];
  const { area } = fields;
  for (let j = 0; j * 17 < area.height; j++) {
    for (let i = 0; i * 21 < area.width; i++) {
      const at = { x: area.x + (i + hash(i, j, seed)) * 21, y: area.y + (j + hash(i, j, seed + 1)) * 17 };
      if (sample(fields, fields.sea, at) > 0.6) glints.push({ ...at, seed: hash(i, j, seed + 2) });
    }
  }
  known.set(fields, (water = { surf, shore, glints }));
  return water;
}

/** Streaks that swim down a river. `open` is how much of its width has no ice. */
function drawFlow(ctx: CanvasRenderingContext2D, river: readonly Point[], time: number, open: number): void {
  const far: number[] = [0];
  for (let i = 1; i < river.length; i++) far.push(far[i - 1]! + Math.hypot(river[i]!.x - river[i - 1]!.x, river[i]!.y - river[i - 1]!.y));
  const long = far.at(-1)!;
  const at = (way: number, aside: number): Point => {
    let i = 1;
    while (i < river.length - 1 && far[i]! < way) i++;
    const [a, b] = [river[i - 1]!, river[i]!];
    const size = far[i]! - far[i - 1]! || 1;
    const part = (way - far[i - 1]!) / size;
    return { x: a.x + (b.x - a.x) * part - ((b.y - a.y) / size) * aside, y: a.y + (b.y - a.y) * part + ((b.x - a.x) / size) * aside };
  };
  const count = Math.floor(long / 11);
  for (let i = 0; i < count; i++) {
    const speed = 7 + 5 * hash(i, 1, 50);
    const way = (hash(i, 2, 50) * long + time * speed) % long;
    const aside = (hash(i, 3, 50) - 0.5) * 2 * (RIVER - 2.5) * open;
    const near = Math.min(way, long - way) / 14;
    const [a, b, c] = [at(way, aside), at(Math.min(way + 4, long), aside), at(Math.min(way + 8, long), aside)];
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(b.x, b.y, c.x, c.y);
    ctx.strokeStyle = `rgba(222, 240, 238, ${0.34 * Math.min(near, 1) * (0.5 + 0.5 * Math.sin(time * 1.1 + i * 2.1))})`;
    ctx.stroke();
  }
}

/** `time` is in seconds. */
export function drawWater(ctx: CanvasRenderingContext2D, { map, layout, fields, season }: Diorama, time: number): void {
  if (!fields) return;
  const area = groundArea(map);
  ctx.save();
  ctx.beginPath();
  ctx.rect(area.x, area.y, area.width, area.height);
  ctx.clip();
  const { surf, shore, glints } = waterOf(fields, layout.seed);
  ctx.lineCap = 'round';
  if (shore) {
    ctx.strokeStyle = 'rgba(250, 252, 246, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke(shore);
    surf.forEach((levels, part) => {
      for (const wave of [0, 0.5]) {
        const now = (time / 6.5 + part * 0.29 + wave) % 1;
        levels.forEach((line, n) => {
          const place = 0.1 + (0.8 * n) / (LEVELS.length - 1);
          const near = 1 - Math.abs(now - place) / 0.13;
          if (near <= 0) return;
          ctx.strokeStyle = `rgba(250, 253, 250, ${0.75 * near * (0.25 + 0.75 * place)})`;
          ctx.lineWidth = 0.7 + 1.7 * place;
          ctx.stroke(line);
        });
      }
    });
    ctx.lineWidth = 0.8;
    for (const { x, y, seed } of glints) {
      const turn = (time / (3.4 + 2 * seed) + seed) % 1;
      const light = Math.sin(turn * Math.PI);
      if (light < 0.15) continue;
      const wide = 3 + 3 * seed;
      ctx.beginPath();
      ctx.moveTo(x - wide + turn * 4, y);
      ctx.quadraticCurveTo(x + turn * 4, y - 2, x + wide + turn * 4, y + 0.3);
      ctx.strokeStyle = `rgba(214, 238, 240, ${0.32 * light})`;
      ctx.stroke();
    }
  }
  ctx.lineWidth = 0.9;
  // Between ice, the water is too dark and too narrow to see it run.
  const open = 1 - 4 * season.ice;
  if (open > 0) for (const river of layout.rivers) drawFlow(ctx, river, time, open);
  ctx.restore();
}

/** Shadows of clouds that drift over the land */
export function drawClouds(ctx: CanvasRenderingContext2D, { map, layout }: Diorama, time: number): void {
  const area = groundArea(map);
  const { cloud } = sprites();
  ctx.save();
  ctx.beginPath();
  ctx.rect(area.x, area.y, area.width, area.height);
  ctx.clip();
  ctx.globalAlpha = 0.24;
  for (let i = 0; i < 4; i++) {
    const size = 150 + 110 * hash(i, 1, layout.seed);
    const way = area.width + 2 * size;
    const x = area.x - size + ((hash(i, 2, layout.seed) * way + time * (7 + i)) % way);
    const y = area.y + area.height * hash(i, 3, layout.seed);
    ctx.drawImage(cloud[i % cloud.length]!, x - size, y - size * 0.7, 2 * size, 1.4 * size);
  }
  ctx.restore();
}

