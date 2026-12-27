import { BufferImageSource, Container, Mesh, RenderTexture, Shader, UniformGroup } from 'pixi.js';
import { mapColorOf, occupied, oklab, sea as seaLook, seaRamp, zoomLook, zooms } from '../../../data/mapLook';
import { laneLook } from '../../../data/lensLook';
import { project } from '../../../data/map/projection';
import { areEnemies } from '../../core/campaign/world';
import type { Point } from '../../core/hex';
import { laneKind, lensFor, type LaneKind, type Lens } from '../lens';
import { share } from '../lod';
import { colorOf, facedBy } from '../plans';
import { boxOf, seenFrom } from '../regionShapes';
import type { WorldScene } from '../worldView';
import type { MapLayer } from './frame';
import { createConvoys } from './convoys';
import { chain, fillSteps, quad, ribbons, ribbonSteps, showSome, someOf, twinOf, type Area, type Line, type Parts } from './geometry';
import type { Pictures } from './pictures';
import type { Relief } from './relief';
import { lazily, together, type Step } from './steps';
import { acrossProgram, distanceProgram, fieldProgram, ownerProgram, SPAN } from './shaders/field';
import { frontProgram } from './shaders/front';
import { landProgram } from './shaders/land';
import { riverProgram } from './shaders/river';
import { waterProgram } from './shaders/water';
import { packed, streamsOf, windingRivers } from './streams';
import { discard, f32, flatOf, meshOf, rgbOf, strokeOf, vec, type Basis, type MapMesh, type Stroke } from './view';

/* The map without anything on it: water, land in the colors of its owners, rivers, borders and fronts. */

/** Owner numbers: land outside the war has 0, and where there is no land at all the picture has 255. */
const MOST_SIDES = 255;
/** How much of the map around the screen the soft edge of a country needs, in pixels: a little more than the widest one reaches. */
const AROUND = Math.max(...zooms.map(({ band, reach }) => Math.max(band, reach))) + 6;
/** From this scale on, lines on the map keep their width on the screen. Before, they grow with the land. */
const WIDEST = 2.2;
/** The pictures of owners and edges are smaller than the screen: they are only ever seen blurred. */
const HALF = 0.5;
/** Another map mode comes up in so many milliseconds. */
const LENS_MS = 200;

const smooth = (from: number, to: number, x: number): number => {
  const part = Math.min(Math.max((x - from) / (to - from), 0), 1);
  return part * part * (3 - 2 * part);
};

const table = (width: number, height: number): BufferImageSource => new BufferImageSource({
  resource: new Uint8Array(width * height * 4), width, height, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha',
  scaleMode: 'nearest', addressMode: 'clamp-to-edge', autoGenerateMipmaps: false,
});

/** Colors of countries, in OKLab. Finer than bytes, because the mixing takes its differences from them. */
const colorTable = (width: number, height = 1): BufferImageSource => new BufferImageSource({
  resource: new Float32Array(width * height * 4), width, height, format: 'rgba32float', alphaMode: 'no-premultiply-alpha',
  scaleMode: 'nearest', addressMode: 'clamp-to-edge', autoGenerateMipmaps: false,
});

/** The colors of the sea by its depth, for temperate seas in the first row and for warm ones in the second. */
function rampOf(): BufferImageSource {
  const { width, pixels } = seaRamp();
  return new BufferImageSource({
    resource: pixels, width, height: 2, format: 'rgba8unorm-srgb', alphaMode: 'no-premultiply-alpha',
    scaleMode: 'linear', addressMode: 'clamp-to-edge', autoGenerateMipmaps: false,
  });
}

/** How far down the map a latitude is, in map units of the whole world. */
const downTo = (latitude: number): number => project([0, latitude])[1];
/** The same to the right, for a longitude. */
const acrossTo = (longitude: number): number => project([longitude, 0])[0];

/** The part of the front that an army of the player holds: the land behind it, seen through the shape of its line. */
interface Band {
  readonly line: Stroke;
  readonly land: MapMesh;
}

/** The rivers, or their banks. */
interface Waters {
  readonly mesh: MapMesh;
  readonly uniforms: { uWidth: number; uLeast: number; uAlpha: number };
}

/** All that never changes on a map, as triangles. */
export interface GroundShapes {
  /** Lands outside the war in the order of `outside`, and then all provinces. */
  readonly regionFill: Parts;
  readonly rivers: Parts;
  readonly edges: readonly { readonly id: string; readonly to: string | null; readonly line: readonly Point[] }[];
  /** The same as `edges`. */
  readonly borderLines: Parts;
  readonly abroadLines: Parts;
  readonly coasts: Parts;
}

/** Needs no pictures, so it can begin before they are there. A worker does the most of it, see gl/geometry.ts. */
export function* groundShapes({ shapes, coasts: shores }: Basis): Generator<Step, GroundShapes> {
  const { outside } = shapes;
  // Rivers: the bigger, the wider
  const streams = streamsOf(shapes.rivers);
  yield;
  // The lines of each province are only put together when somebody asks for them, so they are asked for one after the other.
  const edges: { id: string; to: string | null; line: readonly Point[] }[] = [];
  for (const [id, { borders }] of shapes.provinces) {
    for (const { to, dry: onLand, line } of borders) if (onLand && (to === null || id < to)) edges.push({ id, to, line });
    yield;
  }
  const ways = yield* windingRivers(shapes, streams, lazily(edges, ({ line }) => line));
  const sizeOf = (id: string): number => {
    const { width, height } = boxOf(shapes.provinces.get(id)!);
    return Math.sqrt(width * height);
  };
  function* areas(): Generator<Area> {
    for (const rings of outside) yield { rings, value: 0 };
    let number = 0;
    for (const { outline } of shapes.provinces.values()) yield { rings: outline, value: ++number };
  }
  const [regionFill, rivers, borderLines, abroadLines, coasts] = yield* together(
    fillSteps(areas()),
    ribbonSteps(ways.map((points, i): Line => ({ points, value: packed(streams[i]!), grows: true }))),
    ribbonSteps(lazily(edges, ({ id, to, line }) => ({ points: line, value: Math.min(sizeOf(id), to === null ? Infinity : sizeOf(to)) }))),
    ribbonSteps(shapes.outsideBorders.map((points) => ({ points }))),
    ribbonSteps(shores.map((points) => ({ points, closed: true }))),
  );
  return { regionFill, rivers, edges, borderLines, abroadLines, coasts };
}

/** Takes a moment, so it is made in steps, with room for others in between. */
export function* createGround(basis: Basis, made: GroundShapes, pictures: Pictures, relief: Relief): Generator<Step, MapLayer> {
  const { shapes, surface: onSurface, drawing: onDrawing } = basis;
  const { regionFill, rivers, edges, borderLines, abroadLines, coasts } = made;
  const { sea: depth, coast: shore } = pictures;
  const ids = [...shapes.provinces.keys()];
  const numberOf = new Map(ids.map((id, i) => [id, i + 1]));

  /* ---------- Shapes and lines ---------- */

  const [inner, states, between] = [someOf(borderLines), someOf(borderLines), someOf(borderLines)];
  // These two never change: the borders of countries and the fronts lie on top of them.
  const isInner = ({ id, to }: (typeof edges)[number]) => to !== null && shapes.provinces.get(id)!.region === shapes.provinces.get(to)!.region;
  showSome(inner, borderLines, edges.flatMap((edge, i) => (isInner(edge) ? [i] : [])));
  showSome(states, borderLines, edges.flatMap((edge, i) => (isInner(edge) ? [] : [i])));
  yield;

  /* ---------- Tables that the shaders look things up in ---------- */

  // Two rows: what changes with the war, and below it the number of the state that each province is a part of
  const regionTable = table(ids.length + 1, 2);
  const stateIds = [...shapes.regions.keys()];
  ids.forEach((id, i) => {
    const state = stateIds.indexOf(shapes.provinces.get(id)!.region) + 1;
    (regionTable.resource as Uint8Array).set([state & 255, state >> 8], (ids.length + 1 + i + 1) * 4);
  });
  const countryTable = colorTable(MOST_SIDES + 1);
  // What a map mode says of each province, with land outside the war first, and in the second row what it was before
  const lensTable = colorTable(ids.length + 1, 2);
  const warTable = table(MOST_SIDES + 1, MOST_SIDES + 1);
  const sides: string[] = [''];
  const sideNumber = (side: string): number => {
    const known = sides.indexOf(side);
    if (known > 0) return known;
    (countryTable.resource as Float32Array).set([...oklab(mapColorOf(side)), 1], sides.length * 4);
    countryTable.update();
    return sides.push(side) - 1;
  };
  const ramp = rampOf();

  /* ---------- Meshes ---------- */

  // Light and weather only fall on what is in the first one. Fires will go into the last one.
  const [surface, drawing, glow] = [new Container(), new Container(), new Container()];
  const { tropics, north, shoreWidth } = seaLook;
  const waterState = (lake: number) => new UniformGroup({
    uLake: f32(lake), uShore: f32(shoreWidth),
    uWarm: vec(...[tropics.latitude + tropics.fade, tropics.latitude, -tropics.latitude, -tropics.latitude - tropics.fade].map(downTo)),
    uNorth: vec(downTo(north.latitude + north.fade), downTo(north.latitude)),
    uNorthColor: vec(...rgbOf(north.color), north.share),
    uOpen: vec(...seaLook.open.longitudes.map(acrossTo)), uOpenNorth: vec(...seaLook.open.latitudes.map(downTo)), uOpenWest: vec(...seaLook.open.west.map(acrossTo)),
  });
  const water = {
    ...onSurface.shared, waterState: waterState(0), uSea: depth, uCoast: shore, uRamp: ramp, uNoise: pictures.noise, uHeights: pictures.heights, uClimate: pictures.climate,
  };
  const sea = meshOf(quad(-200, -200, shapes.width + 400, shapes.height + 400), waterProgram(), water);

  let owners = RenderTexture.create({ width: 8, height: 8, scaleMode: 'nearest' });
  let field = RenderTexture.create({ width: 8, height: 8, scaleMode: 'linear' });
  // How far the borders are: to the left and right in the first one, and in every direction in the second
  let across = RenderTexture.create({ width: 4, height: 4, scaleMode: 'nearest' });
  let distance = RenderTexture.create({ width: 4, height: 4, scaleMode: 'linear' });
  const landState = new UniformGroup({
    uFieldArea: vec(0, 0, 1, 1), uTint: vec(0, 0, 1, 0), uEdge: vec(0, 0), uWash: vec(1, 0, 0), uPull: f32(0), uBand: f32(1), uRelief: f32(1), uReady: vec(0, 0, 0, 0), uLayers: f32(3), uTrees: f32(0), uInsetArea: vec(...pictures.insetArea),
    uStripes: vec(occupied.apart, occupied.wide, occupied.share, occupied.step), uLens: vec(0, 1),
  });
  const landLook = {
    ...onSurface.shared, landState, uSlopes: pictures.slopes, uHeights: pictures.heights, uBiomesA: pictures.biomesA, uBiomesB: pictures.biomesB,
    uClimate: pictures.climate, uHorizon: relief.source, uCoast: shore, uNoise: pictures.noise, uDetail: pictures.detail, uInset: pictures.inset, uField: field.source, uDistance: distance.source, uOwner: owners.source, uRegions: regionTable, uCountries: countryTable, uLenses: lensTable,
  };
  // The land below the provinces has the same look, and leaves out what they cover.
  const [baseShader, landShader] = [1, 0].map((under) => new Shader({ glProgram: landProgram(), resources: { ...landLook, under: new UniformGroup({ uUnder: f32(under) }) } })) as [Shader, Shader];
  const [dry, dryMask] = basis.onLand(onSurface);
  const [banks, river] = [1, 0].map((bank) => {
    const state = new UniformGroup({ uBank: f32(bank), uWidth: f32(1), uLeast: f32(1), uAlpha: f32(1) });
    const looks = { ...onSurface.shared, state, uNoise: pictures.noise, uHeights: pictures.heights, uClimate: pictures.climate };
    return { mesh: meshOf(rivers.geometry, riverProgram(), looks), uniforms: state.uniforms as { uWidth: number; uLeast: number; uAlpha: number } };
  }) as [Waters, Waters];
  dry.addChild(new Mesh({ geometry: basis.land, shader: baseShader }), new Mesh({ geometry: regionFill.geometry, shader: landShader }), banks.mesh, river.mesh);
  const coastShade = strokeOf(onSurface, coasts.geometry, '#0c2230', 0.3, { width: 6, least: 3.4, soft: 1.4 });
  // Sea lanes under the land, from one province's middle to the other's
  let lanes: Stroke | null = null;
  const laneSpot = new Container();
  const convoys = createConvoys(onSurface, shapes);
  surface.addChild(sea, laneSpot, convoys.container, coastShade.mesh, dry, dryMask);
  if (basis.lakes) surface.addChild(meshOf(basis.lakes, waterProgram(), { ...water, waterState: waterState(1) }));

  // Countries outside the war have no color of their own, so only this line says where they end: dark for sand and snow, with a pale
  // edge for forests.
  const abroadRim = strokeOf(onDrawing, abroadLines.geometry, '#e9ddb8', 0.3, { width: 5, soft: 1 });
  const abroad = strokeOf(onDrawing, abroadLines.geometry, '#1c140a', 0.8, { width: 2 });
  const innerLine = strokeOf(onDrawing, inner, '#2a2010', 0.34, { width: 0.9, sized: true });
  /** Lines of `frontProgram`, which look different on snow. */
  const onSnow = { uHeights: pictures.heights, uClimate: pictures.climate };
  const snowLine = (geometry: MapMesh['geometry'], color: string, alpha: number) => {
    const group = new UniformGroup({ uWidth: f32(1), uLeast: f32(1), uShade: f32(0), uCore: vec(0, 0), uWhite: vec(1, 1), uColor4: vec(...rgbOf(color), alpha) });
    const mesh = meshOf(geometry, frontProgram(), { ...onDrawing.shared, ...onSnow, line: group });
    if (twinOf(geometry)) onDrawing.lines.set(mesh, geometry);
    return { mesh, uniforms: group.uniforms as { uWidth: number; uLeast: number; uShade: number; uCore: Float32Array; uWhite: Float32Array; uColor4: Float32Array } };
  };
  const stateLine = snowLine(states, '#21180c', 0.7);
  const countryLine = strokeOf(onDrawing, between, '#1c140a', 0.95, { width: 3, sized: true });
  const [lines, linesMask] = basis.onLand(onDrawing);
  const [sectors, fronts, marked] = [new Container(), new Container(), new Container()];
  lines.addChild(abroadRim.mesh, abroad.mesh, innerLine.mesh, stateLine.mesh, countryLine.mesh, sectors, fronts, marked);
  // The coast covers the steps at the rim of the land, so it lies over the ends of the borders.
  const coast = strokeOf(onDrawing, coasts.geometry, '#1f2b2a', 0.75, { width: 0.8, least: 1.1 });
  drawing.addChild(lines, linesMask, ...basis.offLakes(), coast.mesh);

  /* ---------- The pictures of who owns what ---------- */

  const ownerStage = new Container();
  ownerStage.addChild(new Mesh({ geometry: regionFill.geometry, shader: new Shader({ glProgram: ownerProgram(), resources: { uRegions: regionTable } }) }));
  const fieldState = new UniformGroup({ uSize: vec(1, 1), uReach: f32(1) });
  const fieldShader = new Shader({ glProgram: fieldProgram(), resources: { fieldState, uOwner: owners.source, uWars: warTable } });
  const fieldQuad = new Mesh({ geometry: quad(0, 0, 1, 1), shader: fieldShader });
  const reachState = new UniformGroup({ uSize: vec(1, 1), uReach: f32(1) });
  const acrossShader = new Shader({ glProgram: acrossProgram(), resources: { reachState, uOwner: owners.source } });
  const distanceShader = new Shader({ glProgram: distanceProgram(), resources: { reachState, uOwner: owners.source, uAcross: across.source } });
  const [acrossQuad, distanceQuad] = [acrossShader, distanceShader].map((shader) => new Mesh({ geometry: quad(0, 0, 1, 1), shader })) as [MapMesh, MapMesh];

  let known: { politics: readonly unknown[]; focus: string | null; selected: string | null; groups: unknown } | null = null;
  let [seen, countriesNow, frontNow] = ['', '', ''];

  /** Who owns what and who fights whom has changed. */
  function politics({ state, player }: WorldScene): void {
    const { holders: held, owners: run, homes } = state;
    const data = regionTable.resource as Uint8Array;
    ids.forEach((id, i) => {
      const { region } = shapes.provinces.get(id)!;
      const [holder, home] = [held[id]!, homes[region]!];
      // Striped is what somebody holds who has no right to it, in the color of the country it belongs to. Not in that of its last
      // owner: that would mark land as taken away while its own country wins it back. As long as a state is fought over, its
      // stripes are stronger than those of land that was lost for good.
      data.set([sideNumber(holder), 0, holder === home ? 0 : sideNumber(home), run[region] === holder ? 150 : 215], (i + 1) * 4);
    });
    regionTable.update();
    const wars = warTable.resource as Uint8Array;
    sides.forEach((a, i) => sides.forEach((b, k) => {
      if (i === 0 || k === 0) return;
      wars[(k * (MOST_SIDES + 1) + i) * 4] = !areEnemies(state, a, b) ? 0 : a === player || b === player ? 255 : 128;
    }));
    warTable.update();
    const [countries, enemies]: [number[], number[]] = [[], []];
    edges.forEach(({ id, to }, i) => {
      if (to === null) countries.push(i);
      else if (held[id] !== held[to]) (areEnemies(state, held[id]!, held[to]!) ? enemies : countries).push(i);
    });
    if (countriesNow !== (countriesNow = countries.join())) showSome(between, borderLines, countries);
    if (frontNow !== (frontNow = enemies.join())) drawFronts(chain(enemies.map((i) => edges[i]!.line)));
  }

  let frontLine: ReturnType<typeof snowLine> | null = null;

  /** Where enemies meet: a bright line with a dark rim, in one piece from end to end. */
  function drawFronts(lines: readonly (readonly Point[])[]): void {
    clear(fronts);
    if (lines.length === 0) {
      frontLine = null;
      return;
    }
    const { geometry } = ribbons(lines.map((points) => ({ points })));
    frontLine = snowLine(geometry, '#1a0c04', 0.92);
    fronts.addChild(frontLine.mesh);
  }

  function clear(spot: Container): void {
    const old = spot.removeChildren() as MapMesh[];
    // A line and its dark edge share their shape.
    const outlines = new Set(old.map(({ geometry }) => geometry));
    for (const child of old) child.destroy();
    for (const geometry of outlines) geometry.destroy(true);
  }

  let halos: Stroke[] = [];
  let dynamic: { readonly stroke: Stroke; readonly width: number }[] = [];
  let bands: Band[] = [];

  /**
   * The stretches of front that the player's armies hold, in their colors, on their own side of the line. A wide line would cover
   * itself wherever it bends and be darker there. As a mask it only says where the color goes, and every spot gets it once.
   */
  function drawSectors({ state, player }: WorldScene): void {
    sectors.removeChildren();
    for (const { line, land: fill } of bands) {
      const { geometry, geometry: { indexBuffer } } = fill;
      fill.destroy();
      // Its corners are those of all land, and stay.
      geometry.destroy();
      indexBuffer.destroy();
      const shape = line.mesh.geometry;
      line.mesh.destroy();
      shape.destroy(true);
    }
    bands = state.groups.filter(({ side }) => side === player).flatMap((group) => {
      const faced = facedBy(state, shapes.provinces, group);
      const lines = chain(group.front.flatMap((id) => shapes.provinces.get(id)!.borders.filter(({ to, dry: onLand }) => onLand && faced(to)).map(({ line }) => line)), false);
      if (lines.length === 0) return [];
      const line = strokeOf(onDrawing, ribbons(lines.map((points) => ({ points }))).geometry, '#ffffff', 1, { width: 18.2 });
      // The land it holds and what lies behind, but nothing across the line
      const behind = new Set(group.front.flatMap((id) => [id, ...shapes.provinces.get(id)!.borders.flatMap(({ to }) => (to === null || faced(to) ? [] : [to]))]));
      const some = someOf(regionFill);
      showSome(some, regionFill, [...behind].map((id) => shapes.outside.length + numberOf.get(id)! - 1));
      const fill = flatOf(onDrawing, some, colorOf(group), 0.62);
      fill.mask = line.mesh;
      sectors.addChild(line.mesh, fill);
      return [{ line, land: fill }];
    });
  }

  /** The outline of the province under the cursor and of the picked one, and softer that of the state around each. */
  function drawMarked({ focus, selected }: WorldScene): void {
    clear(marked);
    dynamic = [];
    const data = regionTable.resource as Uint8Array;
    const stateOf = (id: string | null) => (id === null ? null : shapes.provinces.get(id)!.region);
    const [near, picked] = [stateOf(focus), stateOf(selected)];
    ids.forEach((id, i) => {
      const { region } = shapes.provinces.get(id)!;
      data[(i + 1) * 4 + 1] = id === selected ? 160 : id === focus ? 110 : region === picked ? 55 : region === near ? 40 : 0;
    });
    regionTable.update();
    halos = [...new Set([near, picked])].flatMap((region) => {
      if (region === null) return [];
      const { geometry } = ribbons(shapes.regions.get(region)!.outline.map((points) => ({ points, closed: true })));
      const strokes = [strokeOf(onDrawing, geometry, '#1c1206', 0.5, { width: 0 }), strokeOf(onDrawing, geometry, region === picked ? '#ffe9a0' : '#fff4d6', region === picked ? 0.8 : 0.55, { width: 0 })];
      marked.addChild(...strokes.map(({ mesh }) => mesh));
      return strokes;
    });
    for (const [id, color, width] of [[focus, '#fff4d6', 1.6], [selected, '#ffe14d', 2.4]] as const) {
      if (id === null || (id === selected && color === '#fff4d6')) continue;
      const { geometry } = ribbons(shapes.provinces.get(id)!.outline.map((points) => ({ points, closed: true })));
      for (const [ink, alpha, wide] of [['#1c1206', 0.55, width * 1.3 + 2], [color, 0.95, width * 1.3]] as const) {
        const stroke = strokeOf(onDrawing, geometry, ink, alpha, { width: wide });
        dynamic.push({ stroke, width: wide });
        marked.addChild(stroke.mesh);
      }
    }
  }

  function linesOver({ world }: WorldScene, counts: (id: string, to: string) => boolean): Line[] {
    const lines: Line[] = [];
    for (const [id, { sea: over = [] }] of Object.entries(world.scenario.provinces)) {
      for (const to of over) {
        const [a, b] = [shapes.provinces.get(id)!.center, shapes.provinces.get(to)!.center];
        const end = seenFrom(shapes, a, b);
        if ((id < to || end !== b) && counts(id, to)) lines.push({ points: [a, end] });
      }
    }
    return lines;
  }

  function drawLanes(scene: WorldScene): void {
    const lines = linesOver(scene, () => true);
    lanes = strokeOf(onSurface, ribbons(lines).geometry, '#d9ecee', 0.5, { width: 2.4, least: 1.2 });
    lanes.uniforms.uDash.set([9, 4, 0]);
    laneSpot.addChild(lanes.mesh);
  }

  /** The lanes in the color of who holds both ends, for the naval mode. */
  let ownedLanes: Stroke[] = [];
  const ownedSpot = new Container();
  laneSpot.addChild(ownedSpot);

  function drawOwnedLanes(scene: WorldScene, lens: Lens): void {
    clear(ownedSpot);
    ownedLanes = (['others', 'enemy', 'own'] as const satisfies readonly LaneKind[]).flatMap((kind) => {
      const lines = linesOver(scene, (id, to) => laneKind(lens, id, to) === kind);
      if (lines.length === 0) return [];
      const stroke = strokeOf(onSurface, ribbons(lines).geometry, laneLook[kind], 0.9, { width: 3 });
      stroke.uniforms.uDash.set([11, 7, 0]);
      ownedSpot.addChild(stroke.mesh);
      return [stroke];
    });
  }

  /** What the land is seen through, since when, and what it was before. Undefined until the first picture. */
  let lensNow: Lens | null | undefined;
  let [lensSince, wasNaval] = [-Infinity, false];

  /** Follows the map mode. Returns how far it has come up, from 0 to 1. */
  function follow(scene: WorldScene, now: number, still: boolean): number {
    const lens = lensFor(scene);
    if (lens !== lensNow) {
      const rows = lensTable.resource as Float32Array;
      // Only another mode fades. What changes in the same one is there at once, as are the colors of countries.
      const isOther = lensNow !== undefined && lens?.mode !== lensNow?.mode;
      if (isOther) {
        rows.copyWithin(rows.length / 2, 0, rows.length / 2);
        [lensSince, wasNaval] = [now, lensNow?.mode === 'naval'];
      }
      if (lens) [lens.outside, ...ids.map((id) => lens.paints.get(id)!)].forEach(({ color, share: covers }, i) => rows.set([...oklab(color), covers], i * 4));
      // The colors stay for what is left of them, so that nothing passes through black.
      else for (let i = 3; i < rows.length / 2; i += 4) rows[i] = 0;
      lensTable.update();
      if (lens?.mode === 'naval') drawOwnedLanes(scene, lens);
      lensNow = lens;
    }
    const come = still ? 1 : Math.min(Math.max((now - lensSince) / LENS_MS, 0), 1);
    landState.uniforms.uLens.set([lens || come < 1 ? 1 : 0, come]);
    return come;
  }

  innerLine.uniforms.uAppear.set([14, 42]);
  let paintedOn = -Infinity;

  return {
    surface,
    drawing,
    glow,
    update(scene, { renderer, timing, area, pixel, graphics, sky, now: time, still }) {
      const { state, camera: { scale }, player, focus, selected } = scene;
      const now = [state.holders, state.owners, state.homes, state.wars, player];
      if (!lanes) drawLanes(scene);
      convoys.update(scene, time);
      const changed = known === null || now.some((part, i) => part !== known!.politics[i]);
      if (changed) politics(scene);
      const [ordered, pointed] = [changed || known!.groups !== state.groups, changed || known!.focus !== focus || known!.selected !== selected];
      if (ordered) drawSectors(scene);
      if (pointed) drawMarked(scene);
      // The front looks different on snow, which comes and goes with the days.
      const isLater = Math.abs(sky.day - paintedOn) > 1;
      if (isLater) paintedOn = sky.day;
      const come = follow(scene, time, still);
      const said = { more: come < 1, drawing: ordered || pointed || isLater };
      known = { politics: now, focus, selected, groups: state.groups };

      // Lines keep a least width on the screen, and from far away the small ones fade.
      // Close up they would be as wide as a town, so there they stop to grow.
      const slim = Math.min(1, WIDEST / scale);
      // Without smooth edges on the ground, the line along the coast has to cover the steps of the land below it.
      const rim = graphics.msaa > 0 ? 1 : 1.6;
      const widths: [Pick<Stroke, 'uniforms'> | Waters, width: number, least: number][] = [
        [river, 0.95, 1], [banks, 0.95, 1], [innerLine, 0.9, 0.9], [countryLine, 2.4, 1.8],
        [coastShade, 6, 3], [coast, 0.8, rim], [lanes!, 2.4, 1.1],
        ...halos.map((stroke, i): [Stroke, number, number] => [stroke, 0, i % 2 === 0 ? 4 : 1.8]),
        ...bands.map(({ line }): [Stroke, number, number] => [line, 18.2, 12.4]),
        ...dynamic.map(({ stroke, width }, i): [Stroke, number, number] => [stroke, width, i % 2 === 0 ? 10 : 2.2]),
      ];
      for (const [{ uniforms }, width, least] of widths) [uniforms.uWidth, uniforms.uLeast] = [width * slim, least];
      // From far away it is a thin thing between large counters, so there it is wider than the scale asks for.
      const far = 1 - smooth(0.2, 0.5, scale);
      [abroad.uniforms.uWidth, abroad.uniforms.uLeast] = [2 * slim, 1.1 + 0.4 * far];
      [abroadRim.uniforms.uWidth, abroadRim.uniforms.uLeast] = [6 * slim, 4.6 + 1.4 * far];
      [abroad.uniforms.uColor4[3], abroadRim.uniforms.uColor4[3]] = [0.55 + 0.25 * far, 0.16 + 0.3 * far];
      if (frontLine) {
        const { uniforms } = frontLine;
        [uniforms.uWidth, uniforms.uLeast, uniforms.uShade] = [5.2 * slim, 5.2 + 0.8 * far, 3.5 - 1.5 * far];
        const core = Math.max(2.1 * slim * scale, 2.5 + 0.8 * far);
        uniforms.uCore.set([core, core * 1.12]);
        uniforms.uWhite.set([1.3, 1]);
      }
      [stateLine.uniforms.uWidth, stateLine.uniforms.uLeast] = [1.9 * slim, 0.9 + 0.5 * smooth(0.12, 0.5, scale)];
      // On snow it is the darkest thing far and wide. A paler one is still easy to follow there.
      stateLine.uniforms.uWhite.set([1, 1 - 0.5 * smooth(0.3, 0.8, scale)]);
      // Provinces come up as they get large enough on the screen, each in its own time. With the whole world to see there are none.
      innerLine.uniforms.uColor4[3] = 0.4 * share('provinceBorders', scale);
      innerLine.mesh.visible = scale > 0.3;
      stateLine.uniforms.uColor4[3] = 0.3 + 0.38 * share('stateBorders', scale);
      river.uniforms.uAlpha = 0.4 + 0.58 * smooth(0.1, 0.5, scale);
      banks.uniforms.uAlpha = smooth(0.45, 0.9, scale);
      banks.mesh.visible = scale > 0.45;
      const naval = (lensNow?.mode === 'naval' ? come : 0) + (wasNaval ? 1 - come : 0);
      lanes!.uniforms.uColor4[3] = (0.1 + 0.4 * share('lanes', scale)) * (1 - naval);
      ownedSpot.visible = naval > 0;
      for (const { uniforms } of ownedLanes) {
        uniforms.uColor4[3] = (0.6 + 0.35 * share('lanes', scale)) * naval;
        [uniforms.uWidth, uniforms.uLeast] = [3 * slim, 1.7];
      }

      // From far away it is a political map, and close up mostly land.
      const { inside, edge, state: stateEdge, line, keep, common, pull, edgePull, band, reach, wash, relief: steeper } = zoomLook(scale);
      landState.uniforms.uTint.set([inside, pull, keep, common]);
      landState.uniforms.uWash.set([reach, wash, line]);
      landState.uniforms.uEdge.set([edge, stateEdge]);
      [landState.uniforms.uPull, landState.uniforms.uBand, landState.uniforms.uRelief] = [edgePull, band, steeper];
      const { slopes, detail, inset } = pictures.ready;
      landState.uniforms.uReady.set([slopes, relief.ready, graphics.detail > 0 ? detail : 0, inset]);
      landState.uniforms.uLayers = graphics.detail;
      landState.uniforms.uTrees = graphics.trees > 0 ? share('singleTrees', scale) : 0;

      const where = Object.values(area).join();
      if (!changed && where === seen) return said;
      seen = where;
      // In CSS pixels, which map units only give back with a tiny error
      const [width, height] = [area.width, area.height].map((length) => Math.round((length / pixel) * 64) / 64) as [number, number];
      const [wide, high] = [width, height].map((length) => Math.ceil((length + AROUND * 2) * HALF / SPAN) * SPAN) as [number, number];
      const [left, top] = [area.left - AROUND * pixel, area.top - AROUND * pixel];
      if (owners.width !== wide || owners.height !== high) {
        const old = [owners, field, across, distance];
        owners = RenderTexture.create({ width: wide, height: high, scaleMode: 'nearest' });
        field = RenderTexture.create({ width: wide, height: high, scaleMode: 'linear' });
        across = RenderTexture.create({ width: wide / SPAN, height: high / SPAN, scaleMode: 'nearest' });
        distance = RenderTexture.create({ width: wide / SPAN, height: high / SPAN, scaleMode: 'linear' });
        for (const shader of [fieldShader, acrossShader, distanceShader]) shader.resources.uOwner = owners.source;
        distanceShader.resources.uAcross = across.source;
        for (const { resources } of [baseShader, landShader]) [resources.uField, resources.uDistance, resources.uOwner] = [field.source, distance.source, owners.source];
        for (const texture of old) texture.destroy(true);
      }
      ownerStage.scale.set(scale * HALF);
      ownerStage.position.set(-left * scale * HALF, -top * scale * HALF);
      timing.measure('field', () => renderer.render({ container: ownerStage, target: owners, clear: true, clearColor: [1, 1, 1, 1] }));
      fieldState.uniforms.uSize.set([wide, high]);
      fieldState.uniforms.uReach = band * HALF;
      fieldQuad.scale.set(wide, high);
      timing.measure('field', () => renderer.render({ container: fieldQuad, target: field, clear: true, clearColor: [0, 0, 0, 0] }));
      reachState.uniforms.uSize.set([wide, high]);
      reachState.uniforms.uReach = reach * HALF;
      for (const [part, target] of [[acrossQuad, across], [distanceQuad, distance]] as const) {
        part.scale.set(wide / SPAN, high / SPAN);
        timing.measure('field', () => renderer.render({ container: part, target, clear: true, clearColor: [0, 0, 0, 0] }));
      }
      landState.uniforms.uFieldArea.set([left, top, wide / HALF / scale, high / HALF / scale]);
      return said;
    },
    destroy() {
      // Before the pictures that its shaders look at
      discard([surface, drawing, glow, ownerStage, fieldQuad, acrossQuad, distanceQuad], basis, [borderLines.geometry]);
      for (const texture of [owners, field, across, distance]) texture.destroy(true);
      for (const source of [regionTable, countryTable, lensTable, warTable, ramp]) source.destroy();
    },
  };
}
