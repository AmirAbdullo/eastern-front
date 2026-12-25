import { storage } from '../storage';

/*
 * Whether things may move by themselves: what the computer says, unless the player wants it another way for this game. The
 * scripts ask `reducedMotion()`, and the styles look at `data-motion` of the page.
 */

export const motions = ['system', 'reduced', 'full'] as const;
export type Motion = (typeof motions)[number];

const KEY = 'eastern-front.motion';
let wanted: Motion = 'system';
try {
  wanted = motions.find((one) => one === storage.getItem(KEY)) ?? 'system';
} catch {
  // Without storage the computer decides.
}

const listeners = new Set<() => void>();
const system = (): MediaQueryList => matchMedia('(prefers-reduced-motion: reduce)');

export function reducedMotion(): boolean {
  return wanted === 'system' ? system().matches : wanted === 'reduced';
}

/** What the player picked. */
export const motion = (): Motion => wanted;

export function setMotion(next: Motion): void {
  wanted = next;
  try {
    storage.setItem(KEY, next);
  } catch {
    // Then the choice holds until the page closes.
  }
  tell();
}

/** Calls whenever things may begin to move or have to stop, so that what stands still can be drawn once more. */
export function whenMotionChanges(listener: () => void): void {
  listeners.add(listener);
}

function tell(): void {
  document.documentElement.dataset.motion = reducedMotion() ? 'reduced' : 'full';
  for (const listener of listeners) listener();
}

/** From here on the page follows the setting, and the computer when that changes. Until then nothing in it moves. */
export function followMotion(): void {
  system().addEventListener('change', tell);
  tell();
}
