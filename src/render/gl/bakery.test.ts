import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBakery, type Bakery } from './bakery';

vi.mock('./labels', () => ({
  textureOf: () => {
    const texture = { destroyed: false, source: { update: () => {} }, destroy: () => { texture.destroyed = true; } };
    return texture;
  },
}));
vi.mock('../models/sprites', () => ({ borrowedSprites: () => 0, keepSprites: () => {} }));

const ctx = new Proxy({}, { get: () => () => {}, set: () => true });

/** Paints new pictures for some time, as a war does, and says which of them are still there. */
function play(bakery: Bakery, side: number, frames: number) {
  const pictures = [];
  for (let i = 0; i < frames; i++) {
    pictures.push(bakery.get(`${side} ${i}`, side, side, () => {}));
    bakery.sweep();
  }
  return pictures.filter(({ destroyed }) => !destroyed);
}

describe('pictures of pieces', () => {
  beforeEach(() => vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) }));
  afterEach(() => vi.unstubAllGlobals());

  it('do not pile up when they are large', () => {
    // 0.16 million pixels each: 125 of them are 80 MB. What was seen in the last 240 frames stays.
    expect(play(createBakery(), 400, 890).length).toBeLessThan(310);
  });

  it('all stay as long as they are small', () => {
    expect(play(createBakery(), 40, 890)).toHaveLength(890);
  });
});
