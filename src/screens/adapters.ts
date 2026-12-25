/**
 * Stand-ins for two parts of the game that are built at the same time as the settings: the sound engine with its
 * volumes, and the hints for new players. The real modules take over with the same names, and this file goes.
 */
import { soundOn, switchSound } from '../sound';

export type Channel = 'master' | 'music' | 'effects';

const KEY = 'eastern-front.volumes';
let levels: Record<Channel, number> = { master: 0.8, music: 0.6, effects: 0.8 };
try {
  levels = { ...levels, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<typeof levels>) };
} catch {
  // Without storage the volumes last until the page closes.
}

export const volumes = (): Readonly<Record<Channel, number>> => levels;

export function setVolume(channel: Channel, value: number): void {
  levels = { ...levels, [channel]: Math.min(Math.max(value, 0), 1) };
  try {
    localStorage.setItem(KEY, JSON.stringify(levels));
  } catch {
    // The same.
  }
}

export const isMuted = (): boolean => !soundOn();
export const setMuted = (on: boolean): void => switchSound(!on);

const HINTS = 'eastern-front.hints';
let hints = true;
try {
  hints = localStorage.getItem(HINTS) !== 'off';
} catch {
  // On, until the page closes.
}

export const hintsOn = (): boolean => hints;

export function switchHints(on: boolean): void {
  hints = on;
  try {
    localStorage.setItem(HINTS, on ? 'on' : 'off');
  } catch {
    // The same.
  }
}
