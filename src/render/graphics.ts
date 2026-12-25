import presets from '../../data/graphics.json';
import { storage } from '../storage';

/*
 * How much the graphics card is asked to do. Here is what the settings, the menu, the check of the graphics card and the
 * guard over the frame rate have in common. (Package E. So far every graphics card counts as one for "high", and there is no
 * menu.) It loads with the map: nothing on the start screen may import it.
 */

/** What a preset consists of. The numbers are in data/graphics.json. Section 2.7 of docs/graphics-plan.md says who acts on each. */
export interface Quality {
  /** Pixels of the ground for each pixel of the screen, and the most it may have. Names and counters are always sharp. */
  readonly scale: number;
  readonly mostPixels: number;
  /** Of the ground: linear light with room above white, or 8 bits on weak cards. */
  readonly format: 'rgba16float' | 'rgba8unorm-srgb';
  readonly msaa: 0 | 4;
  /** How many kinds of ground are mixed close up at one spot. The only one that makes the card learn another program. */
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

export type Preset = keyof typeof presets;
type Own = Partial<Quality>;

/** From the one that asks for the least. */
const order = Object.keys(presets) as Preset[];
const KEY = 'eastern-front.graphics';

let card = '';
/** How many presets lower than chosen, because the graphics card could not do it. Forgotten when the page closes. */
let lowered = 0;
let [preset, own] = stored();
let now = workOut();
const listeners = new Set<(next: Quality) => void>();

/** Only what makes sense: a file or another version of the game may have left anything there. */
function stored(): ['auto' | Preset, Own] {
  try {
    const { v, preset: name, own: parts } = JSON.parse(storage.getItem(KEY) ?? '{}') as { v?: unknown; preset?: unknown; own?: unknown };
    if (v !== 1) return ['auto', {}];
    const known = Object.entries((parts ?? {}) as object).filter(([key, value]) => {
      const values = order.map((each) => presets[each][key as keyof Quality] as unknown);
      return values.includes(value) || (typeof value === 'number' && value > 0 && typeof values[0] === 'number');
    });
    return [order.includes(name as Preset) ? (name as Preset) : 'auto', Object.fromEntries(known)];
  } catch {
    return ['auto', {}];
  }
}

function workOut(): Quality {
  const from = order.indexOf(preset === 'auto' ? found().preset : preset);
  return Object.freeze({ ...(presets[order[Math.max(from - lowered, 0)]!] as Quality), ...own });
}

/** Tells whoever listens, if anything is different at all. */
function refresh(): void {
  const next = workOut();
  if ((Object.keys(next) as (keyof Quality)[]).every((key) => next[key] === now[key])) return;
  now = next;
  for (const listener of listeners) listener(now);
}

function keep(): void {
  lowered = 0;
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

/** The graphics card, and the preset that suits it. No name before the first map loads. */
export function found(): { readonly card: string; readonly preset: Preset } {
  return { card, preset: 'high' };
}

/** The map tells the name of the graphics card, and how many pixels the screen has, before it asks for `graphics()`. */
export function foundCard(name: string, _pixels: number): void {
  card = name;
  refresh();
}

export function setPreset(next: 'auto' | Preset): void {
  [preset, own] = [next, {}];
  keep();
}

export function setPart<K extends keyof Quality>(key: K, value: Quality[K]): void {
  own = { ...own, [key]: value };
  keep();
}

/**
 * One preset lower, because the graphics card was lost again or is too slow. It lasts until the page closes or the player
 * picks something, and what they changed themselves stays. Returns false when there is nothing lower.
 */
export function stepDown(): boolean {
  if (order.indexOf(preset === 'auto' ? found().preset : preset) - lowered <= 0) return false;
  lowered++;
  refresh();
  return true;
}

/** Calls whenever `graphics()` is another object. Returns what ends that. */
export function whenGraphicsChange(listener: (next: Quality) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
