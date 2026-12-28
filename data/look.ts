/**
 * How things in the ruleset look. The rules never read this file. Everything is drawn in code:
 * plain silhouettes, national colors, and the roundels of the time. No swastika, no other sign of the Nazi party or the SS, and no
 * sign of another fascist party, anywhere and in any form: where a country used one, it gets another marking or none. The flags are in
 * flags.ts.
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

/** One shape of a sign, painted over those before it. A sign reaches from -1 to 1 in both directions. */
export interface SignLayer {
  /** `checks` are the upper left and the lower right quarter of a square. */
  readonly shape: 'disc' | 'square' | 'checks' | 'cross' | 'saltire' | 'star';
  /** From the middle to the edge, the end of an arm or the tip of a ray. */
  readonly size: number;
  readonly color: string;
  /** Half the width of the arms of a cross. */
  readonly thick?: number;
  /** Rays of a star, and how far the corners between them are from the middle, next to the tips. */
  readonly points?: number;
  readonly inner?: number;
  /** Left out where the sign is small. */
  readonly fine?: true;
}

export interface Roundel {
  readonly layers: readonly SignLayer[];
  /** On the upper side of the left wing alone. */
  readonly leftWingOnly?: true;
  /** How much larger than the others it is painted. A star covers little of the room it takes. */
  readonly grow?: number;
}

const [BLACK, WHITE] = ['#1b1c1a', '#efece0'];
const [RED, BLUE] = ['#b3261e', '#24407c'];

/** Discs inside each other, from the outside in. */
const rings = (...parts: readonly (readonly [size: number, color: string])[]): SignLayer[] =>
  parts.map(([size, color]) => ({ shape: 'disc', size, color }));

/**
 * The Balkenkreuz with the measures of 1939 for the sides and the undersides of planes: the black bars a quarter as wide as the cross is
 * long, white along them an eighth, and a black edge of 1/32. The ends of the arms stay open. On top of the wings the white was only a
 * twentieth, less than a pixel at the size of these models, so the wide form stands there too.
 */
const balkenkreuz: readonly SignLayer[] = [
  { shape: 'cross', size: 1, thick: 0.5625, color: BLACK, fine: true },
  { shape: 'cross', size: 1, thick: 0.5, color: WHITE },
  { shape: 'cross', size: 1, thick: 0.25, color: BLACK },
];
/** Plain red until 1943, then with a white and a thin red edge. */
const redStar: readonly SignLayer[] = [
  { shape: 'star', size: 1, color: RED }, { shape: 'star', size: 0.93, color: WHITE, fine: true }, { shape: 'star', size: 0.7, color: RED, fine: true },
];
/** Type A, 1 : 3 : 5. Type B on top of the wings had no white, and nobody would know it at this size. */
const british: Roundel = { layers: rings([1, BLUE], [0.6, WHITE], [0.2, RED]) };
const french: Roundel = { layers: rings([1, RED], [2 / 3, WHITE], [1 / 3, BLUE]) };

/**
 * What the planes of a country carry on their wings and sides. A country that is not here has none: its marking is not certain, too
 * detailed for the size, or against the rule at the top (the thunder cross of Latvia, the arrows of Spain).
 */
export const roundels: Readonly<Record<string, Roundel>> = {
  germany: { layers: balkenkreuz, grow: 1.3 },
  ussr: { layers: redStar, grow: 1.2 },
  uk: british,
  canada: british,
  australia: british,
  newzealand: british,
  india: british,
  southafrica: { layers: rings([1, BLUE], [0.6, WHITE], [0.2, '#d9772b']) },
  // Without the red dot, as from May 1942 on. The army had it on one wing only since 1941.
  usa: { layers: [...rings([1, BLUE]), { shape: 'star', size: 1, color: WHITE }], leftWingOnly: true },
  france: french,
  vichy: french,
  // The rings of the air force of the south from September 1943, and of Italy ever since. Before, there were fasces.
  italy: { layers: rings([1, RED], [2 / 3, WHITE], [1 / 3, '#2f7a48']) },
  japan: { layers: rings([1, RED]) },
  china: { layers: [...rings([1, BLUE]), { shape: 'star', size: 0.86, points: 12, inner: 0.62, color: WHITE }] },
  // The edge of each field is a fifth of its width, in the other color.
  poland: {
    layers: [
      { shape: 'square', size: 1, color: RED, fine: true }, { shape: 'checks', size: 1, color: WHITE, fine: true },
      { shape: 'square', size: 0.833, color: WHITE }, { shape: 'checks', size: 0.833, color: RED },
    ],
  },
  // The one of 1945. Until then it was a blue swastika, older than the Nazi party but never shown here.
  finland: { layers: rings([1, WHITE], [0.8, '#2c5fa3'], [0.4, WHITE]) },
  hungary: { layers: [{ shape: 'square', size: 1, color: BLACK }, { shape: 'cross', size: 0.84, thick: 0.2, color: WHITE }] },
  bulgaria: { layers: [{ shape: 'square', size: 1, color: WHITE }, { shape: 'saltire', size: 1, thick: 0.18, color: BLACK }] },
  slovakia: {
    layers: [
      { shape: 'cross', size: 1, thick: 0.42, color: WHITE }, { shape: 'cross', size: 1, thick: 0.25, color: BLUE }, { shape: 'disc', size: 0.34, color: RED },
    ],
  },
  belgium: { layers: rings([1, RED], [2 / 3, '#e0b429'], [1 / 3, BLACK]) },
};

/** What tanks have on their sides. The others had numbers, small marks of their units, or nothing. */
export const tankSigns: Readonly<Record<string, readonly SignLayer[]>> = {
  // Without the thin black edge, which hardly any tank had
  germany: balkenkreuz.filter(({ fine }) => !fine),
  ussr: [{ shape: 'star', size: 1, color: RED }],
  usa: [{ shape: 'star', size: 1, color: WHITE }],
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
