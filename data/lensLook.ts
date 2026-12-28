/**
 * The colors of the map modes, muted like those of a printed map. Within a mode they differ in light as well as in hue, so nobody
 * has to tell red from green: lens.test.ts measures it. What each one stands for is in src/render/lens.ts.
 */

export interface LensLook {
  readonly color: string;
  /** How much of the color of the land and its country it covers, from 0 to 1. */
  readonly share: number;
}

const covers = (colors: Readonly<Record<string, string>>, share: number): Readonly<Record<string, LensLook>> =>
  Object.fromEntries(Object.entries(colors).map(([kind, color]) => [kind, { color, share }]));

export const lensLook = {
  /** A breath of the country stays. */
  terrain: covers({
    plains: '#bcb877', forest: '#587345', hills: '#ab8550', mountains: '#6f5b4e', marsh: '#6fa09b', desert: '#ecd59c', city: '#8f4a3c',
  }, 0.88),
  supply: covers({ supplied: '#6d9a58', cutOff: '#96301f', pocket: '#d99b28', burned: '#4a4038', rest: '#cbc8ba' }, 0.94),
  air: covers({ own: '#2f6a9e', enemy: '#c4622f', both: '#4b2c52', rest: '#c8c5b7' }, 0.94),
  naval: covers({ own: '#3f86ad', enemy: '#a63d28', neutral: '#dccb93', inland: '#a3a196' }, 0.94),
} as const;

/** Land outside the war, in the modes that are about the war. */
export const outsideLook: LensLook = { color: '#b0aea3', share: 0.8 };

/** Where fewer wings reach, their color is paler. So many wings are needed for each step, and so much of the color shows then. */
export const airSteps: readonly (readonly [wings: number, share: number])[] = [[1, 0.5], [2, 0.75], [4, 1]];

/** Sea lanes in the naval mode, on dark water. */
export const laneLook = { own: '#8fd2f2', enemy: '#f0835f', others: '#efe3bd' } as const;
/** Under them on the plain map, where the water is light. */
export const laneRim = '#17303b';

/** The small map. Its countries are mixed with plain land, or the dark ones would sink into the sea. */
export const minimapLook = { sea: '#17303b', land: '#b3ae93', politics: 0.8, border: 0.62, front: '#fff4d6', frontRim: '#1a0c04', battle: '#d8412b', view: '#f3dfae', viewRim: '#0a0c0a' } as const;
