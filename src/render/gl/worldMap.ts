import 'pixi.js/unsafe-eval';
import '@fontsource/libre-caslon-text/latin-400.css';
import '@fontsource/libre-caslon-text/latin-400-italic.css';
import { BufferImageSource, Container, ImageSource, Mesh, Shader, WebGLRenderer, type TextureSource } from 'pixi.js';
import coastUrl from '../../art/map/coast.webp?url';
import coverUrl from '../../art/map/cover.webp?url';
import landUrl from '../../art/map/land.webp?url';
import landSmallUrl from '../../art/map/land-small.webp?url';
import seaUrl from '../../art/map/sea.webp?url';
import type { Size } from '../camera';
import { FONT } from '../pieces';
import type { WorldShapes } from '../regionShapes';
import type { WorldScene } from '../worldView';
import { createArmies } from './armies';
import { createBakery } from './bakery';
import { quad } from './geometry';
import { createGround, type Ground, type Pictures } from './ground';
import { forgetLabels, prepareLabels, SERIF } from './labels';
import { createNames } from './names';
import { createOrders } from './orders';
import { lampProgram } from './shaders';
import { detailTile, SIZE } from './tiles';

/** The map drawn by the graphics card. There is one for all screens, because a page can only have a few of these. */
export interface GlMap {
  readonly canvas: HTMLCanvasElement;
  /**
   * Does a part of what a map needs before it can show, and returns whether everything is there. Called once a frame,
   * so that the page answers in between.
   */
  prepare(scene: WorldScene): boolean;
  /** Draws a frame of a map that is prepared. `time` is in seconds, or null when nothing should move by itself. Returns whether something is still changing. */
  draw(scene: WorldScene, now: number, still: boolean): boolean;
  /** New pictures of models are there, or of flags. */
  renew(all: boolean): void;
  /** Something went wrong with the graphics card, and nothing will show any more. */
  whenLost(callback: () => void): void;
}

/** Sharper than this costs a lot and nobody sees it. */
const SHARPEST = 2;
/** As long as steps are shorter than this many milliseconds, several of them share a frame. */
const STEP = 8;

const resolutionNow = (): number => Math.min(devicePixelRatio, SHARPEST);

async function pictureFrom(url: string): Promise<ImageSource> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  const resource = await createImageBitmap(await answer.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  return new ImageSource({
    resource, alphaMode: 'no-premultiply-alpha', autoGenerateMipmaps: true, scaleMode: 'linear', mipmapFilter: 'linear', maxAnisotropy: 4,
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

/** Null when this device has no graphics card that is fit for it. */
export async function createGlMap(): Promise<GlMap | null> {
  const canvas = document.createElement('canvas');
  canvas.className = 'gl-map';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', {
    alpha: false, antialias: true, stencil: true, depth: false, premultipliedAlpha: true, preserveDrawingBuffer: false,
    powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return null;
  const largest = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  const { deviceMemory = 8 } = navigator as { deviceMemory?: number };
  // Phones get the smaller picture: the large one takes 160 MB of their memory.
  const small = largest < 8192 || deviceMemory < 4 || Math.min(screen.width, screen.height) < 600;
  // A name in the wrong letters is better than no map.
  const fonts = Promise.allSettled([`400 20px ${SERIF}`, `italic 400 20px ${SERIF}`, `700 13px ${FONT}`].map((font) => document.fonts.load(font)));
  const [land, cover, sea, coast, tiles] = await Promise.all([
    pictureFrom(small ? landSmallUrl : landUrl), pictureFrom(coverUrl), pictureFrom(seaUrl), pictureFrom(coastUrl), tileFrom(),
  ]);
  await fonts;
  const pictures: Pictures = { land, cover, sea, coast, tiles };

  const renderer = new WebGLRenderer();
  await renderer.init({ canvas, context: gl, width: 8, height: 8, antialias: true, backgroundColor: '#1c3440', clearBeforeRender: true });
  let lost = false;
  let onLost = (): void => {};
  canvas.addEventListener('webglcontextlost', () => {
    lost = true;
    onLost();
    // Nothing of it is needed any more, and it would hold on to hundreds of megabytes.
    for (const ground of grounds.values()) ground.destroy();
    renderer.destroy();
    for (const picture of Object.values(pictures)) (picture as TextureSource).destroy();
  });

  forgetLabels();
  const bakery = createBakery();
  const [names, armies, orders] = [createNames(bakery), createArmies(bakery), createOrders(bakery)];
  // Nothing on it can be clicked: the canvas of the screen listens. Without this, PixiJS looks for it at every move of the mouse.
  const stage = new Container({ eventMode: 'none' });
  const world = new Container();
  const groundSpot = new Container();
  world.addChild(groundSpot, names.large, orders.container);
  const lamp = new Mesh({ geometry: quad(0, 0, 1, 1), shader: new Shader({ glProgram: lampProgram(), resources: {} }) });
  stage.addChild(world, armies.container, names.small, armies.marks, orders.badges, lamp);

  const grounds = new Map<WorldShapes, Ground>();
  let size: Size & { resolution: number } = { width: 0, height: 0, resolution: 1 };
  let last = 0;

  function* steps(scene: WorldScene): Generator<void> {
    const { state, shapes, world: rules } = scene;
    for (const picture of Object.values(pictures)) {
      renderer.texture.initSource(picture);
      yield;
    }
    const ground = yield* createGround(shapes, pictures);
    // Two at most: the campaign that is open, and the one on the title
    if (grounds.size > 1) {
      const [oldest, old] = [...grounds][0]!;
      groundSpot.removeChild(old.container);
      old.destroy();
      grounds.delete(oldest);
    }
    // Kept from here on, also when somebody looks at another map before the rest is done.
    grounds.set(shapes, ground);
    yield;
    ground.update(renderer, scene, resolutionNow(), null);
    yield;
    yield* prepareLabels(state, shapes, rules);
    if (!warm) yield* warmUp(scene, ground);
  }

  let warm = false;
  /**
   * The first picture makes the graphics card learn all of its programs, which takes longer than a frame. So before anybody
   * sees the map, its parts are drawn one after the other.
   */
  function* warmUp(scene: WorldScene, ground: Ground): Generator<void> {
    fit(scene);
    groundOf(scene.shapes);
    for (const part of [orders, names, armies]) {
      part.update(scene, size.resolution, 0);
      yield;
    }
    const parts: Container[] = [...ground.container.children, names.large, orders.container, armies.container, names.small, armies.marks, orders.badges, lamp];
    for (const part of parts) {
      const others = parts.filter((other) => other !== part && other !== part.mask && other.visible);
      for (const other of others) other.visible = false;
      try {
        renderer.render({ container: stage, clear: true });
      } finally {
        for (const other of others) other.visible = true;
      }
      yield;
    }
    // Only now: whoever goes to another map halfway has to see its parts one after the other as well.
    warm = true;
  }
  function fit({ view }: WorldScene): void {
    const resolution = resolutionNow();
    if (view.width === size.width && view.height === size.height && resolution === size.resolution) return;
    size = { width: view.width, height: view.height, resolution };
    renderer.resize(view.width, view.height, resolution);
    lamp.scale.set(view.width, view.height);
  }

  let work: { readonly shapes: WorldShapes; readonly steps: Generator<void> } | null = null;

  function groundOf(shapes: WorldShapes): Ground {
    const ground = grounds.get(shapes)!;
    if (ground.container.parent !== groundSpot) {
      groundSpot.removeChildren();
      groundSpot.addChild(ground.container);
    }
    return ground;
  }

  return {
    canvas,
    prepare(scene) {
      const { shapes } = scene;
      if (lost) return true;
      if (work?.shapes !== shapes) {
        if (grounds.has(shapes)) return true;
        work = { shapes, steps: steps(scene) };
      }
      const until = performance.now() + STEP;
      while (!work.steps.next().done) if (performance.now() > until) return false;
      work = null;
      return true;
    },
    draw(scene, now, still) {
      if (lost) return false;
      const { camera, shapes } = scene;
      fit(scene);
      const { resolution } = size;
      const passed = Math.min(Math.max(now - last, 0), 100);
      last = now;
      const time = still ? null : (now / 1000) % 3600;
      world.scale.set(camera.scale);
      world.position.set(camera.x, camera.y);
      groundOf(shapes).update(renderer, scene, resolution, time);
      orders.update(scene, resolution, time);
      const fading = names.update(scene, resolution, still ? 1e6 : passed);
      armies.update(scene, resolution, time);
      renderer.render({ container: stage, clear: true });
      const behind = bakery.sweep();
      return fading || behind;
    },
    renew: bakery.renew,
    whenLost(callback) {
      onLost = callback;
      if (lost) callback();
    },
  };
}
