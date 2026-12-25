import {
  accents, arrangements, battleDrums, drumPatterns, keys, pianoPatterns, programs, pulses, sections, sectionsInAKey, stings,
  type Arrangement, type ArrangementName, type LayerName, type Program, type ProgramName, type SectionName, type Sting, type Voice,
} from '../../data/music';
import { seeded } from './dsp';
import type { InstrumentName } from './instruments';
import { BEATS_IN_BAR, chordOf, leadVoices, noteNumber, readChords, readLine, type Chord, type Placed, type Voicing } from './theory';

/*
 * Writes the music while it plays, a section at a time: which one comes next, in which key, for which players, and
 * every single note of it. It knows nothing about the browser, so the tests can listen to hours of it in a second.
 */

export interface Note {
  /** Seconds from the start of the passage, and how long it is held. */
  readonly at: number;
  readonly length: number;
  readonly by: InstrumentName;
  readonly note: number;
  readonly loud: number;
  readonly layer: LayerName;
  /** Seconds to come in and to go. */
  readonly rise: number;
  readonly fall: number;
  /** Starts this many seconds into the tone, when there is no time for all of a roll. */
  readonly skip?: number;
}

export interface Passage {
  readonly section: SectionName | 'still';
  readonly arrangement: ArrangementName | 'battle' | 'still';
  readonly key: number;
  readonly seconds: number;
  /** In the order in which they begin. */
  readonly notes: readonly Note[];
  /** When each beat falls. */
  readonly beats: readonly number[];
  /** What the notes should fit, for the tests. */
  readonly chords: readonly { readonly chord: Chord; readonly at: number; readonly until: number }[];
}

/** A passage before anybody has written its notes. */
interface Plan {
  readonly section: Passage['section'];
  readonly arrangement: Passage['arrangement'];
  readonly chords: readonly Placed[];
  readonly beats: number;
  /** Beats before the section itself begins. */
  readonly lead: number;
}

export interface Composer {
  /** The next passage. The program may change from one to the next, as when war breaks out. */
  next(program: ProgramName): Passage;
}

const STEPS_IN_BAR = 16;
/** Beats until the second half of a melody. */
const HALF = 16;
const PATTERN_LOUD: Readonly<Record<string, number>> = { X: 1, x: 0.66, o: 0.36, 5: 0.7 };
/** The middle of the three upper voices: under the melody, or above one that is low. */
const MIDDLE = 58;
const ABOVE = 66;
/** Seconds until a swell and a roll are at their loudest, as they are played in instruments.ts. */
export const SWELL_PEAK = 2.9;
export const ROLL_PEAK = 3;

const mod = (n: number): number => ((n % 12) + 12) % 12;
/** The lowest note from `low` on with this pitch. */
const atLeast = (low: number, pitch: number): number => low + mod(pitch - low);

/** After the open chord on the fifth step, only home will do, or the chord that pretends to be. */
export const follows = (last: Chord | null, first: Chord): boolean =>
  last === null || last.leading === null || mod(first.tones[0]! - last.leading) === 1 || mod(first.tones[0]! - last.leading) === 9;

/** Where the beats fall. A good player breathes, and takes a little time before something new. */
function timeline(beats: number, tempo: number, free: boolean, random: () => number): { times: number[]; time: (beat: number) => number } {
  const times = [0];
  const sway = random() * 7;
  for (let i = 0; i < beats + 1; i++) {
    const late = free ? Math.max(0, i - (beats - 3)) * 0.045 : 0;
    times.push(times[i]! + (60 / tempo) * (1 + (free ? 0.018 * Math.sin(i * 0.55 + sway) : 0) + Math.min(late, 0.1)));
  }
  return {
    times: times.slice(0, beats),
    time(beat) {
      const whole = Math.min(Math.floor(beat), beats);
      return times[whole]! + (times[whole + 1]! - times[whole]!) * (beat - whole);
    },
  };
}

export function createComposer(seed: number): Composer {
  const random = seeded(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  let recent: SectionName[] = [];
  let played: ArrangementName[] = [];
  let sinceTheme = 0;
  let key: number = keys[0];
  let left = sectionsInAKey[1] as number;
  let last: { chord: Chord; voicing: Voicing } | null = null;
  let begun = false;

  function nextSection(program: Program): SectionName {
    const [least, most] = program.theme ?? [Infinity, Infinity];
    if (sinceTheme >= most || (sinceTheme >= least && random() < 0.4)) return 'theme';
    const fit = (name: SectionName) => follows(last?.chord ?? null, readChords(sections[name].chords, key)[0]!.chord);
    const free = program.sections.filter((name) => name !== 'theme' && fit(name));
    // What was played last comes back as late as possible.
    for (let back = program.sections.length >> 1; back > 0; back--) {
      const fresh = free.filter((name) => !recent.slice(-back).includes(name));
      if (fresh.length > 0) return pick(fresh);
    }
    return 'theme';
  }

  function nextArrangement(program: Program, section: SectionName): ArrangementName {
    const energy = (name: ArrangementName) => arrangements[name].energy;
    const [before, then] = [played.at(-1), played.at(-2)];
    const loudLately = (before ? energy(before) : 0) + (then ? energy(then) : 0) >= 4;
    // Nobody would know the theme without its melody.
    const able = program.arrangements.filter((name) => name !== before && (section !== 'theme' || 'melody' in arrangements[name]));
    const fit = able.filter((name) => name !== then
      && (!before || Math.abs(energy(name) - energy(before)) <= 2) && (!loudLately || energy(name) <= 1));
    return pick(fit.length > 0 ? fit : able);
  }

  return {
    next(name) {
      const program: Program = programs[name];
      const battle = program.arrangements.length === 0;
      let passage: Plan;
      if (left === 0 && !battle) {
        // A quiet place between two keys: home for a moment, then the door to the next one.
        const from = key;
        key = pick(keys.filter((each) => each !== key));
        left = sectionsInAKey[0] + Math.floor(random() * (sectionsInAKey[1] - sectionsInAKey[0] + 1));
        const door = readChords('Asus4 | A', key).map((placed) => ({ ...placed, at: placed.at + 8 }));
        passage = { section: 'still', arrangement: 'still', beats: 16, lead: 0, chords: [{ chord: chordOf('Dm', from), at: 0, beats: 8 }, ...door] };
      } else {
        left -= battle ? 0 : 1;
        const [section, set] = !begun && program.first ? program.first : [nextSection(program), null];
        const arrangement = battle ? 'battle' : (set ?? nextArrangement(program, section));
        sinceTheme = section === 'theme' ? 0 : sinceTheme + 1;
        recent = [...recent, section].slice(-3);
        if (arrangement !== 'battle') played = [...played, arrangement].slice(-2);
        // Out of silence, the strings and a drum open the door first.
        const lead = begun || battle ? 0 : BEATS_IN_BAR;
        const chords = readChords(sections[section].chords, key)
          .map(({ chord, at, beats }, i) => (i === 0 ? { chord, at, beats: beats + lead } : { chord, at: at + lead, beats }));
        let beats = chords.at(-1)!.at + chords.at(-1)!.beats;
        // At home, one may stay a little longer.
        if (!battle && chords.at(-1)!.chord.leading === null && random() < 0.6) {
          chords[chords.length - 1] = { ...chords.at(-1)!, beats: chords.at(-1)!.beats + BEATS_IN_BAR };
          beats += BEATS_IN_BAR;
        }
        passage = { section, arrangement, chords, beats, lead };
      }
      begun = true;
      const tempo = program.tempo * (battle ? 1 : 0.97 + random() * 0.06);
      const written = write(passage, key, tempo, random, last?.voicing ?? null);
      last = { chord: passage.chords.at(-1)!.chord, voicing: written.voicing };
      return written.passage;
    },
  };
}

function write(
  { section, arrangement, chords, beats, lead }: Plan,
  key: number, tempo: number, random: () => number, before: Voicing | null,
): { passage: Passage; voicing: Voicing } {
  const battle = arrangement === 'battle';
  const plan: Arrangement | null = arrangement === 'battle' ? null
    : arrangement === 'still' ? { energy: 0, bed: { loud: 0.4 }, piano: { pattern: 'drops', loud: 0.26 }, drums: 'distant' } : arrangements[arrangement];
  const { times, time } = timeline(beats, tempo, !battle, random);
  const seconds = time(beats);
  const middle = plan?.bed.above ? ABOVE : MIDDLE;
  const voicings = leadVoices(chords, middle, Math.floor(random() * 1e9), before && Math.abs(before[2]! - middle) < 8 ? before : null);
  const notes: Note[] = [];
  /** A phrase grows until its sixth bar and then lets go. */
  const shape = (beat: number) => (battle ? 0.9 : 0.6) + (battle ? 0.12 : 0.44) * Math.sin(Math.min(beat / (beats * 1.18), 1) * Math.PI);
  /** From one beat to another. `loose` is how far from the beat a player may be, in seconds. */
  const add = (layer: LayerName, by: InstrumentName, note: number, from: number, to: number, loud: number, rise: number, fall: number, loose = 0): void => {
    const at = Math.max(time(from) + (random() - 0.5) * 2 * loose, 0);
    notes.push({ at, length: Math.max(time(to) - at, 0.05), by, note, loud: loud * (0.93 + random() * 0.14) * shape(from), layer, rise, fall });
  };
  const chordAt = (beat: number): Placed => chords.findLast(({ at }) => at <= beat + 1e-6)!;

  /* The chords in the strings. A tone that stays is held, as players would. */
  const bed = plan?.bed ?? { loud: 0.42 };
  const early = (0.17 * tempo) / 60;
  for (let voice = 0; voice < 4; voice++) {
    let from = 0;
    chords.forEach((placed, i) => {
      const note = voicings[i]![voice]!;
      const end = placed.at + placed.beats;
      if (!bed.breathe && voicings[i + 1]?.[voice] === note) return;
      const loud = bed.loud * [1, 0.86, 0.8, 0.86][voice]!;
      const layer = voice === 0 ? 'bass' : 'bed';
      // Slow bows begin a little early and end a little late, or there would be a hole between two chords.
      const [begin, stop] = [Math.max(from - early, 0), Math.min(end + early / 2, beats)];
      add(layer, 'strings', note, begin, stop, loud, bed.breathe ? 0.8 : 0.5, bed.breathe ? 1.1 : 0.8, 0.04);
      // The double basses, an octave below the cellos
      if (voice === 0 && note >= 38) add(layer, 'strings', note - 12, begin, stop, loud * 0.55, 0.6, 0.9, 0.04);
      from = end;
    });
  }

  /* The melody, and who takes over. */
  const line = section === 'still' ? [] : readLine(sections[section].melody, key).map((tune) => ({ ...tune, at: tune.at + lead }));
  const sing = ({ by, loud, octave = 0 }: Voice, layer: LayerName, from: number, to: number): void => {
    for (const tune of line) {
      if (tune.at < from || tune.at >= to) continue;
      for (const note of tune.notes) {
        const struck = by === 'piano';
        // Long notes and high notes carry the phrase.
        const weight = 0.9 + 0.06 * Math.min(tune.beats, 3) + (note - 65) * 0.006;
        const end = tune.at + tune.beats + (struck ? 1 : 0.08);
        add(layer, by, note + 12 * octave, tune.at, Math.min(end, beats), loud * weight, struck ? 0.002 : tune.beats < 1 ? 0.04 : 0.07, struck ? 0.5 : 0.22, battle ? 0.006 : 0.014);
      }
    }
  };
  if (plan?.melody) sing(plan.melody, 'melody', 0, plan.answer ? HALF + lead : Infinity);
  if (plan?.answer) sing(plan.answer, 'melody', HALF + lead, Infinity);

  /* Broken chords on the piano. */
  if (plan?.piano) {
    const steps = pianoPatterns[plan.piano.pattern].split(' ');
    for (let step = 0; step < beats * 2; step++) {
      const which = steps[step % steps.length]!;
      const beat = step / 2;
      // Now and then a finger rests.
      if (which === '.' || (step % steps.length > 0 && random() < 0.16)) continue;
      const { chord, at, beats: long } = chordAt(beat);
      let note = atLeast(57, chord.tones[0]!);
      const ladder = Array.from({ length: 7 }, () => {
        const here = note;
        do note++; while (!chord.tones.includes(mod(note)));
        return here;
      });
      const accent = step % 8 === 0 ? 1.1 : step % 2 === 0 ? 0.95 : 0.8;
      add('piano', 'piano', ladder[Number(which)]!, beat, Math.min(at + long, beat + 5), plan.piano.loud * accent, 0.002, 0.45, 0.016);
    }
  }

  /** One bar of a drum pattern. */
  const beatDrums = (layer: LayerName, by: InstrumentName, pattern: string, bar: number, loud: number): void => {
    [...pattern].forEach((sign, step) => {
      if (sign === '.') return;
      const beat = (bar + step / STEPS_IN_BAR) * BEATS_IN_BAR;
      const { chord } = chordAt(beat);
      const fifth = chord.tones[2]!;
      const note = by === 'timpani' ? atLeast(38, sign === '5' ? fifth : chord.bass) : by === 'bigDrum' ? 36 : Math.floor(random() * 4);
      add(layer, by, note, beat, beat + (by === 'timpani' ? 4 : 3), loud * PATTERN_LOUD[sign]!, 0.001, 0.4, battle ? 0.004 : 0.009);
    });
  };
  const bars = beats / BEATS_IN_BAR;
  if (plan?.drums) {
    for (const { by, bars: patterns } of drumPatterns[plan.drums]) {
      for (let bar = 0; bar < bars; bar++) beatDrums('drums', by, patterns[bar % patterns.length]!, bar, by === 'snare' ? 0.5 : 0.6);
    }
  }

  /** Brass that grows towards a bar. It keeps to tones that fit as long as it sounds. */
  const swell = (layer: LayerName, bar: number, loud: number): void => {
    const peak = time((bar - 1) * BEATS_IN_BAR);
    const at = peak - SWELL_PEAK;
    if (at < 0) return;
    const meant = chords.filter((each) => time(each.at) < peak - 0.05 && time(each.at + each.beats) > at);
    const voicing = voicings[chords.indexOf(meant.at(-1)!)]!;
    for (const note of voicing.slice(1).filter((each) => meant.every(({ chord }) => chord.tones.includes(mod(each)))).slice(0, 2)) {
      notes.push({ at, length: SWELL_PEAK, by: 'swell', note, loud: loud * (0.92 + random() * 0.16), layer, rise: 0.02, fall: 0.5 });
    }
  };
  for (const bar of plan?.swells ?? []) swell('brass', bar + lead / BEATS_IN_BAR, 0.5);
  if (lead > 0) {
    const peak = time(lead);
    notes.push({ at: Math.max(peak - ROLL_PEAK, 0), length: Math.min(ROLL_PEAK, peak), skip: Math.max(ROLL_PEAK - peak, 0), by: 'timpaniRoll', note: atLeast(38, chords[0]!.chord.bass), loud: 0.3, layer: 'drums', rise: 0.3, fall: 1 });
  }

  /* The battle: everybody plays all the time, and the tension decides who is heard. */
  if (battle) {
    const pulse = pick(pulses, random).split(' ');
    for (let step = 0; step < beats * 2; step++) {
      const beat = step / 2;
      const { chord, at } = chordAt(beat);
      const root = voicings[chords.findIndex((each) => each.at === at)]![0]!;
      const above = [root];
      for (let note = root + 1; above.length < 3; note++) if (chord.tones.includes(mod(note)) && mod(note) !== mod(root)) above.push(note);
      const note = { 1: root, 3: above[1]!, 5: above[2]!, 8: root + 12 }[pulse[step % 8]!]!;
      const loud = 0.66 * accents[step % 8]!;
      add('pulse', 'staccato', note, beat, beat + 0.5, loud, 0.002, 0.12, 0.007);
      add('pulse', 'staccato', note + 12, beat, beat + 0.5, loud * 0.62, 0.002, 0.12, 0.009);
    }
    for (let bar = 0; bar < bars; bar++) {
      for (const [layer, by, loud] of [['drums', 'timpani', 0.62], ['snare', 'snare', 0.72], ['clock', 'tick', 0.8]] as const) {
        const patterns = battleDrums[layer];
        beatDrums(layer, by, patterns[bar % patterns.length]!, bar, loud);
      }
      if (bar % 4 === 0) add('drums', 'bigDrum', 36, bar * BEATS_IN_BAR, bar * BEATS_IN_BAR + 4, 0.6, 0.001, 0.4);
    }
    chords.forEach((placed, i) => {
      for (const voice of [2, 3]) {
        add('high', 'tremolo', voicings[i]![voice]! + 12, placed.at, placed.at + placed.beats, voice === 3 ? 0.4 : 0.3, 0.9, 0.35);
      }
    });
    sing({ by: 'brass', loud: 0.5 }, 'brass', 0, Infinity);
    sing({ by: 'horn', loud: 0.34, octave: -1 }, 'brass', 0, Infinity);
    swell('high', 5, 0.42);
    swell('high', 8, 0.42);
  }

  return {
    passage: {
      section, arrangement, key, seconds, beats: times, notes: notes.sort((a, b) => a.at - b.at),
      chords: chords.map(({ chord, at, beats: long }) => ({ chord, at: time(at), until: time(at + long) })),
    },
    voicing: voicings.at(-1)!,
  };
}

const pick = <T>(list: readonly T[], random: () => number): T => list[Math.floor(random() * list.length)]!;

/** A short piece from data/music.ts, ready to be played. */
export function writeSting(name: keyof typeof stings): { readonly notes: readonly Note[]; readonly seconds: number } {
  const { tempo, parts, rolls = [] }: Sting = stings[name];
  const beat = 60 / tempo;
  const notes = parts.flatMap(({ by, loud, line }) => {
    const struck = !['brass', 'horn', 'strings', 'cello'].includes(by);
    return readLine(line).flatMap(({ at, beats, notes: chord }) => chord.map((note): Note => ({
      at: at * beat, length: beats * beat * (struck ? 1.5 : 0.97), by, note: by === 'snare' ? Math.round(at * 4) % 4 : note, loud, layer: 'melody',
      rise: struck ? 0.001 : by === 'strings' ? 0.12 : 0.03, fall: beats >= 3 ? 1.1 : 0.16,
    })));
  });
  for (const [at, note] of rolls) {
    const peak = at * beat;
    notes.push({
      at: Math.max(peak - ROLL_PEAK, 0), length: Math.min(ROLL_PEAK, peak), skip: Math.max(ROLL_PEAK - peak, 0),
      by: 'timpaniRoll', note: noteNumber(note), loud: 0.6, layer: 'melody', rise: 0.05, fall: 0.8,
    });
  }
  return { notes: notes.sort((a, b) => a.at - b.at), seconds: Math.max(...notes.map(({ at, length }) => at + length)) };
}
