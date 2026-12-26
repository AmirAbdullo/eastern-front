import { BufferImageSource, TextureSource, type Renderer, type Texture, type WebGLRenderer } from 'pixi.js';
import biomes0Url from '../../art/map/biomes-0.webp?url';
import biomes1Url from '../../art/map/biomes-1.webp?url';
import biomes2Url from '../../art/map/biomes-2.webp?url';
import biomes3Url from '../../art/map/biomes-3.webp?url';
import climateUrl from '../../art/map/climate.webp?url';
import coast0Url from '../../art/map/coast-0.webp?url';
import coast1Url from '../../art/map/coast-1.webp?url';
import depthUrl from '../../art/map/depth.webp?url';
import heightsUrl from '../../art/map/heights.webp?url';
import insetX0Url from '../../art/map/inset-x-0.webp?url';
import insetX1Url from '../../art/map/inset-x-1.webp?url';
import insetX2Url from '../../art/map/inset-x-2.webp?url';
import insetX3Url from '../../art/map/inset-x-3.webp?url';
import insetY0Url from '../../art/map/inset-y-0.webp?url';
import insetY1Url from '../../art/map/inset-y-1.webp?url';
import insetY2Url from '../../art/map/inset-y-2.webp?url';
import insetY3Url from '../../art/map/inset-y-3.webp?url';
import slopesX0Url from '../../art/map/slopes-x-0.webp?url';
import slopesX1Url from '../../art/map/slopes-x-1.webp?url';
import slopesY0Url from '../../art/map/slopes-y-0.webp?url';
import slopesY1Url from '../../art/map/slopes-y-1.webp?url';
import { insetArea } from '../../../data/map/inset';
import type { Quality } from '../graphics';
import type { WorldScene } from '../worldView';
import { layers, noisePicture } from './detail';
import type { Layer, Wish } from './detailWorker';
import type { FrameInfo } from './frame';
import { cut, halves, MOST, type Order, type Picture, type Sheet } from './pictureWorker';
import { detailTile, SIZE } from './tiles';

/*
 * Everything that the shaders know about the world, as textures. (Package A)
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
  /**
   * A `2d-array`: normal, tone and height of eight kinds of ground in the order of `biomes`, then rock, snow and town. Read with
   * `detailGlsl` of gl/detail.ts. It is made here and not loaded, and only once a layer has taken this texture, the settings
   * want it, and the camera of a campaign is close enough.
   */
  readonly detail: TextureSource;
  /** Soft noise in red and clouds in green, where a share x of the picture is below x. Blue and alpha: the normal of waves, for `tiltOf`. */
  readonly noise: TextureSource;
  /**
   * What finer slopes of Europe add to `slopes`, read with `open2(v, 0.12)`: ridges and valleys that the source is too coarse
   * for. 0 on plains, at sea, along the rim and seen from far away, so it can always be added. It only comes once a layer has
   * taken this texture, the settings want it, and the camera of a campaign is close to Europe.
   */
  readonly inset: TextureSource;
  /** Where that lies: left, top, width and height in map units of the whole world. */
  readonly insetArea: readonly [left: number, top: number, width: number, height: number];
  /** How far these have faded in. They come after the first map shows. */
  readonly ready: { readonly slopes: number; readonly detail: number; readonly inset: number };
  /** Woods, rocks, fields and noise in one tile, from gl/tiles.ts. The land and the sea read it until `detail` and `noise` take its place in stage 3. */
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

/* What the new pictures are made of. Those with halves have files of 4096 pixels, left and right, and the inset has four strips. */
const files = {
  biomesA: [[{ url: biomes0Url, planes: 2 }, { url: biomes1Url, planes: 2 }]],
  biomesB: [[{ url: biomes2Url, planes: 2 }, { url: biomes3Url, planes: 2 }]],
  climate: [[{ url: climateUrl, planes: 4 }]],
  coast: [one(coast0Url), one(coast1Url)],
  heights: [one(heightsUrl)],
  inset: [
    [...one(insetX0Url), ...one(insetY0Url)], [...one(insetX1Url), ...one(insetY1Url)],
    [...one(insetX2Url), ...one(insetY2Url)], [...one(insetX3Url), ...one(insetY3Url)],
  ],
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

/** PixiJS leaves another texture active when this one was bound to its place before, so it is taken off first. */
function bind({ texture }: WebGLRenderer, source: TextureSource): void {
  texture.unbind(source);
  texture.bind(source);
}

/** Hands numbers to the graphics card as they are. PixiJS remembers what it set for its own pictures, so that has to be as before afterward. */
function handOver(gl: WebGL2RenderingContext, upload: () => void): void {
  const before = [gl.UNPACK_ALIGNMENT, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL].map((name) => [name, gl.getParameter(name) as number] as const);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  upload();
  for (const [name, value] of before) gl.pixelStorei(name, value);
}

/** Makes a texture larger, with nothing in it yet. The levels for far away come later, because there is nothing to make them from. */
function empty(source: TextureSource, width: number, height: number): void {
  source.autoGenerateMipmaps = false;
  source.mipLevelCount = Math.floor(Math.log2(Math.max(width, height))) + 1;
  source.resource = null;
  source.resize(width, height);
  // Now that it has more than one level, the card has to be told how to use them.
  source.style.update();
}

/**
 * Puts a picture into a texture, which may show already. So it first goes into another one, piece by piece, and then the
 * graphics card copies all of it at once.
 */
function* fill(renderer: WebGLRenderer, source: TextureSource, { width, height, pieces }: Picture): Generator<void> {
  const { gl, texture: textures } = renderer;
  const format = { r8unorm: gl.RED, r16float: gl.RED, rg8unorm: gl.RG, rgba8unorm: gl.RGBA }[source.format as Format];
  const type = source.format === 'r16float' ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  const beside = new TextureSource({ width, height, format: source.format, alphaMode: 'no-premultiply-alpha' });
  try {
    for (const piece of pieces) {
      bind(renderer, beside);
      handOver(gl, () => gl.texSubImage2D(gl.TEXTURE_2D, 0, piece.x, piece.y, piece.width, piece.height, format, type, piece.data));
      yield;
    }
    empty(source, width, height);
    textures.unbind(source);
    renderer.renderTarget.copyToTexture(beside, source as unknown as Texture, { x: 0, y: 0 }, { width, height }, { x: 0, y: 0 });
    source.autoGenerateMipmaps = true;
    bind(renderer, source);
    source.updateMipmaps();
  } finally {
    beside.destroy();
  }
}

/**
 * Room for all layers of the detail. PixiJS can only copy flat pictures into a texture that shows, so this one is empty until
 * the last layer is in it, and `ready.detail` is 0 for as long.
 */
function* makeRoom(renderer: WebGLRenderer, source: TextureSource, size: number): Generator<void> {
  const { gl } = renderer;
  empty(source, size, size);
  // PixiJS only makes the largest level, and the others come from the worker as well.
  for (let level = 1; size >> level > 0; level++) {
    bind(renderer, source);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, level, gl.RGBA8, size >> level, size >> level, layers.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }
  yield;
}

/** Puts one layer into the texture, a few rows at a time. */
function* fillLayer(renderer: WebGLRenderer, source: TextureSource, { number, levels }: Layer): Generator<void> {
  const { gl } = renderer;
  let sent = 0;
  for (const [level, data] of levels.entries()) {
    const size = Math.sqrt(data.length / 4);
    const rows = Math.min(MOST / (size * 4), size);
    for (let y = 0; y < size; y += rows) {
      if (sent + rows * size * 4 > MOST) {
        yield;
        sent = 0;
      }
      bind(renderer, source);
      handOver(gl, () => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, level, 0, y, number, size, rows, 1, gl.RGBA, gl.UNSIGNED_BYTE, data.subarray(y * size * 4, (y + rows) * size * 4)));
      sent += rows * size * 4;
    }
  }
}

const startWorker = (): Worker => new Worker(new URL('./detailWorker.ts', import.meta.url), { type: 'module' });

/** The noise, from a worker. When there is none, the page has to make it. */
async function readNoise(): Promise<Picture> {
  const data = await new Promise<Uint8Array<ArrayBuffer>>((done, fail) => {
    const worker = startWorker();
    worker.addEventListener('message', ({ data: made }: MessageEvent<Uint8Array<ArrayBuffer>>) => {
      done(made);
      worker.terminate();
    });
    worker.addEventListener('error', fail);
    worker.postMessage('noise' satisfies Wish);
  }).catch(noisePicture);
  const size = Math.sqrt(data.length / 4);
  return { width: size, height: size, pieces: [{ x: 0, y: 0, width: size, height: size, data }] };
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

/** Pixels on a side of each layer of the detail with these settings, or 0 for none. */
const detailSize = ({ detail, pictures: size }: Quality): number => (detail === 0 ? 0 : detail === 3 && size === 'full' ? 1024 : 512);
/** Map units under a CSS pixel from which on the detail is made and the inset is loaded. They show from 2.1 on, and need a few seconds. */
const CLOSE = 3;
/** At most this many workers make it, and one processor in three at most. */
const CREW = 3;

/** Whether a part of the map shows any of an area. Armies in the Pacific do not need the Alps. */
const touches = ([left, top, wide, high]: Pictures['insetArea'], x: number, y: number, width: number, height: number): boolean =>
  x < left + wide && x + width > left && y < top + high && y + height > top;

/** What comes after the first map, and fades in. */
type Late = 'slopes' | 'detail' | 'inset';
/** Something for the graphics card, in small pieces. */
interface Job {
  start(renderer: WebGLRenderer): Generator<void>;
  done?(): void;
}

/** Ready when the first map can be made. `largest` is the largest texture that the graphics card takes. */
export async function loadPictures(graphics: Quality, largest: number): Promise<PictureSet> {
  const isHalf = ({ pictures: size }: Quality): boolean => largest < 8192 || size === 'half';
  let half = isHalf(graphics);
  /** How many pictures are on their way. */
  let [coming, gone] = [0, false];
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
      resource: new Uint8Array(layers.length * 4).fill(128), width: 1, height: 1, arrayLayerCount: layers.length, viewDimension: '2d-array',
      format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha', addressMode: 'repeat', scaleMode: 'linear', mipmapFilter: 'linear',
    }),
    noise: new BufferImageSource({
      resource: new Uint8Array(4).fill(128), width: 1, height: 1, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha',
      addressMode: 'repeat', scaleMode: 'linear', mipmapFilter: 'linear',
    }),
    inset: plain('rg8unorm', 128, 128),
  };
  const ready = { slopes: 0, detail: 0, inset: 0 };
  /** How large each of the new pictures was asked for last. */
  const asked = new Map<Name, boolean>();
  /** What waits for the graphics card, and the work on the first of it. */
  const waiting: Job[] = [];
  let work: Generator<void> | null = null;
  /** How far each has come that is fading in. */
  const fading = new Map<Late, number>();

  async function bring(name: Name): Promise<void> {
    const small = half && halved.includes(name);
    if (asked.get(name) === small) return;
    asked.set(name, small);
    coming++;
    try {
      const picture = await readPicture({ parts: files[name], half: small, fine: name === 'sea' });
      // Changed again meanwhile, or the graphics card is gone
      if (asked.get(name) !== small || gone) return;
      waiting.push({
        start: (renderer) => fill(renderer, fresh[name], picture),
        done: () => { if ((name === 'slopes' || name === 'inset') && ready[name] < 1) fading.set(name, 0); },
      });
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
    work ??= next.start(renderer as WebGLRenderer);
    if (work.next().done) {
      work = null;
      waiting.shift();
      next.done?.();
    }
    return waiting.length > 0;
  }

  const [tiles] = await Promise.all([
    tileFrom(), ...first.map(bring),
    readNoise().then((picture) => { waiting.push({ start: (renderer) => fill(renderer, fresh.noise, picture) }); }),
  ]);
  /** Whether a layer has taken the slopes, and whether they were asked for since. */
  let [taken, begun] = [false, false];

  /** The same for the detail: whether a layer has taken it, how large it should be, and how large it is or will be. */
  let [detailTaken, detailWanted, detailMade] = [false, detailSize(graphics), 0];
  /** And for the inset: a layer has taken it, the settings want it, and it is there or on its way. It is not worth a smaller one. */
  const hasInset = ({ inset }: Quality): boolean => inset && largest >= 8192;
  let [insetTaken, insetWanted, insetBegun] = [false, hasInset(graphics), false];
  function dropInset(): void {
    // What is still on its way does not count any more, and what waits is thrown away right after it.
    asked.delete('inset');
    waiting.push({
      * start(renderer) {
        fading.delete('inset');
        ready.inset = 0;
        empty(fresh.inset, 1, 1);
        bind(renderer, fresh.inset);
        yield;
      },
    });
  }
  let crew: Worker[] = [];
  /** Jobs of one round. When the settings change, those that still wait are dropped. */
  let detailJobs = new Set<Job>();
  function stopDetail(): void {
    if (crew.length > 0) coming--;
    for (const worker of crew) worker.terminate();
    crew = [];
    if (waiting[0] && detailJobs.has(waiting[0])) {
      work?.return(undefined);
      work = null;
    }
    for (let i = waiting.length - 1; i >= 0; i--) if (detailJobs.has(waiting[i]!)) waiting.splice(i, 1);
    detailJobs = new Set();
  }
  function makeDetail(size: number): void {
    stopDetail();
    detailMade = size;
    fading.delete('detail');
    const add = (job: Job): void => {
      detailJobs.add(job);
      waiting.push(job);
    };
    if (size === 0) {
      ready.detail = 0;
      // Gives the memory back.
      add({ * start(renderer) { yield* makeRoom(renderer, fresh.detail, 1); } });
      return;
    }
    let left = layers.length;
    let filled = 0;
    const hands = Math.min(Math.max(Math.floor((navigator.hardwareConcurrency || 4) / 3), 1), CREW);
    coming++;
    crew = Array.from({ length: hands }, (_, hand) => {
      const worker = startWorker();
      worker.addEventListener('message', ({ data }: MessageEvent<Layer>) => {
        // What shows now stays until there is something to put in its place.
        if (left === layers.length) {
          add({
            * start(renderer) {
              ready.detail = 0;
              yield* makeRoom(renderer, fresh.detail, size);
            },
          });
        }
        add({
          start: (renderer) => fillLayer(renderer, fresh.detail, data),
          done: () => { if (++filled === layers.length) fading.set('detail', 0); },
        });
        if (--left > 0) return;
        for (const one of crew) one.terminate();
        crew = [];
        coming--;
      });
      worker.addEventListener('error', () => {
        console.warn('The detail of the land did not come. The map goes without.');
        stopDetail();
      });
      worker.postMessage({ numbers: layers.map((_name, i) => i).filter((i) => i % hands === hand), size } satisfies Wish);
      return worker;
    });
  }
  const pictures: Pictures = {
    ...fresh, insetArea, ready, tiles,
    get slopes() {
      taken = true;
      return fresh.slopes;
    },
    get detail() {
      detailTaken = true;
      return fresh.detail;
    },
    get inset() {
      insetTaken = true;
      return fresh.inset;
    },
  };
  return {
    pictures,
    * steps(renderer) {
      renderer.texture.initSource(tiles);
      yield;
      while (step(renderer)) yield;
    },
    change(next) {
      half = isHalf(next);
      detailWanted = detailSize(next);
      insetWanted = hasInset(next);
      if (!insetWanted && asked.has('inset')) dropInset();
      // If it did not come before, it may be asked for again. What is there already does not come twice.
      insetBegun = false;
      for (const name of halved) if (name !== 'slopes' || begun) bringLater(name);
    },
    later({ when, shapes: { origin } }, { renderer, passed, still, pixel, area }) {
      if (taken && !begun) {
        begun = true;
        coming++;
        whenIdle(() => {
          coming--;
          if (!gone) bringLater('slopes');
        });
      }
      // The start screen stays light. Nobody comes close to its map, whose light stands still at one hour.
      const isNear = when.hour === undefined && pixel < CLOSE;
      if (detailWanted !== detailMade && ((isNear && detailTaken) || detailMade > 0)) makeDetail(isNear && detailTaken ? detailWanted : 0);
      const more = step(renderer);
      for (const [name, before] of fading) {
        const shown = still ? 1 : Math.min(before + passed / FADE, 1);
        ready[name] = shown * shown * (3 - 2 * shown);
        if (shown < 1) fading.set(name, shown);
        else fading.delete(name);
      }
      // The slopes come first, because the inset is worth nothing without them. With less motion they are
      // there from one frame to the next, and then there may be no other frame, so this looks after they have faded in.
      if (insetTaken && insetWanted && !insetBegun && isNear && ready.slopes === 1 && touches(insetArea, origin.x + area.left, origin.y + area.top, area.width, area.height)) {
        insetBegun = true;
        bringLater('inset');
      }
      return more || fading.size > 0 || coming > 0;
    },
    destroy() {
      gone = true;
      stopDetail();
      work?.return(undefined);
      waiting.length = 0;
      for (const picture of [tiles, ...Object.values(fresh)]) picture.destroy();
    },
  };
}
