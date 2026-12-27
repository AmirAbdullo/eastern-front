import type { Ruleset } from '../src/core/types';

/** Movement classes: foot (infantry), tracked (tanks), towed (guns), and air, which has no ground to cross. */
export const ruleset = {
  terrain: {
    plains: {
      moveCost: { foot: 1, tracked: 1, towed: 1 },
      cover: {},
      assault: {},
    },
    forest: {
      moveCost: { foot: 2, tracked: 3, towed: 3 },
      cover: { foot: 0.5, towed: 0.25 },
      assault: { tracked: -0.3 },
    },
    hills: {
      moveCost: { foot: 2, tracked: 2, towed: 3 },
      cover: { foot: 0.25, tracked: 0.25, towed: 0.25 },
      assault: { tracked: -0.15 },
    },
    // A city on a river works as its bridge, because it costs no more than open ground.
    city: {
      moveCost: { foot: 1, tracked: 1, towed: 1 },
      cover: { foot: 0.75, tracked: 0.25, towed: 0.5 },
      assault: { tracked: -0.4 },
      antiAir: 4,
    },
    // Caught in the water: easier to hit.
    river: {
      moveCost: { foot: 3, tracked: 4, towed: 3 },
      cover: { foot: -0.25, tracked: -0.25, towed: -0.25 },
      assault: {},
    },
    // Nobody gets in there.
    sea: { moveCost: {}, cover: {}, assault: {} },
  },
  unitTypes: {
    infantry: { moveClass: 'foot', cost: 3, movement: 4, hp: 10, attack: 4, defense: 5, range: [1, 1] },
    tank: { moveClass: 'tracked', cost: 6, movement: 6, hp: 10, attack: 7, defense: 6, range: [1, 1] },
    // Cannot hit anything next to it, not even back.
    artillery: { moveClass: 'towed', cost: 5, movement: 3, hp: 10, attack: 5, defense: 2, range: [2, 3] },
    // Off the map: strikes one enemy a turn, wherever it stands, and only as often as it can be called.
    air: { moveClass: 'air', cost: 4, movement: 0, hp: 10, attack: 3, defense: 0, range: [0, 0], air: true },
  },
  combat: {
    baseDamage: 3.5, luck: 0.2, weakest: 0.5, breakAt: 0.5, trappedLoss: 2, groundFire: 1,
    control: { flank: [0.15, 0.3], digIn: 0.1, dugMost: 3, routed: 0.5, fresh: 0.25, reserve: 3, calls: 3 },
  },
} as const satisfies Ruleset;
