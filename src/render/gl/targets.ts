import { RenderTexture, type TEXTURE_FORMATS } from 'pixi.js';
import type { Size } from '../camera';
import { stepDown, type Quality } from '../graphics';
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

/** At least one pixel. */
export const shareOf = ({ width, height }: Size, share: number): Size => ({ width: Math.max(Math.round(width * share), 1), height: Math.max(Math.round(height * share), 1) });

/** `width` and `height` are its real pixels. */
export const createTarget = (target: Target, { width, height }: Size, quality: Quality): RenderTexture =>
  RenderTexture.create({ width, height, resolution: 1, scaleMode: 'linear', autoGenerateMipmaps: false, ...looks[target](quality) });

/**
 * Whether the graphics card can draw into pictures that hold more than 8 bits of a color. Every computer that runs the game can, but
 * nobody promises it. Some only say so for 16 bits, and the map needs no more than that. A card has to be asked before it does it.
 */
export const drawsFloats = (gl: WebGL2RenderingContext): boolean =>
  (gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float')) !== null;

/** Whether the graphics card had no memory left for something since this was last asked. The page waits for the card, so not in every frame. */
export function ranOut(gl: WebGL2RenderingContext): boolean {
  let out = false;
  // A card that is lost may never stop to report errors.
  for (let i = 0; i < 16; i++) {
    const error = gl.getError();
    if (error === gl.NO_ERROR) break;
    out ||= error === gl.OUT_OF_MEMORY;
  }
  return out;
}

/**
 * The next lower preset, because this one does not fit into the memory of the card. When there is none, it gives the card back
 * and returns false: the plain map takes over, as after any loss, and later it is tried again.
 */
export function askForLess(gl: WebGL2RenderingContext): boolean {
  if (stepDown()) return true;
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return false;
}
