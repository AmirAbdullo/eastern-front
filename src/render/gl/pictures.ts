import { BufferImageSource, ImageSource, TextureSource, type Renderer, type Texture, type WebGLRenderer } from 'pixi.js';
import biomes0Url from '../../art/map/biomes-0.webp?url';
import biomes1Url from '../../art/map/biomes-1.webp?url';
import biomes2Url from '../../art/map/biomes-2.webp?url';
import biomes3Url from '../../art/map/biomes-3.webp?url';
import climateUrl from '../../art/map/climate.webp?url';
import coast0Url from '../../art/map/coast-0.webp?url';
import coast1Url from '../../art/map/coast-1.webp?url';
import coastUrl from '../../art/map/coast.webp?url';
import coverUrl from '../../art/map/cover.webp?url';
import depthUrl from '../../art/map/depth.webp?url';
import heightsUrl from '../../art/map/heights.webp?url';
import landUrl from '../../art/map/land.webp?url';
import landSmallUrl from '../../art/map/land-small.webp?url';
import seaUrl from '../../art/map/sea.webp?url';
import slopesX0Url from '../../art/map/slopes-x-0.webp?url';
import slopesX1Url from '../../art/map/slopes-x-1.webp?url';
import slopesY0Url from '../../art/map/slopes-y-0.webp?url';
import slopesY1Url from '../../art/map/slopes-y-1.webp?url';
import type { Quality } from '../graphics';
import type { WorldScene } from '../worldView';
import type { FrameInfo } from './frame';
import { cut, halves, type Order, type Picture, type Sheet } from './pictureWorker';
import { detailTile, SIZE } from './tiles';

/*
 * Everything that the shaders know about the world, as textures. (Package A. `detail`, `noise` and `inset` are still single
 * pixels that say "nothing special here". The old, painted pictures are what the map shows until the shaders change over.)
 */

/**
 * What each holds is in section 2.1 of docs/graphics-plan.md. All but `detail` and `noise` cover the whole world. These objects
 * stay the same for as long as the set is there, so shaders and layers may keep them: when a picture comes later, or other
 * settings ask for another one, only what is in them and their size change.
 */
export interface Pictures {
  /**
   * Slopes to the right and down, as meters of height for each meter of the way. Read with `open2(v, 0.06)`. They are half of
   * all that the map loads, so they only come once a layer has taken this texture, and the page has nothing else to do.
   */
  readonly slopes: TextureSource;
  /** The square root of the height, as a share of 9000 meters. */
  readonly heights: TextureSource;
  /**
   * How much of what grows there: conifer, broadleaf, fields, steppe, and then scrub, sand, tundra, marsh. Together they are
   * about 1, and up to a quarter more or less, so divide by the sum.
   */
  readonly biomesA: TextureSource;
  readonly biomesB: TextureSource;
  /** Map units to the coast, positive on land. Read with `open1(v, 24.0)`. */
  readonly coast: TextureSource;
  /** The square root of the depth, as a share of 11000 meters. With 16 bits, because shallow seas would show the steps of 8. */
  readonly sea: TextureSource;
  /** Yearly mean and swing of the warmth, readiness for mud, and how little snow falls. For `climateGlsl` of data/map/climate.ts. */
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
const plain = (format: Format, ...pixel: number[]): BufferImageSource => new BufferImageSource({
  resource: format === 'r16float' ? halves(Float32Array.from(pixel)) : new Uint8Array(pixel), width: 1, height: 1, format, alphaMode: 'no-premultiply-alpha',
  addressMode: 'clamp-to-edge', scaleMode: 'linear', mipmapFilter: 'linear', autoGenerateMipmaps: true,
});

type Format = 'r8unorm' | 'r16float' | 'rg8unorm' | 'rgba8unorm';
const one = (url: string): readonly Sheet[] => [{ url, planes: 1 }];

/* What the new pictures are made of. Those with halves have files of 4096 pixels, left and right. */
const files = {
  biomesA: [[{ url: biomes0Url, planes: 2 }, { url: biomes1Url, planes: 2 }]],
  biomesB: [[{ url: biomes2Url, planes: 2 }, { url: biomes3Url, planes: 2 }]],
  climate: [[{ url: climateUrl, planes: 4 }]],
  coast: [one(coast0Url), one(coast1Url)],
  heights: [one(heightsUrl)],
  sea: [one(depthUrl)],
  slopes: [[...one(slopesX0Url), ...one(slopesY0Url)], [...one(slopesX1Url), ...one(slopesY1Url)]],
} satisfies Partial<Record<keyof Pictures, readonly (readonly Sheet[])[]>>;
type Name = keyof typeof files;
/** Large enough to be worth it on weak cards. */
const halved: readonly Name[] = ['biomesA', 'biomesB', 'coast', 'slopes'];
/** What the first map waits for. */
const first: readonly Name[] = ['biomesA', 'biomesB', 'climate', 'coast', 'heights', 'sea'];

/** Has a worker read a picture. When there is none, the page has to do it. */
const readPicture = (order: Order): Promise<Picture> => new Promise<Picture>((done, fail) => {
  const worker = new Worker(new URL('./pictureWorker.ts', import.meta.url), { type: 'module' });
  worker.addEventListener('message', ({ data }: MessageEvent<Picture | string>) => {
    worker.terminate();
    if (typeof data === 'string') fail(new Error(data));
    else done(data);
  });
  worker.addEventListener('error', fail);
  worker.postMessage(order);
}).catch(() => cut(order));

/**
 * Puts a picture into a texture, which may show already. So it first goes into another one, piece by piece, and then the
 * graphics card copies all of it at once.
 */
function* fill(renderer: WebGLRenderer, source: TextureSource, { width, height, pieces }: Picture): Generator<void> {
  const { gl, texture: textures } = renderer;
  const format = { r8unorm: gl.RED, r16float: gl.RED, rg8unorm: gl.RG, rgba8unorm: gl.RGBA }[source.format as Format];
  const type = source.format === 'r16float' ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  /** PixiJS leaves another texture active when this one was bound to its place before, so it is taken off first. */
  const bind = (some: TextureSource): void => {
    textures.unbind(some);
    textures.bind(some);
  };
  const beside = new TextureSource({ width, height, format: source.format, alphaMode: 'no-premultiply-alpha' });
  try {
    for (const piece of pieces) {
      bind(beside);
      // PixiJS remembers what it set, so both have to be as before afterward.
      const before = [gl.UNPACK_ALIGNMENT, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL].map((name) => [name, gl.getParameter(name) as number] as const);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, piece.x, piece.y, piece.width, piece.height, format, type, piece.data);
      for (const [name, value] of before) gl.pixelStorei(name, value);
      yield;
    }
    // Not the levels for far away yet: there is nothing in it to make them from.
    source.autoGenerateMipmaps = false;
    source.mipLevelCount = Math.floor(Math.log2(Math.max(width, height))) + 1;
    source.resource = null;
    source.resize(width, height);
    // Now that it has more than one level, the card has to be told how to use them.
    source.style.update();
    textures.unbind(source);
    renderer.renderTarget.copyToTexture(beside, source as unknown as Texture, { x: 0, y: 0 }, { width, height }, { x: 0, y: 0 });
    source.autoGenerateMipmaps = true;
    bind(source);
    source.updateMipmaps();
  } finally {
    beside.destroy();
  }
}

/** Milliseconds in which something that came later fades in. */
const FADE = 400;
/** The page may be busy for this long before what comes later is asked for all the same. */
const PATIENCE = 2000;
const whenIdle = (work: () => void): void => {
  // Safari does not have it.
  if (typeof requestIdleCallback === 'function') requestIdleCallback(work, { timeout: PATIENCE });
  else setTimeout(work, 500);
};

/** The layers of `detail`: the eight biomes, rock, snow and town. */
const DETAILS = 11;

/** Ready when the first map can be made. `largest` is the largest texture that the graphics card takes. */
export async function loadPictures(graphics: Quality, largest: number): Promise<PictureSet> {
  const isHalf = ({ pictures: size }: Quality): boolean => largest < 8192 || size === 'half';
  let half = isHalf(graphics);
  const landFor = (small: boolean): string => (small ? landSmallUrl : landUrl);
  /** Which land is there or on its way, and how many pictures are on their way. */
  let [wanted, coming, gone] = [landFor(half), 0, false];
  const fresh = {
    // Level land by the sea, all steppe, on a mild day. For the water it is the open sea, far from any coast.
    slopes: plain('rg8unorm', 128, 128),
    heights: plain('r8unorm', 0),
    biomesA: plain('rgba8unorm', 0, 0, 0, 255),
    biomesB: plain('rgba8unorm', 0, 0, 0, 0),
    coast: plain('r8unorm', 1),
    sea: plain('r16float', 0.52),
    climate: plain('rgba8unorm', 191, 128, 0, 0),
    detail: new BufferImageSource({
      resource: new Uint8Array(DETAILS * 4).fill(128), width: 1, height: 1, arrayLayerCount: DETAILS, viewDimension: '2d-array',
      format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha',
    }),
    noise: plain('rgba8unorm', 128, 128, 128, 128),
    inset: plain('rg8unorm', 128, 128),
  };
  const ready = { slopes: 0, detail: 0, inset: 0 };
  /** How large each of the new pictures was asked for last. */
  const asked = new Map<Name, boolean>();
  /** Those that wait for the graphics card, and the work on the first of them. */
  const waiting: { readonly name: Name; readonly picture: Picture }[] = [];
  let work: Generator<void> | null = null;
  let fading = false;

  async function bring(name: Name): Promise<void> {
    const small = half && halved.includes(name);
    if (asked.get(name) === small) return;
    asked.set(name, small);
    coming++;
    try {
      const picture = await readPicture({ parts: files[name], half: small, fine: name === 'sea' });
      // Changed again meanwhile, or the graphics card is gone
      if (asked.get(name) === small && !gone) waiting.push({ name, picture });
    } catch (error) {
      // Then other settings may ask again.
      if (asked.get(name) === small) asked.delete(name);
      throw error;
    } finally {
      coming--;
    }
  }
  /** For what is not needed at once: the map does without, or keeps the one it has. */
  const bringLater = (name: Name): void => void bring(name).catch((error: unknown) => console.warn(`The picture "${name}" did not come.`, error));

  /** Hands one piece to the graphics card. Returns whether there are more. */
  function step(renderer: Renderer): boolean {
    const [next] = waiting;
    if (!next) return false;
    work ??= fill(renderer as WebGLRenderer, fresh[next.name], next.picture);
    if (work.next().done) {
      work = null;
      waiting.shift();
      if (next.name === 'slopes' && ready.slopes < 1) fading = true;
    }
    return waiting.length > 0;
  }

  const [land, cover, sea, coast, tiles] = await Promise.all([
    pictureFrom(wanted), pictureFrom(coverUrl), pictureFrom(seaUrl), pictureFrom(coastUrl), tileFrom(), ...first.map(bring),
  ]);
  const old = { land, cover, sea, coast, tiles };
  /** Whether a layer has taken the slopes, and whether they were asked for since. */
  let [taken, begun, shown] = [false, false, 0];
  const pictures: Pictures = {
    ...fresh, insetArea: [0, 0, 1, 1], ready, old,
    get slopes() {
      taken = true;
      return fresh.slopes;
    },
  };
  return {
    pictures,
    * steps(renderer) {
      for (const picture of Object.values(old)) {
        renderer.texture.initSource(picture);
        yield;
      }
      while (step(renderer)) yield;
    },
    change(next) {
      half = isHalf(next);
      for (const name of halved) if (name !== 'slopes' || begun) bringLater(name);
      const url = landFor(half);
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
    later(_, { renderer, passed, still }) {
      if (taken && !begun) {
        begun = true;
        coming++;
        whenIdle(() => {
          coming--;
          if (!gone) bringLater('slopes');
        });
      }
      const more = step(renderer);
      if (fading) {
        shown = still ? 1 : Math.min(shown + passed / FADE, 1);
        ready.slopes = shown * shown * (3 - 2 * shown);
        fading = shown < 1;
      }
      return more || fading || coming > 0;
    },
    destroy() {
      gone = true;
      work?.return(undefined);
      waiting.length = 0;
      for (const picture of [...Object.values(old), ...Object.values(fresh)]) picture.destroy();
    },
  };
}
