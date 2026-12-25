import { BufferImageSource } from 'pixi.js';

/** Pixels on a side of the tile, and of the squares of its noise. */
const SIZE = 512;

const random = (seed: number) => (): number => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};

/** Noise that goes on without a seam when tiles lie next to each other. */
function noise(cells: number, seed: number): (x: number, y: number) => number {
  const next = random(seed);
  const values = Float32Array.from({ length: cells * cells }, next);
  return (x, y) => {
    const [u, v] = [(x / SIZE) * cells, (y / SIZE) * cells];
    const [c, r] = [Math.floor(u), Math.floor(v)];
    const ease = (t: number) => t * t * (3 - 2 * t);
    const [p, q] = [ease(u - c), ease(v - r)];
    const at = (dc: number, dr: number) => values[((r + dr) % cells) * cells + ((c + dc) % cells)]!;
    return (at(0, 0) * (1 - p) + at(1, 0) * p) * (1 - q) + (at(0, 1) * (1 - p) + at(1, 1) * p) * q;
  };
}

function layered(cells: number, seed: number, times: number): (x: number, y: number) => number {
  const parts = Array.from({ length: times }, (_, i) => noise(cells * 2 ** i, seed + i));
  const total = 2 - 2 ** (1 - times);
  return (x, y) => parts.reduce((sum, part, i) => sum + part(x, y) / 2 ** i, 0) / total;
}

/** The crowns of a forest from above, each lit from the upper left. */
function woods(): Float32Array {
  const tile = new Float32Array(SIZE * SIZE).fill(0.16);
  const high = new Float32Array(SIZE * SIZE);
  const next = random(7);
  for (let i = 0; i < 1500; i++) {
    const [cx, cy, r, tone] = [next() * SIZE, next() * SIZE, 8 + next() * 7, 0.85 + next() * 0.3];
    for (let y = Math.floor(cy - r); y <= cy + r; y++) {
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        const [dx, dy] = [(x - cx) / r, (y - cy) / r];
        const flat = dx * dx + dy * dy;
        if (flat > 1) continue;
        const z = Math.sqrt(1 - flat);
        const at = ((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE);
        const top = z * r + tone * 4;
        if (top < high[at]!) continue;
        high[at] = top;
        tile[at] = Math.min((0.3 + 0.62 * Math.max(-dx * 0.5 - dy * 0.55 + z * 0.62, 0)) * tone, 1);
      }
    }
  }
  return tile;
}

/** Fields of many farms: patches of slightly different tones with a hedge in between, and furrows. */
function fields(): Float32Array {
  const next = random(21);
  const farms = Array.from({ length: 74 }, () => ({ x: next() * SIZE, y: next() * SIZE, tone: next(), turn: next() * Math.PI, wide: 5 + next() * 4 }));
  const bend = layered(6, 3, 3);
  const tile = new Float32Array(SIZE * SIZE);
  const wrap = (d: number) => d - Math.round(d / SIZE) * SIZE;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const shift = (bend(x, y) - 0.5) * 34;
      let [near, second, own] = [Infinity, Infinity, farms[0]!];
      for (const farm of farms) {
        const far = Math.abs(wrap(x + shift - farm.x)) + Math.abs(wrap(y - shift - farm.y));
        if (far < near) [second, near, own] = [near, far, farm];
        else if (far < second) second = far;
      }
      const furrow = Math.sin(((x * Math.cos(own.turn) + y * Math.sin(own.turn)) / own.wide) * Math.PI * 2);
      const hedge = 0.13 * Math.max(1 - (second - near) / 7, 0);
      tile[y * SIZE + x] = 0.4 + own.tone * 0.2 + furrow * 0.016 - hedge;
    }
  }
  return tile;
}

/** Bare rock and gullies with light from the upper left. */
function rocks(): Float32Array {
  const rough = layered(8, 11, 5);
  const height = (x: number, y: number) => 1 - Math.abs(rough((x + SIZE) % SIZE, (y + SIZE) % SIZE) * 2 - 1);
  const tile = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) tile[y * SIZE + x] = Math.min(Math.max(0.5 + (height(x + 1, y + 1) - height(x - 1, y - 1)) * 5, 0), 1);
  }
  return tile;
}

/** One picture that repeats: woods in red, rocks in green, fields in blue and soft clouds of noise in alpha. */
export function detailTile(): BufferImageSource {
  const [wood, rock, field, cloud] = [woods(), rocks(), fields(), layered(5, 5, 5)];
  const resource = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    resource[i * 4] = wood[i]! * 255;
    resource[i * 4 + 1] = rock[i]! * 255;
    resource[i * 4 + 2] = field[i]! * 255;
    resource[i * 4 + 3] = cloud(i % SIZE, Math.floor(i / SIZE)) * 255;
  }
  return new BufferImageSource({
    resource, width: SIZE, height: SIZE, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha',
    addressMode: 'repeat', scaleMode: 'linear', mipmapFilter: 'linear', autoGenerateMipmaps: true, maxAnisotropy: 1,
  });
}
