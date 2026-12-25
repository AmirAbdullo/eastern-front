import 'pixi.js/unsafe-eval';
import '@fontsource/libre-caslon-text/latin-400.css';
import '@fontsource/libre-caslon-text/latin-400-italic.css';
import { WebGLRenderer } from 'pixi.js';
import { foundCard, graphics, type Quality } from '../graphics';
import { FONT } from '../pieces';
import type { WorldShapes } from '../regionShapes';
import type { WorldScene } from '../worldView';
import { createArmies } from './armies';
import { createBakery } from './bakery';
import { createFrame, type FrameInfo, type MapLayer } from './frame';
import { createGround } from './ground';
import { forgetLabels, prepareLabels, SERIF } from './labels';
import { createNames } from './names';
import { createOrders } from './orders';
import { loadPictures } from './pictures';
import { createRelief } from './relief';
import { createScenery } from './scenery';
import { askForLess, ranOut } from './targets';
import type { Pass } from './timing';
import { createBasis, type Basis } from './view';

/** The map drawn by the graphics card. There is one for all screens, because a page can only have a few of these. */
export interface GlMap {
  readonly canvas: HTMLCanvasElement;
  /**
   * Does a part of what a map needs before it can show, and returns whether everything is there. Called once a frame,
   * so that the page answers in between.
   */
  prepare(scene: WorldScene): boolean;
  /** Draws a frame of a map that is prepared. With `still` nothing moves by itself. Returns whether something is still changing. */
  draw(scene: WorldScene, now: number, still: boolean): boolean;
  /** Other settings. Everything that depends on them follows by itself, some of it over the next frames, so the map has to be drawn again. */
  setQuality(next: Quality): void;
  /** Milliseconds of the graphics card for each part of a frame. Empty when it does not say. */
  times(): ReadonlyMap<Pass, number>;
  /** New pictures of models are there, or of flags. */
  renew(all: boolean): void;
  /** Something went wrong with the graphics card, and nothing will show any more. */
  whenLost(callback: () => void): void;
}

/** As long as steps are shorter than this many milliseconds, several of them share a frame. */
const STEP = 8;
/** What a step says after which nothing more can be done before the next frame. */
type Step = void | 'wait';
/** Nobody waits longer than this for the graphics card to be done with its work. */
const PATIENCE = 4000;

/** What the graphics card is called, or nothing in browsers that keep that to themselves. */
function nameOf(gl: WebGL2RenderingContext): string {
  const more = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(more ? more.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
}

/**
 * Until the graphics card has done everything it was told, with all the pictures and programs that this takes. Whoever asks
 * for an error before that makes the page stand still for as long.
 */
function* untilDone(gl: WebGL2RenderingContext): Generator<Step> {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const end = performance.now() + PATIENCE;
  // The browser only tells between two frames.
  do yield 'wait'; while (fence && !gl.isContextLost() && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() < end);
  gl.deleteSync(fence);
}

/** What each map has for itself. `layers` are in their order from the bottom up. */
interface Kept {
  readonly basis: Basis;
  readonly layers: readonly MapLayer[];
}

function forget({ basis, layers }: Kept): void {
  for (const layer of layers) layer.destroy();
  basis.destroy();
}

/** Null when this device has no graphics card that is fit for it. */
export async function createGlMap(): Promise<GlMap | null> {
  const canvas = document.createElement('canvas');
  canvas.className = 'gl-map';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', {
    // The targets of gl/frame.ts have smooth edges and masks, and the canvas only gets finished pictures. PixiJS complains without
    // a stencil, so it stays.
    alpha: false, antialias: false, stencil: true, depth: false, premultipliedAlpha: true, preserveDrawingBuffer: false,
    powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return null;
  // A name in the wrong letters is better than no map.
  const fonts = Promise.allSettled([`400 20px ${SERIF}`, `italic 400 20px ${SERIF}`, `700 13px ${FONT}`].map((font) => document.fonts.load(font)));
  foundCard(nameOf(gl), screen.width * screen.height * devicePixelRatio ** 2);
  let quality = graphics();
  const world = await loadPictures(quality, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number);
  await fonts;
  const { pictures } = world;

  const renderer = new WebGLRenderer();
  await renderer.init({ canvas, context: gl, width: 8, height: 8, antialias: false });
  let lost = false;
  let onLost = (): void => {};
  canvas.addEventListener('webglcontextlost', () => {
    lost = true;
    onLost();
    // Nothing of it is needed any more, and it would hold on to hundreds of megabytes.
    for (const kept of maps.values()) forget(kept);
    for (const part of [names, armies, orders, frame, relief]) part.destroy();
    renderer.destroy();
    world.destroy();
  });

  forgetLabels();
  const bakery = createBakery(quality.bakery);
  const [names, armies, orders] = [createNames(bakery), createArmies(bakery), createOrders(bakery)];
  const frame = createFrame(renderer, quality);
  const relief = createRelief(renderer, pictures);
  const maps = new Map<WorldShapes, Kept>();
  let shown: readonly MapLayer[] | null = null;

  /** Puts the layers of a map where they belong, from the bottom up. Returns whether that changed anything. */
  function show(layers: readonly MapLayer[]): boolean {
    if (shown === layers) return false;
    shown = layers;
    const filled = (kind: 'surface' | 'drawing' | 'glow') => layers.flatMap((layer) => layer[kind] ?? []);
    for (const spot of [frame.surface, frame.drawing, frame.glow, frame.screen]) spot.removeChildren();
    frame.surface.addChild(...filled('surface'));
    frame.drawing.addChild(...filled('drawing'), names.drawing, orders.drawing);
    frame.glow.addChild(...filled('glow'), armies.glow);
    frame.screen.addChild(armies.screen, names.screen, armies.top, orders.top);
    return true;
  }

  function* steps(scene: WorldScene): Generator<Step> {
    const { state, shapes, world: rules } = scene;
    yield* world.steps(renderer);
    const { sky } = frame.look(scene, 0, true);
    const basis = yield* createBasis(shapes, sky);
    const layers = [yield* createGround(basis, pictures, relief), yield* createScenery(basis, pictures)];
    // Two at most: the campaign that is open, and the one on the title
    if (maps.size > 1) {
      const [oldest, old] = [...maps][0]!;
      if (shown === old.layers) {
        for (const spot of [frame.surface, frame.drawing, frame.glow]) spot.removeChildren();
        shown = null;
      }
      forget(old);
      maps.delete(oldest);
    }
    // Kept from here on, also when somebody looks at another map before the rest is done.
    maps.set(shapes, { basis, layers });
    yield;
    const info = frame.look(scene, 0, true);
    basis.update(info);
    for (const layer of layers) layer.update(scene, info);
    yield;
    yield* prepareLabels(state, shapes, rules);
    if (!warm) yield* warmUp(scene, layers);
    // The first frame that shows would have to wait for all of this.
    yield* untilDone(gl!);
    if (ranOut(gl!)) askForLess(gl!);
  }

  let warm = false;
  /**
   * The first picture makes the graphics card learn all of its programs, which takes longer than a frame. So before anybody
   * sees the map, its parts are drawn one after the other.
   */
  function* warmUp(scene: WorldScene, layers: readonly MapLayer[]): Generator<Step> {
    yield* untilDone(gl!);
    frame.fit(scene.view);
    show(layers);
    for (const part of [orders, names, armies]) {
      part.update(scene, frame.look(scene, 0, false));
      yield;
    }
    yield* frame.warmUp();
    // Only now: whoever goes to another map halfway has to see its parts one after the other as well.
    warm = true;
  }

  /** Pictures were still on their way in the last frame. */
  let wasLoading = false;
  let work: { readonly shapes: WorldShapes; readonly steps: Generator<Step> } | null = null;

  /** Names come after the orders, because they keep clear of the numbers of armies. */
  function update(layers: readonly MapLayer[], scene: WorldScene, info: FrameInfo): { more: boolean; drawing: boolean } {
    const changes = [...layers, orders, names, armies].map((layer) => layer.update(scene, info));
    return { more: changes.some(({ more }) => more), drawing: changes.some(({ drawing }) => drawing) };
  }

  return {
    canvas,
    prepare(scene) {
      const { shapes } = scene;
      if (lost) return true;
      if (work?.shapes !== shapes) {
        if (maps.has(shapes)) return true;
        work = { shapes, steps: steps(scene) };
      }
      const until = performance.now() + STEP;
      for (;;) {
        const { done, value } = work.steps.next();
        if (done) break;
        if (value === 'wait' || performance.now() > until) return false;
      }
      work = null;
      return true;
    },
    draw(scene, now, still) {
      if (lost) return false;
      const { basis, layers } = maps.get(scene.shapes)!;
      const info = frame.begin(scene, now, still);
      const isOther = show(layers);
      basis.update(info);
      // All of them, also when the first one says that there is more.
      const loading = [world.later(scene, info), relief.step(info)].includes(true);
      // The large pictures come last, so this is where a small card has no room any more.
      if (wasLoading && !loading && ranOut(gl)) askForLess(gl);
      wasLoading = loading;
      const changed = update(layers, scene, info);
      frame.end(scene, info, { ...changed, drawing: changed.drawing || isOther });
      const behind = bakery.sweep();
      return loading || changed.more || behind;
    },
    setQuality(next) {
      if (lost || next === quality) return;
      quality = next;
      frame.setQuality(next);
      world.change(next);
      bakery.setMost(next.bakery);
    },
    times: frame.times,
    renew: bakery.renew,
    whenLost(callback) {
      onLost = callback;
      if (lost) callback();
    },
  };
}
