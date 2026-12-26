import type { Picture } from './bake';
import { bakeJob, type Job } from './job';

/** A baked picture of a model, ready for the canvas. */
export interface Sprite {
  readonly image: HTMLCanvasElement;
  /** Where the model stands in the picture. */
  readonly x: number;
  readonly y: number;
  /** Pixels for each meter. */
  readonly scale: number;
}

interface Kept extends Sprite {
  readonly job: Job;
  readonly pixels: number;
  used: number;
}

/** Models look in so many directions. */
export const DIRECTIONS = 16;
/** Pictures come in sizes this far apart. In between, the next larger one is made a little smaller, which keeps it sharp. */
const SIZE_STEP = 1.1;
/** 80 MB of pictures at most, until the settings of the graphics allow more. */
let most = 20_000_000;
const AT_ONCE = 3;

const kept = new Map<string, Kept>();
/** The same pictures by type and country, to find a stand-in. */
const families = new Map<string, Set<Kept>>();
/** What is still to be baked. The last one is needed the most. */
const queue = new Map<string, Job>();
const busy = new Set<string>();
const listeners = new Set<() => void>();
let pixels = 0;
let clock = 0;

const keyOf = ({ what, nation, pose, heading, scale }: Job) => `${what} ${nation} ${pose} ${heading} ${scale}`;
const familyOf = ({ what, nation }: Job) => `${what} ${nation}`;

/** Calls back whenever new pictures are there, so that the screen can be drawn again. */
export function whenBaked(callback: () => void): void {
  listeners.add(callback);
}

/**
 * The picture of a model that looks in a direction, in degrees with 0 to the right and 90 down. Until it is baked,
 * the one that comes closest, or null when there is none.
 */
export function spriteOf(what: string, nation: string, pose: Job['pose'], heading: number, scale: number): Sprite | null {
  const step = 360 / DIRECTIONS;
  const job: Job = {
    what, nation, pose,
    heading: (((Math.round(heading / step) * step) % 360) + 360) % 360,
    scale: Math.round(SIZE_STEP ** Math.ceil(Math.log(scale) / Math.log(SIZE_STEP) - 0.02) * 100) / 100,
  };
  const key = keyOf(job);
  const found = kept.get(key);
  if (found) {
    found.used = ++clock;
    return found;
  }
  if (!busy.has(key)) {
    queue.delete(key);
    queue.set(key, job);
    start();
  }
  borrowed++;
  return standIn(job);
}

let borrowed = 0;
/** How often a picture was not ready yet. When that grew while something was painted, it has to be painted again. */
export const borrowedSprites = (): number => borrowed;

function standIn(job: Job): Sprite | null {
  let best: Kept | null = null;
  let least = Infinity;
  for (const other of families.get(familyOf(job)) ?? []) {
    // A wreck must never look alive, or the other way around.
    if (typeof other.job.pose !== typeof job.pose) continue;
    const turn = Math.abs(((other.job.heading - job.heading + 540) % 360) - 180);
    const far = turn + 40 * Math.abs(Math.log(other.scale / job.scale)) + (other.job.pose === job.pose ? 0 : 5);
    if (far < least) [best, least] = [other, far];
  }
  if (best) best.used = ++clock;
  return best;
}

/* ---------- Baking ---------- */

/**
 * The first canvas of a page waits for the graphics process of the browser. While that is still starting, the page stands still for up
 * to 200 ms. So the pictures that are done before then wait here, until so many milliseconds after the page was first painted.
 */
const REST = 600;
let early: { readonly key: string; readonly picture: Picture }[] | null = [];

function useCanvas(): void {
  const pictures = early ?? [];
  early = null;
  for (const { key, picture } of pictures) keep(key, picture);
}

// A page in the background paints nothing, and not every browser tells.
let resting = setTimeout(useCanvas, 1500);
try {
  new PerformanceObserver((_, observer) => {
    observer.disconnect();
    clearTimeout(resting);
    const [{ startTime }] = performance.getEntriesByType('paint') as [PerformanceEntry];
    if (early) resting = setTimeout(useCanvas, startTime + REST - performance.now());
  }).observe({ type: 'paint', buffered: true });
} catch {
  // Then it is the time above.
}

let worker: Worker | null = null;
try {
  worker = new Worker(new URL('./bakeWorker.ts', import.meta.url), { type: 'module' });
  worker.addEventListener('message', ({ data }: MessageEvent<{ key: string; picture: Picture }>) => {
    if (early) early.push(data);
    else keep(data.key, data.picture);
    start();
  });
  worker.addEventListener('error', () => {
    // Bake here instead, a little at a time.
    worker = null;
    for (const [key, job] of sent) queue.set(key, job);
    sent.clear();
    busy.clear();
    start();
  });
} catch {
  worker = null;
}

const sent = new Map<string, Job>();
let timer = 0;

function start(): void {
  if (worker) {
    while (busy.size - (early?.length ?? 0) < AT_ONCE && queue.size > 0) {
      const [key, job] = next();
      sent.set(key, job);
      worker.postMessage({ key, job });
    }
    return;
  }
  timer ||= window.setTimeout(() => {
    timer = 0;
    const until = performance.now() + 6;
    while (queue.size > 0 && performance.now() < until) {
      const [key, job] = next();
      sent.set(key, job);
      keep(key, bakeJob(job));
    }
    if (queue.size > 0) start();
  }, 8);
}

function next(): [string, Job] {
  const [key, job] = [...queue].at(-1)!;
  queue.delete(key);
  busy.add(key);
  return [key, job];
}

let telling = false;
function keep(key: string, { width, height, data, x, y }: Picture): void {
  const job = sent.get(key);
  busy.delete(key);
  sent.delete(key);
  if (!job) return;
  const image = document.createElement('canvas');
  image.width = width;
  image.height = height;
  // In main memory: on the graphics card the first one would wait for the card, and all would be empty after a crash of its driver.
  image.getContext('2d', { willReadFrequently: true })!.putImageData(new ImageData(data, width, height), 0, 0);
  const sprite: Kept = { image, x, y, scale: job.scale, job, pixels: width * height, used: ++clock };
  kept.set(key, sprite);
  const family = families.get(familyOf(job)) ?? new Set();
  families.set(familyOf(job), family.add(sprite));
  pixels += sprite.pixels;
  if (pixels > most) forget();
  tell();
}

/** The most pixels to keep, as the settings say. */
export function keepSprites(pixelsAtMost: number): void {
  most = pixelsAtMost;
}

function tell(): void {
  if (telling) return;
  telling = true;
  requestAnimationFrame(() => {
    telling = false;
    for (const listener of listeners) listener();
  });
}

/** Drops the third of the pictures that nobody has asked for the longest. */
function forget(): void {
  const old = [...kept].toSorted(([, a], [, b]) => a.used - b.used).slice(0, Math.ceil(kept.size / 3));
  for (const [key, sprite] of old) {
    kept.delete(key);
    families.get(familyOf(sprite.job))!.delete(sprite);
    pixels -= sprite.pixels;
  }
}
