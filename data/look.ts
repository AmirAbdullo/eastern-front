/**
 * How things in the ruleset look. The rules never read this file. Everything is drawn in code:
 * plain silhouettes and generic national colors, no insignia.
 */

export interface TerrainLook {
  readonly ground: string;
  /** The dark and the light parts of what stands on it. */
  readonly ink: string;
  readonly light: string;
  readonly pattern: 'fields' | 'trees' | 'hills' | 'houses' | 'water';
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
};
