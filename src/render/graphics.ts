import presets from '../../data/graphics.json';

/*
 * How much the graphics card is asked to do. Here is what the settings, the menu, the check of the graphics card and the
 * guard over the frame rate have in common. (Package E. So far everybody gets "high", and nothing is stored.)
 */

/** What a preset consists of. The numbers are in data/graphics.json. */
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

let [preset, own]: ['auto' | Preset, Partial<Quality>] = ['auto', {}];
const listeners = new Set<() => void>();

/** The graphics card, and the preset that suits it. */
export function found(): { readonly card: string; readonly preset: Preset } {
  return { card: '', preset: 'high' };
}

/** What counts now: the preset, with what the player changed in it. */
export function graphics(): Quality {
  return { ...(presets[preset === 'auto' ? found().preset : preset] as Quality), ...own };
}

/** What the player picked. With parts of their own, the preset is only where these started from. */
export function picked(): { readonly preset: 'auto' | Preset; readonly own: Partial<Quality> } {
  return { preset, own };
}

export function setPreset(next: 'auto' | Preset): void {
  [preset, own] = [next, {}];
  for (const listener of listeners) listener();
}

export function setPart<K extends keyof Quality>(key: K, value: Quality[K]): void {
  own = { ...own, [key]: value };
  for (const listener of listeners) listener();
}

/** Whoever keeps something that depends on the settings asks for `graphics()` again when this calls. */
export function whenGraphicsChange(listener: () => void): void {
  listeners.add(listener);
}
