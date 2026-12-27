/*
 * What shows at which zoom, in one table for all layers. (Package D. The numbers are those of the plan. The layers still have
 * their own, and take these over one by one.)
 */

interface Range {
  /** Comes up between these two scales, in CSS pixels for each map unit. The same number twice is a switch. */
  readonly from?: readonly [number, number];
  /** And goes away between these. */
  readonly to?: readonly [number, number];
}

const table = {
  stateBorders: { from: [0.16, 0.42] },
  /** On top of that, each province waits until it is 14 to 42 pixels large. */
  provinceBorders: { from: [0.3, 0.6] },
  /** Ask with the width of the river times the scale. */
  rivers: { from: [0.35, 0.9] },
  lanes: { from: [0.2, 0.7] },
  mainRails: { from: [0.5, 0.85] },
  rails: { from: [0.9, 1.2] },
  ties: { from: [2, 2.6] },
  footprints: { from: [0.55, 0.85] },
  houses: { from: [1.6, 2.4] },
  /** Names and stars of the cities that decide the campaign. With the whole world on a small screen there is only room for countries. */
  goalCities: { from: [0.1, 0.1] },
  /** So many of all cities have their name, the most important ones first. */
  cityNames: { from: [0.4, 0.65] },
  mainTowns: { from: [0.95, 0.95] },
  towns: { from: [1.35, 1.35] },
  /** Crowns, furrows and rocks in the texture of the land. Under trees that stand by themselves, only 35% of the crowns are left. */
  detail: { from: [0.48, 1.67] },
  /** Groups of trees come first, single ones between them later, and young ones and bushes last. */
  trees: { from: [1.3, 1.8] },
  singleTrees: { from: [1.4, 2.2] },
  youngTrees: { from: [2.6, 4] },
  /** Shadows of trees. Before, they are not even a pixel long. */
  treeShadows: { from: [1.9, 2.7] },
  industry: { from: [1.3, 1.9] },
  /** Marches of the player's own side that nobody has picked. Those that somebody did pick show at every zoom, and attacks as well. */
  marches: { from: [0.43, 0.56] },
  // Small models and counters change places at FAR of overview.ts: in time and not in scale, so that a map at rest never shows half of each.
  counterBase: { to: [1.6, 2.2] },
  formations: { from: [1.6, 2.2] },
  /** The marks of STYLE.md: those of the plain map, and those that a mode brings out from farther away. */
  bigStars: { from: [0.2, 0.2] },
  ports: { from: [0.55, 0.8] },
  portsAtSea: { from: [0.24, 0.34] },
  forts: { from: [0.62, 0.85] },
  fortsOnGround: { from: [0.3, 0.42] },
  convoys: { from: [0.16, 0.3] },
  ships: { from: [0.24, 0.34], to: [1.3, 1.8] },
  always: {},
} as const satisfies Record<string, Range>;

export type LodName = keyof typeof table;

const rise = ([from, to]: readonly [number, number], x: number): number => {
  if (from === to) return x > from ? 1 : 0;
  const part = Math.min(Math.max((x - from) / (to - from), 0), 1);
  return part * part * (3 - 2 * part);
};

/** How much of something shows, from 0 for nothing to 1 for all of it. */
export function share(what: LodName, scale: number): number {
  const { from, to }: Range = table[what];
  return (from ? rise(from, scale) : 1) * (to ? 1 - rise(to, scale) : 1);
}
