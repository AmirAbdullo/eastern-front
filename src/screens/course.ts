import { drawPaths } from '../core/campaign/story';
import type { World } from '../core/campaign/types';
import { storage } from '../storage';

/* Whether the computer's countries may leave the course of history in a new campaign */

const COURSE_KEY = 'eastern-front.free-course';
let free = false;
try {
  free = storage.getItem(COURSE_KEY) === 'yes';
} catch {
  // Without storage they follow history at first.
}

export const goesFree = (): boolean => free;

export function switchCourse(on: boolean): void {
  free = on;
  try {
    storage.setItem(COURSE_KEY, on ? 'yes' : 'no');
  } catch {
    // Then the choice holds until the page closes.
  }
}

/** Whether there is a country in this campaign that still has another way open. */
export const hasPaths = (world: World): boolean =>
  Array.from({ length: 40 }, (_, seed) => Object.values(drawPaths(world, seed))).flat().some((path) => path !== 'history');
