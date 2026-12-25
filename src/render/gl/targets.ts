import { RenderTexture, type TEXTURE_FORMATS } from 'pixi.js';
import type { Size } from '../camera';
import type { Quality } from '../graphics';
import type { Target } from './shaders/common';

/* The pictures that a frame is put together from. (Package C. gl/frame.ts has them.) */

/**
 * Lines and names are always as sharp as the screen, whatever the settings say about the ground. Never `rgba8unorm` with
 * `antialias`: PixiJS 8.24 hands WebGL a format without a size for it, and nothing is drawn. `bgra8unorm` becomes RGBA8.
 */
const looks: Readonly<Record<Target, (quality: Quality) => { readonly format: TEXTURE_FORMATS; readonly antialias: boolean }>> = {
  surface: ({ format, msaa }) => ({ format, antialias: msaa > 0 }),
  drawing: () => ({ format: 'bgra8unorm', antialias: true }),
  // Several fires on one spot are brighter than white. Without room for that they are cut off there.
  glow: ({ format }) => ({ format: format === 'rgba16float' ? format : 'bgra8unorm', antialias: false }),
};

/** How much smaller than the screen the target of `glow` is. */
export const GLOW_SHARE = 1 / 4;

/** `width` and `height` are its real pixels. */
export const createTarget = (target: Target, { width, height }: Size, quality: Quality): RenderTexture =>
  RenderTexture.create({ width, height, resolution: 1, scaleMode: 'linear', autoGenerateMipmaps: false, ...looks[target](quality) });
