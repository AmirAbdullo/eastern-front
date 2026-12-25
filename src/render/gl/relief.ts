import { BufferImageSource, type Renderer, type TextureSource } from 'pixi.js';
import type { FrameInfo } from './frame';
import type { Pictures } from './pictures';

/*
 * Shadows of mountains: how high the horizon is around each spot of the world. The graphics card works it out itself from the
 * heights, in strips, after the first map shows. (Package B, with shaders/relief.ts. So far all land is open and level.)
 */

export interface Relief {
  /**
   * `uHorizon` for the shaders. r and g: the tangent of the horizon toward 285 and 345 degrees, as `sqrt(min(t, 0.5) / 0.5)`.
   * b: how much of the sky is seen. a: 0.5 and what the spot lies above the land around it, in units of 1600 meters.
   */
  readonly source: TextureSource;
  /** Rises from 0 to 1 once it is all there, so that shadows come softly. */
  readonly ready: number;
  /** Once a frame: bakes at most one strip. Returns whether there is more to do. */
  step(frame: FrameInfo): boolean;
  destroy(): void;
}

/** One for each graphics card and all maps. After the card was lost there is a new one, which bakes again. */
export function createRelief(_renderer: Renderer, _pictures: Pictures): Relief {
  const source = new BufferImageSource({
    resource: new Uint8Array([0, 0, 255, 128]), width: 1, height: 1, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha',
  });
  return {
    source,
    ready: 0,
    step: () => false,
    destroy: () => source.destroy(),
  };
}
