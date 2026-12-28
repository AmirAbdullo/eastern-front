import { reducedMotion, whenMotionChanges } from './motion';
import { CardGone } from './gl/lost';
import type { GlMap } from './gl/worldMap';
import type { Globe } from './camera';
import type { Quality } from './graphics';
import type { Guard } from './guard';
import { whenFlagLoads } from './flags';
import { whenBaked } from './models/sprites';
import { drawWorld, type WorldScene } from './worldView';

/*
 * Draws the map of the world on a canvas: with the graphics card when that works, and otherwise the way it was done
 * before. The WebGL picture lies behind the canvas of the screen, which then stays clear and only listens to the mouse.
 */

export interface MapStage {
  /** Returns whether there is more to draw soon, even if nothing in the game changes. */
  draw(scene: WorldScene, now: number): boolean;
  /** How the map of the whole world looks from far away, or nothing as long as it is flat: on the plain map, and without `post`. */
  globe(): Globe | undefined;
}

let asked: Promise<void> | null = null;
let shared: GlMap | null = null;
/** Nobody has to wait longer than this for the map. */
const PATIENCE = 5000;
let loading = false;
/** The settings, as soon as the map is loaded. */
let settings: () => Pick<Quality, 'fps' | 'idle' | 'post'> = () => ({ fps: 0, idle: 30, post: false });
let farAway: Globe | undefined;
/** Watches whether the graphics card keeps up, and what to do when it does not. Both come with the map. */
let guard: Guard | null = null;
let relieve: (isFar: boolean, advise?: () => void) => void = () => {};
/** The player has heard that another preset would be faster. Once is enough, until the page closes. */
let advised = false;
/** A second has 60 pictures at least, if nobody wants fewer. */
const SMOOTH = 1000 / 60;
const redraws = new Set<() => void>();
const redrawAll = (): void => redraws.forEach((redraw) => redraw());
whenBaked(() => shared?.renew(false));
whenFlagLoads(() => shared?.renew(true));
/** Another government has another flag, and the pieces on the map carry it. */
export const renewFlags = (): void => shared?.renew(true);
// A map that stood still has to begin to move, or to stop where it is.
whenMotionChanges(redrawAll);

/**
 * After the graphics card was lost, as when its driver starts again, it is asked again after so many milliseconds.
 * Not forever: some never come back. The last time is so late because a browser gives a page no graphics card for two minutes
 * after it crashed twice.
 */
const AGAIN = [1000, 5000, 20_000, 130_000];
/** A map that lasted this long is a good one, and gets all its chances again. */
const LASTED = 60_000;
/** How often it was asked again, or -1 as long as it was never lost. */
let tries = -1;
let [since, timer] = [0, 0];

function askAgain(): void {
  if (timer || tries >= AGAIN.length) return;
  timer = window.setTimeout(() => {
    timer = 0;
    asked = null;
    redrawAll();
  }, AGAIN[tries++]);
}

/** Has the browser fetch that part, for whoever knows before the first drawing that there will be a map. If it fails, `load` hears of it. */
export function fetchMap(): void {
  import('./gl/worldMap').catch(() => {});
}

/** The part with PixiJS is large, so it only loads once a map is about to show. */
function load(scene: WorldScene): void {
  if (asked) return;
  // After a loss the plain map shows already, and stays until the other one is there.
  loading = tries < 0;
  const done = (): void => {
    if (loading) redrawAll();
    loading = false;
  };
  setTimeout(done, PATIENCE);
  asked = Promise.all([import('./gl/worldMap'), import('./graphics'), import('./guard')])
    .then(async ([{ createGlMap }, { ease, globe, graphics, hasLower, picked, stepDown, whenGraphicsChange }, { createGuard }]) => {
      const map = await createGlMap(scene).catch((error: unknown) => {
        // A card that was there and went away may come back, also when no map was ever made with it.
        if (error instanceof CardGone) {
          if (tries < 0) tries = 0;
          else stepDown();
        }
        throw error;
      });
      if (!map) return;
      shared = map;
      settings = graphics;
      farAway = globe;
      const watch = guard = createGuard();
      relieve = (isFar, advise) => {
        // What the player picked stays as it is. They only hear that it could be faster.
        if (picked().preset === 'auto') {
          // Small steps would leave a very slow card with a slide show for a minute.
          if (!isFar || !stepDown()) ease();
        } else if (advise && !advised && hasLower() && !document.querySelector('dialog[open]')) {
          // Nobody would see it behind an open window, and it only comes once.
          advised = true;
          advise();
        }
      };
      const stopListening = whenGraphicsChange((next) => {
        map.setQuality(next);
        watch.settle(performance.now());
        redrawAll();
      });
      // They may have changed while it was made.
      map.setQuality(graphics());
      since = performance.now();
      map.whenLost(() => {
        [shared, guard] = [null, null];
        stopListening();
        map.canvas.remove();
        redrawAll();
        if (tries < 0 || performance.now() - since > LASTED) tries = 0;
        // Lost again so soon: it may have been too much for it.
        else stepDown();
        askAgain();
      });
    })
    // Offline before it was ever loaded, or a driver that does not know what it wants: the plain map does it too.
    .catch((error: unknown) => console.warn('The map is drawn without WebGL.', error))
    .then(() => {
      loading = false;
      redrawAll();
      if (!shared && tries >= 0) askAgain();
    });
}

/** Whoever waits longer than this for the first picture is told what for. A shorter wait would only make words flash up. */
const SAY_AFTER = 300;

/**
 * How long one picture of the screen lasts, from the times that frames began. Whoever leaves out frames has to count them:
 * a timer meets the screen now a little early and now a little late, and what moves slowly stutters.
 */
export function createBeat() {
  let gaps: number[] = [];
  let last = 0;
  return {
    /** Once for each frame. The same one twice does not matter. */
    saw(now: number): void {
      const gap = now - last;
      last = now;
      if (gap > 2 && gap < 100) gaps = [...gaps.slice(-23), gap];
    },
    /** How many pictures the screen has shown in so many milliseconds. */
    count(ms: number): number {
      if (gaps.length === 0) return (ms * 60) / 1000;
      // Some are longer because nobody asked for a frame in between. They count for nothing, and the others all the same.
      const short = gaps.toSorted((a, b) => a - b)[Math.floor(gaps.length / 4)]!;
      const single = gaps.filter((gap) => gap < short * 1.5);
      return (ms * single.length) / single.reduce((sum, gap) => sum + gap, 0);
    },
  };
}

/**
 * `say` hears whether the place of the map has been empty for a while, and when it no longer is. `advise` is called when the
 * graphics card is too slow for the preset that the player picked, once at most.
 */
export function createMapStage(canvas: HTMLCanvasElement, redraw: () => void, say: (empty: boolean) => void = () => {}, advise?: () => void): MapStage {
  let clear = false;
  const beat = createBeat();
  /** When the last picture was drawn, how many frames of the screen nothing happens from now on, and whether they are being counted. */
  let [drawn, left, counting] = [-Infinity, 0, false];
  /** The first frame of the screen since the last picture in which nobody wanted another one, and when somebody last did. */
  let [idleAt, askedAt]: [number | null, number] = [null, -Infinity];
  /** The last picture was to be followed by another one at once. */
  let goesOn = false;
  /** The map on this canvas is not the one that the guard knows. */
  let isNew = true;
  /** The plain map is on the canvas. */
  let plain = false;
  let [saying, said] = [0, false];
  redraws.add(redraw);

  function setEmpty(empty: boolean): void {
    if (empty) {
      saying ||= window.setTimeout(() => say((said = true)), SAY_AFTER);
      return;
    }
    clearTimeout(saying);
    saying = 0;
    if (said) say((said = false));
  }

  /** Counts the frames that are left out while only the sea moves. That costs next to nothing, other than asking the screen for its next picture. */
  function countDown(now: number): void {
    beat.saw(now);
    if (now !== askedAt) idleAt ??= now;
    if (--left > 0) {
      requestAnimationFrame(countDown);
      return;
    }
    counting = false;
    redraw();
  }

  return {
    // Whoever sees another map than this one has to find things where that one shows them.
    globe: () => (clear && shared && settings().post ? farAway : undefined),
    draw(scene, now) {
      beat.saw(now);
      askedAt = now;
      if (idleAt === now) idleAt = null;
      // On a screen that is closed. The picture is with the open one.
      if (canvas.offsetParent === null) {
        setEmpty(false);
        return false;
      }
      load(scene);
      const ctx = canvas.getContext('2d')!;
      if (!shared) {
        clear = false;
        canvas.classList.remove('is-clear');
        // The plain map would only flash up for a moment while the other one is on its way.
        if (!loading) drawWorld(ctx, scene, canvas.width / scene.view.width);
        else ctx.clearRect(0, 0, canvas.width, canvas.height);
        plain = !loading;
        setEmpty(loading);
        return false;
      }
      // Until this map can show, what is there stays: the one before, the plain one, or nothing.
      if (!shared.prepare(scene)) {
        isNew = true;
        // The title and the campaign share one picture, so it may still be with the other one.
        setEmpty(!plain && shared.canvas.nextElementSibling !== canvas);
        // Not in the very next frame, or clicks and timers would have to wait after all.
        setTimeout(redraw);
        return false;
      }
      setEmpty(false);
      const { canvas: picture } = shared;
      const isFirst = !clear;
      let fresh = isFirst;
      if (picture.nextElementSibling !== canvas) {
        canvas.before(picture);
        [fresh, isNew] = [true, true];
      }
      const { style } = picture;
      const box = [canvas.offsetLeft, canvas.offsetTop, canvas.offsetWidth, canvas.offsetHeight].map((value) => `${value}px`);
      if (style.left !== box[0] || style.top !== box[1] || style.width !== box[2] || style.height !== box[3]) {
        [style.left, style.top, style.width, style.height] = box as [string, string, string, string];
        fresh = true;
      }
      if (!clear) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvas.classList.add('is-clear');
        [clear, plain] = [true, false];
      }
      const { fps, idle } = settings();
      // At most as many as asked for: every third picture of a screen with 144 Hz makes 48, and every second one would be over 60.
      const apart = fps === 0 ? 1 : Math.max(Math.ceil(beat.count(1000 / fps) - 0.1), 1);
      if (!fresh && apart > 1 && Math.round(beat.count(now - drawn)) < apart) return true;
      drawn = now;
      const still = reducedMotion();
      if (isNew) guard?.open(now);
      const began = performance.now();
      const more = shared.draw(scene, now, still);
      const done = performance.now();
      const follows = goesOn && !isNew && idleAt === null;
      // On a screen with 75 Hz, a limit of 60 leaves out every second picture. That is not the card's fault either.
      const wanted = Math.max(SMOOTH, fps === 0 ? 0 : 1000 / fps, apart === 1 ? 0 : (apart * 1000) / beat.count(1000));
      // In a window that is not in front, another program may keep the card busy. That says nothing about the map.
      const isAway = !document.hasFocus();
      const seen = { now, follows, wanted, work: done - began, busy: done - now, loading: shared.isLoading() || isAway };
      // While time runs, the clock asks for every frame, also when the map itself would not.
      [goesOn, isNew, idleAt] = [more || !still || scene.when.running, false, null];
      const verdict = guard?.saw(seen, shared.times) ?? 'fine';
      if (verdict !== 'fine') relieve(verdict === 'far', advise);
      // From the next picture on, the world may be a globe.
      if (more || isFirst) return true;
      if (still) return false;
      // While nothing happens, the sea still moves, but not at the full rate of the screen.
      left = Math.max(Math.round(beat.count(1000 / idle)), apart) - 1;
      if (left <= 0) return true;
      if (!counting) requestAnimationFrame(countDown);
      counting = true;
      return false;
    },
  };
}
