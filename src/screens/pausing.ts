import { storage } from '../storage';

/* Whether time stops when a battle of the player's starts */

const PAUSE_KEY = 'eastern-front.pause-for-battles';
let pausing = false;
try {
  pausing = storage.getItem(PAUSE_KEY) === 'yes';
} catch {
  // Without storage it starts switched off.
}

export const pausesForBattles = (): boolean => pausing;

export function switchPause(on: boolean): void {
  pausing = on;
  try {
    storage.setItem(PAUSE_KEY, on ? 'yes' : 'no');
  } catch {
    // Then the choice holds until the page closes.
  }
}
