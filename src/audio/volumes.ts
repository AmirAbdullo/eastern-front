/* What the player set the volumes to. Kept in the browser, and good until the page closes where that is not allowed. */

import { storage } from '../storage';

export type Channel = 'master' | 'music' | 'effects';
export type Volumes = Readonly<Record<Channel, number>>;

const MUTED_KEY = 'eastern-front.sound';
const VOLUMES_KEY = 'eastern-front.volumes';
/** Music stays behind everything else. */
export const DEFAULTS: Volumes = { master: 0.8, music: 0.6, effects: 0.8 };

let muted = read(MUTED_KEY) === 'off';
let kept = readVolumes();

function read(key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    storage.setItem(key, value);
  } catch {
    // Then the choice holds until the page closes.
  }
}

function readVolumes(): Volumes {
  try {
    const found = JSON.parse(read(VOLUMES_KEY) ?? '{}') as Partial<Record<string, unknown>> | null;
    const sane = (channel: Channel): number => {
      const value = found?.[channel];
      return typeof value === 'number' && value >= 0 && value <= 1 ? value : DEFAULTS[channel];
    };
    return { master: sane('master'), music: sane('music'), effects: sane('effects') };
  } catch {
    // Somebody else wrote there.
    return DEFAULTS;
  }
}

export const volumes = (): Volumes => kept;
export const isMuted = (): boolean => muted;

export function keepVolume(channel: Channel, value: number): void {
  kept = { ...kept, [channel]: Math.min(Math.max(Number.isFinite(value) ? value : 0, 0), 1) };
  write(VOLUMES_KEY, JSON.stringify(kept));
}

export function keepMuted(on: boolean): void {
  muted = on;
  write(MUTED_KEY, on ? 'off' : 'on');
}

/** Half of a slider should sound like half, and the ear hears in ratios. */
export const gainOf = (volume: number): number => volume ** 2;
