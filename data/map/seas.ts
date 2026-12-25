/** Seas with their name on the map: longitude, latitude, size of the letters in map units, and how far it is turned, in degrees. */
export const seas: Readonly<Record<string, readonly [lon: number, lat: number, size: number, turn?: number]>> = {
  northAtlantic: [-42, 41, 190], southAtlantic: [-14, -22, 170], northPacific: [-152, 27, 190], southPacific: [-128, -24, 180], westPacific: [160, 26, 130],
  indian: [79, -17, 180], arctic: [2, 71.4, 60], norwegian: [4, 66.5, 46, -30], northSea: [3.2, 56.3, 34, -52], baltic: [19.6, 57.2, 24, -58],
  bothnia: [19.8, 62, 20, -62], barents: [40, 72, 58], white: [38.6, 65.6, 14, -30], biscay: [-5, 45.6, 32], channel: [-2.6, 50, 13, -14], irish: [-5, 53.7, 11, -70],
  westMed: [6.2, 39.2, 34], tyrrhenian: [12.2, 39.8, 20], adriatic: [15.2, 43.1, 17, 42], ionian: [18.6, 37.2, 24], aegean: [25.1, 38.4, 15, 62],
  eastMed: [28.5, 33.8, 36], black: [34.6, 43.4, 36], azov: [36.6, 46.2, 9], caspian: [50.8, 41.6, 27, 74], red: [38, 20.6, 26, 60], arabian: [64, 14.5, 78], bengal: [88, 13.6, 62],
  southChina: [114.4, 14, 62, -48], eastChina: [125, 29.6, 34, -52], yellow: [123.4, 35.8, 20, -78], japan: [134.6, 40, 40, -46], okhotsk: [149.6, 54.5, 66], bering: [-177 + 7, 58.5, 74],
  coral: [155, -16, 66], tasman: [161, -38, 74], philippine: [131.6, 18, 66], caribbean: [-75, 14.8, 50], mexicoGulf: [-90, 25.2, 46], hudson: [-85, 60, 50], labrador: [-54, 58.6, 60, 42],
};
