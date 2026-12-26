/**
 * Calls whenever the page has another number of pixels for the same size, as when its window moves to a sharper screen. Whoever
 * only watches the size of a canvas never hears of that.
 */
export function whenDensityChanges(listener: () => void): void {
  matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => {
    listener();
    // The next change is one away from the density of now.
    whenDensityChanges(listener);
  }, { once: true });
}
