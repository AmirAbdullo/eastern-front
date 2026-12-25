import type { InstrumentName } from '../src/audio/instruments';

/*
 * The score. All of it is written for this game. The composer (src/audio/composer.ts) picks a section, an
 * arrangement and a key, leads the voices of the chords, and never plays the same eight bars twice the same way.
 * docs/sound.md explains how to change it.
 *
 * Chords: one bar between two strokes, and two chords in a bar share it. `Dm/F` has the F in the bass.
 * Lines: note and length in beats. `r` is a rest, and `D4+F4:2` two notes at once.
 */

export interface Section {
  readonly chords: string;
  /** Sung over the chords. Everything is written in D minor; the composer moves it to other keys. */
  readonly melody: string;
}

/**
 * The main theme and what surrounds it. The theme begins with a held first step, two short ones up and a leap to the
 * fifth. That beginning is the signature of the game: it is also in the fanfares and in the brass of the battles.
 */
export const sections = {
  theme: {
    chords: 'Dm | Gm | Bb | Asus4 A | Dm/F | Bbmaj7 | A7 | Dm',
    melody: 'D4:3 E4:.5 F4:.5 | A4:2 G4:2 | Bb4:1.5 A4:.5 F4:1 G4:1 | E4:4 | D4:3 E4:.5 F4:.5 | Bb4:2 A4:2 | G4:1.5 F4:.5 E4:1 C#4:1 | D4:4',
  },
  /** The land goes on forever: the bass walks down step by step. */
  steppe: {
    chords: 'Dm | Dm/C | Bbmaj7 | F/A | Gm7 | Dm/F | Em7b5 | Asus4 A',
    melody: 'A4:4 | F4:3 G4:1 | A4:2 D4:2 | C4:4 | Bb3:3 C4:.5 D4:.5 | F4:2 D4:2 | E4:1.5 D4:.5 Bb3:2 | D4:2 C#4:2',
  },
  /** Some light, from far away. */
  winter: {
    chords: 'F | C/E | Dm | Am | Bb | F/A | Gm | Asus4 A',
    melody: 'C5:3 A4:1 | G4:4 | A4:1.5 G4:.5 F4:2 | E4:4 | D4:1 F4:1 Bb4:2 | A4:2.5 G4:.5 F4:1 | G4:1.5 A4:.5 Bb4:2 | A4:4',
  },
  /** Trains at night: the bass stays where it is and the chords pass over it. */
  iron: {
    chords: 'Dm | Bb/D | Gm/D | Dm | Eb | Gm | A7 | Dm',
    melody: 'D4:1.5 D4:.5 F4:2 | F4:1.5 F4:.5 Bb4:2 | Bb4:1 A4:1 G4:2 | A4:4 | G4:1.5 G4:.5 Bb4:2 | Bb4:1 A4:1 G4:2 | E4:1.5 F4:.5 G4:1 E4:1 | D4:4',
  },
  /** A lament that sinks from the fourth step to the fifth below. */
  night: {
    chords: 'Gm | Dm/F | Eb | Bb/D | Cm | Gm/Bb | Asus4 | A',
    melody: 'D5:3 Bb4:1 | A4:4 | G4:1.5 A4:.5 Bb4:2 | F4:4 | Eb4:1 F4:1 G4:2 | G4:1.5 F4:.5 D4:2 | D4:2 E4:2 | E4:2 C#4:2',
  },
  /** Written at home. It ends with a question. */
  letter: {
    chords: 'Bb | F/A | Gm | Dm | Bb | C | Am | Dm',
    melody: 'F4:3 D4:1 | A4:1.5 G4:.5 F4:2 | D4:3 Bb3:1 | A3:4 | D4:1 F4:1 Bb4:2 | G4:3 E4:1 | E4:1 A4:1 C5:2 | A4:4',
  },
  /** Everybody gets up again. */
  vow: {
    chords: 'Dm | F | C | Gm | Dm | Bb | Asus4 | A',
    melody: 'A4:2 D4:1 E4:1 | F4:3 G4:.5 A4:.5 | G4:2 E4:2 | D4:4 | A4:2 D4:1 E4:1 | F4:1.5 G4:.5 Bb4:2 | A4:2 E4:2 | E4:2 C#4:2',
  },

  /* ---------- For the battles. The melody is for low brass, and only high tension brings it in. ---------- */

  siege: {
    chords: 'Dm | Dm | Bb/D | Bb/D | Gm/D | Gm/D | A | A7',
    melody: 'D3:1.5 E3:.25 F3:.25 A3:2 | r:4 | F3:1.5 G3:.25 A3:.25 Bb3:2 | r:4 | Bb3:2 G3:2 | r:4 | A3:1 C#4:1 E4:2 | E4:3 r:1',
  },
  assault: {
    chords: 'Dm | Dm/F | Gm | A | Bb | Gm | Em7b5 | A7',
    melody: 'D4:1.5 E4:.25 F4:.25 D4:2 | A3:3 r:1 | Bb3:1.5 C4:.25 D4:.25 Bb3:2 | C#4:2 E4:2 | F4:1.5 Eb4:.25 D4:.25 Bb3:2 | D4:3 r:1 | E4:2 D4:2 | C#4:4',
  },
  smoke: {
    chords: 'Dm | Eb/D | Dm | Eb/D | Cm/Eb | Gm/D | Asus4 | A',
    melody: 'r:4 | Bb3:3 G3:1 | A3:4 | G3:2 Bb3:2 | C4:4 | Bb3:2 G3:2 | A3:4 | r:4',
  },
  relent: {
    chords: 'Bb | C | Dm | Dm/C | Gm | Dm/F | Asus4 | A7',
    melody: 'D4:2 F4:2 | E4:4 | D4:1.5 E4:.25 F4:.25 A4:2 | A4:3 r:1 | G4:2 D4:2 | A3:4 | D4:4 | C#4:3 r:1',
  },
} as const satisfies Readonly<Record<string, Section>>;

export type SectionName = keyof typeof sections;

/* ---------- Who plays what ---------- */

export type LayerName = 'bed' | 'bass' | 'melody' | 'piano' | 'brass' | 'drums' | 'pulse' | 'clock' | 'snare' | 'high';

/**
 * Where each group sits: how much of it goes into the reverb, and for the strings, between which pitches the filter
 * opens and closes over a section. Treble that comes and goes is what makes them breathe.
 */
export const seats: Readonly<Record<LayerName, { readonly far: number; readonly treble?: readonly [closed: number, open: number] }>> = {
  bed: { far: 0.42, treble: [900, 2700] },
  bass: { far: 0.2, treble: [450, 1100] },
  melody: { far: 0.38 },
  piano: { far: 0.5 },
  brass: { far: 0.55 },
  drums: { far: 0.45 },
  pulse: { far: 0.16 },
  clock: { far: 0.12 },
  snare: { far: 0.35 },
  high: { far: 0.4, treble: [1300, 2600] },
};

export interface Voice {
  readonly by: InstrumentName;
  readonly loud: number;
  /** Octaves up or down from what is written. */
  readonly octave?: number;
}

export interface Arrangement {
  /** From 0, almost nothing, to 3, everybody. */
  readonly energy: number;
  /** The chords in the strings: in the middle, or above a low melody. `breathe` begins every bar anew. */
  readonly bed: { readonly loud: number; readonly above?: boolean; readonly breathe?: boolean };
  /** The melody, or the first half of it when somebody else answers with the second. */
  readonly melody?: Voice;
  readonly answer?: Voice;
  /** Broken chords. */
  readonly piano?: { readonly pattern: keyof typeof pianoPatterns; readonly loud: number };
  readonly drums?: keyof typeof drumPatterns;
  /** Muted brass that swells up to the first beat of these bars, counted from 1. */
  readonly swells?: readonly number[];
}

/** Eight steps to a bar: which tone of the chord, counted from the lowest, or a rest. */
export const pianoPatterns = {
  rain: '0 . 2 . 3 . 1 .',
  walk: '0 2 3 4 5 4 3 2',
  drops: '. . 4 . . 3 . .',
  toll: '0 . . . 3 . . .',
} as const;

/**
 * Sixteen steps to a bar, and as many bars as there are, over and over: `X` loud, `x` softer, `o` hardly there.
 * A kettledrum plays the root of the chord, or the fifth with `5`.
 */
export const drumPatterns = {
  heart: [{ by: 'timpani', bars: ['X..o............', '................'] }],
  distant: [
    { by: 'bigDrum', bars: ['x...............', '................', '........o.......', '................'] },
  ],
  column: [
    { by: 'timpani', bars: ['X.......5.......', 'x...........o.o.'] },
    { by: 'snare', bars: ['................', 'o...o.ooo...o.oo', '................', 'o...o.ooo.oooooo'] },
  ],
  watch: [
    { by: 'snare', bars: ['x.......o.oo....', 'o...............', 'x.......o.oo....', 'o.......oooooooo'] },
    { by: 'bigDrum', bars: ['x...............', '................'] },
  ],
  field: [
    { by: 'timpani', bars: ['X.....x.X.......', 'x.....x.5...x...'] },
    { by: 'bigDrum', bars: ['X...............', '................', 'x...............', '........x.......'] },
  ],
} as const satisfies Readonly<Record<string, readonly { readonly by: InstrumentName; readonly bars: readonly string[] }[]>>;

export const arrangements = {
  opening: { energy: 1, bed: { loud: 0.5 }, melody: { by: 'cello', loud: 0.62 }, answer: { by: 'cello', loud: 0.7 }, drums: 'distant', swells: [5] },
  solo: { energy: 1, bed: { loud: 0.46 }, melody: { by: 'cello', loud: 0.6 } },
  low: { energy: 1, bed: { loud: 0.36, above: true }, melody: { by: 'cello', loud: 0.7, octave: -1 }, drums: 'heart' },
  alone: { energy: 0, bed: { loud: 0.3 }, melody: { by: 'piano', loud: 0.85 }, piano: { pattern: 'toll', loud: 0.26 } },
  snowfall: { energy: 0, bed: { loud: 0.4, breathe: true }, piano: { pattern: 'rain', loud: 0.3 } },
  plain: { energy: 0, bed: { loud: 0.52, breathe: true }, piano: { pattern: 'drops', loud: 0.24 } },
  duet: { energy: 1, bed: { loud: 0.42 }, melody: { by: 'piano', loud: 0.85 }, answer: { by: 'cello', loud: 0.6 }, piano: { pattern: 'toll', loud: 0.2 } },
  river: { energy: 1, bed: { loud: 0.4 }, melody: { by: 'cello', loud: 0.55 }, piano: { pattern: 'walk', loud: 0.2 } },
  horns: { energy: 2, bed: { loud: 0.55 }, melody: { by: 'horn', loud: 0.5 }, answer: { by: 'cello', loud: 0.6 }, drums: 'heart', swells: [5] },
  full: { energy: 3, bed: { loud: 0.6 }, melody: { by: 'strings', loud: 0.42 }, answer: { by: 'horn', loud: 0.55 }, drums: 'heart', swells: [3, 7] },
  clouds: { energy: 2, bed: { loud: 0.55, breathe: true }, drums: 'distant', swells: [3, 5, 8] },
  marching: { energy: 2, bed: { loud: 0.5 }, melody: { by: 'horn', loud: 0.5, octave: -1 }, drums: 'column' },
  sentry: { energy: 1, bed: { loud: 0.5, breathe: true }, drums: 'watch', piano: { pattern: 'drops', loud: 0.2 } },
  front: { energy: 3, bed: { loud: 0.6 }, melody: { by: 'cello', loud: 0.62, octave: -1 }, answer: { by: 'horn', loud: 0.55 }, drums: 'field', swells: [5, 8] },
} as const satisfies Readonly<Record<string, Arrangement>>;

export type ArrangementName = keyof typeof arrangements;

/* ---------- What plays on which screen ---------- */

/** A volume, or points of [tension, volume] for the battles. */
export type Volume = number | readonly (readonly [tension: number, volume: number])[];

export interface Program {
  /** Beats in a minute. */
  readonly tempo: number;
  readonly sections: readonly SectionName[];
  /** Battles have an arrangement of their own, in which the tension decides who is heard. */
  readonly arrangements: readonly ArrangementName[];
  /** How it begins, when it begins from silence. */
  readonly first?: readonly [SectionName, ArrangementName];
  /** The theme comes back after so many other sections, at least and at most. */
  readonly theme?: readonly [number, number];
  readonly layers: Readonly<Partial<Record<LayerName, Volume>>>;
}

export const programs = {
  title: {
    tempo: 57,
    sections: ['theme', 'steppe', 'winter', 'letter', 'night'],
    arrangements: ['solo', 'horns', 'full', 'alone', 'duet', 'low'],
    first: ['theme', 'opening'],
    theme: [1, 2],
    layers: { bed: 0.9, bass: 0.95, melody: 1.2, piano: 1.8, brass: 0.8, drums: 0.9 },
  },
  campaign: {
    tempo: 60,
    sections: ['theme', 'steppe', 'winter', 'iron', 'night', 'letter'],
    arrangements: ['solo', 'low', 'alone', 'snowfall', 'plain', 'duet', 'river', 'clouds', 'horns'],
    theme: [3, 6],
    layers: { bed: 0.85, bass: 0.85, melody: 1.05, piano: 1.8, brass: 0.6, drums: 0.65 },
  },
  war: {
    tempo: 64,
    sections: ['theme', 'steppe', 'iron', 'night', 'vow', 'winter'],
    arrangements: ['solo', 'low', 'river', 'clouds', 'marching', 'sentry', 'front', 'plain', 'horns'],
    theme: [3, 6],
    layers: { bed: 0.85, bass: 0.95, melody: 1, piano: 1.6, brass: 0.8, drums: 0.9 },
  },
  battle: {
    tempo: 93,
    sections: ['siege', 'assault', 'smoke', 'relent'],
    arrangements: [],
    layers: {
      bed: [[0, 0.6], [1, 0.45]],
      bass: [[0, 0.5], [1, 0.62]],
      pulse: [[0, 0.2], [0.3, 0.38], [1, 0.72]],
      clock: [[0.1, 0], [0.3, 0.55], [1, 0.75]],
      drums: [[0, 0.22], [0.5, 0.48], [1, 0.75]],
      snare: [[0.3, 0], [0.55, 0.45], [1, 0.9]],
      high: [[0.5, 0], [0.75, 0.35], [1, 0.6]],
      brass: [[0.45, 0], [0.7, 0.42], [1, 0.75]],
    },
  },
} as const satisfies Readonly<Record<string, Program>>;

export type ProgramName = keyof typeof programs;

/** Where the music goes from D minor, in half tones: G, A, C and E minor. It moves on after a few sections. */
export const keys = [0, 5, -5, -2, 2] as const;
export const sectionsInAKey = [4, 6] as const;

/** The figures of the battle, eight steps to a bar: `1` is the root, `5` the fifth, `3` the third, `8` the octave. */
export const pulses = ['1 1 5 1 1 5 1 3', '1 1 1 5 1 1 3 5', '1 5 1 1 8 1 5 1'] as const;
/** What is played louder in them: three, three and two. */
export const accents = [1, 0.62, 0.7, 0.95, 0.62, 0.7, 0.9, 0.66] as const;

export const battleDrums = {
  /** Kettledrums, as above. */
  drums: ['X.......o.x.....', 'X.......o.x...o.', 'X.......o.x.....', 'X...o.x.X.x.5.5.'],
  snare: ['x..ox..ox.ooxooo', 'x..ox..oxoooxoxo', 'x..ox..ox.ooxooo', 'x..ox..oxooxoooo'],
  clock: ['x.o.x.o.x.o.x.o.'],
} as const;

/* ---------- Short pieces for one moment ---------- */

export interface Sting {
  readonly tempo: number;
  readonly parts: readonly { readonly by: InstrumentName; readonly loud: number; readonly line: string }[];
  /** Beats on which a roll of the kettledrum arrives, and its note. */
  readonly rolls?: readonly (readonly [beat: number, note: string])[];
}

export const stings = {
  /** The theme in major, up to the octave. */
  victory: {
    tempo: 100,
    rolls: [[8, 'D3']],
    parts: [
      { by: 'brass', loud: 0.72, line: 'D4:1.5 E4:.25 F#4:.25 A4:2 Bb4:1.5 A4:.5 C5:2 D5:5' },
      { by: 'brass', loud: 0.42, line: 'D3+A3:4 Bb2+F3+D4:2 C3+G3+E4:2 D3+A3+F#4:5' },
      { by: 'strings', loud: 0.5, line: 'F#4+A4:4 F4+Bb4:2 G4+C5:2 A4+D5:5' },
      { by: 'strings', loud: 0.6, line: 'D2:4 Bb1:2 C2:2 D2:5' },
      { by: 'timpani', loud: 0.7, line: 'D3:1.5 A2:.5 D3:2 Bb2:2 C3:2 D3:5' },
      { by: 'snare', loud: 0.3, line: 'r:1.5 D4:.25 D4:.25 D4:2 r:2 D4:.5 D4:.25 D4:.25 D4:.25 D4:.25 D4:.25 D4:.25 D4:5' },
      { by: 'bigDrum', loud: 0.8, line: 'D2:8 D2:5' },
    ],
  },
  /** The theme once more, on its way down. */
  defeat: {
    tempo: 66,
    parts: [
      { by: 'cello', loud: 0.75, line: 'D4:1.5 E4:.25 F4:.25 A4:2 G4:1.5 F4:.5 E4:2 D4:4' },
      { by: 'horn', loud: 0.4, line: 'A3+D4:4 G3+D4:2 A3+C#4:2 F3+A3:4' },
      { by: 'strings', loud: 0.42, line: 'D3+F3:4 Bb2+G3:2 A2+E3:2 D3+A3:4' },
      { by: 'strings', loud: 0.5, line: 'D2:4 G1:2 A1:2 D2:4' },
      { by: 'bell', loud: 0.45, line: 'D3:8 D3:4' },
      { by: 'bigDrum', loud: 0.75, line: 'D2:4 D2:4 D2:4' },
    ],
  },
  battleWon: {
    tempo: 104,
    rolls: [[3, 'D3']],
    parts: [
      { by: 'brass', loud: 0.6, line: 'D4:.75 E4:.125 F#4:.125 A4:1 Bb4:.5 C5:.5 D5:3' },
      { by: 'brass', loud: 0.36, line: 'D3+A3:2 Bb2+F3+D4:.5 C3+G3+E4:.5 D3+A3+F#4:3' },
      { by: 'strings', loud: 0.42, line: 'F#4+A4:2 F4+Bb4:.5 G4+C5:.5 A4+D5:3' },
      { by: 'strings', loud: 0.5, line: 'D2:2 Bb1:.5 C2:.5 D2:3' },
      { by: 'timpani', loud: 0.65, line: 'D3:2 Bb2:.5 C3:.5 D3:3' },
      { by: 'bigDrum', loud: 0.6, line: 'D2:3 D2:3' },
    ],
  },
  battleLost: {
    tempo: 72,
    parts: [
      { by: 'horn', loud: 0.55, line: 'A3:.75 G3:.125 F3:.125 A3:1 G3:.5 F3:.5 D3:3' },
      { by: 'cello', loud: 0.45, line: 'D3:2 Bb2:.5 A2:.5 D3:3' },
      { by: 'strings', loud: 0.42, line: 'A3+D4+F4:2 G3+D4:.5 A3+C#4:.5 A3+D4:3' },
      { by: 'strings', loud: 0.45, line: 'D2:2 G1:.5 A1:.5 D2:3' },
      { by: 'timpani', loud: 0.6, line: 'D3:2 r:1 D3:3' },
      { by: 'bigDrum', loud: 0.7, line: 'D2:3 D2:3' },
    ],
  },
} as const satisfies Readonly<Record<string, Sting>>;
