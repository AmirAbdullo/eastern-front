import 'pixi.js/unsafe-eval';
import '@fontsource/libre-caslon-text/latin-400.css';
import '@fontsource/libre-caslon-text/latin-400-italic.css';
import { DefaultShader, getTestContext, WebGLRenderer } from 'pixi.js';
import { foundCard, graphics, type Quality } from '../graphics';
import { FONT } from '../pieces';
import type { WorldShapes } from '../regionShapes';
import type { WorldScene } from '../worldView';
import { learn } from './ahead';
import { createArmies } from './armies';
import { createBakery } from './bakery';
import { createFire } from './fire';
import { createFrame, type FrameInfo, type MapLayer } from './frame';
import { createGround, groundShapes } from './ground';
import { forgetLabels, prepareLabels, SERIF } from './labels';
import { CardGone, withFewCompiles } from './lost';
import { createMarks } from './marks';
import { createNames } from './names';
import { createOrders } from './orders';
import { loadPictures, type PictureSet } from './pictures';
import { createRelief, type Relief } from './relief';
import { createScenery } from './scenery';
import { acrossProgram, distanceProgram, fieldProgram, ownerProgram } from './shaders/field';
import { fireLineProgram, flameProgram, lightProgram, smokeProgram } from './shaders/fire';
import { frontProgram } from './shaders/front';
import { landProgram } from './shaders/land';
import { airProgram, compositeProgram, hazeProgram } from './shaders/post';
import { reliefProgram } from './shaders/relief';
import { flatProgram, ribbonProgram } from './shaders/ribbon';
import { riverProgram } from './shaders/river';
import { buildingsProgram, planProgram, railProgram, treesProgram } from './shaders/scenery';
import { waterProgram } from './shaders/water';
import { prepareFinder } from '../provinceFinder';
import { arrival, oneByOne, together, type Step } from './steps';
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
  /** Whether pictures were still on their way in the last frame. That is work for the card, but not for long. */
  isLoading(): boolean;
  /** New pictures of models are there, or of flags. */
  renew(all: boolean): void;
  /** Something went wrong with the graphics card, and nothing will show any more. */
  whenLost(callback: () => void): void;
}

/** As long as steps are shorter than this many milliseconds, several of them share a frame. */
const STEP = 8;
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

/** Every program that the first picture needs. One that is missing here is learned when it is first drawn with, and the page waits for it. */
const programs = ({ limits }: WebGLRenderer) => [
  // Of everything that PixiJS draws by itself, such as counters and names
  new DefaultShader(limits.maxBatchableTextures).glProgram,
  waterProgram(), landProgram(), ownerProgram(), fieldProgram(), acrossProgram(), distanceProgram(), riverProgram(), reliefProgram(),
  hazeProgram(), airProgram(), compositeProgram(), fireLineProgram(), flameProgram(), smokeProgram(), lightProgram(), frontProgram(),
  railProgram(), planProgram(), treesProgram(), buildingsProgram(),
  ...(['surface', 'drawing'] as const).flatMap((target) => [ribbonProgram(target), flatProgram(target)]),
];

/** A turn for the page and whoever clicks on it. */
const pause = () => new Promise<void>((done) => { setTimeout(done); });

/** A page that is painted this many times in a row without a delay is done with its own pictures. */
const CALM = { frames: 3, gap: 25, patience: 400 };

/**
 * While the graphics card is busy with the first pictures of the page, everybody who asks it for something stands still until
 * it is done with them. That may take 200 ms, so whoever can wait does better to.
 */
const calm = () => new Promise<void>((done) => {
  setTimeout(done, CALM.patience);
  let [last, left] = [performance.now(), CALM.frames];
  const next = () => requestAnimationFrame(() => {
    const now = performance.now();
    left = now - last > CALM.gap ? CALM.frames : left - 1;
    last = now;
    if (left > 0) next();
    else done();
  });
  next();
});

/** PixiJS asks for this limit again with every picture, and each time the page would stand still until the card has all the others. */
function rememberLimit(gl: WebGL2RenderingContext): void {
  const name = gl.getExtension('EXT_texture_filter_anisotropic')?.MAX_TEXTURE_MAX_ANISOTROPY_EXT;
  if (name === undefined) return;
  const limit: unknown = gl.getParameter(name);
  const ask = gl.getParameter.bind(gl);
  gl.getParameter = (asked: number): unknown => (asked === name ? limit : ask(asked));
}

/** What is known about the graphics card that a map is made with. */
interface Card {
  isLost: boolean;
  /** What to do when it goes away. */
  whenLost(): void;
  /** Gives back what was made with it so far. */
  drop(): void;
}

/** After a crash of the graphics card everything fails at once, but the page only hears of the reason up to this many milliseconds later. */
const LATE = 1000;

/** Whether a map could not be made because the card went away. */
async function isBecauseLost(error: unknown, gl: WebGL2RenderingContext, card: Card): Promise<boolean> {
  if (error instanceof CardGone) return true;
  for (const end = performance.now() + LATE; !card.isLost && !gl.isContextLost(); await pause()) if (performance.now() > end) return false;
  return true;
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

/**
 * Null when this device has no graphics card that is fit for it, and a `CardGone` when it has one that went away meanwhile.
 * `first` is what the map is going to show: while the pictures are on their way, it makes what this one needs besides them.
 */
export async function createGlMap(first: WorldScene): Promise<GlMap | null> {
  await calm();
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
  const card: Card = { isLost: false, whenLost() {}, drop() {} };
  // From the first moment, because nobody hears of it a second time.
  canvas.addEventListener('webglcontextlost', (event) => {
    // PixiJS would have it given back, and try its programs on it again. The next map gets a new one instead.
    event.stopImmediatePropagation();
    card.isLost = true;
    card.whenLost();
  });
  try {
    return await makeMap(first, canvas, gl, card);
  } catch (error) {
    // Before anything is given back, because then the card is told to go away.
    const isGone = await isBecauseLost(error, gl, card);
    try {
      card.drop();
    } catch (problem) {
      console.warn('Not everything of the map could be given back.', problem);
    }
    // A page can only have a few of them.
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    throw isGone && !(error instanceof CardGone) ? new CardGone(error) : error;
  }
}

async function makeMap(first: WorldScene, canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, card: Card): Promise<GlMap> {
  const check = (): void => {
    if (card.isLost || gl.isContextLost()) throw new CardGone();
  };
  // A name in the wrong letters is better than no map.
  const fonts = Promise.allSettled([`400 20px ${SERIF}`, `italic 400 20px ${SERIF}`, `700 13px ${FONT}`].map((font) => document.fonts.load(font)));
  // That alone may take 50 ms.
  await pause();
  // It would have no name any more.
  check();
  foundCard(nameOf(gl), screen.width * screen.height * devicePixelRatio ** 2);
  let quality = graphics();
  /** The pictures of the world, and what is made from them. */
  let world: { readonly set: PictureSet; readonly relief: Relief } | null = null;
  let isLoading = true;
  rememberLimit(gl);
  const loading = loadPictures(quality, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number);
  const arrived = () => { isLoading = false; };
  // If they fail to come, whoever waits for them below hears of it.
  loading.then(arrived, arrived);
  await pause();
  // PixiJS tries something out on a card of its own first. That goes by itself as well.
  getTestContext();
  await pause();

  check();
  const renderer = new WebGLRenderer();
  await withFewCompiles(gl, () => renderer.init({ canvas, context: gl, width: 8, height: 8, antialias: false }));
  await pause();
  check();
  let onLost = (): void => {};

  forgetLabels();
  const bakery = createBakery(quality.bakery);
  const [names, armies, orders, marks] = [createNames(bakery), createArmies(bakery), createOrders(bakery), createMarks(bakery)];
  const frame = createFrame(renderer, quality);
  const maps = new Map<WorldShapes, Kept>();
  let shown: readonly MapLayer[] | null = null;

  /** The graphics card has drawn a map before, and knows its programs. */
  let warm = false;

  /** Puts the layers of a map where they belong, from the bottom up. Returns whether that changed anything. */
  function show(layers: readonly MapLayer[]): boolean {
    if (shown === layers) return false;
    shown = layers;
    const filled = (kind: 'surface' | 'drawing' | 'glow' | 'flames') => layers.flatMap((layer) => layer[kind] ?? []);
    for (const spot of [frame.surface, frame.drawing, frame.glow, frame.flames, frame.screen]) spot.removeChildren();
    frame.surface.addChild(...filled('surface'));
    frame.drawing.addChild(...filled('drawing'), names.drawing, orders.drawing);
    // One that is empty has no children to add.
    for (const kind of ['glow', 'flames'] as const) for (const part of filled(kind)) frame[kind].addChild(part);
    frame.screen.addChild(marks.screen, armies.screen, names.screen, armies.top, orders.top);
    return true;
  }

  /** All names of a map. The browser paints them only after the step in which they were written, which takes longer than the step. */
  function* write({ state, shapes, world: rules }: WorldScene): Generator<Step> {
    yield* arrival(fonts);
    yield* oneByOne(prepareLabels(state, shapes, rules));
  }

  /** What belongs to one map alone. Most of it needs no pictures, and does not wait for them. */
  function* build(scene: WorldScene): Generator<Step, Kept> {
    const { sky } = frame.look(scene, 0, true);
    const basis = yield* createBasis(scene.shapes, sky);
    const made = yield* groundShapes(basis);
    while (!world) yield 'wait';
    const { set, relief } = world;
    yield* set.steps(renderer);
    return { basis, layers: [yield* createGround(basis, made, set.pictures, relief), yield* createScenery(basis, set.pictures), createFire(basis, made, set.pictures)] };
  }

  function* nothing(): Generator<Step> {}

  function* steps(scene: WorldScene): Generator<Step> {
    const { shapes } = scene;
    const [{ basis, layers }] = yield* together(build(scene), warm ? nothing() : learn(gl!, programs(renderer)), write(scene));
    // Two at most: the campaign that is open, and the one on the title
    if (maps.size > 1) {
      const [oldest, old] = [...maps][0]!;
      if (shown === old.layers) {
        for (const spot of [frame.surface, frame.drawing, frame.glow, frame.flames]) spot.removeChildren();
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
    for (const layer of layers) {
      layer.update(scene, info);
      yield;
    }
    if (!warm) yield* warmUp(scene, layers);
    // The first frame that shows would have to wait for all of this.
    yield* untilDone(gl!);
    if (ranOut(gl!)) askForLess(gl!);
  }

  /**
   * The first picture makes the graphics card learn all of its programs, which takes longer than a frame. So before anybody
   * sees the map, its parts are drawn one after the other.
   */
  function* warmUp(scene: WorldScene, layers: readonly MapLayer[]): Generator<Step> {
    yield* untilDone(gl!);
    frame.fit(scene.view);
    show(layers);
    // The names ask it whose land they lie on.
    yield* prepareFinder(scene.shapes);
    yield* names.prepare(scene, frame.look(scene, 0, false));
    for (const part of [orders, names, marks, armies]) {
      part.update(scene, frame.look(scene, 0, false));
      yield 'enough';
    }
    // Whoever asks for the next program waits for everything before it, so all of that has to be done.
    const parts = frame.warmUp();
    while (!parts.next().done) yield* untilDone(gl!);
    // Only now: whoever goes to another map halfway has to see its parts one after the other as well.
    warm = true;
  }

  /** Pictures were still on their way in the last frame. */
  let wasLoading = false;
  let work: { readonly shapes: WorldShapes; readonly steps: Generator<Step> } | null = null;

  /** Goes on with it for a moment. Returns whether it is done. */
  function goOn({ steps: left }: NonNullable<typeof work>): boolean {
    const until = performance.now() + STEP;
    for (;;) {
      const { done, value } = left.next();
      if (done) return true;
      if (value || performance.now() > until) return false;
    }
  }

  /** Nothing of it is needed any more, and it would hold on to hundreds of megabytes. */
  function drop(): void {
    for (const kept of maps.values()) forget(kept);
    for (const part of [names, armies, orders, marks, frame, ...(world ? [world.relief] : [])]) part.destroy();
    renderer.destroy();
    world?.set.destroy();
  }

  /** Names come after the orders, because they keep clear of the numbers of armies, and marks after both. */
  function update(layers: readonly MapLayer[], scene: WorldScene, info: FrameInfo): { more: boolean; drawing: boolean } {
    const changes = [...layers, orders, names, marks, armies].map((layer) => layer.update(scene, info));
    return { more: changes.some(({ more }) => more), drawing: changes.some(({ drawing }) => drawing) };
  }

  work = { shapes: first.shapes, steps: steps(first) };
  card.drop = drop;
  // Until the pictures are there. What is left then goes on in `prepare`, once a frame.
  while (isLoading) {
    check();
    goOn(work);
    await pause();
  }
  const images = await loading;
  // Nobody may get a map that is dead already. From here to the end there is no pause in which it could go away unheard.
  check();
  const relief = createRelief(renderer, images.pictures);
  world = { set: images, relief };
  frame.useClouds(images.pictures.noise);
  card.whenLost = () => {
    onLost();
    drop();
  };

  return {
    canvas,
    prepare(scene) {
      const { shapes } = scene;
      if (card.isLost) return true;
      if (work?.shapes !== shapes) {
        if (maps.has(shapes)) return true;
        work?.steps.return(undefined);
        work = { shapes, steps: steps(scene) };
      }
      if (!goOn(work)) return false;
      work = null;
      return true;
    },
    draw(scene, now, still) {
      if (card.isLost) return false;
      const { basis, layers } = maps.get(scene.shapes)!;
      const info = frame.begin(scene, now, still);
      const isOther = show(layers);
      basis.update(info);
      // All of them, also when the first one says that there is more.
      const loading = [images.later(scene, info), relief.step(info)].includes(true);
      // The large pictures come last, so this is where a small card has no room any more.
      if (wasLoading && !loading && ranOut(gl)) askForLess(gl);
      wasLoading = loading;
      const changed = update(layers, scene, info);
      frame.end(scene, info, { ...changed, drawing: changed.drawing || isOther });
      const behind = bakery.sweep();
      return loading || changed.more || behind;
    },
    setQuality(next) {
      if (card.isLost || next === quality) return;
      quality = next;
      frame.setQuality(next);
      images.change(next);
      bakery.setMost(next.bakery);
    },
    times: frame.times,
    isLoading: () => wasLoading,
    renew: bakery.renew,
    whenLost(callback) {
      onLost = callback;
      if (card.isLost) callback();
    },
  };
}
