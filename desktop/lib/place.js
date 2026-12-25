/**
 * Where the window was, in the units of the desktop.
 * @typedef {{ x: number, y: number, width: number, height: number }} Box
 * @typedef {{ box: Box | null, maximized: boolean, fullscreen: boolean }} Place
 */

export const SMALLEST = { width: 1024, height: 640 };
const USUAL = { width: 1600, height: 1000 };
/** This much of the title bar has to be on a screen, or nobody could grab the window. */
const GRIP = { width: 120, height: 32 };

/**
 * What the last time left behind, however damaged. The first time, the window fills the screen.
 * @param {unknown} kept
 * @returns {Place}
 */
export function readPlace(kept) {
  const { box, maximized, fullscreen } = /** @type {Record<string, any>} */ (typeof kept === 'object' && kept ? kept : {});
  const whole = box && ['x', 'y', 'width', 'height'].every((key) => Number.isInteger(box[key]) && Math.abs(box[key]) < 100_000);
  return {
    box: whole ? { x: box.x, y: box.y, width: box.width, height: box.height } : null,
    maximized: maximized !== false,
    fullscreen: fullscreen === true,
  };
}

/**
 * Where the window goes now. The monitor it was on may be gone, or smaller.
 * @param {Box | null} box
 * @param {readonly Box[]} screens the free space of every monitor, the main one first
 * @returns {{ box: Box, smallest: { width: number, height: number } }}
 */
export function fit(box, screens) {
  const [main] = screens;
  const home = (box && screens.find((screen) => isOn(box, screen))) ?? main;
  // On a small laptop with large text, the whole screen can be less than the usual minimum.
  const smallest = { width: Math.min(SMALLEST.width, home.width), height: Math.min(SMALLEST.height, home.height) };
  const kept = box && isOn(box, home) ? box : null;
  const wanted = kept ?? { width: Math.min(USUAL.width, home.width * 0.9), height: Math.min(USUAL.height, home.height * 0.9) };
  const width = Math.round(clamp(wanted.width, smallest.width, home.width));
  const height = Math.round(clamp(wanted.height, smallest.height, home.height));
  return {
    box: {
      width,
      height,
      x: kept ? kept.x : Math.round(home.x + (home.width - width) / 2),
      y: kept ? kept.y : Math.round(home.y + (home.height - height) / 2),
    },
    smallest,
  };
}

/**
 * @param {number} value
 * @param {number} low
 * @param {number} high
 */
const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

/**
 * Whether enough of the top edge of the window is on this screen.
 * @param {Box} box
 * @param {Box} screen
 */
function isOn(box, screen) {
  const across = Math.min(box.x + box.width, screen.x + screen.width) - Math.max(box.x, screen.x);
  // Windows draws an invisible border, so a window at the very top starts a few pixels above it.
  return across >= GRIP.width && box.y >= screen.y - 12 && box.y <= screen.y + screen.height - GRIP.height;
}

/**
 * `--fullscreen` and `--windowed`. The last one counts, and null means that neither was given.
 * @param {readonly string[]} words
 * @returns {boolean | null}
 */
export function fullscreenIn(words) {
  const last = words.findLast((word) => word === '--fullscreen' || word === '--windowed');
  return last === undefined ? null : last === '--fullscreen';
}
