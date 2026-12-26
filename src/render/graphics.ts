import data from '../../data/graphics.json';
import guard from '../../data/guard.json';
import { storage } from '../storage';
import type { Globe } from './camera';

/*
 * How much the graphics card is asked to do. Here is what the settings, the menu, the check of the graphics card and the
 * guard over the frame rate have in common. (Package E. The preset comes from the name of the graphics card alone, and render/guard.ts
 * says when that was too much for it.) It loads with the map or with the open menu: nothing on the start screen may import it.
 */

/** What a preset consists of. The numbers are in data/graphics.json. Section 2.7 of docs/graphics-plan.md says who acts on each. */
export interface Quality {
  /**
   * Pixels of the ground for each pixel of the screen, and the most it may have. Names and counters are always sharp. A bent world
   * gets about a third more on top, because the ground beyond the corners is drawn as well and should not cost the middle its sharpness.
   */
  readonly scale: number;
  readonly mostPixels: number;
  /** Of the ground: linear light with room above white, or 8 bits on weak cards. */
  readonly format: 'rgba16float' | 'rgba8unorm-srgb';
  readonly msaa: 0 | 4;
  /** How many kinds of ground are mixed close up at one spot. */
  readonly detail: 0 | 2 | 3;
  readonly pictures: 'half' | 'full';
  /** The finer mountains of Europe. */
  readonly inset: boolean;
  readonly shadows: boolean;
  /** Waves, foam and glint. The color by depth is always there. */
  readonly water: boolean;
  readonly clouds: boolean;
  /** Fires that glow, night, dark corners, and the bend of the world. */
  readonly post: boolean;
  /** How many trees and houses, compared to "high". */
  readonly trees: 0 | 0.5 | 1 | 1.5;
  readonly formations: boolean;
  /** Most pixels of painted counters and signs that are kept. */
  readonly bakery: number;
  /** Frames a second while only the sea moves. */
  readonly idle: number;
  /** The most frames a second, or 0 for as many as the screen shows. */
  readonly fps: 0 | 30 | 60 | 120;
}

/** How the world looks from far away is the same for all presets that have `post`. */
const { globe: farAway, ...presets } = data;
export const globe: Globe = farAway;

export type Preset = keyof typeof presets;
type Own = Partial<Quality>;

/** From the one that asks for the least. */
const order = Object.keys(presets) as Preset[];
const KEY = 'eastern-front.graphics';

const isOneOf = (...values: readonly unknown[]) => (value: unknown): boolean => values.includes(value);
const isWithin = (least: number, most: number) => (value: unknown): boolean => typeof value === 'number' && value >= least && value <= most;
const isSwitch = isOneOf(true, false);

/** What each setting may be. A file could ask for a picture that no graphics card has room for. */
const allowed: Readonly<Record<keyof Quality, (value: unknown) => boolean>> = {
  scale: isWithin(0.5, 1), mostPixels: isWithin(500_000, presets.ultra.mostPixels),
  format: isOneOf('rgba16float', 'rgba8unorm-srgb'), msaa: isOneOf(0, 4), detail: isOneOf(0, 2, 3), pictures: isOneOf('half', 'full'),
  inset: isSwitch, shadows: isSwitch, water: isSwitch, clouds: isSwitch, post: isSwitch, trees: isOneOf(0, 0.5, 1, 1.5), formations: isSwitch,
  bakery: isWithin(5_000_000, presets.ultra.bakery), idle: isWithin(5, 60), fps: isOneOf(0, 30, 60, 120),
};

/** From this many pixels on, a screen asks the best cards for as much as they can do. Between 2560x1440 and 4K. */
const LARGE = 5_000_000;

let [card, pixels] = ['', 0];
/** How many presets lower than chosen, because the graphics card could not do it. Forgotten when the page closes. */
let lowered = 0;
/**
 * What goes before a whole preset does, when the card is only a little too slow: some of the sharpness of the ground, then its
 * smooth edges. `eased` is how many of these are gone, and is forgotten like `lowered`.
 */
const eases: readonly ((quality: Quality) => Own)[] = [
  ...guard.sharpness.map((share) => (quality: Quality) => sharper(quality, share)),
  (quality) => ({ ...sharper(quality, guard.sharpness.at(-1)!), msaa: 0 }),
];
let eased = 0;
let [preset, own] = stored();
let now = workOut();
const listeners = new Set<(next: Quality) => void>();

/** Only what makes sense: a file or another version of the game may have left anything there. */
function stored(): ['auto' | Preset, Own] {
  try {
    const { v, preset: name, own: parts } = JSON.parse(storage.getItem(KEY) ?? '{}') as { v?: unknown; preset?: unknown; own?: unknown };
    if (v !== 1) return ['auto', {}];
    const known = Object.entries((parts ?? {}) as object).filter(([key, value]) => Object.hasOwn(allowed, key) && allowed[key as keyof Quality](value));
    return [order.includes(name as Preset) ? (name as Preset) : 'auto', Object.fromEntries(known)];
  } catch {
    return ['auto', {}];
  }
}

/** The ground with this share of its sharpness. Both, because on a large screen the most pixels are what counts. */
function sharper({ scale, mostPixels }: Quality, share: number): Own {
  // Whoever has set the resolution themselves wants exactly that.
  return own.scale !== undefined || own.mostPixels !== undefined ? {} : { scale: scale * share, mostPixels: mostPixels * share ** 2 };
}

function workOut(): Quality {
  const base = presets[inUse()] as Quality;
  return Object.freeze({ ...base, ...eases[eased - 1]?.(base), ...own });
}

/** Tells whoever listens, if anything is different at all. */
function refresh(): void {
  const next = workOut();
  if ((Object.keys(next) as (keyof Quality)[]).every((key) => next[key] === now[key])) return;
  now = next;
  for (const listener of listeners) listener(now);
}

function keep(): void {
  [lowered, eased] = [0, 0];
  try {
    storage.setItem(KEY, JSON.stringify({ v: 1, preset, own }));
  } catch {
    // Then the choice holds until the page closes.
  }
  refresh();
}

/** What counts now: the preset, with what the player changed in it. It is the same object until something in it changes. */
export function graphics(): Quality {
  return now;
}

/** What the player picked. With parts of their own, the preset is only where these started from. */
export function picked(): { readonly preset: 'auto' | Preset; readonly own: Own } {
  return { preset, own };
}

/**
 * The preset for a graphics card, by what the browser calls it. Only a first guess: cards that are not known here, new ones or
 * very old ones, get "medium".
 */
export function presetFor(name: string, screenPixels: number): Preset {
  const radeon = Number(/\bRX\s?(\d{3,4})(?!\d)/i.exec(name)?.[1] ?? 0);
  // Part of the processor, or made to save power. "RX Vega 11 Graphics" is, too, but "RX Vega" alone was a large card.
  if (/\bU?HD Graphics\b|\bVega\b(?=.*Graphics)|Radeon(\(TM\)|™)? Graphics\b|\bMX\s?\d{3}\b|Adreno|\bMali\b/i.test(name)) return 'low';
  // The best of those that share their memory with the processor: Iris, "Arc 140V GPU" and "Arc Graphics", "Radeon 780M Graphics".
  if (/\bIris\b|\bArc(\(TM\)|™)? (\d{3}[TV]\b|Graphics\b)|\bRadeon(\(TM\)|™)? \d{3}M\b/i.test(name)) return 'medium';
  if (/\bRTX\b|\bArc(\(TM\)|™)? B\d{3}/i.test(name) || radeon >= 5700) return screenPixels > LARGE ? 'high' : 'ultra';
  if (/\bGTX\s?(9|10|16)\d0\b|\bArc(\(TM\)|™)? A\d{3}|\bApple M\d|\bRX Vega\b/i.test(name) || radeon >= 400) return 'high';
  return 'medium';
}

/** The part of a card's name that people know. Chrome says "ANGLE (AMD, AMD Radeon RX 6600 (0x000073FF) Direct3D11 vs_5_0 ps_5_0, D3D11)". */
export function plainName(name: string): string {
  const inside = /^ANGLE \([^,]*, (.*)\)(, or similar)?$/.exec(name)?.[1] ?? name;
  return inside.replace(/^ANGLE Metal Renderer: /, '').replace(/ \(0x[\da-f]+\)/i, '').replace(/( Direct3D\d+.*|\/PCIe.*|, .*| OpenGL Engine)$/, '')
    .replace(/\((R|TM|C)\)/gi, '').replace(/\s+/g, ' ').trim();
}

/** The graphics card, and the preset that suits it. No name before the first map loads. */
export function found(): { readonly card: string; readonly preset: Preset } {
  return { card, preset: presetFor(card, pixels) };
}

/** What was picked, or what automatic stands for. */
function chosen(): Preset {
  return preset === 'auto' ? found().preset : preset;
}

/** The preset that counts now: the picked one or the one that suits the card, unless the card could not do it. */
export function inUse(): Preset {
  return order[Math.max(order.indexOf(chosen()) - lowered, 0)]!;
}

/** Whether the graphics card could not do what was picked, so that the game went lower. */
export const isLowered = (): boolean => lowered > 0;

/** Whether the card was too slow, so that the ground is less sharp than the preset says. */
export const isEased = (): boolean => eased > 0;

/** Whether there is a preset that asks for less. */
export const hasLower = (): boolean => inUse() !== order[0];

/** The map tells the name of the graphics card, and how many pixels the screen has, before it asks for `graphics()`. */
export function foundCard(name: string, screenPixels: number): void {
  [card, pixels] = [name, screenPixels];
  refresh();
}

/** The limit of frames stays: it is about the noise of the computer or its battery, and not about how the map looks. */
export function setPreset(next: 'auto' | Preset): void {
  [preset, own] = [next, own.fps === undefined ? {} : { fps: own.fps }];
  keep();
}

export function setPart<K extends keyof Quality>(key: K, value: Quality[K]): void {
  setParts({ [key]: value });
}

function setParts(parts: Own): void {
  const base = presets[chosen()] as Quality;
  // Whoever goes back to what the preset says has changed nothing.
  own = Object.fromEntries(Object.entries({ ...own, ...parts }).filter(([key, value]) => value !== base[key as keyof Quality]));
  keep();
}

/** How sharp the ground is, from 0 to 1, in a window of so many pixels: a preset may allow fewer than there are. */
export function sharpness(windowPixels: number): number {
  return Math.min(now.scale, Math.sqrt(now.mostPixels / windowPixels));
}

/** The player wants exactly this, also on a large screen. */
export function setSharpness(share: number): void {
  setParts({ scale: share, mostPixels: presets.ultra.mostPixels });
}

/**
 * One preset lower, because the graphics card was lost again or is too slow. It lasts until the page closes or the player
 * picks something, and what they changed themselves stays. Returns false when there is nothing lower.
 */
export function stepDown(): boolean {
  if (!hasLower()) return false;
  lowered++;
  refresh();
  return true;
}

/**
 * The smallest step down that changes anything, because the card is too slow: first the sharpness, and then a preset. It lasts as
 * long as `stepDown`, and there is no way up: what a finer picture costs, only trying it would tell. Returns false when nothing is left.
 */
export function ease(): boolean {
  const before = now;
  while (eased < eases.length) {
    eased++;
    refresh();
    if (now !== before) return true;
  }
  return stepDown();
}

/** Calls whenever `graphics()` is another object. Returns what ends that. */
export function whenGraphicsChange(listener: (next: Quality) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
