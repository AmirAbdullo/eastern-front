import { beforeAll, describe, expect, it } from 'vitest';
import { palette } from '../../../data/mapLook';
import { halfOf, layerOf, layers, noisePicture, type LayerName } from './detail';

const made = new Map<LayerName | 'noise', Uint8Array>();
const [TONE, TOP] = [2, 3];

/** How far neighbors differ on the way across and down, between one line of pixels and the next. */
function steps(bytes: Uint8Array, channel: number): [across: Float64Array, down: Float64Array] {
  const size = Math.sqrt(bytes.length / 4);
  const [across, down] = [new Float64Array(size), new Float64Array(size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const value = bytes[(y * size + x) * 4 + channel]!;
      across[x] = across[x]! + Math.abs(bytes[(y * size + ((x + 1) % size)) * 4 + channel]! - value) / size;
      down[y] = down[y]! + Math.abs(bytes[(((y + 1) % size) * size + x) * 4 + channel]! - value) / size;
    }
  }
  return [across, down];
}

const meanOf = (bytes: Uint8Array, channel: number): number => {
  let sum = 0;
  for (let i = channel; i < bytes.length; i += 4) sum += bytes[i]!;
  return sum / (bytes.length / 4);
};

// All of them take several seconds, and more on a busy computer.
beforeAll(() => {
  for (const name of layers) made.set(name, layerOf(name));
  made.set('noise', noisePicture());
}, 180_000);

describe('the detail of the land', () => {
  it('has a layer for each biome, in the order of the biomes', () => {
    expect(layers.slice(0, 8)).toEqual(Object.keys(palette));
  });

  it('repeats without a seam', () => {
    for (const [name, bytes] of made) {
      for (const channel of [0, 1, TONE, TOP]) {
        for (const lines of steps(bytes, channel)) {
          // The step from the last line to the first is one like all others.
          const inside = [...lines.slice(0, -1)];
          expect(lines.at(-1), `${name}, channel ${channel}`).toBeLessThanOrEqual(Math.max(...inside) * 1.05 + 0.05);
          expect(lines.at(-1), `${name}, channel ${channel}`).toBeGreaterThanOrEqual(Math.min(...inside) * 0.95 - 0.05);
        }
      }
    }
  });

  it('changes neither the color nor the light of the land on average', () => {
    for (const name of layers) {
      const bytes = made.get(name)!;
      expect(Math.abs(meanOf(bytes, TONE) - 127.5), name).toBeLessThan(0.5);
      for (const channel of [0, 1]) expect(Math.abs(meanOf(bytes, channel) - 128), name).toBeLessThan(1);
    }
  });

  it('has no corner that is darker or lighter than the rest, because it would show again and again', () => {
    for (const name of layers) {
      let small: Uint8Array = made.get(name)!;
      while (small.length > 4 * 4 * 4) small = halfOf(small);
      for (let i = TONE; i < small.length; i += 4) expect(Math.abs(small[i]! - 127.5), name).toBeLessThan(name === 'fields' ? 14 : 8);
    }
  });

  it('says by the height what grows on a field', () => {
    const bytes = made.get('fields')!;
    const share = (from: number, to: number): number => {
      let count = 0;
      for (let i = TOP; i < bytes.length; i += 4) if (bytes[i]! >= from * 255 && bytes[i]! < to * 255) count++;
      return count / (bytes.length / 4);
    };
    const [ripe, plowed, green, trees] = [share(0, 0.16), share(0.2, 0.38), share(0.42, 0.62), share(0.85, 1.01)];
    for (const kind of [plowed, green, ripe]) expect(kind).toBeGreaterThan(0.12);
    expect(trees).toBeGreaterThan(0.02);
    expect(trees).toBeLessThan(0.15);
    // Nothing but edges in between
    expect(plowed + green + ripe + trees).toBeGreaterThan(0.93);
  });

  it('cuts gullies into the steppe, with flat land between them', () => {
    const bytes = made.get('steppe')!;
    let [steep, count] = [0, 0];
    for (let i = 0; i < bytes.length; i += 4, count++) if (Math.hypot(bytes[i]! - 128, bytes[i + 1]! - 128) > 0.3 * 127) steep++;
    expect(steep / count).toBeGreaterThan(0.08);
    expect(steep / count).toBeLessThan(0.45);
  });

  it('keeps the mean when it gets smaller', () => {
    let small: Uint8Array = made.get('town')!;
    while (small.length > 4) small = halfOf(small);
    expect(Math.abs(small[TONE]! - 127.5)).toBeLessThan(2);
  });
});

describe('noise and clouds', () => {
  it('has as much of every value, so that a shader gets the share it asks for', () => {
    const bytes = made.get('noise')!;
    for (const channel of [0, 1]) {
      for (const part of [0.1, 0.25, 0.5, 0.75, 0.9]) {
        let below = 0;
        for (let i = channel; i < bytes.length; i += 4) if (bytes[i]! < part * 255) below++;
        expect(Math.abs(below / (bytes.length / 4) - part), `channel ${channel}, ${part}`).toBeLessThan(0.02);
      }
    }
  });
});
