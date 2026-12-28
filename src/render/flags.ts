import { flags, flagsOf } from '../../data/flags';
import type { Ideology } from '../core/campaign/types';
import { pieces } from './named';

/** Where the build puts the drawings. The page fetches those that show, and the service worker keeps all of them for playing offline. */
const files = import.meta.glob<string>('../../data/flags/*.svg', { eager: true, query: '?url', import: 'default' });

/** From this height on, in pixels of the page, the full drawing is clearer than the one for small sizes. */
const FULL_FROM = 26;

/** Flags longer than this for their height, such as Persia's, are drawn lower in texts, and lose their ends on the maps. */
const LONGEST = 2.1;

/** Who governs a country now. Its flag depends on that. */
let rules: (id: string) => Ideology | undefined = () => undefined;

/** The flag that each country had when a map last drew it. Pictures of pieces are kept, and still show that one. */
const drawn = new Map<string, string>();

/**
 * Shows the flags of a world. It is asked again for every flag, so that a change of government shows wherever something is drawn anew.
 * The title and all campaigns share the pictures of the maps, so those with a flag that is wrong now are made again.
 */
export function useFlagsOf(ruleOf: (id: string) => Ideology | undefined): void {
  rules = ruleOf;
  if ([...drawn].some(([id, flag]) => flagsOf(id, rules)[0] !== flag)) tell();
}

function fileOf(id: string, height: number): string {
  const { small } = flags[id]!;
  return files[`../../data/flags/${id}${small && height < (small === true ? FULL_FROM : small) ? '.small' : ''}.svg`]!;
}

/* ---------- In texts and on buttons ---------- */

/** The flag of a country, or the flags of those who lead an alliance. The name has to stand next to it, because readers of the screen skip it. */
export function flagIcons(id: string, height = 14): HTMLElement[] {
  return flagsOf(id, rules).map((flag) => {
    const image = document.createElement('img');
    const [wide, high] = flags[flag]!.shape;
    image.className = flags[flag]!.tails ? 'flag tails' : 'flag';
    image.alt = '';
    image.height = Math.round(height * Math.min((LONGEST * high) / wide, 1));
    image.width = Math.round((image.height * wide) / high);
    // Panels are rebuilt while time runs. Without this the flags in them could blink.
    image.decoding = 'sync';
    image.draggable = false;
    image.src = fileOf(flag, height);
    return image;
  });
}

/** A text with flags in front of the names that `named()` made */
export function flagged(text: string, height?: number): (Node | string)[] {
  return pieces(text).flatMap(({ id, text: part }) => {
    const flags = id === undefined ? [] : flagIcons(id, height);
    if (flags.length === 0) return [part];
    // The flag stays on the line of the name, or of its first word.
    const [word] = /^\S*/.exec(part)!;
    const pair = document.createElement('span');
    pair.className = 'with-flag';
    pair.append(...flags, word);
    return [pair, part.slice(word.length)];
  });
}

/** Fills a button or badge that lasts, but only when something changes. Otherwise its flag would load again and again. */
export function fill(node: HTMLElement, content: readonly (Node | string)[]): void {
  const now = content.map((part) => (typeof part === 'string' ? part : (part as HTMLElement).outerHTML)).join('');
  if (node.dataset.now === now) return;
  node.dataset.now = now;
  node.replaceChildren(...content);
}

/* ---------- On the maps ---------- */

const images = new Map<string, HTMLImageElement>();
/** Flags in the size in which the map shows them, so that they are only scaled once. */
const scaled = new Map<string, HTMLCanvasElement>();
const MOST_SCALED = 600;
const RETRY_MS = 5000;
const listeners = new Set<() => void>();

/** Calls back whenever another flag can be drawn, or has to be. */
export function whenFlagLoads(callback: () => void): void {
  listeners.add(callback);
}

let telling = false;

/** Many flags arrive at once, and one new picture shows them all. */
function tell(): void {
  if (telling) return;
  telling = true;
  requestAnimationFrame(() => {
    telling = false;
    for (const callback of listeners) callback();
  });
}

function imageOf(flag: string): HTMLImageElement {
  let image = images.get(flag);
  if (!image) {
    image = new Image();
    image.addEventListener('load', tell);
    // A bad connection should not cost a country its flag for good.
    image.addEventListener('error', () => setTimeout(() => {
      images.delete(flag);
      tell();
    }, RETRY_MS));
    // Counters on the maps are small, whatever the zoom.
    image.src = fileOf(flag, 0);
    images.set(flag, image);
  }
  return image;
}

/** Below this height the arms of the Iron Cross and its white edge are thinner than the pixels, and would blur into gray. */
const CROSS_FROM = 14;

/** The German flag for the smallest counters, on whole pixels: the stripes, and a cross that still is one. Even smaller, only the stripes. */
function drawSmallCross(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const row = Math.round(h / 3);
  const box = (color: string, x: number, y: number, wide: number, high: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x + 1, y + 1, wide, high);
  };
  box('#fff', 0, 0, w, h);
  box('#000', 0, 0, w, row);
  box('#d00', 0, h - row, w, row);
  if (h < 7) return;
  const bar = h % 2 === 0 ? 2 : h < 13 ? 1 : 3;
  const arm = Math.max(Math.round((0.65 * h - bar) / 2), 2);
  const [x, y] = [Math.round(0.432 * w - bar / 2), (h - bar) / 2];
  for (const [color, edge] of [['#fff', 1], ['#000', 0]] as const) {
    box(color, x - arm - edge, y - edge, bar + 2 * (arm + edge), bar + 2 * edge);
    box(color, x - edge, y - arm - edge, bar + 2 * edge, bar + 2 * (arm + edge));
  }
}

/**
 * Draws the flag of a country into a box on a map, as wide as its shape and the box allow. It lands on whole pixels
 * of the screen, or its stripes would blur. Draws nothing until the flag has arrived.
 */
export function drawFlag(ctx: CanvasRenderingContext2D, id: string, x: number, y: number, width: number, height: number): void {
  const [flag] = flagsOf(id, rules);
  if (flag === undefined) return;
  drawn.set(id, flag);
  const image = imageOf(flag);
  if (!image.complete || image.naturalWidth === 0) return;
  const [wide, high] = flags[flag]!.shape;
  const fits = Math.min(width, (height * wide) / high);
  const { a, d, e, f } = ctx.getTransform();
  const [w, h] = [Math.max(Math.round(fits * a), 1), Math.max(Math.round(height * d), 1)];
  const [left, top] = [Math.round((x + (width - fits) / 2) * a + e), Math.round(y * d + f)];
  const key = `${flag} ${w} ${h}`;
  let picture = scaled.get(key);
  if (!picture) {
    if (scaled.size >= MOST_SCALED) scaled.clear();
    picture = document.createElement('canvas');
    [picture.width, picture.height] = [w + 2, h + 2];
    // In main memory, or it would be empty after a crash of the graphics driver.
    const own = picture.getContext('2d', { willReadFrequently: true })!;
    const middle = Math.min((LONGEST * high) / wide, 1);
    if (flag === 'germany' && h < CROSS_FROM) drawSmallCross(own, w, h);
    else own.drawImage(image, 1 - (w * (1 / middle - 1)) / 2, 1, w / middle, h);
    // An edge around it, not over it, because at this size every row of the flag counts
    own.clearRect(0, 0, 1, h + 2);
    own.clearRect(w + 1, 0, 1, h + 2);
    if (!flags[flag]!.tails) {
      own.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      own.strokeRect(0.5, 0.5, w + 1, h + 1);
    }
    scaled.set(key, picture);
  }
  ctx.save();
  ctx.resetTransform();
  ctx.drawImage(picture, left - 1, top - 1);
  ctx.restore();
}
