import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadMap, map } from '../../../data/map';
import { CLIMATE_OFFSET, CLIMATE_RANGE, yearlyAt } from '../../../data/map/climate';
import { insetArea } from '../../../data/map/inset';
import { decodeLine, decodeSteps } from '../../../data/map/lines';
import { locate, mapEdges, project } from '../../../data/map/projection';
import { provinceFacts } from '../../../data/map/provinces';
import { biomes as biomesOfGame, type Biome } from '../../../data/mapLook';
import { halves, withoutSteps } from '../../../src/render/gl/pictureWorker';
import { biomes, COAST, compand, DEEPEST, expand, HIGHEST, INSET, metersOf, rootOf, sizes, SLOPE } from './encode';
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

describe('the depth of the sea without steps', () => {
  /** What a graphics card makes of the 16 bits of half a float. */
  const valueOf = (bits: number): number => (bits >> 10 === 0 ? 0 : 2 ** ((bits >> 10) - 15) * (1 + (bits & 1023) / 1024));

  it('gives a gentle slope back that was rounded to stairs', () => {
    const [width, height] = [120, 60];
    const slope = (i: number): number => 20 + (i % width) * 0.21 + Math.floor(i / width) * 0.05;
    const stairs = Uint8Array.from({ length: width * height }, (_, i) => Math.round(slope(i)));
    const smooth = withoutSteps(stairs, width);
    let [most, before] = [0, 0];
    for (let y = 0; y < height; y++) {
      for (let x = 1; x < width; x++) {
        const i = y * width + x;
        [most, before] = [Math.max(most, Math.abs(smooth[i]! - smooth[i - 1]!)), Math.max(before, Math.abs(stairs[i]! - stairs[i - 1]!))];
      }
    }
    expect(before).toBe(1);
    expect(most).toBeLessThan(0.5);
  });

  it('never moves a number by more than was lost when it was rounded', () => {
    // As rough as it gets
    const rough = Uint8Array.from({ length: 64 * 64 }, (_, i) => (i * 7919) % 256);
    expect(withoutSteps(rough, 64).every((value, i) => Math.abs(value - rough[i]!) <= 0.5)).toBe(true);
  });

  it('fits into 16 bits', () => {
    const values = Float32Array.from({ length: 1001 }, (_, i) => i / 1000);
    expect([...halves(values)].every((bits, i) => Math.abs(valueOf(bits) - values[i]!) <= Math.max(values[i]! / 2000, 0.0001))).toBe(true);
    expect([...halves(Float32Array.of(0, 0.5, 1))]).toEqual([0, 0x3800, 0x3c00]);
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

/** The planes of a file, which lie one below the other. */
async function planesOf(name: string, count: number): Promise<Grey[]> {
  const { width, height, at } = await pictureOf(name);
  return Array.from({ length: count }, (_, i) => ({ width, height: height / count, at: (x: number, y: number) => at(x, y + (i * height) / count) }));
}

const spot = (lon: number, lat: number) => project([lon < mapEdges.west ? lon + 360 : lon, lat]);

describe('the pictures of the world', () => {
  let shore: Shore;
  let [coast, right, down, heights, depth] = [] as unknown as [Grey, Grey, Grey, Grey, Grey];
  let [shares, climate] = [[], []] as [Grey[], Grey[]];
  beforeAll(async () => {
    await loadMap();
    shore = readShore(map!);
    [coast, right, down, heights, depth] = await Promise.all([
      pictureOf('coast-0', 'coast-1'), pictureOf('slopes-x-0', 'slopes-x-1'), pictureOf('slopes-y-0', 'slopes-y-1'), pictureOf('heights'), pictureOf('depth'),
    ]);
    [shares, climate] = [(await Promise.all([0, 1, 2, 3].map((i) => planesOf(`biomes-${i}`, 2)))).flat(), await planesOf('climate', 4)];
  }, 120_000);

  it('have the sizes that the loader expects', () => {
    for (const [picture, { width, height }] of [[coast, sizes.coast], [right, sizes.slopes], [down, sizes.slopes], [heights, sizes.heights], [depth, sizes.depth],
      ...shares.map((share) => [share, sizes.biomes] as const), ...climate.map((plane) => [plane, sizes.climate] as const)] as const) {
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

  it('have no stairs in the shallow North Sea', () => {
    // The way that the loader reads it, from the Dogger Bank to the coast of Holland
    const { width, height } = depth;
    const stairs = Uint8Array.from({ length: width * height }, (_, i) => depth.at(i % width, Math.floor(i / width)));
    const smooth = withoutSteps(stairs, width);
    const [[left, top], [rightEdge, bottom]] = [spot(2, 56), spot(5, 53)].map(([x, y]) => [Math.round((x / WIDTH) * width), Math.round((y / HEIGHT) * height)] as const) as [readonly [number, number], readonly [number, number]];
    /** How many pixels are as high as the one beside them, and how many are a whole step away from it. */
    const count = (picture: ArrayLike<number>): { flat: number; steps: number } => {
      let [flat, steps] = [0, 0];
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < rightEdge; x++) {
          const far = Math.abs(picture[y * width + x + 1]! - picture[y * width + x]!);
          if (far < 0.03) flat++;
          if (far > 0.75) steps++;
        }
      }
      return { flat, steps };
    };
    const [before, after] = [count(stairs), count(smooth)];
    expect(after.flat).toBeLessThan(before.flat / 2);
    expect(after.steps).toBeLessThan(before.steps / 2);
  });

  /** What grows around a place, as shares of one. */
  const growsAt = (lon: number, lat: number, size = 20): Record<Biome, number> => {
    const [x, y] = spot(lon, lat);
    const sums = shares.map((share) => {
      let sum = 0;
      for (let dy = -size; dy <= size; dy += 5) for (let dx = -size; dx <= size; dx += 5) sum += read(share, x + dx, y + dy);
      return sum;
    });
    const all = sums.reduce((sum, value) => sum + value, 0);
    return Object.fromEntries(biomes.map((biome, i) => [biome, sums[i]! / all])) as Record<Biome, number>;
  };

  it('know what grows where', () => {
    expect(biomes).toEqual(biomesOfGame);
    const most: readonly [name: string, lon: number, lat: number, some: readonly Biome[]][] = [
      ['the taiga of Komi', 54, 62.5, ['conifer']], ['the forests of Finland', 27, 63.5, ['conifer']], ['the Black Forest and Vosges', 8.2, 48.4, ['conifer', 'broadleaf']],
      ['the fields of Beauce', 1.6, 48.2, ['fields']], ['the fields of Saxony', 11.6, 51.9, ['fields']], ['the black earth at Poltava', 34, 49.4, ['fields']],
      ['the steppe of Kazakhstan', 66, 49.5, ['steppe']], ['the steppe of the Kalmyks', 45.5, 46.2, ['steppe', 'scrub']],
      ['the Sahara', 10, 25, ['sand']], ['the Rub al Khali', 50, 20, ['sand']], ['the tundra of Yamal', 70, 70.5, ['tundra', 'marsh']],
      ['the Congo', 23, 0, ['broadleaf']],
    ];
    for (const [name, lon, lat, some] of most) {
      const grows = growsAt(lon, lat);
      expect(some.reduce((sum, biome) => sum + grows[biome], 0), `${name}: ${JSON.stringify(grows)}`).toBeGreaterThan(0.6);
    }
    // The marshes of the Pripet have woods in between.
    expect(growsAt(27, 52.2).marsh).toBeGreaterThan(0.25);
    expect(growsAt(34, 49.4).marsh).toBeLessThan(0.05);
  });

  it('go from the Sahara to the savanna over hundreds of kilometers, and not along a line', () => {
    const sandAt = (lon: number, lat: number): number => growsAt(lon, lat, 5).sand;
    /** Where sand and the rest are even, going south, for every degree from Senegal to the Nile. */
    const edges = Array.from({ length: 44 }, (_, i) => i - 13).map((lon) => {
      let lat = 19;
      while (lat > 9 && sandAt(lon, lat) > 0.5) lat -= 0.1;
      return lat;
    });
    const steps = edges.slice(1).map((lat, i) => Math.abs(lat - edges[i]!));
    expect(steps.reduce((sum, step) => sum + step, 0) / steps.length).toBeGreaterThan(0.35);
    // Between nearly all sand and nearly none
    const mean = (lat: number): number => edges.reduce((sum, _, i) => sum + sandAt(i - 13, lat), 0) / edges.length;
    expect(mean(19)).toBeGreaterThan(0.85);
    expect(mean(11.5)).toBeLessThan(0.15);
    for (let lat = 11.5; lat < 19; lat += 0.5) expect(mean(lat + 0.5) - mean(lat)).toBeLessThan(0.2);
  });

  it('have shares that make about one together', () => {
    let [least, largest] = [Infinity, 0];
    for (let y = 0; y < sizes.biomes.height; y += 7) {
      for (let x = 0; x < sizes.biomes.width; x += 7) {
        const [u, v] = [((x + 0.5) / sizes.biomes.width) * WIDTH, ((y + 0.5) / sizes.biomes.height) * HEIGHT];
        if (expand(read(coast, u, v), COAST) < 1) continue;
        const sum = shares.reduce((all, share) => all + share.at(x, y), 0) / 255;
        [least, largest] = [Math.min(least, sum), Math.max(largest, sum)];
      }
    }
    expect(least).toBeGreaterThan(0.7);
    expect(largest).toBeLessThan(1.3);
  });

  it('have the same climate as the formulas', () => {
    for (const [x, y] of [[100, 60], [272, 71], [300, 50], [330, 100], [420, 130], [150, 180]] as const) {
      const { mean, swing, mud } = yearlyAt(locate(((x + 0.5) / sizes.climate.width) * WIDTH, ((y + 0.5) / sizes.climate.height) * HEIGHT));
      expect(Math.abs((climate[0]!.at(x, y) / 255) * CLIMATE_RANGE - CLIMATE_OFFSET - mean)).toBeLessThan(0.15);
      expect(Math.abs((climate[1]!.at(x, y) / 255) * CLIMATE_RANGE - CLIMATE_OFFSET - swing)).toBeLessThan(0.15);
      // Woods, sand and rock do not turn to mud, whatever the weather.
      expect(climate[2]!.at(x, y) / 255).toBeLessThan(mud + 0.005);
    }
    expect(read(climate[2]!, ...spot(34, 49.4)) / 255).toBeGreaterThan(0.7);
    expect(read(climate[2]!, ...spot(10, 25)) / 255).toBeLessThan(0.1);
    // Little snow falls in the Gobi and in Tibet, and enough in Russia.
    expect(read(climate[3]!, ...spot(103, 43)) / 255).toBeGreaterThan(0.5);
    expect(read(climate[3]!, ...spot(37.6, 55.75)) / 255).toBeLessThan(0.05);
  });
});

describe('the inset of Europe', () => {
  let [right, down] = [] as unknown as [Grey, Grey];
  let shore: Shore;
  beforeAll(async () => {
    await loadMap();
    shore = readShore(map!);
    [right, down] = await Promise.all((['x', 'y'] as const).map((name) => pictureOf(...Array.from({ length: sizes.inset.parts }, (_, i) => `inset-${name}-${i}`)))) as [Grey, Grey];
  }, 120_000);

  const [left, top, wide] = insetArea;
  const fine = sizes.inset.width / wide;
  /** What the inset adds around a place, a list for each direction. */
  const around = (lon: number, lat: number, size = 100): [number[], number[]] => {
    const [x, y] = spot(lon, lat);
    const [col, row] = [Math.round((x - left) * fine), Math.round((y - top) * fine)];
    const read = (picture: Grey): number[] => {
      const list: number[] = [];
      for (let r = row - size; r < row + size; r += 2) for (let c = col - size; c < col + size; c += 2) list.push(expand(picture.at(c, r), INSET));
      return list;
    };
    return [read(right), read(down)];
  };
  const mean = (list: readonly number[]): number => list.reduce((sum, value) => sum + value, 0) / list.length;
  const steep = ([x, y]: [number[], number[]]): number => mean(x.map((value, i) => Math.hypot(value, y[i]!)));

  it('has the size that the loader expects', () => {
    for (const picture of [right, down]) expect([picture.width, picture.height]).toEqual([sizes.inset.width, sizes.inset.height]);
    expect(sizes.inset.height).toBe(insetArea[3] * fine);
  });

  it('gives mountains ridges and valleys, and leaves plains and the sea alone', () => {
    // The Alps, the Caucasus, the Carpathians and Norway
    for (const [lon, lat] of [[10, 46.7], [43.5, 42.9], [25, 47.4], [8, 61.5]] as const) expect(steep(around(lon, lat)), `${lon}, ${lat}`).toBeGreaterThan(0.02);
    // The low mountains of the Urals
    expect(steep(around(59, 60))).toBeGreaterThan(0.01);
    // Between Kiev and Poltava, the steppe at the Caspian, Holland, the North Sea and the Black Sea
    for (const [lon, lat] of [[32.5, 50], [48, 47], [5.5, 52.5], [3, 56], [34, 43.3]] as const) expect(steep(around(lon, lat)), `${lon}, ${lat}`).toBeLessThan(0.0015);
  });

  it('keeps the land as high as it is: on a large mountainside it adds nothing', () => {
    for (const [lon, lat] of [[10, 46.7], [43.5, 42.9], [8, 61.5], [59, 60]] as const) for (const list of around(lon, lat)) expect(Math.abs(mean(list))).toBeLessThan(0.004);
  });

  it('has no seam: along its rim there is nothing', () => {
    for (const picture of [right, down]) {
      for (let x = 0; x < picture.width; x += 5) for (const y of [0, 1, picture.height - 2, picture.height - 1]) expect(Math.abs(expand(picture.at(x, y), INSET))).toBeLessThan(0.002);
      for (let y = 0; y < picture.height; y += 5) for (const x of [0, 1, picture.width - 2, picture.width - 1]) expect(Math.abs(expand(picture.at(x, y), INSET))).toBeLessThan(0.002);
    }
  });

  it('has valleys that run in all directions, and not in the eight of its pixels', () => {
    // The direction of every steep pixel. Were the pattern of the pixels to show, eight of these would stand out.
    const [x, y] = around(10, 46.7, 300);
    const turns = new Array<number>(16).fill(0);
    x.forEach((dx, i) => {
      if (Math.hypot(dx, y[i]!) > 0.02) turns[Math.round((Math.atan2(y[i]!, dx) / Math.PI) * 8 + 16) % 16]!++;
    });
    const [straight, between] = [0, 1].map((odd) => turns.reduce((sum, count, i) => sum + (i % 2 === odd ? count : 0), 0)) as [number, number];
    expect(straight / between).toBeGreaterThan(0.8);
    expect(straight / between).toBeLessThan(1.25);
  });

  it('has the rivers of the map in its valleys', () => {
    // Beside a river in the mountains the land rises on both sides, so the ground looks toward the river.
    let [toward, away] = [0, 0];
    for (const [, text] of map!.rivers) {
      const line = decodeLine(text);
      line.slice(1).forEach((to, i) => {
        const from = line[i]!;
        const long = Math.hypot(to.x - from.x, to.y - from.y);
        if (long < 1) return;
        const [mx, my, nx, ny] = [(from.x + to.x) / 2, (from.y + to.y) / 2, -(to.y - from.y) / long, (to.x - from.x) / long];
        for (const side of [1, -1]) {
          const [x, y] = [mx + nx * side * 1.2, my + ny * side * 1.2];
          const [c, r] = [Math.floor((x - left) * fine), Math.floor((y - top) * fine)];
          if (c < 0 || r < 0 || c >= right.width || r >= right.height || shore.waterAt(x, y) !== 0) continue;
          const rise = (expand(right.at(c, r), INSET) * nx + expand(down.at(c, r), INSET) * ny) * side;
          if (rise > 0.01) toward++;
          else if (rise < -0.01) away++;
        }
      });
    }
    expect(toward + away).toBeGreaterThan(1000);
    expect(toward / (toward + away)).toBeGreaterThan(0.7);
  });
});
