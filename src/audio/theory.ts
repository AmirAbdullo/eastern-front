import { seeded } from './dsp';

/* Notes, chords and how voices move from one to the next. Notes are numbers as in MIDI: 60 is the C in the middle. */

export interface Chord {
  readonly name: string;
  /** Which of the twelve pitches belong to it, from the root. */
  readonly tones: readonly number[];
  readonly bass: number;
  /** Tones it is not itself without: the third, or what stands in for it, and the seventh. */
  readonly needed: readonly number[];
  /** Half a step below the tonic: it wants to go up, and nobody doubles it. */
  readonly leading: number | null;
}

/** A chord with its place in the section, in beats. */
export interface Placed {
  readonly chord: Chord;
  readonly at: number;
  readonly beats: number;
}

export interface Tune {
  readonly at: number;
  readonly beats: number;
  /** Empty for a rest. */
  readonly notes: readonly number[];
}

export const BEATS_IN_BAR = 4;
const PITCHES: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const KINDS: Readonly<Record<string, readonly number[]>> = {
  '': [0, 4, 7], m: [0, 3, 7], sus4: [0, 5, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], m7b5: [0, 3, 6, 10],
};
const mod = (n: number): number => ((n % 12) + 12) % 12;

function pitchClass(name: string): number {
  const [, letter = '', sign = ''] = /^([A-G])([#b]?)$/.exec(name) ?? [];
  if (letter === '') throw new Error(`No such pitch: ${name}`);
  return mod(PITCHES[letter]! + (sign === '#' ? 1 : sign === 'b' ? -1 : 0));
}

export function noteNumber(name: string): number {
  const [, pitch = '', octave = ''] = /^([A-G][#b]?)(\d)$/.exec(name) ?? [];
  if (pitch === '') throw new Error(`No such note: ${name}`);
  // Cb and B# would be in the wrong octave. The score has neither.
  return pitchClass(pitch) + 12 * (Number(octave) + 1);
}

export function chordOf(name: string, up = 0): Chord {
  const [, root = '', kind = '', bass] = /^([A-G][#b]?)([a-z0-9]*?)(?:\/([A-G][#b]?))?$/.exec(name) ?? [];
  const steps = KINDS[kind];
  if (root === '' || !steps) throw new Error(`No such chord: ${name}`);
  const from = pitchClass(root) + up;
  const tones = steps.map((step) => mod(from + step));
  return {
    name, tones, bass: bass === undefined ? tones[0]! : mod(pitchClass(bass) + up),
    needed: [tones[1]!, ...tones.slice(3)],
    // In minor, only the chord on the fifth step has it.
    leading: root === 'A' && (kind === '' || kind === '7') ? tones[1]! : null,
  };
}

/** The chords of a section, one after the other. */
export function readChords(text: string, up = 0): Placed[] {
  return text.split('|').flatMap((bar, i) => {
    const names = bar.trim().split(/\s+/);
    const beats = BEATS_IN_BAR / names.length;
    return names.map((name, k) => ({ chord: chordOf(name, up), at: i * BEATS_IN_BAR + k * beats, beats }));
  });
}

/** A line of notes. Strokes between bars are only for whoever reads it. */
export function readLine(text: string, up = 0): Tune[] {
  let at = 0;
  return text.replaceAll('|', ' ').trim().split(/\s+/).map((word) => {
    const [names = '', length = ''] = word.split(':');
    const beats = Number(length);
    if (!(beats > 0)) throw new Error(`No length: ${word}`);
    const tune = { at, beats, notes: names === 'r' ? [] : names.split('+').map((name) => noteNumber(name) + up) };
    at += beats;
    return tune;
  });
}

/* ---------- Voices ---------- */

/** From the lowest to the highest. */
export type Voicing = readonly number[];

/** Every way to lay a chord out for three voices between two notes. */
function layouts(chord: Chord, low: number, high: number): Voicing[] {
  const notes: number[] = [];
  for (let note = low; note <= high; note++) if (chord.tones.includes(mod(note))) notes.push(note);
  const found: Voicing[] = [];
  for (const a of notes) {
    for (const b of notes) {
      // Close together, low notes growl.
      if (b - a < (a < 55 ? 5 : 3) || b - a > 12) continue;
      for (const c of notes) {
        if (c - b < 3 || c - b > 10) continue;
        const pitches = [a, b, c].map(mod);
        if (chord.needed.some((tone) => !pitches.includes(tone))) continue;
        if (chord.leading !== null && pitches.filter((pitch) => pitch === chord.leading).length + Number(chord.bass === chord.leading) > 1) continue;
        found.push([a, b, c]);
      }
    }
  }
  return found;
}

/** How much a step from one chord to the next hurts: far jumps, hollow parallels, and tones that want to go elsewhere. */
function strain(from: Voicing, to: Voicing, before: Chord, after: Chord): number {
  let sum = 0;
  for (let i = 1; i < from.length; i++) {
    const move = to[i]! - from[i]!;
    sum += Math.abs(move) + (Math.abs(move) > 4 ? 6 : 0);
    if (before.leading !== null && mod(from[i]!) === before.leading && after.tones.includes(mod(before.leading + 1)) && move !== 1) sum += 12;
    if (before.tones.length > 3 && mod(from[i]!) === before.tones[3] && move !== 0 && (move > 0 || move < -2)) sum += 5;
  }
  sum += parallels(from, to) * 90;
  return sum;
}

/** Two voices that go the same way in fifths or octaves sound like one. */
export function parallels(from: Voicing, to: Voicing): number {
  let count = 0;
  for (let i = 0; i < from.length; i++) {
    for (let k = i + 1; k < from.length; k++) {
      const [was, is] = [mod(from[k]! - from[i]!), mod(to[k]! - to[i]!)];
      const [low, high] = [to[i]! - from[i]!, to[k]! - from[k]!];
      if (was === is && (is === 0 || is === 7) && low * high > 0) count++;
    }
  }
  return count;
}

/** The bass: the octave of each note that is the shortest way from the one before. */
function bassLine(chords: readonly Placed[], before: number | null): number[] {
  const [low, high] = [33, 45];
  let last = before ?? 38;
  return chords.map(({ chord }) => {
    const ways = [];
    for (let note = low; note <= high; note++) if (mod(note) === chord.bass) ways.push(note);
    // A little pull to the middle, or it would end up in a corner.
    const cost = (note: number) => Math.abs(note - last) + 0.3 * Math.abs(note - 39);
    return (last = ways.reduce((best, note) => (cost(note) < cost(best) ? note : best)));
  });
}

/**
 * Lays out the chords of a section for a bass and three voices above it so that each voice moves as little as it can.
 * It looks at the whole section at once. The seed makes it choose differently among ways that are about as good.
 */
export function leadVoices(chords: readonly Placed[], middle: number, seed: number, before: Voicing | null = null): Voicing[] {
  const random = seeded(seed);
  const bass = bassLine(chords, before?.[0] ?? null);
  type Way = { voicing: Voicing; cost: number; from: Way | null };
  let ways: Way[] = [];
  chords.forEach(({ chord }, i) => {
    const next = layouts(chord, middle - 11, middle + 9).filter(([a]) => a! >= bass[i]! + 7).map((upper) => [bass[i]!, ...upper]);
    if (next.length === 0) throw new Error(`No room for ${chord.name}`);
    const last = chords[i - 1]?.chord;
    ways = next.map((voicing) => {
      const place = 0.35 * Math.abs((voicing[1]! + voicing[2]! + voicing[3]!) / 3 - middle) + random() * 3;
      if (!last) return { voicing, cost: place + (before ? strain(before, voicing, chord, chord) : 0), from: null };
      let [best, least]: [Way | null, number] = [null, Infinity];
      for (const way of ways) {
        const cost = way.cost + strain(way.voicing, voicing, last, chord);
        if (cost < least) [best, least] = [way, cost];
      }
      return { voicing, cost: least + place, from: best };
    });
  });
  const found: Voicing[] = [];
  for (let way: Way | null = ways.reduce((best, each) => (each.cost < best.cost ? each : best)); way; way = way.from) found.unshift(way.voicing);
  return found;
}
