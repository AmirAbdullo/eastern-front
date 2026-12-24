/** How things in the ruleset look. The rules never read this file. */

export interface TerrainLook {
  readonly ground: string;
  readonly ink: string;
  readonly pattern: 'none' | 'trees' | 'ridges' | 'blocks' | 'water';
}

export interface UnitLook {
  /** SVG path in a 24 x 16 box, after the map symbols armies use for these units. */
  readonly symbol: string;
  readonly filled: boolean;
}

export interface SideLook {
  readonly color: string;
  readonly ink: string;
}

export const terrainLook: Readonly<Record<string, TerrainLook>> = {
  plains: { ground: '#cccb96', ink: '#b3b27c', pattern: 'none' },
  forest: { ground: '#a5b680', ink: '#48663f', pattern: 'trees' },
  hills: { ground: '#cdb780', ink: '#866637', pattern: 'ridges' },
  city: { ground: '#c0baab', ink: '#55524c', pattern: 'blocks' },
  river: { ground: '#bcc79c', ink: '#5a8ea9', pattern: 'water' },
};

export const unitLook: Readonly<Record<string, UnitLook>> = {
  infantry: { symbol: 'M0 0L24 16M24 0L0 16', filled: false },
  tank: { symbol: 'M8 4H16A4 4 0 0 1 16 12H8A4 4 0 0 1 8 4Z', filled: false },
  artillery: { symbol: 'M12 5A3 3 0 0 1 12 11A3 3 0 0 1 12 5Z', filled: true },
  air: { symbol: 'M12 8C8 3 4 4 4 8S8 13 12 8S20 4 20 8S16 13 12 8Z', filled: true },
};

/** Blue against red, as on the staff maps of both armies. */
export const sideLook: Readonly<Record<string, SideLook>> = {
  germany: { color: '#2f5f8f', ink: '#ffffff' },
  ussr: { color: '#b3312c', ink: '#ffffff' },
  allies: { color: '#4d6b2c', ink: '#ffffff' },
};
