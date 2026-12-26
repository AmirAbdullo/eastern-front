/*
 * What is where in `src/art/scenery.webp`: trees, houses, churches, factories and harbors, each in a box of its own.
 * scripts/art/scenery.mjs draws them by this list, and gl/scenery.ts finds them in it. (Package D.)
 *
 * The picture has two halves of the same size, one above the other. A pixel of the upper one says how the thing leans there, to the
 * right and down (`v * 2 - 1`), and in blue how light it is by itself (half is neutral). The pixel below it says in red whether
 * there is anything, in green how much snow stays there, and in blue what it is made of: 1 for leaves and roofs, 0 for trunks and
 * walls. There are no colors and there is no light in it, because both change with the season, the place and the hour.
 */

/** Pixels of one half. */
export const ATLAS = { width: 1024, height: 512 } as const;

/** Where the foot of a thing is in its box: in the middle, and so far down. Below is room for what stands in front of the middle. */
export const FOOT = 0.72;

/** How far the eye looks down on all of it, in degrees. The models of armies are seen from a little lower. */
export const LOOK_DOWN = 40;

export interface Box {
  /** Its left upper corner and its side, in pixels. */
  readonly x: number;
  readonly y: number;
  readonly size: number;
  /** Map units from one side of the box to the other. */
  readonly wide: number;
}

/** How many pictures there are of each kind, how large their boxes are in pixels and in map units, and where the first one is. */
const kinds = {
  /** Single trees, and groups of them. */
  spruce: { count: 3, size: 64, wide: 3.5, at: [0, 0] },
  spruces: { count: 3, size: 64, wide: 5.3, at: [3, 0] },
  leafy: { count: 3, size: 64, wide: 3.3, at: [6, 0] },
  leaves: { count: 3, size: 64, wide: 5.5, at: [9, 0] },
  /** The same without their leaves. */
  bare: { count: 2, size: 64, wide: 3, at: [12, 0] },
  bares: { count: 2, size: 64, wide: 5, at: [14, 0] },
  bush: { count: 2, size: 64, wide: 2.5, at: [8, 2] },
  palm: { count: 2, size: 64, wide: 3.4, at: [10, 2] },
  /** Houses. Each is there from eight sides, turned by 22.5 degrees more each time, clockwise. */
  gable: { count: 8, size: 64, wide: 2.5, at: [0, 1] },
  block: { count: 8, size: 64, wide: 3.1, at: [8, 1] },
  hut: { count: 8, size: 64, wide: 2.2, at: [0, 2] },
  /** With flat roofs. They look the same after half of the way. */
  flat: { count: 4, size: 64, wide: 2.3, at: [12, 2] },
  /** From four sides. */
  church: { count: 4, size: 128, wide: 5.4, at: [0, 2] },
  onion: { count: 2, size: 128, wide: 4.6, at: [4, 2] },
  dome: { count: 2, size: 128, wide: 4.4, at: [6, 2] },
  factory: { count: 4, size: 128, wide: 5.6, at: [0, 3] },
  /** With the water to the right, below, to the left and above. */
  harbor: { count: 4, size: 128, wide: 6.4, at: [4, 3] },
} as const satisfies Record<string, { readonly count: number; readonly size: number; readonly wide: number; readonly at: readonly [column: number, row: number] }>;

export type Kind = keyof typeof kinds;

/**
 * The part of their boxes that trees fill: left, top, right and bottom, from 0 to 1. There are so many of them, one behind the
 * other, that the card should not draw the empty rest. scripts/art/scenery.mjs says when one does not fit.
 */
export const fills = {
  spruce: [0.15, 0.1, 0.85, 0.87], spruces: [0, 0.08, 1, 0.99], leafy: [0.05, 0, 0.95, 0.83], leaves: [0, 0.06, 1, 0.93], bare: [0.15, 0.05, 0.92, 0.79], bares: [0.12, 0.12, 1, 0.92],
  bush: [0.02, 0.26, 0.98, 0.93], palm: [0.13, 0, 0.9, 0.79],
} as const satisfies Partial<Record<Kind, readonly [left: number, top: number, right: number, bottom: number]>>;

export const boxes: Readonly<Record<Kind, readonly Box[]>> = Object.fromEntries(Object.entries(kinds).map(([kind, { count, size, wide, at: [column, row] }]) =>
  [kind, Array.from({ length: count }, (_, i): Box => ({ x: (column + i) * size, y: row * size, size, wide }))])) as unknown as Record<Kind, readonly Box[]>;
