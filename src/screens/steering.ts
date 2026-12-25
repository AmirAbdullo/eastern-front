import { storage } from '../storage';

/* Whether the map moves when the mouse is at the edge of the screen. It only does in full screen. (Package E, for package D.) */

const EDGE_KEY = 'eastern-front.edge-scrolling';
let scrolls = true;
try {
  scrolls = storage.getItem(EDGE_KEY) !== 'no';
} catch {
  // Without storage it starts switched on.
}

export const scrollsAtEdge = (): boolean => scrolls;

export function switchEdgeScrolling(on: boolean): void {
  scrolls = on;
  try {
    storage.setItem(EDGE_KEY, on ? 'yes' : 'no');
  } catch {
    // Then the choice holds until the page closes.
  }
}
