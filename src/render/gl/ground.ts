import { BufferImageSource, Container, Mesh, RenderTexture, Shader, UniformGroup, type Geometry, type GlProgram } from 'pixi.js';
import { sideLook } from '../../../data/look';
import { areEnemies } from '../../core/campaign/world';
import type { Point } from '../../core/hex';
import { mapEdges, project, UNIT } from '../../../data/map/projection';
import { colorOf, facedBy } from '../plans';
import { boxOf, seenFrom, type WorldShapes } from '../regionShapes';
import { soften } from '../soften';
import type { WorldScene } from '../worldView';
import type { MapLayer } from './frame';
import { chain, fillSteps, landOf, quad, ribbons, ribbonSteps, showSome, someOf, type Line, type Parts } from './geometry';
import type { Pictures } from './pictures';
import type { Relief } from './relief';
import { fieldProgram, ownerProgram } from './shaders/field';
import { landProgram } from './shaders/land';
import { flatProgram, ribbonProgram } from './shaders/ribbon';
import { riverProgram } from './shaders/river';
import { waterProgram } from './shaders/water';
import type { Sky } from './sky';

/* The map without anything on it: water, land in the colors of its owners, rivers, borders and fronts. */

const WHOLE_WIDTH = (mapEdges.east - mapEdges.west) * UNIT;
const WHOLE_HEIGHT = project([0, mapEdges.south])[1];

/** Owner numbers: land outside the war has 0, and where there is no land at all the picture has 255. */
const MOST_SIDES = 255;
/** How far the soft edge of a country reaches in, and how much of the map around the screen it needs for that. Both in pixels. */
const REACH = 30;
const AROUND = 36;
/** The pictures of owners and edges are smaller than the screen: they are only ever seen blurred. */
const HALF = 0.5;

const smooth = (from: number, to: number, x: number): number => {
  const part = Math.min(Math.max((x - from) / (to - from), 0), 1);
  return part * part * (3 - 2 * part);
};

const mixOf = (a: string, b: string, share: number): [number, number, number] => {
  const [p, q] = [a, b].map((color) => parseInt(color.slice(1), 16)) as [number, number];
  return [16, 8, 0].map((shift) => Math.round(((p >> shift) & 255) * (1 - share) + ((q >> shift) & 255) * share)) as [number, number, number];
};

/** Printed colors are never as loud as those of a screen. */
function muted([r, g, b]: [number, number, number]): number[] {
  const gray = r * 0.3 + g * 0.59 + b * 0.11;
  return [r, g, b].map((part) => Math.round(gray + (part - gray) * 0.84));
}

const table = (width: number, height: number): BufferImageSource => new BufferImageSource({
  resource: new Uint8Array(width * height * 4), width, height, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha',
  scaleMode: 'nearest', addressMode: 'clamp-to-edge', autoGenerateMipmaps: false,
});

const f32 = (value: number) => ({ value, type: 'f32' as const });
const vec = (...value: number[]) => ({ value: new Float32Array(value), type: `vec${value.length as 2 | 3 | 4}<f32>` as const });

/** How a set of lines looks. Widths are in map units, and the least ones and dashes in CSS pixels. */
interface Stroke {
  readonly mesh: Mesh<Geometry, Shader>;
  readonly uniforms: { uWidth: number; uLeast: number; uFrom: number; uSoft: number; uColor4: Float32Array; uDash: Float32Array; uAppear: Float32Array };
}

interface StrokeLook {
  readonly width: number;
  readonly least?: number;
  readonly soft?: number;
  /** The lines come with the size of the land beside them, and not with a width. */
  readonly sized?: boolean;
  readonly glProgram?: GlProgram;
}

/** `shared` is what all lines of a target have in common: how large its pixels are, and the time. */
function strokeOf(shared: Record<string, UniformGroup>, geometry: Geometry, color: string, alpha: number, look: StrokeLook): Stroke {
  const { width, least = 1, soft = 0, sized = false, glProgram = ribbonProgram() } = look;
  const [r, g, b] = mixOf(color, color, 0);
  const group = new UniformGroup({
    uWidth: f32(width), uLeast: f32(least), uFrom: f32(0), uSoft: f32(soft),
    uColor4: vec(r / 255, g / 255, b / 255, alpha), uDash: vec(0, 0, 0), uAppear: vec(0, sized ? 0.001 : 0),
  });
  return { mesh: meshOf(geometry, glProgram, { stroke: group, ...shared }), uniforms: group.uniforms as Stroke['uniforms'] };
}

/** Areas in one color. */
function flatOf(geometry: Geometry, color: string, alpha: number): Mesh<Geometry, Shader> {
  const [r, g, b] = mixOf(color, color, 0);
  return meshOf(geometry, flatProgram(), { flat: new UniformGroup({ uColor4: vec(r / 255, g / 255, b / 255, alpha) }) });
}

/** The part of the front that an army of the player holds: the land behind it, seen through the shape of its line. */
interface Band {
  readonly line: Stroke;
  readonly land: Mesh<Geometry, Shader>;
}

const meshesIn = (spot: Container): Mesh<Geometry, Shader>[] => spot.children.flatMap((child) => (child instanceof Mesh ? [child] : meshesIn(child)));

const meshOf = (geometry: Geometry, glProgram: GlProgram, resources: Record<string, unknown>) => new Mesh({ geometry, shader: new Shader({ glProgram, resources }) });

/** Takes a moment, so it is made in steps, with room for others in between. */
export function* createGround(shapes: WorldShapes, { old: pictures }: Pictures, _relief: Relief, sky: Sky): Generator<void, MapLayer> {
  const ids = [...shapes.provinces.keys()];
  const numberOf = new Map(ids.map((id, i) => [id, i + 1]));
  const [land, lakes] = ['land', 'water'].map((is) => shapes.layers.filter((layer) => layer.is === is).flatMap((layer) => layer.shapes.map(soften))) as [Point[][], Point[][]];

  /* ---------- Shapes and lines ---------- */

  yield;
  const regionFill = yield* fillSteps([
    ...shapes.outside.map((rings) => ({ rings, value: 0 })),
    ...[...shapes.provinces].map(([id, { outline }]) => ({ rings: outline, value: numberOf.get(id)! })),
  ]);
  yield;
  const { geometry: landFill } = yield* fillSteps(landOf(land).map((rings) => ({ rings, value: 0 })));
  yield;
  const { geometry: lakeFill } = yield* fillSteps(lakes.map((ring) => ({ rings: [ring], value: 0 })));
  yield;
  // Rivers: the bigger, the wider
  const rivers = yield* ribbonSteps(shapes.rivers.map(({ rank, line }): Line => ({ points: line, value: Math.max(5.4 - rank * 0.55, 1) })));
  yield;
  const edges = [...shapes.provinces].flatMap(([id, { borders }]) => borders.filter(({ to, dry: onLand }) => onLand && (to === null || id < to)).map(({ to, line }) => ({ id, to, line })));
  const sizeOf = (id: string): number => {
    const { width, height } = boxOf(shapes.provinces.get(id)!);
    return Math.sqrt(width * height);
  };
  const borderLines: Parts = yield* ribbonSteps(edges.map(({ id, to, line }) => ({ points: line, value: Math.min(sizeOf(id), to === null ? Infinity : sizeOf(to)) })));
  const [inner, states, between] = [someOf(borderLines), someOf(borderLines), someOf(borderLines)];
  // These two never change: the borders of countries and the fronts lie on top of them.
  const isInner = ({ id, to }: (typeof edges)[number]) => to !== null && shapes.provinces.get(id)!.region === shapes.provinces.get(to)!.region;
  showSome(inner, borderLines, edges.flatMap((edge, i) => (isInner(edge) ? [i] : [])));
  showSome(states, borderLines, edges.flatMap((edge, i) => (isInner(edge) ? [] : [i])));
  const abroadLines = yield* ribbonSteps(shapes.outsideBorders.map((points) => ({ points })));
  yield;
  const coasts = yield* ribbonSteps([...land, ...lakes].map((points) => ({ points, closed: true })));
  yield;

  /* ---------- Tables that the shaders look things up in ---------- */

  const regionTable = table(ids.length + 1, 1);
  const countryTable = table(MOST_SIDES + 1, 1);
  const warTable = table(MOST_SIDES + 1, MOST_SIDES + 1);
  const sides: string[] = [''];
  const sideNumber = (side: string): number => {
    const known = sides.indexOf(side);
    if (known > 0) return known;
    const { land: pale, color } = sideLook[side]!;
    (countryTable.resource as Uint8Array).set([...muted(mixOf(pale, color, 0.5)), 255], sides.length * 4);
    countryTable.update();
    return sides.push(side) - 1;
  };
  (countryTable.resource as Uint8Array).set([170, 160, 130, 0], 0);

  /* ---------- Meshes ---------- */

  // Light and weather only fall on what is in the first one. Fires will go into the last one.
  const [surface, drawing, glow] = [new Container(), new Container(), new Container()];
  const viewOf = () => new UniformGroup({ uMap: vec(WHOLE_WIDTH, WHOLE_HEIGHT), uOrigin: vec(shapes.origin.x, shapes.origin.y), uPixel: f32(1), uTexel: f32(1) });
  /** Each has a target of its own, and their pixels need not be of the same size. */
  const [view, drawingView] = [viewOf(), viewOf()];
  const [onSurface, onDrawing] = [{ view, sky: sky.group }, { view: drawingView, sky: sky.group }];
  const seaState = new UniformGroup({ uTurn: f32(1) });
  const water = { ...onSurface, seaState, uSea: pictures.sea, uCoast: pictures.coast, uTiles: pictures.tiles };
  const sea = meshOf(quad(-200, -200, shapes.width + 400, shapes.height + 400), waterProgram(), water);

  let owners = RenderTexture.create({ width: 8, height: 8, scaleMode: 'nearest' });
  let field = RenderTexture.create({ width: 8, height: 8, scaleMode: 'linear' });
  const landState = new UniformGroup({ uFieldArea: vec(0, 0, 1, 1), uPolitics: f32(0.6), uPulse: f32(1) });
  const landLook = {
    ...onSurface, landState, uLand: pictures.land, uCover: pictures.cover, uTiles: pictures.tiles, uField: field.source, uRegions: regionTable, uCountries: countryTable,
  };
  const landShader = new Shader({ glProgram: landProgram(), resources: landLook });
  /** Shows only on land. Each target has a stencil of its own, so each gets a mask of its own. */
  const onLand = (): [Container, Mesh<Geometry, Shader>] => {
    const [spot, mask] = [new Container(), flatOf(landFill, '#ffffff', 1)];
    spot.mask = mask;
    return [spot, mask];
  };
  const lakeOf = () => (lakes.length > 0 ? [meshOf(lakeFill, waterProgram(), water)] : []);

  const [dry, dryMask] = onLand();
  const banks = strokeOf(onSurface, rivers.geometry, '#e8dfb8', 0.28, { width: 1.5, least: 0, glProgram: riverProgram() });
  const river = strokeOf(onSurface, rivers.geometry, '#3f7186', 0.95, { width: 0.85, least: 1, glProgram: riverProgram() });
  dry.addChild(new Mesh({ geometry: landFill, shader: landShader }), new Mesh({ geometry: regionFill.geometry, shader: landShader }), banks.mesh, river.mesh);
  const coastShade = strokeOf(onSurface, coasts.geometry, '#0c2230', 0.3, { width: 6, least: 3.4, soft: 1.4 });
  // Sea lanes under the land, from one province's middle to the other's
  let lanes: Stroke | null = null;
  const laneSpot = new Container();
  surface.addChild(sea, laneSpot, coastShade.mesh, dry, dryMask, ...lakeOf());

  const abroad = strokeOf(onDrawing, abroadLines.geometry, '#3a3222', 0.42, { width: 2, least: 0.9 });
  const innerLine = strokeOf(onDrawing, inner, '#2a2010', 0.34, { width: 0.9, sized: true });
  const stateLine = strokeOf(onDrawing, states, '#21180c', 0.7, { width: 1.9, sized: true });
  const countryLine = strokeOf(onDrawing, between, '#1c140a', 0.95, { width: 3, sized: true });
  const [lines, linesMask] = onLand();
  const [sectors, fronts, marked] = [new Container(), new Container(), new Container()];
  lines.addChild(abroad.mesh, innerLine.mesh, stateLine.mesh, countryLine.mesh, sectors, fronts, marked);
  // The coast covers the steps at the rim of the land, so it lies over the ends of the borders.
  const coast = strokeOf(onDrawing, coasts.geometry, '#1f2b2a', 0.75, { width: 0.8, least: 1.1 });
  // No line crosses a lake. They cannot be holes in the mask: some lakes touch, and that breaks the triangles. So the lakes
  // are painted once more over the lines. As soon as `drawing` has a target of its own, plain areas that erase do it.
  drawing.addChild(lines, linesMask, ...lakeOf(), coast.mesh);

  /* ---------- The pictures of who owns what ---------- */

  const ownerStage = new Container();
  ownerStage.addChild(new Mesh({ geometry: regionFill.geometry, shader: new Shader({ glProgram: ownerProgram(), resources: { uRegions: regionTable } }) }));
  const fieldState = new UniformGroup({ uSize: vec(1, 1), uReach: f32(REACH * HALF) });
  const fieldShader = new Shader({ glProgram: fieldProgram(), resources: { fieldState, uOwner: owners.source, uWars: warTable } });
  const fieldQuad = new Mesh({ geometry: quad(0, 0, 1, 1), shader: fieldShader });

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

  let frontLines: Stroke[] = [];

  /** Where enemies meet: a bright line on a dark one, in one piece from end to end. */
  function drawFronts(lines: readonly (readonly Point[])[]): void {
    clear(fronts);
    if (lines.length === 0) {
      frontLines = [];
      return;
    }
    const { geometry } = ribbons(lines.map((points) => ({ points })));
    frontLines = [strokeOf(onDrawing, geometry, '#1a0c04', 0.9, { width: 4.6 }), strokeOf(onDrawing, geometry, '#ffdfa6', 1, { width: 2 })];
    fronts.addChild(...frontLines.map(({ mesh }) => mesh));
  }

  function clear(spot: Container): void {
    const old = spot.removeChildren() as Mesh<Geometry, Shader>[];
    // A line and its dark edge share their shape.
    const outlines = new Set(old.map(({ geometry }) => geometry));
    for (const child of old) child.destroy();
    for (const geometry of outlines) geometry.destroy(true);
  }

  let halos: Stroke[] = [];
  let dynamic: Stroke[] = [];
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
      const fill = flatOf(some, colorOf(group), 0.62);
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
      const [wide, thin] = [{ width: width * 1.3 + 2, least: width + 2 }, { width: width * 1.3, least: width }];
      for (const stroke of [strokeOf(onDrawing, geometry, '#1c1206', 0.55, wide), strokeOf(onDrawing, geometry, color, 0.95, thin)]) {
        dynamic.push(stroke);
        marked.addChild(stroke.mesh);
      }
    }
  }

  function drawLanes({ world }: WorldScene): void {
    const lines: Line[] = [];
    for (const [id, { sea: over = [] }] of Object.entries(world.scenario.provinces)) {
      for (const to of over) {
        const [a, b] = [shapes.provinces.get(id)!.center, shapes.provinces.get(to)!.center];
        const end = seenFrom(shapes, a, b);
        if (id < to || end !== b) lines.push({ points: [a, end] });
      }
    }
    lanes = strokeOf(onSurface, ribbons(lines).geometry, '#d9ecee', 0.5, { width: 2.4, least: 1.2 });
    lanes.uniforms.uDash.set([9, 4, 0]);
    laneSpot.addChild(lanes.mesh);
  }

  innerLine.uniforms.uAppear.set([14, 42]);

  return {
    surface,
    drawing,
    glow,
    update(scene, { renderer, time, timing, pixel, surfaceTexel, drawingTexel }) {
      const { state, camera: { scale, x, y }, view: size, player, focus, selected } = scene;
      const now = [state.holders, state.owners, state.homes, state.wars, player];
      if (!lanes) drawLanes(scene);
      const changed = known === null || now.some((part, i) => part !== known!.politics[i]);
      if (changed) politics(scene);
      const [ordered, pointed] = [changed || known!.groups !== state.groups, changed || known!.focus !== focus || known!.selected !== selected];
      if (ordered) drawSectors(scene);
      if (pointed) drawMarked(scene);
      const said = { more: false, drawing: ordered || pointed };
      known = { politics: now, focus, selected, groups: state.groups };

      // Lines keep a least width on the screen, and from far away the small ones fade.
      [view.uniforms.uPixel, view.uniforms.uTexel] = [pixel, surfaceTexel];
      [drawingView.uniforms.uPixel, drawingView.uniforms.uTexel] = [pixel, drawingTexel];
      const leasts: [Stroke, number][] = [[river, 1], [abroad, 0.9], [innerLine, 0.9], [stateLine, 0.9 + 0.5 * smooth(0.12, 0.5, scale)], [countryLine, 1.7], [coastShade, 3], [coast, 1], [lanes!, 1.1]];
      for (const [{ uniforms }, least] of leasts) uniforms.uLeast = least;
      // Provinces come up as they get large enough on the screen, each in its own time. With the whole world to see there are none.
      innerLine.uniforms.uColor4[3] = 0.4 * smooth(0.13, 0.4, scale);
      innerLine.mesh.visible = scale > 0.13;
      stateLine.uniforms.uColor4[3] = 0.3 + 0.38 * smooth(0.1, 0.5, scale);
      frontLines.forEach(({ uniforms }, i) => { uniforms.uLeast = i === 0 ? 4.2 : 1.9; });
      halos.forEach(({ uniforms }, i) => { uniforms.uLeast = i % 2 === 0 ? 4 : 1.8; });
      river.uniforms.uFrom = banks.uniforms.uFrom = scale < 0.12 ? 4.6 : scale < 0.3 ? 3.4 : scale < 0.66 ? 2 : 0;
      river.uniforms.uColor4[3] = 0.3 + 0.65 * smooth(0.08, 0.5, scale);
      banks.mesh.visible = scale > 0.6;
      for (const { line: { uniforms } } of bands) uniforms.uLeast = 12.4;
      for (const [i, { uniforms }] of dynamic.entries()) uniforms.uLeast = i % 2 === 0 ? 10 : 2.2;
      lanes!.uniforms.uColor4[3] = 0.1 + 0.4 * smooth(0.2, 0.7, scale);

      seaState.uniforms.uTurn = 1;
      landState.uniforms.uPulse = time === null ? 0 : 1;
      // From far away it is a political map, and close up mostly land.
      landState.uniforms.uPolitics = 0.8 - 0.32 * smooth(0.12, 1.1, scale);

      const where = [scale, x, y, size.width, size.height].join();
      if (!changed && where === seen) return said;
      seen = where;
      const [wide, high] = [Math.ceil((size.width + AROUND * 2) * HALF), Math.ceil((size.height + AROUND * 2) * HALF)];
      if (owners.width !== wide || owners.height !== high) {
        const old = [owners, field];
        owners = RenderTexture.create({ width: wide, height: high, scaleMode: 'nearest' });
        field = RenderTexture.create({ width: wide, height: high, scaleMode: 'linear' });
        fieldShader.resources.uOwner = owners.source;
        landShader.resources.uField = field.source;
        for (const texture of old) texture.destroy(true);
      }
      ownerStage.scale.set(scale * HALF);
      ownerStage.position.set((x + AROUND) * HALF, (y + AROUND) * HALF);
      timing.measure('field', () => renderer.render({ container: ownerStage, target: owners, clear: true, clearColor: [1, 1, 1, 1] }));
      fieldState.uniforms.uSize.set([wide, high]);
      fieldQuad.scale.set(wide, high);
      timing.measure('field', () => renderer.render({ container: fieldQuad, target: field, clear: true, clearColor: [0, 0, 0, 1] }));
      landState.uniforms.uFieldArea.set([(-x - AROUND) / scale, (-y - AROUND) / scale, wide / HALF / scale, high / HALF / scale]);
      return said;
    },
    destroy() {
      const parts = [surface, drawing, glow, ownerStage];
      const meshes = [...parts.flatMap(meshesIn), fieldQuad];
      const shaders = new Set(meshes.map(({ shader }) => shader!));
      const geometries = new Set([borderLines.geometry, ...meshes.map(({ geometry }) => geometry)]);
      // Some shapes share their corners, and the graphics card keeps all of it until the buffers go too.
      const buffers = new Set([...geometries].flatMap((geometry) => geometry.buffers));
      for (const part of parts) part.destroy({ children: true });
      fieldQuad.destroy();
      // Before the pictures they look at
      for (const shader of shaders) shader.destroy();
      for (const geometry of geometries) geometry.destroy();
      for (const buffer of buffers) buffer.destroy();
      owners.destroy(true);
      field.destroy(true);
      for (const source of [regionTable, countryTable, warTable]) source.destroy();
    },
  };
}
