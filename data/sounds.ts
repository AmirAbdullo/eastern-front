/** One tone or burst of noise. A sound is a few of them together. */
export interface Tone {
  /** Noise is filtered to the given pitch. */
  readonly wave: 'sine' | 'triangle' | 'sawtooth' | 'noise';
  /** Pitch in hertz, and what it slides to. */
  readonly from: number;
  readonly to?: number;
  /** Seconds from the start of the sound, and how long it lasts. */
  readonly at?: number;
  readonly length: number;
  /** From 0 to 1. */
  readonly volume: number;
}
export type Sound = readonly Tone[];

/**
 * Every sound in the game, as recipes for the browser's synthesizer. There are no audio files, so
 * there is nothing to download or to license.
 */
export const sounds = {
  click: [{ wave: 'triangle', from: 660, to: 520, length: 0.05, volume: 0.25 }],
  // Boots and tracks on the move
  move: [
    { wave: 'noise', from: 500, to: 300, length: 0.07, volume: 0.35 },
    { wave: 'noise', from: 420, to: 260, length: 0.07, volume: 0.3, at: 0.11 },
    { wave: 'noise', from: 500, to: 300, length: 0.07, volume: 0.25, at: 0.22 },
  ],
  // One heavy gun, with the echo of it
  shot: [
    { wave: 'noise', from: 2400, to: 180, length: 0.22, volume: 0.6 },
    { wave: 'sine', from: 130, to: 42, length: 0.3, volume: 0.8 },
    { wave: 'noise', from: 500, to: 120, length: 0.5, volume: 0.15, at: 0.12 },
  ],
  // Several guns and a rattle between them
  battle: [
    { wave: 'noise', from: 2200, to: 200, length: 0.25, volume: 0.5 },
    { wave: 'sine', from: 120, to: 40, length: 0.35, volume: 0.7 },
    { wave: 'noise', from: 3000, to: 1800, length: 0.04, volume: 0.25, at: 0.24 },
    { wave: 'noise', from: 3000, to: 1800, length: 0.04, volume: 0.25, at: 0.31 },
    { wave: 'noise', from: 3000, to: 1800, length: 0.04, volume: 0.25, at: 0.38 },
    { wave: 'noise', from: 1800, to: 160, length: 0.3, volume: 0.45, at: 0.46 },
    { wave: 'sine', from: 105, to: 38, length: 0.4, volume: 0.65, at: 0.46 },
    { wave: 'noise', from: 450, to: 100, length: 0.6, volume: 0.15, at: 0.6 },
  ],
  // An engine that dives and pulls up, then the bomb
  strike: [
    { wave: 'sawtooth', from: 210, to: 330, length: 0.45, volume: 0.12 },
    { wave: 'sawtooth', from: 330, to: 150, length: 0.5, volume: 0.1, at: 0.45 },
    { wave: 'noise', from: 1600, to: 120, length: 0.4, volume: 0.55, at: 0.42 },
    { wave: 'sine', from: 110, to: 36, length: 0.45, volume: 0.75, at: 0.42 },
  ],
  won: [
    { wave: 'triangle', from: 392, length: 0.16, volume: 0.5 },
    { wave: 'triangle', from: 523, length: 0.16, volume: 0.5, at: 0.17 },
    { wave: 'triangle', from: 659, length: 0.16, volume: 0.5, at: 0.34 },
    { wave: 'triangle', from: 784, length: 0.7, volume: 0.55, at: 0.51 },
    { wave: 'triangle', from: 523, length: 0.7, volume: 0.3, at: 0.51 },
    { wave: 'triangle', from: 659, length: 0.7, volume: 0.3, at: 0.51 },
  ],
  lost: [
    { wave: 'triangle', from: 392, length: 0.3, volume: 0.45 },
    { wave: 'triangle', from: 349, length: 0.3, volume: 0.45, at: 0.32 },
    { wave: 'triangle', from: 311, length: 0.3, volume: 0.45, at: 0.64 },
    { wave: 'triangle', from: 196, length: 0.9, volume: 0.5, at: 0.96 },
  ],
} as const satisfies Readonly<Record<string, Sound>>;
