import type { Geometry } from 'pixi.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadMap } from '../../../data/map';
import type { Point } from '../../core/hex';
import { buildShapes } from '../regionShapes';
import { chain, fills, landOf, ribbons, ribbonSteps, showSome, someOf, twinOf, type Line, type Parts } from './geometry';
import type { Step } from './steps';
import type { Packed } from './triangles';

const square = (x: number, y: number, size: number): Point[] => [{ x, y }, { x: x + size, y }, { x: x + size, y: y + size }, { x, y: y + size }];

/** How much ground the triangles cover. */
function areaOf({ geometry: { attributes, indexBuffer } }: Pick<Parts, 'geometry'>): number {
  const [points, corners] = [attributes.aPosition!.buffer.data, indexBuffer.data];
  let area = 0;
  for (let i = 0; i < corners.length; i += 3) {
    const [a, b, c] = [corners[i]! * 3, corners[i + 1]! * 3, corners[i + 2]! * 3];
    area += Math.abs((points[b]! - points[a]!) * (points[c + 1]! - points[a + 1]!) - (points[c]! - points[a]!) * (points[b + 1]! - points[a + 1]!)) / 2;
  }
  return area;
}

describe('the land as triangles', () => {
  it('leaves out a sea that lies inside of the land', () => {
    const lands = landOf([square(0, 0, 100), square(30, 30, 20).toReversed(), square(200, 0, 10)]);
    expect(lands.map((rings) => rings.length)).toEqual([2, 1]);
    expect(areaOf(fills(lands.map((rings) => ({ rings, value: 0 }))))).toBeCloseTo(100 * 100 - 20 * 20 + 10 * 10);
  });

  it('fills a region with an enclave and both of its parts', () => {
    expect(areaOf(fills([{ rings: [square(0, 0, 10), square(4, 4, 2), square(20, 0, 5)], value: 3 }]))).toBeCloseTo(100 - 4 + 25);
  });

  it('shows some of the areas, whole and nothing else', () => {
    const all = fills([{ rings: [square(0, 0, 10), square(4, 4, 2)], value: 1 }, { rings: [square(20, 0, 5)], value: 2 }, { rings: [square(40, 0, 3), square(50, 0, 4)], value: 3 }]);
    const geometry = someOf(all);
    showSome(geometry, all, [0, 2]);
    expect(areaOf({ geometry })).toBeCloseTo(100 - 4 + 9 + 16);
    showSome(geometry, all, []);
    expect(areaOf({ geometry })).toBe(0);
  });

  it('fills every province and state of the world', async () => {
    await loadMap();
    const { provinces, regions } = buildShapes();
    const holes = [...provinces, ...regions].filter(([, { outline }]) => {
      const inside = Math.abs(outline.reduce((sum, ring) => sum + ring.reduce((part, { x, y }, i) => {
        const next = ring[i + 1] ?? ring[0]!;
        return part + (x * next.y - next.x * y) / 2;
      }, 0), 0));
      return Math.abs(areaOf(fills([{ rings: outline, value: 1 }])) - inside) > inside * 0.03;
    });
    expect(holes.map(([id]) => id)).toEqual([]);
  });
});

describe('lines as ribbons', () => {
  const [a, b, c, d] = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 1 }, { x: 10, y: 9 }];

  it('joins borders to one line, straight on where three meet', () => {
    const ends = chain([[d, b], [c, b], [a, b]]).map((line) => [line[0]!, line.at(-1)!].toSorted((one, other) => one.y - other.y));
    expect(ends).toHaveLength(2);
    expect(ends).toContainEqual([a, c]);
    expect(ends).toContainEqual([b, d]);
  });

  it('does not turn lines around when their sides matter', () => {
    expect(chain([[b, c], [b, a]], false)).toHaveLength(2);
    const lines = chain([[b, c], [a, b]], false);
    expect(lines.map((line) => [line[0], line.at(-1)])).toEqual([[a, c]]);
  });

  it('shows only the lines that were chosen, also when there are none', () => {
    const all = ribbons([{ points: [{ x: 0, y: 0 }, { x: 5, y: 0 }] }, { points: [{ x: 0, y: 9 }, { x: 5, y: 9 }, { x: 9, y: 9 }] }]);
    const some = someOf(all);
    showSome(some, all, [1]);
    expect([...some.indexBuffer.data].every((corner) => corner >= 4)).toBe(true);
    expect(some.indexBuffer.data).toHaveLength(12);
    showSome(some, all, []);
    expect([...some.indexBuffer.data]).toEqual([0, 0, 0]);
  });

  it('says how far along a river it is from its source, and 1 everywhere on other lines', () => {
    const points = [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 10 }];
    const { attributes: { aShare } } = ribbons([{ points, grows: true }, { points }]).geometry;
    const shares = Array.from({ length: 12 }, (_, i) => aShare!.buffer.data[(i * aShare!.stride! + aShare!.offset!) / 4]);
    expect(shares).toEqual([0, 0, 0.75, 0.75, 1, 1, 1, 1, 1, 1, 1, 1]);
  });
});

describe('triangles that a worker makes', () => {
  const areas = [{ rings: [square(0, 0, 10), square(4, 4, 2)], value: 1 }, { rings: [square(20, 0, 5)], value: 2 }];
  const lines: Line[] = [
    { points: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 0 }, { x: 9, y: 4 }], value: 3, grows: true },
    { points: square(20, 20, 7), closed: true },
    { points: [{ x: 1, y: 1 }] },
  ];
  const numbersOf = ({ geometry, ends }: Parts) => [geometry.buffers[0]!.data, geometry.indexBuffer.data, ends].map((row) => [...row]);
  /** Runs it, and gives messages time to arrive while it waits. */
  async function run<T>(steps: Generator<Step, T>): Promise<T> {
    for (;;) {
      const { done, value } = steps.next();
      if (done) return value as T;
      if (value === 'wait') await new Promise((next) => { setTimeout(next); });
    }
  }
  /** The real worker, without a thread of its own. */
  async function withWorker(Stand: new () => object) {
    vi.resetModules();
    vi.stubGlobal('Worker', Stand);
    return import('./geometry');
  }
  afterEach(() => vi.unstubAllGlobals());

  it('are the same as those that the page makes at once', async () => {
    let work = (_: { data: unknown }): void => {};
    vi.stubGlobal('addEventListener', (_: string, listener: typeof work) => { work = listener; });
    await import('./triangleWorker');
    let orders = 0;
    const { fillSteps, ribbonSteps } = await withWorker(class {
      private tell = (_: { data: unknown }): void => {};
      addEventListener(kind: string, tell: (message: { data: unknown }) => void) { if (kind === 'message') this.tell = tell; }
      postMessage(data: { id: number; packed: Packed }) {
        orders++;
        vi.stubGlobal('postMessage', (answer: unknown) => setTimeout(() => this.tell({ data: structuredClone(answer) })));
        work({ data: structuredClone(data) });
      }
    });
    expect(numbersOf(await run(fillSteps(areas)))).toEqual(numbersOf(fills(areas)));
    expect(numbersOf(await run(ribbonSteps(lines)))).toEqual(numbersOf(ribbons(lines)));
    expect(orders).toBe(2);
  });

  it('come from the page when there is no worker, or when it breaks', async () => {
    const none = await withWorker(class { constructor() { throw new Error('not allowed'); } });
    expect(numbersOf(await run(none.ribbonSteps(lines)))).toEqual(numbersOf(ribbons(lines)));
    const broken = await withWorker(class {
      addEventListener(kind: string, tell: () => void) { if (kind === 'error') setTimeout(tell, 5); }
      postMessage() {}
      terminate() {}
    });
    expect(numbersOf(await run(broken.fillSteps(areas)))).toEqual(numbersOf(fills(areas)));
  });
});

describe('lines from far away', () => {
  /** A coast with a small wave on it that nobody sees from there, and one large cape. */
  const coast = Array.from({ length: 101 }, (_, i) => ({ x: i, y: (i % 2) * 0.3 + (i === 50 ? 20 : 0) }));
  const island = Array.from({ length: 12 }, (_, i) => ({ x: 200 + 0.3 * Math.cos(i * 0.52), y: 0.3 * Math.sin(i * 0.52) }));
  const lines: Line[] = [{ points: coast }, { points: island, closed: true }, { points: [{ x: 0, y: 50 }, { x: 9, y: 50 }] }];
  function made(): Parts {
    const steps = ribbonSteps(lines);
    for (;;) {
      const { done, value } = steps.next();
      if (done) return value as Parts;
    }
  }
  const spots = (geometry: Geometry, from = 0, to?: number) => {
    const corners = geometry.getBuffer('aPosition').data;
    return [...(geometry.indexBuffer.data as Uint32Array).subarray(from, to)].map((at) => ({ x: corners[at * 8]!, y: corners[at * 8 + 1]! }));
  };

  it('have far fewer triangles with the same corners, and keep what sticks out', () => {
    const { geometry, farEnds } = made();
    const far = twinOf(geometry)!;
    expect(twinOf(far)).toBe(geometry);
    expect(far.getBuffer('aPosition')).toBe(geometry.getBuffer('aPosition'));
    expect(farEnds![0]).toBeLessThan(6 * 10);
    const seen = spots(far, 0, farEnds![0]);
    expect(Math.max(...seen.map(({ y }) => y))).toBeCloseTo(20);
    for (const end of [coast[0]!, coast.at(-1)!]) expect(seen.some(({ x }) => x === end.x)).toBe(true);
  });

  it('still show an island that is smaller than what may be left out, and lines that are straight', () => {
    const { geometry, farEnds } = made();
    const far = twinOf(geometry)!;
    expect(farEnds![1]! - farEnds![0]!).toBe(2 * 6);
    expect(spots(far, farEnds![1], farEnds![2]).map(({ x }) => x)).toEqual([0, 0, 9, 0, 9, 9]);
  });

  it('show the same ones as close up', () => {
    const all = made();
    const some = someOf(all);
    showSome(some, all, [2]);
    expect(spots(some)).toEqual(spots(twinOf(some)!));
    showSome(some, all, []);
    expect(new Set(twinOf(some)!.indexBuffer.data)).toEqual(new Set([0]));
  });
});
