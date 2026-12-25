import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadMap, map } from '../../../data/map';
import { decodeSteps } from '../../../data/map/lines';
import { mapEdges, project } from '../../../data/map/projection';
import { provinceFacts } from '../../../data/map/provinces';
import { COAST, compand, DEEPEST, expand, HIGHEST, metersOf, rootOf, sizes, SLOPE } from './encode';
import { HEIGHT, readShore, WIDTH, type Shore } from './shore';

/* The pictures in src/art/map/ as they are, decoded again. */

describe('numbers as grey', () => {
  it('gives slopes back well enough', () => {
    for (let slope = -0.3; slope <= 0.3; slope += 0.0005) expect(Math.abs(expand(compand(slope, SLOPE), SLOPE) - slope)).toBeLessThan(0.01);
    for (let slope = -0.01; slope <= 0.01; slope += 0.0001) expect(Math.abs(expand(compand(slope, SLOPE), SLOPE) - slope)).toBeLessThan(0.0005);
  });

  it('has the same flat ground and the same coast everywhere', () => {
    expect([compand(0, SLOPE), expand(128, SLOPE)]).toEqual([128, 0]);
    expect([compand(1e6, COAST), compand(-1e6, COAST)]).toEqual([255, 1]);
  });

  it('keeps lowlands apart', () => {
    for (const meters of [5, 20, 100, 500, 3000, 8848]) expect(Math.abs(metersOf(rootOf(meters, HIGHEST), HIGHEST) - meters)).toBeLessThan(3 + meters * 0.05);
    expect(rootOf(-28, HIGHEST)).toBe(0);
  });
});

interface Grey { readonly width: number; readonly height: number; readonly at: (x: number, y: number) => number }

/** Halves lie beside each other. */
async function pictureOf(...names: string[]): Promise<Grey> {
  const parts = await Promise.all(names.map((name) => sharp(`src/art/map/${name}.webp`).extractChannel(0).raw().toBuffer({ resolveWithObject: true })));
  const { width, height } = parts[0]!.info;
  return { width: width * parts.length, height, at: (x, y) => parts[Math.floor(x / width)]!.data[y * width + (x % width)]! };
}

/** What a shader reads at a spot of the map: the mean of the four pixels around it. */
function read({ width, height, at }: Grey, x: number, y: number): number {
  const [u, v] = [Math.min(Math.max((x / WIDTH) * width - 0.5, 0), width - 1.001), Math.min(Math.max((y / HEIGHT) * height - 0.5, 0), height - 1.001)];
  const [c, r] = [Math.floor(u), Math.floor(v)];
  const [p, q] = [u - c, v - r];
  return (at(c, r) * (1 - p) + at(c + 1, r) * p) * (1 - q) + (at(c, r + 1) * (1 - p) + at(c + 1, r + 1) * p) * q;
}

const spot = (lon: number, lat: number) => project([lon < mapEdges.west ? lon + 360 : lon, lat]);

describe('the pictures of the world', () => {
  let shore: Shore;
  let [coast, right, down, heights, depth] = [] as unknown as [Grey, Grey, Grey, Grey, Grey];
  beforeAll(async () => {
    await loadMap();
    shore = readShore(map!);
    [coast, right, down, heights, depth] = await Promise.all([
      pictureOf('coast-0', 'coast-1'), pictureOf('slopes-x-0', 'slopes-x-1'), pictureOf('slopes-y-0', 'slopes-y-1'), pictureOf('heights'), pictureOf('depth'),
    ]);
  }, 120_000);

  it('have the sizes that the loader expects', () => {
    for (const [picture, { width, height }] of [[coast, sizes.coast], [right, sizes.slopes], [down, sizes.slopes], [heights, sizes.heights], [depth, sizes.depth]] as const) {
      expect([picture.width, picture.height]).toEqual([width, height]);
    }
  });

  it('have all provinces on land', () => {
    // Spitsbergen and some islands lie above the edge of the map.
    const steps = decodeSteps(map!.middles);
    const wrong = Object.entries(provinceFacts).filter(([, { at: [lon, lat] }], i) => {
      const [x, y] = spot(lon, lat);
      return y > 0 && expand(read(coast, x + steps[i]!.x, y + steps[i]!.y), COAST) <= 0;
    });
    expect(wrong.map(([id]) => id)).toEqual([]);
  });

  it('say how far the coast is', () => {
    // Pixels all over the world that are close to a coast
    const errors: number[] = [];
    for (let i = 0; i < shore.lines.length; i += 4 * 11) {
      for (const [dx, dy] of [[0, 0], [3, 1], [-2, 4], [0, -5]] as const) {
        const [x, y] = [Math.floor((shore.lines[i]! / WIDTH) * coast.width) + dx, Math.floor((shore.lines[i + 1]! / HEIGHT) * coast.height) + dy];
        if (x < 0 || y < 0 || x >= coast.width || y >= coast.height) continue;
        const far = shore.distance(((x + 0.5) / coast.width) * WIDTH, ((y + 0.5) / coast.height) * HEIGHT, 12);
        if (Math.abs(far) <= 10) errors.push(Math.abs(expand(coast.at(x, y), COAST) - far));
      }
    }
    errors.sort((one, other) => one - other);
    expect(errors.length).toBeGreaterThan(50_000);
    // WebP leaves a few single pixels that are a little further off.
    expect(errors[Math.floor(errors.length * 0.999)]).toBeLessThan(1);
    expect(errors.at(-1)).toBeLessThan(1.5);
  }, 60_000);

  /** Mean slopes around a place, and how steep it is whichever way. */
  const slopesAt = (lon: number, lat: number, size = 20) => {
    const [x, y] = spot(lon, lat);
    let [sumRight, sumDown, steep, count] = [0, 0, 0, 0];
    for (let dy = -size; dy <= size; dy += 4) {
      for (let dx = -size; dx <= size; dx += 4) {
        const [r, d] = [expand(read(right, x + dx, y + dy), SLOPE), expand(read(down, x + dx, y + dy), SLOPE)];
        [sumRight, sumDown, steep, count] = [sumRight + r, sumDown + d, steep + Math.hypot(r, d), count + 1];
      }
    }
    return { right: sumRight / count, down: sumDown / count, steep: steep / count };
  };

  it('know mountains from plains', () => {
    // The Alps, the Caucasus and the Carpathians, and then the Donbas and the steppe at the Caspian
    for (const [lon, lat] of [[10, 46.5], [43, 43], [25, 45.6]] as const) expect(slopesAt(lon, lat).steep).toBeGreaterThan(0.025);
    expect(slopesAt(39, 48).steep).toBeLessThan(0.01);
    expect(slopesAt(48, 47).steep).toBeLessThan(0.001);
  });

  it('rise the right way', () => {
    // From the coast of Chile to the east, from India to the north, and from the Black Sea at Trabzon to the south
    expect(slopesAt(-69.6, -20.5).right).toBeGreaterThan(0.01);
    expect(slopesAt(84, 28).down).toBeLessThan(-0.01);
    expect(slopesAt(39.7, 40.8).down).toBeGreaterThan(0.01);
  });

  it('have no slopes at sea', () => {
    for (const [lon, lat] of [[-30, 40], [34, 43], [50.5, 42], [4, 55]] as const) expect(slopesAt(lon, lat).steep).toBeLessThan(0.001);
  });

  it('are as high and as deep as the world', () => {
    const [high, deep] = [(lon: number, lat: number) => metersOf(read(heights, ...spot(lon, lat)), HIGHEST), (lon: number, lat: number) => metersOf(read(depth, ...spot(lon, lat)), DEEPEST)];
    expect(high(86.9, 28)).toBeGreaterThan(5000);
    expect(Math.abs(high(37.6, 55.75) - 155)).toBeLessThan(40);
    expect(high(-30, 40)).toBeLessThan(5);
    expect(deep(-30, 30)).toBeGreaterThan(3500);
    expect(deep(34, 43)).toBeGreaterThan(1800);
    // The North Sea
    expect(Math.abs(deep(4, 54) - 40)).toBeLessThan(20);
  });
});
