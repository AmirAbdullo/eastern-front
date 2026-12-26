import { Mesh, RenderTexture, Shader, Texture, UniformGroup, type Geometry, type GlProgram, type TextureSource, type WebGLRenderer } from 'pixi.js';
import type { Size } from '../camera';
import type { Quality } from '../graphics';
import type { Area } from './frame';
import { quad } from './geometry';
import { airProgram, hazeProgram } from './shaders/post';
import type { Sky } from './sky';
import { createTarget, shareOf } from './targets';
import { f32, vec } from './view';

/*
 * What hangs in the air: the halos of fires, and the clouds whose shadows fall on the ground. Both are soft, so they are made
 * small and together. The light of fires is blurred on its way down to a sixteenth of the canvas and up again (a dual Kawase
 * blur). gl/frame.ts puts the result into the finished picture. (Package C.)
 */

/** Shares of the canvas. What comes out has the first one. */
const BLUR = [1 / 8, 1 / 16] as const;
/** How strong the halo is of what is close to a fire, and of what is farther away. The composite makes it weaker by day than at night. */
const HALO = [1.1, 1.5] as const;
/** Between these scales the shadows of clouds go away. Closer up, their edges would be as wide as the screen and look like dirt. */
const CLOUDS = [1.3, 2.8] as const;

const coverAt = (scale: number): number => {
  const share = Math.min(Math.max((scale - CLOUDS[0]) / (CLOUDS[1] - CLOUDS[0]), 0), 1);
  return 1 - share * share * (3 - 2 * share);
};

export interface Air {
  /** The halo as linear light, and in alpha how much the clouds cover. */
  readonly source: TextureSource;
  /** What the clouds are made of. Until it is there, the sky is clear. */
  clouds: TextureSource | null;
  /**
   * Makes it as large as the canvas needs, and a new `source`. `fire` is the target of `glow`. Returns what destroys the old ones,
   * for when no shader looks at them any more.
   */
  fit(fire: RenderTexture, canvas: Size, quality: Quality): () => void;
  /**
   * Draws it, or returns false when there is nothing in the air. `hasFire` says whether anything is in `glow`, and `area` is what
   * shows, in map units of the whole world.
   */
  draw(hasFire: boolean, scale: number, area: Area): boolean;
  /** Draws every step, whether it is needed or not. */
  learn(): void;
  /** Everything it draws into, to make the graphics card take the memory. */
  readonly targets: readonly RenderTexture[];
  drop(): void;
  destroy(): void;
}

export function createAir(renderer: WebGLRenderer, sky: Sky): Air {
  const EMPTY = Texture.EMPTY.source;
  const geometry = quad(0, 0, 1, 1);
  const stepOf = (glProgram: GlProgram, resources: Record<string, unknown>): Mesh<Geometry, Shader> => {
    const step = new Mesh({ geometry, shader: new Shader({ glProgram, resources }) });
    // Alpha is a number here and no transparency.
    step.state.blend = false;
    return step;
  };
  const [first, second] = [1, 0].map((uFirst) => {
    const group = new UniformGroup({ uFar: vec(1, 1), uFirst: f32(uFirst) });
    return { group, mesh: stepOf(hazeProgram(), { step: group, uSource: EMPTY }) };
  }) as [{ group: UniformGroup; mesh: Mesh<Geometry, Shader> }, { group: UniformGroup; mesh: Mesh<Geometry, Shader> }];
  const sheets = new UniformGroup({ uFar: vec(1, 1), uHalo: vec(0, 0), uCover: f32(0), uArea: vec(0, 0, 1, 1) });
  const last = stepOf(airProgram(), { sheets, sky: sky.group, uNear: EMPTY, uWide: EMPTY, uNoise: EMPTY });

  let targets: readonly RenderTexture[] = [];
  let noise: TextureSource | null = null;

  function onto(target: RenderTexture, mesh: Mesh<Geometry, Shader>): void {
    mesh.scale.set(target.width, target.height);
    renderer.render({ container: mesh, target, clear: false });
  }
  function paint(hasFire: boolean): void {
    const [near, wide, air] = targets as [RenderTexture, RenderTexture, RenderTexture];
    if (hasFire) {
      onto(near, first.mesh);
      onto(wide, second.mesh);
    }
    onto(air, last);
  }
  const destroyAll = (): void => {
    for (const target of targets) target.destroy(true);
    targets = [];
  };

  const air: Air = {
    get source() { return targets[2]?.source ?? EMPTY; },
    get targets() { return targets; },
    get clouds() { return noise; },
    set clouds(next) {
      noise = next;
      last.shader!.resources.uNoise = next ?? EMPTY;
    },
    fit(fire, canvas, quality) {
      // The last one takes from both others, so it needs a place of its own.
      const made = [BLUR[0], BLUR[1], BLUR[0]].map((share) => createTarget('glow', shareOf(canvas, share), quality)) as [RenderTexture, RenderTexture, RenderTexture];
      const [near, wide] = made;
      first.mesh.shader!.resources.uSource = fire.source;
      second.mesh.shader!.resources.uSource = last.shader!.resources.uNear = near.source;
      last.shader!.resources.uWide = wide.source;
      for (const [group, { width, height }] of [[first.group, fire], [second.group, near], [sheets, wide]] as const) (group.uniforms.uFar as Float32Array).set([1 / width, 1 / height]);
      const old = targets;
      targets = made;
      return () => { for (const target of old) target.destroy(true); };
    },
    draw(hasFire, scale, { left, top, width, height }) {
      const cover = noise ? (sky.group.uniforms.uClouds as number) * coverAt(scale) : 0;
      if (!hasFire && cover === 0) return false;
      sheets.uniforms.uCover = cover;
      (sheets.uniforms.uHalo as Float32Array).set(hasFire ? HALO : [0, 0]);
      (sheets.uniforms.uArea as Float32Array).set([left, top, width, height]);
      paint(hasFire);
      return true;
    },
    learn: () => paint(true),
    drop() {
      first.mesh.shader!.resources.uSource = second.mesh.shader!.resources.uSource = EMPTY;
      last.shader!.resources.uNear = last.shader!.resources.uWide = EMPTY;
      destroyAll();
    },
    destroy() {
      for (const mesh of [first.mesh, second.mesh, last]) {
        const { shader } = mesh;
        mesh.destroy();
        shader!.destroy();
      }
      geometry.destroy(true);
      destroyAll();
    },
  };
  return air;
}
