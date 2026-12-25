import { hash, layeredNoise, smoothstep } from './random';

/* Clouds and lights as small pictures. Every puff of smoke in a battle is one of these, scaled, turned and faded. */

const SIZE = 64;
export const PUFFS = 5;

function picture(size: number, pixel: (x: number, y: number, away: number) => readonly [r: number, g: number, b: number, a: number]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [u, v] = [(x + 0.5) / size * 2 - 1, (y + 0.5) / size * 2 - 1];
      const [r, g, b, a] = pixel(u, v, Math.hypot(u, v));
      const at = (y * size + x) * 4;
      image.data[at] = r;
      image.data[at + 1] = g;
      image.data[at + 2] = b;
      image.data[at + 3] = a * 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** A ragged cloud, lit from the upper left */
function puff(n: number, light: readonly number[], dark: readonly number[], thick: number): HTMLCanvasElement {
  return picture(SIZE, (x, y, away) => {
    const rough = layeredNoise(x * 2.6 + 9 + n * 7, y * 2.6 + 9, 4, n + 3);
    const bulge = layeredNoise(x * 1.7 + 30 + n * 5, y * 1.7 + 30, 2, n + 8);
    const body = 1 - away - (rough - 0.5) * 0.75;
    const alpha = smoothstep(0.02, 0.5, body) * thick * (1 - smoothstep(0.82, 1, away));
    const lit = Math.min(Math.max(0.5 - (x * 0.45 + y * 0.6) + (bulge - 0.5) * 1.5 + (rough - 0.5) * 0.7, 0), 1);
    return [0, 1, 2].map((i) => dark[i]! + (light[i]! - dark[i]!) * lit).concat(alpha) as unknown as [number, number, number, number];
  });
}

/** Fire: white hot inside, red where it is thin */
function flame(n: number): HTMLCanvasElement {
  return picture(SIZE, (x, y, away) => {
    const rough = layeredNoise(x * 2.4 + 50 + n * 9, y * 2.4 + 50, 4, n + 30);
    const heat = Math.max(1 - away * 1.05 - (rough - 0.5) * 1.1, 0);
    return [255, Math.min(70 + 260 * heat, 246), Math.min(12 + 300 * Math.max(heat - 0.35, 0), 214), smoothstep(0.02, 0.3, heat) * (1 - smoothstep(0.85, 1, away))];
  });
}

const some = (make: (n: number) => HTMLCanvasElement): readonly HTMLCanvasElement[] => Array.from({ length: PUFFS }, (_, n) => make(n));

export interface Sprites {
  readonly smoke: readonly HTMLCanvasElement[];
  readonly haze: readonly HTMLCanvasElement[];
  readonly dust: readonly HTMLCanvasElement[];
  readonly dirt: readonly HTMLCanvasElement[];
  readonly fire: readonly HTMLCanvasElement[];
  /** Light that falls on what is around it */
  readonly glow: HTMLCanvasElement;
  readonly spark: HTMLCanvasElement;
  readonly cloud: readonly HTMLCanvasElement[];
}

let made: Sprites | null = null;
export function sprites(): Sprites {
  return (made ??= {
    smoke: some((n) => puff(n, [104, 98, 90], [26, 24, 24], 0.92)),
    haze: some((n) => puff(n + 10, [214, 208, 196], [138, 132, 124], 0.7)),
    dust: some((n) => puff(n + 20, [222, 203, 160], [160, 138, 98], 0.72)),
    dirt: some((n) => puff(n + 30, [142, 114, 76], [58, 44, 28], 0.95)),
    fire: some(flame),
    glow: picture(SIZE, (_x, _y, away) => [255, 178, 84, Math.max(1 - away, 0) ** 2.2]),
    spark: picture(32, (_x, _y, away) => [255, 246, 214, Math.max(1 - away, 0) ** 1.6]),
    cloud: Array.from({ length: 2 }, (_, n) => picture(96, (x, y, away) => {
      const rough = layeredNoise(x * 2 + 70 + n * 11, y * 2 + 70, 4, n + 60);
      return [16, 22, 26, smoothstep(0.05, 0.6, 1 - away - (rough - 0.5) * 1.3) * (1 - smoothstep(0.7, 1, away))];
    })),
  });
}

/** One of the pictures, for a number that stays the same for one cloud. */
export const oneOf = (from: readonly HTMLCanvasElement[], seed: number, i = 0): HTMLCanvasElement => from[Math.floor(hash(seed, i, 90) * from.length)]!;
