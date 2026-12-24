import type { LonLat } from './projection';

/**
 * Places that people look for on a map of this war, though they are no region of their own: they show close up. Their names are
 * in the texts, under town.
 */
export const towns: Readonly<Record<string, LonLat>> = {
  // The west and Italy
  dunkirk: [2.38, 51.04], sedan: [4.94, 49.7], arras: [2.78, 50.29], cherbourg: [-1.62, 49.64], bayeux: [-0.7, 49.28], falaise: [-0.2, 48.89],
  saintlo: [-1.09, 49.12], dieppe: [1.08, 49.93], verdun: [5.38, 49.16], bastogne: [5.72, 50.0], arnhem: [5.9, 51.98], antwerp: [4.4, 51.22],
  aachen: [6.08, 50.78], remagen: [7.23, 50.57], vichy: [3.43, 46.13], strasbourg: [7.75, 48.58], coventry: [-1.51, 52.41], dover: [1.31, 51.13],
  scapaflow: [-3.1, 58.9], dresden: [13.74, 51.05], nuremberg: [11.08, 49.45], peenemunde: [13.77, 54.14], cassino: [13.83, 41.49],
  anzio: [12.63, 41.45], salerno: [14.77, 40.68], bergen: [5.32, 60.39], copenhagen: [12.57, 55.68],
  // The east
  brest: [23.7, 52.1], dubno: [25.74, 50.42], uman: [30.22, 48.75], korsun: [31.28, 49.42], velikiyeluki: [30.52, 56.34], demyansk: [32.47, 57.64],
  vyazma: [34.3, 55.21], yelnya: [33.18, 54.57], orel: [36.07, 52.97], prokhorovka: [36.73, 51.04], belgorod: [36.59, 50.6], izyum: [37.26, 49.2],
  kalach: [43.52, 48.68], kerch: [36.47, 45.36], mozdok: [44.65, 43.74], grozny: [45.7, 43.32], maikop: [40.1, 44.61], tikhvin: [33.52, 59.65],
  mogilev: [30.34, 53.9], ploiesti: [26.03, 44.94], debrecen: [21.63, 47.53],
  // Africa and the Middle East
  elalamein: [28.95, 30.83], birhakeim: [23.48, 31.59], kasserine: [8.84, 35.17], elagheila: [19.2, 30.26], cairo: [31.24, 30.04],
  // Asia and the Pacific
  khalkhingol: [118.6, 47.73], hiroshima: [132.46, 34.39], nagasaki: [129.88, 32.75], portarthur: [121.26, 38.81], kohima: [94.1, 25.67],
  myitkyina: [97.4, 25.38], leyte: [124.85, 11.0], corregidor: [120.58, 14.39], kokoda: [147.74, -8.88], pearlharbor: [-157.95, 21.37],
  hongkong: [114.17, 22.32],
};
