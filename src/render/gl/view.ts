import { Container, Mesh, Shader, UniformGroup, type Geometry, type GlProgram } from 'pixi.js';
import { mapEdges, project, UNIT } from '../../../data/map/projection';
import type { Point } from '../../core/hex';
import type { WorldShapes } from '../regionShapes';
import { soften } from '../soften';
import type { FrameInfo } from './frame';
import { fillSteps, landOf, twinOf } from './geometry';
import { together, type Step } from './steps';
import type { Target } from './shaders/common';
import { flatProgram, ribbonProgram } from './shaders/ribbon';
import type { Sky } from './sky';

/*
 * What all layers of one map have in common: how it lies on the screen, the shape of its land and lakes, and how meshes, lines
 * and plain areas are made. (Package C.)
 */

/** The size of the whole world in map units: `uMap`. */
export const WHOLE = { width: (mapEdges.east - mapEdges.west) * UNIT, height: project([0, mapEdges.south])[1] } as const;

export const f32 = (value: number) => ({ value, type: 'f32' as const });
export const vec = (...value: number[]) => ({ value: new Float32Array(value), type: `vec${value.length as 2 | 3 | 4}<f32>` as const });

/** `#rrggbb` as three shares of 1, still a color of the screen. */
export const rgbOf = (color: string): [number, number, number] => {
  const all = parseInt(color.slice(1), 16);
  return [16, 8, 0].map((shift) => ((all >> shift) & 255) / 255) as [number, number, number];
};

/** Resources for a shader, by name. */
type Resources = Readonly<Record<string, unknown>>;
export type MapMesh = Mesh<Geometry, Shader>;

export const meshOf = (geometry: Geometry, glProgram: GlProgram, resources: Resources): MapMesh => new Mesh({ geometry, shader: new Shader({ glProgram, resources }) });

/** One of the pictures that a map is drawn into, for whoever draws something there. */
export interface Spot {
  readonly target: Target;
  /** `view` and `sky` of shaders/common.ts. Every program that draws there gets them. */
  readonly shared: { readonly view: UniformGroup; readonly sky: UniformGroup };
  /** Lines that have fewer triangles for far away, with their shapes for close up. `strokeOf` adds them. */
  readonly lines: Map<MapMesh, Geometry>;
}

/** So many map units for a pixel of the target are far away. Then what `FAR_OFF` of gl/triangles.ts leaves out is a quarter of a pixel. */
const FAR_TEXEL = 3.3;

/** How a set of lines looks. Widths are in map units, and the least ones and dashes in CSS pixels. */
export interface Stroke {
  readonly mesh: MapMesh;
  readonly uniforms: { uWidth: number; uLeast: number; uFrom: number; uSoft: number; uColor4: Float32Array; uDash: Float32Array; uAppear: Float32Array };
}

export interface StrokeLook {
  readonly width: number;
  readonly least?: number;
  readonly soft?: number;
  /** The lines come with the size of the land beside them, and not with a width. */
  readonly sized?: boolean;
  /** Another program than that of plain ribbons. It has to be one for this target. */
  readonly glProgram?: GlProgram;
}

/** Lines from `ribbons`. `color` is one of the screen, for every target. */
export function strokeOf({ target, shared, lines }: Spot, geometry: Geometry, color: string, alpha: number, look: StrokeLook): Stroke {
  const { width, least = 1, soft = 0, sized = false, glProgram = ribbonProgram(target) } = look;
  const group = new UniformGroup({
    uWidth: f32(width), uLeast: f32(least), uFrom: f32(0), uSoft: f32(soft),
    uColor4: vec(...rgbOf(color), alpha), uDash: vec(0, 0, 0), uAppear: vec(0, sized ? 0.001 : 0),
  });
  const mesh = meshOf(geometry, glProgram, { stroke: group, ...shared });
  if (twinOf(geometry)) lines.set(mesh, geometry);
  return { mesh, uniforms: group.uniforms as Stroke['uniforms'] };
}

/** Areas in one color. */
export const flatOf = ({ target }: Spot, geometry: Geometry, color: string, alpha: number): MapMesh =>
  meshOf(geometry, flatProgram(target), { flat: new UniformGroup({ uColor4: vec(...rgbOf(color), alpha) }) });

/** One for each map. Its layers get it when they are made, and it is there for longer than they are. */
export interface Basis {
  readonly shapes: WorldShapes;
  readonly surface: Spot;
  readonly drawing: Spot;
  readonly glow: Spot;
  /** The coast lines as they are drawn, closed, of land and lakes. */
  readonly coasts: readonly (readonly Point[])[];
  /** All land with the seas inside of it left out, but not the lakes. */
  readonly land: Geometry;
  /** Null on a map without any. */
  readonly lakes: Geometry | null;
  /**
   * A container in which things only show on land, and its mask, which has to be added to the same parent. Each target has a
   * stencil of its own, so each needs a mask of its own.
   */
  onLand(spot: Spot): [inside: Container, mask: MapMesh];
  /**
   * What takes lines off the lakes, to be added to `drawing` right above them. Lakes cannot be holes in the mask: some of them
   * touch, and that breaks the triangles. So plain areas erase what lies below them. The water itself is in `surface`, where it
   * can move while `drawing` is kept.
   */
  offLakes(): MapMesh[];
  /** Before the layers of this map get their update. */
  update(frame: FrameInfo): void;
  /** After the layers are gone. */
  destroy(): void;
}

function* nothing(): Generator<Step, { readonly geometry: null }> {
  return { geometry: null };
}

/** All lines of a kind, with their corners off. */
function* softened(shapes: WorldShapes, kind: 'land' | 'water'): Generator<void, Point[][]> {
  const soft: Point[][] = [];
  for (const { is, shapes: rings } of shapes.layers) {
    if (is !== kind) continue;
    for (const ring of rings) {
      soft.push(soften(ring));
      yield;
    }
  }
  return soft;
}

export function* createBasis(shapes: WorldShapes, sky: Sky): Generator<Step, Basis> {
  const ground = yield* softened(shapes, 'land');
  const water = yield* softened(shapes, 'water');
  const lands = landOf(ground);
  yield;
  const [{ geometry: land }, { geometry: lakes }] = yield* together(
    fillSteps(lands.map((rings) => ({ rings, value: 0 }))),
    water.length > 0 ? fillSteps(water.map((ring) => ({ rings: [ring], value: 0 }))) : nothing(),
  );
  // Each has a target of its own, and their pixels need not be of the same size.
  const spotOf = (target: Target): Spot => ({
    target,
    shared: { view: new UniformGroup({ uMap: vec(WHOLE.width, WHOLE.height), uOrigin: vec(shapes.origin.x, shapes.origin.y), uPixel: f32(1), uTexel: f32(1) }), sky: sky.group },
    lines: new Map(),
  });
  const [surface, drawing, glow] = [spotOf('surface'), spotOf('drawing'), spotOf('glow')];
  return {
    shapes, surface, drawing, glow, land, lakes,
    coasts: [...ground, ...water],
    onLand(spot) {
      const [inside, mask] = [new Container(), flatOf(spot, land, '#ffffff', 1)];
      inside.mask = mask;
      return [inside, mask];
    },
    offLakes() {
      if (!lakes) return [];
      const hole = flatOf(drawing, lakes, '#ffffff', 1);
      hole.blendMode = 'erase';
      return [hole];
    },
    update({ pixel, surfaceTexel, drawingTexel, glowTexel }) {
      for (const [{ shared: { view }, lines }, texel] of [[surface, surfaceTexel], [drawing, drawingTexel], [glow, glowTexel]] as const) {
        [view.uniforms.uPixel, view.uniforms.uTexel] = [pixel, texel];
        for (const [mesh, near] of lines) {
          if (mesh.destroyed) lines.delete(mesh);
          else mesh.geometry = texel > FAR_TEXEL ? twinOf(near)! : near;
        }
      }
    },
    destroy() {
      for (const geometry of [land, lakes]) geometry?.destroy(true);
    },
  };
}

const meshesIn = (part: Container): MapMesh[] => (part instanceof Mesh ? [part as MapMesh] : part.children.flatMap(meshesIn));

/**
 * Destroys the containers of a layer, with all meshes in them, their shaders and their shapes, but not the shapes of the basis.
 * `others` are shapes that no mesh has right now. Pictures that the shaders look at go after this.
 */
export function discard(parts: readonly Container[], { land, lakes }: Basis, others: readonly Geometry[] = []): void {
  const meshes = parts.flatMap(meshesIn);
  const shaders = new Set(meshes.map(({ shader }) => shader!));
  const geometries = new Set([...others, ...meshes.map(({ geometry }) => geometry)].flatMap((geometry) => [geometry, twinOf(geometry) ?? geometry]).filter((geometry) => geometry !== land && geometry !== lakes));
  // Some shapes share their corners, and the graphics card keeps all of it until the buffers go too.
  const buffers = new Set([...geometries].flatMap((geometry) => geometry.buffers));
  for (const part of parts) part.destroy({ children: true });
  for (const shader of shaders) shader.destroy();
  for (const geometry of geometries) geometry.destroy();
  for (const buffer of buffers) buffer.destroy();
}
