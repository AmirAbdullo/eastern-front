/**
 * How things in the ruleset look. The rules never read this file. Everything is drawn in code:
 * plain silhouettes and generic national colors, no insignia.
 */

import type { Ground } from './map';

export interface TerrainLook {
  readonly ground: string;
  /** The dark and the light parts of what stands on it. */
  readonly ink: string;
  readonly light: string;
  readonly pattern: 'fields' | 'trees' | 'hills' | 'houses' | 'water' | 'peaks' | 'dunes' | 'reeds' | 'sea';
}

export interface UnitLook {
  /** A filled SVG path in a 32 x 20 box. Holes run counterclockwise. */
  readonly symbol: string;
}

export interface SideLook {
  /** Counters, buttons and badges, with white text on top. */
  readonly color: string;
  /** Tint of the land it holds. */
  readonly land: string;
}

/** Bands from the top down or from left to right, or a cross on a plain ground. */
export type NationLook = readonly ['down' | 'across' | 'cross', ...string[]];

export const terrainLook: Readonly<Record<string, TerrainLook>> = {
  plains: { ground: '#d6cf9f', ink: '#b5ab74', light: '#e2dcb2', pattern: 'fields' },
  forest: { ground: '#b3bd86', ink: '#3f5c3c', light: '#6d8a55', pattern: 'trees' },
  hills: { ground: '#d2bf8d', ink: '#93794d', light: '#dccb99', pattern: 'hills' },
  city: { ground: '#cfc7ae', ink: '#8a4f3b', light: '#f3ead3', pattern: 'houses' },
  river: { ground: '#c5cd9d', ink: '#5c91aa', light: '#a9cad3', pattern: 'water' },
  sea: { ground: '#5f93ab', ink: '#47788f', light: '#83b3c4', pattern: 'sea' },
};

/** The campaign map has some more kinds of ground than a battle does. */
export const groundLook: Readonly<Record<Exclude<Ground, 'water'>, TerrainLook>> = {
  plains: terrainLook.plains!,
  forest: terrainLook.forest!,
  hills: terrainLook.hills!,
  mountains: { ground: '#c0ab84', ink: '#75624a', light: '#d8c7a4', pattern: 'peaks' },
  desert: { ground: '#e6d6a3', ink: '#c0a467', light: '#efe3bb', pattern: 'dunes' },
  marsh: { ground: '#bcc79a', ink: '#5f7f6c', light: '#93b5b0', pattern: 'reeds' },
};

/** Marks the fronts and plans of the player's armies, by their number. */
export const groupColors: readonly string[] = [
  '#ee7434', '#2f9ed6', '#9257d6', '#3f9c56', '#d63f86', '#c99a00', '#17a79c', '#8a6a55',
];

/** A point on a circle and the way around it, clockwise or not. */
const circle = (x: number, y: number, r: number, clockwise = 1) =>
  `M${x - r} ${y}a${r} ${r} 0 0 ${clockwise} ${2 * r} 0a${r} ${r} 0 0 ${clockwise} ${-2 * r} 0Z`;
const hole = (x: number, y: number, r: number) => circle(x, y, r, 0);

/** What production lines make. Equipment looks like the units that use it. */
export const lineLook: Readonly<Record<string, string>> = {
  guns: 'infantry', artillery: 'artillery', tanks: 'tank', planes: 'air', building: 'factory',
};

/** Two sheds with slanted roofs and a chimney */
export const factorySymbol = 'M3 20V9L11 4V9L19 4V9H22L23 1H27L28 9V20Z';

export const unitLook: Readonly<Record<string, UnitLook>> = {
  // Helmet, shoulders, and a rifle over one of them
  infantry: {
    symbol:
      'M9.6 7.6A6.4 6.4 0 0 1 22.4 7.6L24 9.4H8Z' +
      'M11.4 10.4H20.6V11.6A4.6 3.8 0 0 1 11.4 11.6Z' +
      'M4.5 20Q4.5 15.8 10.2 15.3L13 14.8Q16 17.2 19 14.8L21.8 15.3Q27.5 15.8 27.5 20Z' +
      'M25.6 0H27V6.5H27.8V14.2L26.4 13.6L24.8 13.2V6.5H25.6Z',
  },
  tank: {
    symbol:
      'M20 5H31.5V7.2H20Z M12.4 1H16.6V2.6H12.4Z' +
      'M8.6 9.4L10.2 4.4Q10.6 3 12 3H18Q19.4 3 19.8 4.4L21.4 9.4Z' +
      'M3.4 9.4H26.6L29.6 12.4H1.6Z' +
      `M4.6 13.2H27.2A3.3 3.3 0 0 1 27.2 19.8H4.6A3.3 3.3 0 0 1 4.6 13.2Z${
        [5.2, 10.5, 15.9, 21.2, 26.6].map((x) => hole(x, 16.5, 1.7)).join('')}`,
  },
  // A field gun: barrel, shield, wheel, trail
  artillery: {
    symbol:
      'M10 8.6L30 0.8L31 3.2L11 11Z M15 2.8L17.4 2.2L20.4 9.8L18 10.4Z' +
      'M11.4 11.6L12.6 14.2L1.8 19.2L0.6 17Z' +
      `${circle(16.6, 14, 5.8)}${hole(16.6, 14, 4)}${circle(16.6, 14, 1.8)}`,
  },
  // A propeller plane from above
  air: {
    symbol:
      'M11.8 0.6H20.2V1.7H11.8Z M16 1.2Q18 1.6 18 5V13L17.2 18H14.8L14 13V5Q14 1.6 16 1.2Z' +
      'M2.4 5.8H29.6Q31.4 6 31.2 7.8L30 9.4L17 11H15L2 9.4L0.8 7.8Q0.6 6 2.4 5.8Z' +
      'M10.8 16H21.2V17.8L16 19.6L10.8 17.8Z',
  },
};

/** Slate against red, with green for the west: far apart from each other, and from the blue sea. */
export const sideLook: Readonly<Record<string, SideLook>> = {
  germany: { color: '#4c5b6b', land: '#98a6b0' },
  ussr: { color: '#ab352b', land: '#dd8a5f' },
  allies: { color: '#4b6d2a', land: '#8fbb4f' },
  // On the map of the world every country is a side of its own.
  uk: { color: '#a03a5c', land: '#e0a0b2' },
  usa: { color: '#3f6f2e', land: '#93bf63' },
  france: { color: '#3b58a8', land: '#9aabe0' },
  italy: { color: '#1f7357', land: '#79c4a2' },
  japan: { color: '#85600a', land: '#e8c65a' },
  china: { color: '#5d6a1c', land: '#c3cf78' },
  poland: { color: '#7a4699', land: '#c4a3da' },
  czechoslovakia: { color: '#2d6f7a', land: '#8cc3c6' },
  austria: { color: '#8c5148', land: '#d8b3a6' },
  hungary: { color: '#7a5a35', land: '#c7ab82' },
  romania: { color: '#806000', land: '#dcc873' },
  bulgaria: { color: '#4f6b45', land: '#a5bd92' },
  yugoslavia: { color: '#45598a', land: '#a7b3d4' },
  greece: { color: '#2a6a9c', land: '#a3c8e0' },
  albania: { color: '#8a3f3f', land: '#d19c93' },
  finland: { color: '#5b6780', land: '#d5dae2' },
  sweden: { color: '#6f6420', land: '#ddd48d' },
  norway: { color: '#8b4a63', land: '#d4aeb9' },
  denmark: { color: '#94404a', land: '#dfb0a9' },
  netherlands: { color: '#a04a10', land: '#efb173' },
  belgium: { color: '#6f5a2a', land: '#d3bf86' },
  estonia: { color: '#3f6a80', land: '#a8c7d4' },
  latvia: { color: '#7c4a4f', land: '#cfa7a0' },
  lithuania: { color: '#55704f', land: '#b9cba9' },
  slovakia: { color: '#4a5f94', land: '#a3b1d6' },
  luxembourg: { color: '#8a4a6e', land: '#d9b0c6' },
  switzerland: { color: '#8f4545', land: '#e2c4b8' },
  spain: { color: '#8a5a14', land: '#e0bc7c' },
  portugal: { color: '#3c6e4c', land: '#a2cda6' },
  turkey: { color: '#7d4f55', land: '#cfae9f' },
  persia: { color: '#4d6d5e', land: '#abc9b2' },
  ethiopia: { color: '#6a6424', land: '#cfc77f' },
  siam: { color: '#5c5794', land: '#b5b0d8' },
  mongolia: { color: '#96493a', land: '#d9a68a' },
  brazil: { color: '#2f7040', land: '#8fcb8d' },
  mexico: { color: '#6b6a2e', land: '#c0c188' },
};

export const nationLook: Readonly<Record<string, NationLook>> = {
  germany: ['down', '#26282b', '#f3f0e4', '#9aa3ab'],
  ussr: ['down', '#e0402f'],
  uk: ['cross', '#2c4a7c', '#f3f0e4', '#c2433b'],
  usa: ['down', '#2c4a7c', '#f3f0e4', '#c2433b', '#f3f0e4', '#c2433b'],
  france: ['across', '#2f5597', '#f3f0e4', '#c2433b'],
  vichy: ['across', '#6d7f9c', '#dedacb', '#a8706a'],
  italy: ['across', '#3f7f4a', '#f3f0e4', '#c2433b'],
  belgium: ['across', '#26282b', '#f0c53c', '#c2433b'],
  netherlands: ['down', '#c2433b', '#f3f0e4', '#2f5597'],
  denmark: ['cross', '#c2433b', '#f3f0e4'],
  poland: ['down', '#f3f0e4', '#c2433b'],
  czechoslovakia: ['down', '#f3f0e4', '#2f5597', '#c2433b'],
  hungary: ['down', '#c2433b', '#f3f0e4', '#3f7f4a'],
  romania: ['across', '#2f5597', '#f0c53c', '#c2433b'],
  bulgaria: ['down', '#f3f0e4', '#3f7f4a', '#c2433b'],
  yugoslavia: ['down', '#2f5597', '#f3f0e4', '#c2433b'],
  greece: ['down', '#4a7fb5', '#f3f0e4', '#4a7fb5', '#f3f0e4', '#4a7fb5'],
  finland: ['cross', '#f3f0e4', '#2f5597'],
  norway: ['cross', '#c2433b', '#2f5597', '#f3f0e4'],
  sweden: ['cross', '#2f5597', '#f0c53c'],
  austria: ['down', '#c2433b', '#f3f0e4', '#c2433b'],
  estonia: ['down', '#4a7fb5', '#26282b', '#f3f0e4'],
  latvia: ['down', '#8c3a44', '#f3f0e4', '#8c3a44'],
  lithuania: ['down', '#f0c53c', '#3f7f4a', '#c2433b'],
  slovakia: ['down', '#f3f0e4', '#2f5597', '#c2433b'],
  luxembourg: ['down', '#c2433b', '#f3f0e4', '#6fa8cf'],
  switzerland: ['cross', '#c2433b', '#f3f0e4'],
  spain: ['down', '#c2433b', '#f0c53c', '#c2433b'],
  portugal: ['across', '#3f7f4a', '#c2433b', '#c2433b'],
  turkey: ['down', '#c2433b'],
  persia: ['down', '#3f7f4a', '#f3f0e4', '#c2433b'],
  mongolia: ['across', '#c2433b', '#2f5597', '#c2433b'],
  albania: ['down', '#c2433b', '#26282b'],
  ethiopia: ['down', '#3f7f4a', '#f0c53c', '#c2433b'],
  siam: ['down', '#c2433b', '#f3f0e4', '#2c4a7c', '#f3f0e4', '#c2433b'],
  brazil: ['down', '#3f7f4a', '#f0c53c', '#3f7f4a'],
  mexico: ['across', '#3f7f4a', '#f3f0e4', '#c2433b'],
  china: ['down', '#2f5597', '#c2433b', '#c2433b'],
  japan: ['down', '#f3f0e4', '#c2433b', '#f3f0e4'],
  canada: ['across', '#c2433b', '#f3f0e4', '#c2433b'],
  india: ['down', '#d9822b', '#f3f0e4', '#3f7f4a'],
  australia: ['down', '#2c4a7c', '#f0c53c'],
  newzealand: ['down', '#2c4a7c', '#f3f0e4', '#2c4a7c'],
  southafrica: ['down', '#d9822b', '#f3f0e4', '#2c4a7c'],
  cuba: ['down', '#2f5597', '#f3f0e4', '#2f5597', '#f3f0e4', '#2f5597'],
};
