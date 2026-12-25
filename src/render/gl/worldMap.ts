import 'pixi.js/unsafe-eval';
import '@fontsource/libre-caslon-text/latin-400.css';
import '@fontsource/libre-caslon-text/latin-400-italic.css';
import { Container, ImageSource, Mesh, Shader, WebGLRenderer } from 'pixi.js';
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
import { forgetLabels, SERIF } from './labels';
import { createNames } from './names';
import { createOrders } from './orders';
import { lampProgram } from './shaders';
import { detailTile } from './tiles';

/** The map drawn by the graphics card. There is one for all screens, because a page can only have a few of these. */
export interface GlMap {
  readonly canvas: HTMLCanvasElement;
  /** Draws a frame. `time` is in seconds, or null when nothing should move by itself. Returns whether something is still changing. */
  draw(scene: WorldScene, now: number, still: boolean): boolean;
  /** New pictures of models are there, or of flags. */
  renew(all: boolean): void;
  /** Something went wrong with the graphics card, and nothing will show any more. */
  whenLost(callback: () => void): void;
}

/** Sharper than this costs a lot and nobody sees it. */
const SHARPEST = 2;

async function pictureFrom(url: string): Promise<ImageSource> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  const resource = await createImageBitmap(await answer.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  return new ImageSource({
    resource, alphaMode: 'no-premultiply-alpha', autoGenerateMipmaps: true, scaleMode: 'linear', mipmapFilter: 'linear', maxAnisotropy: 4,
    addressMode: 'clamp-to-edge',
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
  const [land, cover, sea, coast] = await Promise.all([
    pictureFrom(small ? landSmallUrl : landUrl), pictureFrom(coverUrl), pictureFrom(seaUrl), pictureFrom(coastUrl),
  ]);
  await fonts;
  const pictures: Pictures = { land, cover, sea, coast, tiles: detailTile() };

  const renderer = new WebGLRenderer();
  await renderer.init({ canvas, context: gl, width: 8, height: 8, antialias: true, backgroundColor: '#1c3440', clearBeforeRender: true });
  let lost = false;
  let onLost = (): void => {};
  canvas.addEventListener('webglcontextlost', () => {
    lost = true;
    onLost();
  });

  forgetLabels();
  const bakery = createBakery();
  const [names, armies, orders] = [createNames(bakery), createArmies(bakery), createOrders(bakery)];
  const stage = new Container();
  const world = new Container();
  const groundSpot = new Container();
  world.addChild(groundSpot, names.large, orders.container);
  const lamp = new Mesh({ geometry: quad(0, 0, 1, 1), shader: new Shader({ glProgram: lampProgram(), resources: {} }) });
  stage.addChild(world, armies.container, names.small, armies.marks, orders.badges, lamp);

  const grounds = new Map<WorldShapes, Ground>();
  let size: Size & { resolution: number } = { width: 0, height: 0, resolution: 1 };
  let last = 0;

  function groundOf(shapes: WorldShapes): Ground {
    let ground = grounds.get(shapes);
    if (!ground) {
      // Two at most: the campaign that is open, and the one on the title
      if (grounds.size > 1) {
        const [oldest, old] = [...grounds][0]!;
        groundSpot.removeChild(old.container);
        old.destroy();
        grounds.delete(oldest);
      }
      grounds.set(shapes, (ground = createGround(shapes, pictures)));
    }
    if (ground.container.parent !== groundSpot) {
      groundSpot.removeChildren();
      groundSpot.addChild(ground.container);
    }
    return ground;
  }

  return {
    canvas,
    draw(scene, now, still) {
      if (lost) return false;
      const { view, camera, shapes } = scene;
      const resolution = Math.min(devicePixelRatio, SHARPEST);
      if (view.width !== size.width || view.height !== size.height || resolution !== size.resolution) {
        size = { width: view.width, height: view.height, resolution };
        renderer.resize(view.width, view.height, resolution);
        lamp.scale.set(view.width, view.height);
      }
      const passed = Math.min(Math.max(now - last, 0), 100);
      last = now;
      const time = still ? null : (now / 1000) % 3600;
      world.scale.set(camera.scale);
      world.position.set(camera.x, camera.y);
      groundOf(shapes).update(renderer, scene, resolution, time);
      const fading = names.update(scene, resolution, still ? 1e6 : passed);
      orders.update(scene, resolution, time);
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
