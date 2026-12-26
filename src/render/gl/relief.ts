import { Mesh, RenderTexture, Shader, UniformGroup, type Renderer, type TextureSource } from 'pixi.js';
import { locate, UNIT } from '../../../data/map/projection';
import type { FrameInfo } from './frame';
import { quad } from './geometry';
import type { Pictures } from './pictures';
import { reliefProgram } from './shaders/relief';
import { vec, WHOLE } from './view';

/*
 * Shadows of mountains: how high the horizon is around each spot of the world. The graphics card works it out itself from the
 * heights, in strips, after the first map shows. So a shadow costs one look at a picture and moves with the sun. (Package B,
 * with shaders/relief.ts.)
 */

export interface Relief {
  /**
   * `uHorizon` for the shaders. r and g: the tangent of the horizon toward 285 and 345 degrees, as `sqrt(min(t, 0.5) / 0.5)`.
   * b: how much of the sky is seen. a: 0.5 and what the spot lies above the land around it, in units of 1600 meters.
   * It stays the same object, and only grows once there is something in it.
   */
  readonly source: TextureSource;
  /** Rises from 0 to 1 once it is all there, so that shadows come softly. Until then nothing in it counts. */
  readonly ready: number;
  /** Once a frame: bakes at most one strip. Returns whether there is more to do. */
  step(frame: FrameInfo): boolean;
  destroy(): void;
}

/** One strip a frame, so that nobody notices. */
const STRIPS = 16;
/** Milliseconds in which the shadows fade in. */
const FADE = 600;
const METERS_PER_DEGREE = 111_320;

/** How many meters one map unit is at a height of the map, across and down. */
function metersAt(y: number): [across: number, down: number] {
  const lat = locate(0, y)[1];
  const step = 1;
  return [
    (METERS_PER_DEGREE * Math.cos((lat * Math.PI) / 180)) / UNIT,
    (METERS_PER_DEGREE * Math.abs(locate(0, y - step)[1] - locate(0, y + step)[1])) / (2 * step),
  ];
}

const highFor = (width: number): number => Math.round((width * WHOLE.height) / WHOLE.width);

/** One for each graphics card and all maps. After the card was lost there is a new one, which bakes again. */
export function createRelief(renderer: Renderer, { heights }: Pictures): Relief {
  const state = new UniformGroup({ uMap: vec(WHOLE.width, WHOLE.height), uStrip: vec(0, 1), uMeters: vec(1, 1, 1, 1) });
  const strip = new Mesh({ geometry: quad(0, 0, 1, 1), shader: new Shader({ glProgram: reliefProgram(), resources: { state, uHeights: heights } }) });
  // What is in alpha is a number here and no transparency, so nothing of what was there before may shine through.
  strip.state.blend = false;
  // Nothing is asked of the card before a map shows: a picture this small only holds the place.
  const picture = RenderTexture.create({ width: 8, height: highFor(8), resolution: 1, format: 'rgba8unorm', scaleMode: 'linear', addressMode: 'clamp-to-edge' });
  let [done, shown] = [0, 0];
  let size = 0;

  function bake(at: number): void {
    const { width, height } = picture;
    const [top, bottom] = [Math.round((at * height) / STRIPS), Math.round(((at + 1) * height) / STRIPS)];
    (state.uniforms.uStrip as Float32Array).set([top / height, (bottom - top) / height]);
    (state.uniforms.uMeters as Float32Array).set([top, bottom].flatMap((row) => metersAt((row / height) * WHOLE.height)));
    strip.scale.set(width, bottom - top);
    strip.position.set(0, top);
    renderer.render({ container: strip, target: picture, clear: at === 0, clearColor: [0, 0, 1, 0.5] });
  }

  return {
    source: picture.source,
    get ready() { return shown * shown * (3 - 2 * shown); },
    step({ graphics: { pictures, shadows }, passed, still }) {
      const wanted = pictures === 'half' ? 2048 : 4096;
      // It shows how the land lies as well, so it is baked without shadows, too. But a large one only for them.
      if (size < wanted && (size === 0 || shadows)) {
        picture.resize(wanted, highFor(wanted));
        [size, done, shown] = [wanted, 0, 0];
      }
      if (done < STRIPS) {
        // Not measured: it happens once, and the guard would count it as a part of every picture.
        bake(done);
        done++;
        return true;
      }
      if (shown < 1) shown = still ? 1 : Math.min(shown + passed / FADE, 1);
      return shown < 1;
    },
    destroy() {
      const { geometry, shader } = strip;
      strip.destroy();
      shader!.destroy();
      geometry.destroy(true);
      picture.destroy(true);
    },
  };
}
