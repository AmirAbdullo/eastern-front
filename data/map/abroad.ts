/**
 * Countries that take no part in the war on any map, as they were called from 1936 to 1945: longitude, latitude, size of the
 * letters in map units, and how far the name is turned, in degrees. Their names are in the texts, under abroad.
 */
export const abroad: Readonly<Record<string, readonly [lon: number, lat: number, size: number, turn?: number]>> = {
  // Asia
  tibet: [88.2, 31.9, 104], afghanistan: [65.7, 33.6, 64, -32], saudiArabia: [45.2, 24, 86, 25], yemen: [44.4, 15.4, 34], oman: [56.9, 21.2, 44, -52],
  nepal: [83.9, 28.4, 40, 24], bhutan: [90.4, 27.4, 18],
  // The Americas and the Atlantic
  argentina: [-65.7, -35.5, 84, -78], bolivia: [-64.6, -17, 74], peru: [-74.9, -8.9, 86, 54], colombia: [-73, 3.4, 70], venezuela: [-65.4, 6.9, 68],
  chile: [-71.1, -29, 40, -86], paraguay: [-59.3, -22.6, 42, 24], uruguay: [-55.9, -32.8, 36], ecuador: [-78.6, -1.3, 38],
  britishGuiana: [-58.9, 5, 20, 62], surinam: [-55.9, 4.1, 26], frenchGuiana: [-53.1, 3.8, 15],
  guatemala: [-90.4, 15.6, 21], honduras: [-86.5, 14.8, 26], nicaragua: [-85.1, 12.9, 26], costaRica: [-84, 10.1, 15, 38], salvador: [-88.9, 13.7, 11],
  haiti: [-72.4, 19, 18], dominicanRepublic: [-70.4, 18.9, 11], greenland: [-40, 68.5, 110],
  // Africa and Europe
  spanishSahara: [-13.4, 24.7, 34, -46], liberia: [-9.4, 6.5, 26, 36], ireland: [-8, 53.2, 38],
};

/** Those of sand, ice and bare rock. Their ground is pale all year, so their names are dark. */
export const pale: ReadonlySet<string> = new Set(['tibet', 'afghanistan', 'saudiArabia', 'yemen', 'oman', 'greenland', 'spanishSahara']);
