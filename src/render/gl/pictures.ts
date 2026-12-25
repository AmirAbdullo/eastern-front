import { BufferImageSource, ImageSource, type Renderer, type TextureSource } from 'pixi.js';
import coastUrl from '../../art/map/coast.webp?url';
import coverUrl from '../../art/map/cover.webp?url';
import landUrl from '../../art/map/land.webp?url';
import landSmallUrl from '../../art/map/land-small.webp?url';
import seaUrl from '../../art/map/sea.webp?url';
import type { Quality } from '../graphics';
import type { WorldScene } from '../worldView';
import type { FrameInfo } from './frame';
import { detailTile, SIZE } from './tiles';

/*
 * Everything that the shaders know about the world, as textures. (Package A. So far there are only the old, painted pictures.
 * The new ones are single pixels that say "nothing special here", so shaders can be written against them at once.)
 */

/**
 * What each holds is in section 2.1 of docs/graphics-plan.md. All but `detail` and `noise` cover the whole world. These objects
 * stay the same for as long as the set is there, so shaders and layers may keep them: when a picture comes later, or other
 * settings ask for another one, only what is in them and their size change.
 */
export interface Pictures {
  /** Slopes to the right and down, as meters of height for each meter of the way. Read with `open2(v, 0.06)`. */
  readonly slopes: TextureSource;
  /** The square root of the height, as a share of 9000 meters. */
  readonly heights: TextureSource;
  /** How much of what grows there: conifer, broadleaf, fields, steppe, and then scrub, sand, tundra, marsh. */
  readonly biomesA: TextureSource;
  readonly biomesB: TextureSource;
  /** Map units to the coast, positive on land. Read with `open1(v, 24.0)`. */
  readonly coast: TextureSource;
  /** The square root of the depth, as a share of 11000 meters. */
  readonly sea: TextureSource;
  /** Yearly mean and swing of the warmth, readiness for mud, and how little snow falls. For data/map/climate.ts. */
  readonly climate: TextureSource;
  /** A `2d-array`: normal, tone and height of eight kinds of ground in the order of `biomes`, then rock, snow and town. */
  readonly detail: TextureSource;
  /** Noise, clouds, and the normals of waves. */
  readonly noise: TextureSource;
  /** Finer slopes of Europe, and where they lie: left, top, width and height in map units of the whole world. */
  readonly inset: TextureSource;
  readonly insetArea: readonly [left: number, top: number, width: number, height: number];
  /** How far these have faded in. They come after the first map shows. */
  readonly ready: { readonly slopes: number; readonly detail: number; readonly inset: number };
  /** What the map is painted with until the new shaders are there: deleted in stage 2, and `tiles` in stage 3. */
  readonly old: OldPictures;
}

export interface OldPictures {
  readonly land: TextureSource;
  readonly cover: TextureSource;
  readonly sea: TextureSource;
  readonly coast: TextureSource;
  readonly tiles: TextureSource;
}

export interface PictureSet {
  readonly pictures: Pictures;
  /** Hands what the first map needs to the graphics card, in pieces with room for others in between. */
  steps(renderer: Renderer): Generator<void>;
  /** Other settings: fetches what they need, and gives back what nobody needs any more. The old pictures show until the new ones are there. */
  change(next: Quality): void;
  /** Once a frame while a map shows: one small piece of what comes later, and the fading in. Returns whether there is more to do, also while something is on its way. */
  later(scene: WorldScene, frame: FrameInfo): boolean;
  destroy(): void;
}

async function bitmapFrom(url: string): Promise<ImageBitmap> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  return createImageBitmap(await answer.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}

async function pictureFrom(url: string): Promise<ImageSource> {
  return new ImageSource({
    resource: await bitmapFrom(url), alphaMode: 'no-premultiply-alpha', autoGenerateMipmaps: true, scaleMode: 'linear', mipmapFilter: 'linear', maxAnisotropy: 4,
    addressMode: 'clamp-to-edge',
  });
}

/** What the land looks like close up, made by a worker. When there is none, the page has to do it. */
async function tileFrom(): Promise<BufferImageSource> {
  const resource = await new Promise<Uint8Array>((done, fail) => {
    const worker = new Worker(new URL('./tileWorker.ts', import.meta.url), { type: 'module' });
    worker.addEventListener('message', ({ data }: MessageEvent<Uint8Array>) => {
      done(data);
      worker.terminate();
    });
    worker.addEventListener('error', fail);
  }).catch(detailTile);
  return new BufferImageSource({
    resource, width: SIZE, height: SIZE, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha',
    addressMode: 'repeat', scaleMode: 'linear', mipmapFilter: 'linear', autoGenerateMipmaps: true, maxAnisotropy: 1,
  });
}

/** One pixel for a picture that is not there yet. */
const plain = (format: 'r8unorm' | 'rg8unorm' | 'rgba8unorm', ...pixel: number[]): BufferImageSource => new BufferImageSource({
  resource: new Uint8Array(pixel), width: 1, height: 1, format, alphaMode: 'no-premultiply-alpha',
});

/** The layers of `detail`: the eight biomes, rock, snow and town. */
const DETAILS = 11;

/** Ready when the first map can be made. `largest` is the largest texture that the graphics card takes. */
export async function loadPictures(graphics: Quality, largest: number): Promise<PictureSet> {
  const { deviceMemory = 8 } = navigator as { deviceMemory?: number };
  // Weak devices get the smaller picture: the large one takes 160 MB of their memory.
  const weak = largest < 8192 || deviceMemory < 4 || Math.min(screen.width, screen.height) < 600;
  const landFor = ({ pictures: size }: Quality): string => (weak || size === 'half' ? landSmallUrl : landUrl);
  /** Which land is there or on its way, and how much is on its way. */
  let [wanted, coming] = [landFor(graphics), 0];
  const [land, cover, sea, coast, tiles] = await Promise.all([
    pictureFrom(wanted), pictureFrom(coverUrl), pictureFrom(seaUrl), pictureFrom(coastUrl), tileFrom(),
  ]);
  const old = { land, cover, sea, coast, tiles };
  const fresh = {
    // Level land by the sea, all steppe, on a mild day. For the water it is the open sea, far from any coast.
    slopes: plain('rg8unorm', 128, 128),
    heights: plain('r8unorm', 0),
    biomesA: plain('rgba8unorm', 0, 0, 0, 255),
    biomesB: plain('rgba8unorm', 0, 0, 0, 0),
    coast: plain('r8unorm', 1),
    sea: plain('r8unorm', 133),
    climate: plain('rgba8unorm', 191, 128, 0, 0),
    detail: new BufferImageSource({
      resource: new Uint8Array(DETAILS * 4).fill(128), width: 1, height: 1, arrayLayerCount: DETAILS, viewDimension: '2d-array',
      format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha',
    }),
    noise: plain('rgba8unorm', 128, 128, 128, 128),
    inset: plain('rg8unorm', 128, 128),
  };
  const pictures: Pictures = { ...fresh, insetArea: [0, 0, 1, 1], ready: { slopes: 0, detail: 0, inset: 0 }, old };
  return {
    pictures,
    * steps(renderer) {
      for (const picture of Object.values(old)) {
        renderer.texture.initSource(picture);
        yield;
      }
    },
    change(next) {
      const url = landFor(next);
      if (url === wanted) return;
      wanted = url;
      coming++;
      void bitmapFrom(url).then((resource) => {
        // Changed again meanwhile, or the graphics card is gone
        if (url !== wanted || land.destroyed) return resource.close();
        const before = land.resource as ImageBitmap;
        land.resource = resource;
        land.update();
        before.close();
      }).catch((error: unknown) => console.warn('The other picture of the land did not come.', error)).finally(() => { coming--; });
    },
    later: () => coming > 0,
    destroy() {
      for (const picture of [...Object.values(old), ...Object.values(fresh)]) picture.destroy();
    },
  };
}
