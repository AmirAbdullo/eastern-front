import { Buffer, BufferImageSource, BufferUsage, Container, Geometry, ImageSource, UniformGroup, type TextureSource } from 'pixi.js';
import { loadScenery } from '../../../data/map/scenery';
import atlasUrl from '../../art/scenery.webp?url';
import type { Point } from '../../core/hex';
import { share } from '../lod';
import { roundLine } from '../regionShapes';
import type { Area, FrameInfo, MapLayer } from './frame';
import { ribbons, ribbonSteps } from './geometry';
import { createNearby, drawNear, type Nearby, type NearPictures, type Way } from './nearby';
import type { Pictures } from './pictures';
import { ATLAS, boxes } from './sceneryAtlas';
import { APART, BATCH, buildingsProgram, LEVELS, lightsProgram, NEAR_REACH, NEAR_SQUARE, planProgram, railProgram, treesProgram } from './shaders/scenery';
import type { Step } from './steps';
import { depthIn, harborOf, housesOf, roofOf, townOf, worksFor, worksOf, type Building, type IsFree, type Town } from './towns';
import { discard, f32, meshOf, vec, type Basis, type MapMesh } from './view';

/*
 * What stands on the land and is no part of the game: rails, the ground plans of towns, trees, houses, factories and harbors.
 * Nothing of it can be clicked, and nothing of it says anything about the rules, except that factories stand where there are some.
 * It all comes up little by little as the map gets closer, by the ranges in lod.ts. (Package D, with shaders/scenery.ts.)
 */

/** From this scale on, rails and rivers keep their width on the screen. Before, they grow with the land. */
const [RAILS_WIDEST, RIVERS_WIDEST] = [4.2, 2.2];
/** How wide a rail is in map units, and at least in CSS pixels. */
const RAIL = { wide: 1.5, least: 2.4 } as const;
/** How wide a river is for each step of its value, as in gl/ground.ts. */
const RIVER = 0.85;
const riverHalf = (rank: number): number => (Math.max(5.4 - rank * 0.55, 1) * RIVER) / 2;

/** Milliseconds for one frame that this may take to get ready, and in which it fades in once it is. */
const [TURN, FADE] = [3, 500];
/** Harbors belong to cities that are this close to the coast, in map units from the edge of the city. */
const SHORE = 11;
/** More buildings than there can ever be in view. */
const MOST = 2 ** 20;
/** How far beyond the screen buildings are ready, as a share of it. */
const AROUND = 0.3;

/** The view and the land around it. */
const grown = ({ left, top, width, height }: Area): Area => ({ left: left - width * AROUND, top: top - height * AROUND, width: width * (1 + 2 * AROUND), height: height * (1 + 2 * AROUND) });
const isIn = ({ left, top, width, height }: Area, { at: { x, y }, reach }: Pick<Town, 'at' | 'reach'>): boolean =>
  x > left - reach * 1.6 && y > top - reach * 1.6 && x < left + width + reach * 1.6 && y < top + height + reach * 1.6;

/** Four corners from 0 to 1 and their two triangles. */
const CORNERS = [0, 0, 1, 0, 1, 1, 0, 1] as const;
const vertices = (data: Float32Array<ArrayBuffer>): Buffer => new Buffer({ data, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
const indices = (data: Uint32Array<ArrayBuffer>): Buffer => new Buffer({ data, usage: BufferUsage.INDEX | BufferUsage.COPY_DST });

/** Many squares in one shape, each with its number, so that the card draws a whole batch of trees at once. */
function batchOf(count: number): Geometry {
  const corners = Float32Array.from({ length: count * 4 * 3 }, (_, i) => (i % 3 === 2 ? Math.floor(i / 12) : CORNERS[(Math.floor(i / 3) % 4) * 2 + (i % 3)]!));
  const buffer = vertices(corners);
  return new Geometry({
    attributes: { aCorner: { buffer, format: 'float32x2', stride: 12, offset: 0 }, aNumber: { buffer, format: 'float32', stride: 12, offset: 8 } },
    indexBuffer: indices(Uint32Array.from({ length: count * 6 }, (_, i) => Math.floor(i / 6) * 4 + [0, 1, 2, 0, 2, 3][i % 6]!)),
  });
}

/** Numbers for each building: where it is, its picture in the atlas, how large it is, when it comes up, whether it is industry, and two colors of four bytes. */
const BUILDING = 11;
const pictureOf = ({ kind, picture, size }: Building): [x: number, y: number, width: number, height: number, wide: number] => {
  const { x, y, size: side, wide } = boxes[kind][picture]!;
  return [x / ATLAS.width, y / (ATLAS.height * 2), side / ATLAS.width, side / (ATLAS.height * 2), wide * size];
};
function pack(buildings: readonly Building[], isIndustry: boolean): Float32Array<ArrayBuffer> {
  const data = new Float32Array(buildings.length * BUILDING);
  const colors = new Uint8Array(data.buffer);
  buildings.forEach((building, i) => {
    const { at, late, roof, wall } = building;
    const [x, y, width, height, wide] = pictureOf(building);
    data.set([at.x, at.y, x, y, width, height, wide, late, Number(isIndustry)], i * BUILDING);
    colors.set([...roof, 255, ...wall, 255], (i * BUILDING + 9) * 4);
  });
  return data;
}
function buildingShape(buffer: Buffer): Geometry {
  const stride = BUILDING * 4;
  const attribute = (format: 'float32x2' | 'float32x3' | 'float32x4' | 'unorm8x4', offset: number) => ({ buffer, format, stride, offset: offset * 4, instance: true });
  return new Geometry({
    attributes: {
      aCorner: { buffer: vertices(new Float32Array(CORNERS)), format: 'float32x2' },
      aAt: attribute('float32x2', 0), aBox: attribute('float32x4', 2), aLook: attribute('float32x3', 6), aRoof: attribute('unorm8x4', 9), aWall: attribute('unorm8x4', 10),
    },
    indexBuffer: indices(new Uint32Array([0, 1, 2, 0, 2, 3])),
  });
}

/** Numbers for each town: where it is, its size, turn and seed, whether it shows, and the color of its roofs. */
const TOWN = 7;
function townShape(towns: readonly Town[]): Geometry {
  const data = new Float32Array(Math.max(towns.length, 1) * TOWN);
  const colors = new Uint8Array(data.buffer);
  towns.forEach((town, i) => {
    data.set([town.at.x, town.at.y, town.reach, town.turn, town.seed, 1], i * TOWN);
    colors.set([...roofOf(town), 255], (i * TOWN + 6) * 4);
  });
  const buffer = vertices(data);
  const attribute = (format: 'float32x2' | 'float32x4' | 'unorm8x4', offset: number) => ({ buffer, format, stride: TOWN * 4, offset: offset * 4, instance: true });
  return new Geometry({
    attributes: { aCorner: { buffer: vertices(new Float32Array(CORNERS)), format: 'float32x2' }, aAt: attribute('float32x2', 0), aTown: attribute('float32x4', 2), aRoof: attribute('unorm8x4', 6) },
    indexBuffer: indices(new Uint32Array([0, 1, 2, 0, 2, 3])),
    instanceCount: Math.max(towns.length, 1),
  });
}

const tableOf = (resource: Uint8Array<ArrayBuffer>, width: number, height: number): BufferImageSource => new BufferImageSource({
  resource, width, height, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha', scaleMode: 'nearest', addressMode: 'clamp-to-edge', autoGenerateMipmaps: false,
});
const nothingNear = (): BufferImageSource => tableOf(new Uint8Array([255, 128, 255, 128]), 1, 1);

/** The pictures of all things. Its numbers have to arrive as they are, whatever colors the screen has. */
async function loadAtlas(): Promise<ImageSource> {
  const answer = await fetch(atlasUrl);
  if (!answer.ok) throw new Error(`${atlasUrl}: ${answer.status}`);
  const resource = await createImageBitmap(await answer.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  return new ImageSource({ resource, alphaMode: 'no-premultiply-alpha', scaleMode: 'linear', mipmapFilter: 'linear', addressMode: 'clamp-to-edge', autoGenerateMipmaps: true });
}

/** What is known of a map once everything has loaded. */
interface Land {
  readonly rails: Geometry;
  readonly near: NearPictures;
  readonly towns: readonly Town[];
  readonly isFree: IsFree;
  /** The same for the houses of one town, which also may not stand in a larger one. */
  readonly isFreeFor: (index: number) => IsFree;
  readonly coasts: Nearby;
}

/** Everything that takes time, in small steps. */
function* prepare({ shapes, coasts }: Basis, { rails, places }: Awaited<ReturnType<typeof loadScenery>>): Generator<Step, Land> {
  const { origin, width, height } = shapes;
  const isOnMap = ({ x, y }: Point): boolean => x > -100 && y > -100 && x < width + 100 && y < height + 100;
  const lines: { readonly rank: number; readonly points: readonly Point[] }[] = [];
  for (const { rank, line } of rails) {
    const points = line.map(({ x, y }) => ({ x: x - origin.x, y: y - origin.y }));
    if (points.some(isOnMap)) lines.push({ rank, points: roundLine(points) });
    yield;
  }
  // The main lines lie on top of the others.
  const shape = yield* ribbonSteps(lines.toSorted((a, b) => b.rank - a.rank).map(({ rank, points }) => ({ points, value: rank })));
  const towns = places.map((place) => townOf(place, origin)).filter(({ at }) => isOnMap(at));
  yield;
  const [rivers, tracks] = [shapes.rivers.map(({ rank, line }): Way => ({ points: line, half: riverHalf(rank) })), lines.map(({ points }): Way => ({ points, half: RAIL.wide / 2 }))];
  const near = yield* drawNear(shapes, NEAR_SQUARE, NEAR_REACH, rivers, tracks, towns);
  const [toRiver, toRail] = [yield* createNearby(rivers), yield* createNearby(tracks)];
  const turnOf = (ring: readonly Point[]): number => ring.reduce((sum, { x, y }, i) => {
    const next = ring[i + 1] ?? ring[0]!;
    return sum + x * next.y - next.x * y;
  }, 0);
  // The basis has the coasts of the land first, and then those of the lakes. Land goes around the way that the largest one does.
  const count = shapes.layers.reduce((sum, { is, shapes: rings }) => sum + (is === 'land' ? rings.length : 0), 0);
  const turns = coasts.map(turnOf);
  const main = Math.sign(turns.slice(0, count).reduce((most, turn) => (Math.abs(turn) > Math.abs(most) ? turn : most), 0));
  yield;
  const shores = yield* createNearby(coasts.map((ring, i): Way => ({ points: [...ring, ring[0]!], half: 0, land: i < count ? main : -Math.sign(turns[i]!) })));
  const isFree: IsFree = (spot, room) => {
    const [shore, river, rail] = [shores.closest(spot, room + 0.6), toRiver.closest(spot, room + 3), toRail.closest(spot, room + 1)];
    if (shore || (river && river.far < river.half * 0.6 + room) || (rail && rail.far < rail.half * 0.6 + room)) return false;
    // Far from any coast, it can still be in the middle of a bay.
    return shores.closest(spot, 32)?.isDry ?? true;
  };
  return {
    rails: shape.geometry, near, towns, coasts: shores, isFree,
    isFreeFor(index) {
      const { at, reach } = towns[index]!;
      const larger = towns.slice(0, index).filter((other) => Math.hypot(other.at.x - at.x, other.at.y - at.y) < (other.reach + reach) * 1.6);
      return (spot, room) => isFree(spot, room) && larger.every((other) => depthIn(other, spot) < 0);
    },
  };
}

/**
 * One for each map, made in steps with room for others in between. It lies on the land and the rivers, and under all borders.
 * What comes later still has its meshes from the start, with shapes too small to see, or the graphics card would learn their
 * programs while somebody is looking.
 */
export function* createScenery(basis: Basis, pictures: Pictures): Generator<void, MapLayer> {
  const { shapes, surface: onGround, glow: onGlow } = basis;
  const [surface, glow] = [new Container(), new Container()];

  /* ---------- Meshes ---------- */

  /** How far the things have come up: houses, industry, ground plans, and by how much rivers are slimmer than from afar. */
  const grow = new UniformGroup({ uGrow: vec(0, 0, 0, 1) });
  const plansReach = new UniformGroup({ uReach: f32(1.75) });
  const growTrees = new UniformGroup({ uGrow: vec(0, 0, 0, 0), uGrid: vec(0, 0, 1, 0), uCount: vec(0, 0), uDense: f32(1) });
  const [shade, light] = [1, 0].map((value) => new UniformGroup({ uShade: f32(value) })) as [UniformGroup, UniformGroup];
  const look = new UniformGroup({ uLines: vec(0, 0, 0, 1), uWide: vec(RAIL.wide, RAIL.least) });
  let atlas: TextureSource = tableOf(new Uint8Array([128, 128, 128, 0]), 1, 1);
  let [near, clearings] = [nothingNear(), nothingNear()];
  const { climate: uClimate, heights: uHeights, coast: uCoast, noise: uNoise, biomesA: uBiomesA, biomesB: uBiomesB } = pictures;
  const weather = { ...onGround.shared, uClimate, uHeights };

  const nowhere = ribbons([{ points: [{ x: -900, y: -900 }, { x: -899, y: -900 }] }]).geometry;
  const rails = meshOf(nowhere, railProgram(), { look, ...weather });
  const plans = meshOf(townShape([]), planProgram(), { grow, plansReach, ...weather, uCoast, uNear: near, uTowns: clearings });
  const lights = meshOf(plans.geometry, lightsProgram(), { grow, plansReach, ...onGlow.shared, uClimate, uHeights });
  lights.blendMode = 'add';
  yield;
  const batch = batchOf(BATCH);
  const wood = { growTrees, ...weather, uCoast, uNoise, uBiomesA, uBiomesB, uAtlas: atlas, uNear: near, uTowns: clearings };
  const [treeShades, trees] = [shade, light].map((kind) => meshOf(batch, treesProgram(), { kind, ...wood })) as [MapMesh, MapMesh];
  yield;
  const listed = vertices(new Float32Array(BUILDING));
  const list = buildingShape(listed);
  const [houseShades, houses] = [shade, light].map((kind) => meshOf(list, buildingsProgram(), { kind, grow, ...weather, uAtlas: atlas })) as [MapMesh, MapMesh];
  surface.addChild(plans, rails, treeShades, houseShades, trees, houses);
  glow.addChild(lights);
  yield;

  /* ---------- What comes later ---------- */

  let work: ReturnType<typeof prepare> | null = null;
  let land: Land | null = null;
  let [isAsked, isLoading, isGone] = [false, false, false];
  /** From 0 to 1 while everything that has come fades in. */
  let shown = 0;
  /** The houses of each town in `land.towns`, ready for the card, and how many towns have theirs. */
  const built: (Float32Array<ArrayBuffer> | undefined)[] = [];
  let done = 0;
  /** The next town in the list that may still need its houses. */
  let next = 0;
  /** From 0 to 1 while the houses in view fade in, once all of them are there. */
  let settled = 0;
  let works: { readonly from: unknown; readonly data: Float32Array<ArrayBuffer> } | null = null;

  async function load(): Promise<void> {
    isLoading = true;
    try {
      const [scenery, picture] = await Promise.all([loadScenery(), loadAtlas().catch((error: unknown) => {
        console.warn('The pictures of trees and houses did not come. The map goes without.', error);
        return null;
      })]);
      if (isGone) {
        picture?.destroy();
        return;
      }
      if (picture) {
        for (const mesh of [treeShades, trees, houseShades, houses]) mesh.shader!.resources.uAtlas = picture;
        atlas.destroy();
        atlas = picture;
      }
      work = prepare(basis, scenery);
    } catch (error) {
      console.warn('Rails and towns did not come. The map goes without.', error);
    } finally {
      isLoading = false;
    }
  }

  /** The towns around the view that have no houses so far, by their places in the list. */
  function missingIn(area: Area): number[] {
    if (done === land!.towns.length) return [];
    const around = grown(area);
    return land!.towns.flatMap((town, i) => (!built[i] && isIn(around, town) ? [i] : []));
  }

  /** Goes on with what takes time. Returns whether there is more of it. */
  function goOn(area: Area): boolean {
    const until = performance.now() + TURN;
    while (work && performance.now() < until) {
      const { done: isDone, value } = work.next();
      if (isDone) {
        work = null;
        arrive(value as Land);
      }
    }
    if (!land || done === land.towns.length) return work !== null;
    // First where somebody looks, and then the large ones
    const seen = missingIn(area);
    while (done < land.towns.length && performance.now() < until) {
      while (built[next]) next++;
      const index = seen.pop() ?? next;
      built[index] = pack(housesOf(land.towns[index]!, land.isFreeFor(index)), false);
      done++;
    }
    return done < land.towns.length;
  }

  function arrive(next: Land): void {
    land = next;
    const old = [near, clearings];
    const { width, height, lines, towns } = next.near;
    [near, clearings] = [tableOf(lines, width, height), tableOf(towns, width, height)];
    for (const mesh of [plans, treeShades, trees]) [mesh.shader!.resources.uNear, mesh.shader!.resources.uTowns] = [near, clearings];
    for (const picture of old) picture.destroy();
    const [oldRails, oldTowns] = [rails.geometry, plans.geometry];
    rails.geometry = next.rails;
    // Small ones first, or a village would lie on a city.
    plans.geometry = lights.geometry = townShape(next.towns.toReversed());
    oldRails.destroy(true);
    oldTowns.destroy(true);
  }

  /* ---------- What stands in view ---------- */

  /** The part of the map whose buildings the card has, and what it was made from. */
  let listedFor: { readonly area: Area; readonly from: unknown } | null = null;

  /** Factories and harbors beside the cities that have industry. */
  function industry(factories: Readonly<Record<string, number>>): Float32Array<ArrayBuffer> {
    if (works?.from === factories) return works.data;
    const all: Building[] = [];
    for (const [id, { city }] of shapes.regions) {
      const count = factories[id] ?? 0;
      if (count === 0) continue;
      // The mark of a city can lie a little beside the town that it stands for, and the large ones come first.
      const isNear = (most: number) => ({ at }: Town): boolean => Math.hypot(at.x - city.x, at.y - city.y) < most;
      const town = land!.towns.find(isNear(8)) ?? land!.towns.find(isNear(24)) ?? townOf({ at: { x: city.x + shapes.origin.x, y: city.y + shapes.origin.y }, size: 2, turn: 0 }, shapes.origin);
      all.push(...worksOf(town, worksFor(count), land!.isFree));
      const shore = land!.coasts.closest(town.at, Math.min(town.reach + SHORE, 32));
      if (shore) all.push(harborOf(town, shore.at));
    }
    works = { from: factories, data: pack(all, true) };
    return works.data;
  }

  /** Hands the buildings in view and around it to the card, from north to south. */
  function listBuildings({ left, top, width, height }: Area, factories: Readonly<Record<string, number>>): void {
    const isKnown = listedFor !== null && listedFor.from === factories
      && left >= listedFor.area.left && top >= listedFor.area.top && left + width <= listedFor.area.left + listedFor.area.width && top + height <= listedFor.area.top + listedFor.area.height;
    if (isKnown) return;
    const area = grown({ left, top, width, height });
    listedFor = { area, from: factories };
    const own = industry(factories);
    const parts = land!.towns.flatMap((town, i) => (built[i] && isIn(area, town) ? [built[i]] : []));
    parts.push(own);
    const count = parts.reduce((sum, { length }) => sum + length / BUILDING, 0);
    const all = new Float32Array(Math.max(count, 1) * BUILDING);
    let used = 0;
    for (const part of parts) {
      all.set(part, used);
      used += part.length;
    }
    // Sorted by a number that has both the height of the map and where in the list it is
    const order = Float64Array.from({ length: count }, (_, i) => Math.round((all[i * BUILDING + 1]! + 1000) * 16) * MOST + i).sort();
    const sorted = new Float32Array(all.length);
    // As bytes, because the colors are no numbers and may not be changed by reading them as some.
    const [from, to] = [new Uint32Array(all.buffer), new Uint32Array(sorted.buffer)];
    order.forEach((key, i) => {
      const at = (key % MOST) * BUILDING;
      for (let k = 0; k < BUILDING; k++) to[i * BUILDING + k] = from[at + k]!;
    });
    listed.data = sorted;
    list.instanceCount = Math.max(count, 1);
  }

  /** Lays the grid of the trees over the view. Its places belong to the land, so nothing moves with the camera. `dense` is how many of the young ones are there. */
  function plantTrees({ left, top, width, height }: Area, levels: readonly number[], dense: number): void {
    const finest = Math.max(levels.findLastIndex((level) => level > 0), 0);
    const apart = APART / 2 ** finest;
    // Tall ones below the view still show, and so do shadows from the left.
    const [first, last] = [Math.floor((left - 5) / apart) - 1, Math.ceil((left + width + 4) / apart) + 1];
    const [upper, lower] = [Math.floor((top - 4) / apart) - 1, Math.ceil((top + height + 6) / apart) + 1];
    const { uniforms } = growTrees;
    (uniforms.uGrid as Float32Array).set([first, upper, last - first, finest]);
    (uniforms.uCount as Float32Array).set([lower - upper, 0]);
    (uniforms.uGrow as Float32Array).set(levels);
    uniforms.uDense = dense;
    batch.instanceCount = Math.ceil(((last - first) * (lower - upper)) / BATCH);
  }

  return {
    surface,
    glow,
    update({ when, camera: { scale }, state }, { graphics, still, passed, area }: FrameInfo) {
      // Only the title has an hour of its own. It shows the map from too far away for any of this.
      const isPlayed = when.hour === undefined;
      if (isPlayed && !isAsked) {
        isAsked = true;
        void load();
      }
      const isBusy = isPlayed && goOn(area);
      if (land && shown < 1) shown = still ? 1 : Math.min(shown + passed / FADE, 1);
      const eased = shown * shown * (3 - 2 * shown);
      const see = (what: Parameters<typeof share>[0]): number => share(what, scale) * eased;

      const [main, others] = [see('mainRails'), see('rails')];
      (look.uniforms.uLines as Float32Array).set([main * 0.9, others * 0.8, share('ties', scale), Math.min(1, RAILS_WIDEST / scale)]);
      // Until then they show nothing, but the card gets to know them.
      if (land) rails.visible = main > 0;

      const plan = see('footprints');
      if (land) {
        plans.visible = plan > 0;
        lights.visible = graphics.post && scale > 0.1;
        houses.visible = share('industry', scale) > 0;
        houseShades.visible = houses.visible && graphics.shadows;
        // Houses that come late fade in, all at the same time. Those that are there already stay until then.
        if (houses.visible && missingIn(area).length === 0) {
          listBuildings(area, state.factories);
          settled = still ? 1 : Math.min(settled + passed / FADE, 1);
        } else if (listedFor && !isIn(area, { at: { x: listedFor.area.left + listedFor.area.width / 2, y: listedFor.area.top + listedFor.area.height / 2 }, reach: 0 })) settled = 0;
        const woods = [see('trees'), see('singleTrees'), graphics.trees < 1 ? 0 : see('youngTrees')].slice(0, LEVELS);
        trees.visible = graphics.trees > 0 && woods[0]! > 0;
        treeShades.visible = trees.visible && graphics.shadows;
        if (trees.visible) plantTrees(area, woods, Math.min(graphics.trees * 0.75, 1));
      }
      const settling = settled * settled * (3 - 2 * settled);
      (grow.uniforms.uGrow as Float32Array).set([see('houses') * settling, see('industry') * settling, plan, Math.min(1, RIVERS_WIDEST / scale)]);
      return { more: isLoading || isBusy || (land !== null && (shown < 1 || (houses.visible && settled < 1))), drawing: false };
    },
    destroy() {
      isGone = true;
      work?.return(undefined as never);
      discard([surface, glow], basis);
      for (const picture of [atlas, near, clearings]) picture.destroy();
    },
  };
}
