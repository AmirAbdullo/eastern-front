import { describe, expect, it } from 'vitest';
import {
  accents, arrangements, battleDrums, drumPatterns, keys, pianoPatterns, programs, pulses, sections, stings,
  type Program, type ProgramName, type SectionName,
} from '../../data/music';
import { createComposer, follows, writeSting, type Passage } from './composer';
import { instrumentNames } from './instruments';
import { chordOf, leadVoices, noteNumber, parallels, readChords, readLine } from './theory';

const mod = (n: number) => ((n % 12) + 12) % 12;
const names = Object.keys(sections) as SectionName[];
/** D minor, with the C sharp that leads home. The low E flat belongs only to its own chord. */
const SCALE = new Set(['D', 'E', 'F', 'G', 'A', 'Bb', 'C', 'C#'].map((name) => mod(noteNumber(`${name}4`))));
const E_FLAT = 3;

/** Lots of music by one composer. */
function listen(program: ProgramName, seconds: number, seed: number): Passage[] {
  const composer = createComposer(seed);
  const heard: Passage[] = [];
  for (let time = 0; time < seconds; time += heard.at(-1)!.seconds) heard.push(composer.next(program));
  return heard;
}

describe('names of notes and chords', () => {
  it('are read as musicians read them', () => {
    expect(noteNumber('C4')).toBe(60);
    expect(noteNumber('Bb1')).toBe(34);
    expect(chordOf('Dm/F')).toMatchObject({ tones: [2, 5, 9], bass: 5 });
    expect(chordOf('A7', 5)).toMatchObject({ tones: [2, 6, 9, 0], bass: 2, leading: 6 });
    expect(readLine('D4:1.5 r:.5 | D4+F4:2')).toEqual([
      { at: 0, beats: 1.5, notes: [62] }, { at: 1.5, beats: 0.5, notes: [] }, { at: 2, beats: 2, notes: [62, 65] },
    ]);
    for (const wrong of ['H4', 'D']) expect(() => noteNumber(wrong)).toThrow();
    expect(() => chordOf('Dmajor')).toThrow();
    expect(() => readLine('D4')).toThrow();
  });
});

describe.each(names)('the section %s', (name) => {
  const { chords, melody } = sections[name];
  const placed = readChords(chords);

  it('has eight bars, and every bar of the melody is full', () => {
    expect(chords.split('|')).toHaveLength(8);
    expect(melody.split('|')).toHaveLength(8);
    for (const bar of melody.split('|')) expect(readLine(bar).reduce((sum, { beats }) => sum + beats, 0), bar).toBeCloseTo(4);
  });

  it('stays in D minor', () => {
    for (const { chord } of placed) for (const tone of chord.tones) if (tone !== E_FLAT) expect(SCALE, chord.name).toContain(tone);
    for (const { notes } of readLine(melody)) for (const note of notes) if (mod(note) !== E_FLAT) expect(SCALE).toContain(mod(note));
  });

  it('has a melody that fits: what is not in the chord is on its way', () => {
    const line = readLine(melody);
    line.forEach(({ at, notes: [note] }, i) => {
      if (note === undefined) return;
      const { tones } = placed.findLast((each) => each.at <= at)!.chord;
      if (tones.includes(mod(note))) return;
      const next = line[i + 1]?.notes[0];
      const before = line[i - 1]?.notes[0];
      const step = (other = Infinity) => Math.abs(other - note) <= 2;
      if (at % 2 !== 0) {
        expect(step(before) || step(next), `${name} at ${at}`).toBe(true);
        return;
      }
      // On a strong beat it leans on the chord, and has to come to rest a step further.
      expect(step(next), `${name} at ${at}`).toBe(true);
      const goal = placed.findLast((each) => each.at <= line[i + 1]!.at)!.chord;
      expect(goal.tones, `${name} at ${at}`).toContain(mod(next!));
    });
  });

  it('is led without hollow parallels, in every key', () => {
    for (const key of keys) {
      const voices = leadVoices(readChords(chords, key), 58, 1);
      voices.forEach((voicing, i) => {
        expect(voicing).toEqual([...voicing].sort((a, b) => a - b));
        for (const note of voicing) expect([...placed[i]!.chord.tones.map((tone) => mod(tone + key)), mod(placed[i]!.chord.bass + key)]).toContain(mod(note));
        if (i > 0) expect(parallels(voices[i - 1]!, voicing)).toBe(0);
      });
    }
  });
});

describe('what goes with it', () => {
  it('only names players that exist, and patterns that fill a bar', () => {
    for (const { bars } of Object.values(drumPatterns).flat()) for (const bar of bars) expect(bar).toMatch(/^[Xxo5.]{16}$/);
    for (const bars of Object.values(battleDrums)) for (const bar of bars) expect(bar).toMatch(/^[Xxo5.]{16}$/);
    for (const pattern of Object.values(pianoPatterns)) expect(pattern).toMatch(/^([0-6.] ){7}[0-6.]$/);
    for (const pulse of pulses) expect(pulse).toMatch(/^([1358] ){7}[1358]$/);
    expect(accents).toHaveLength(8);
    for (const { parts } of Object.values(stings)) for (const { by } of parts) expect(instrumentNames).toContain(by);
    for (const program of Object.values(programs) as Program[]) {
      for (const each of program.arrangements) expect(arrangements).toHaveProperty(each);
      if (program.theme) expect(program.arrangements.some((each) => 'melody' in arrangements[each])).toBe(true);
    }
  });

  it('ends every section so that something can follow it', () => {
    for (const program of Object.values(programs) as Program[]) {
      for (const name of program.sections) {
        const last = readChords(sections[name].chords).at(-1)!.chord;
        const next = program.sections.filter((other) => other !== name && follows(last, readChords(sections[other].chords)[0]!.chord));
        expect(next.length, name).toBeGreaterThan(0);
      }
    }
  });

  it('has stings whose parts end together, in the key of the theme', () => {
    for (const [name, { parts }] of Object.entries(stings)) {
      const lengths = parts.map(({ line }) => readLine(line).reduce((sum, { beats }) => sum + beats, 0));
      expect(new Set(lengths.map((beats) => beats.toFixed(3))), name).toHaveLength(1);
      const { notes, seconds } = writeSting(name as keyof typeof stings);
      expect(seconds).toBeLessThan(13);
      for (const { at, length } of notes) expect(Math.min(at, length)).toBeGreaterThanOrEqual(0);
    }
    // The first four notes of the theme, wherever they are heard
    const motif = (line: string, up = 0) => readLine(line).slice(0, 4).map(({ notes }) => mod(notes[0]! + up));
    expect(motif(sections.theme.melody)).toEqual([2, 4, 5, 9]);
    expect(motif(stings.defeat.parts[0].line)).toEqual([2, 4, 5, 9]);
    expect(motif(stings.victory.parts[0].line)).toEqual([2, 4, 6, 9]);
    expect(motif(stings.battleWon.parts[0].line)).toEqual([2, 4, 6, 9]);
  });
});

describe.each(Object.keys(programs) as ProgramName[])('an hour of %s', (program) => {
  const heard = listen(program, 3600, 11);

  it('has no wrong note', () => {
    for (const { notes, chords, section } of heard) {
      for (const { by, layer, note, at, length } of notes) {
        if (layer === 'melody' || ['snare', 'tick', 'bigDrum', 'brass', 'horn'].includes(by)) continue;
        // A drum or a piano is heard when it is struck, everybody else for as long as they hold the tone. Bows overlap a little.
        const struck = by === 'timpani' || by === 'piano';
        for (const { chord, at: from, until } of chords) {
          const together = struck ? from <= at + 0.06 && until > at + 0.06 : Math.min(until, at + length) - Math.max(from, at) > 0.25;
          if (together) expect([...chord.tones, chord.bass], `${by} in ${section}`).toContain(mod(note));
        }
      }
    }
  });

  it('has only notes that the players can reach, in order and in time', () => {
    const reach: Partial<Record<string, readonly [number, number]>> = {
      strings: [24, 86], cello: [36, 80], piano: [45, 90], horn: [36, 81], brass: [38, 80], swell: [38, 72], timpani: [36, 51], staccato: [28, 72], tremolo: [56, 84],
    };
    for (const { notes, seconds, beats } of heard) {
      expect(beats.length % 4).toBe(0);
      notes.forEach(({ at, length, by, note, loud }, i) => {
        expect(at).toBeGreaterThanOrEqual(notes[i - 1]?.at ?? 0);
        expect(at).toBeLessThan(seconds);
        expect(length).toBeGreaterThan(0);
        expect(loud).toBeGreaterThan(0);
        expect(loud).toBeLessThanOrEqual(1.3);
        const [low, high] = reach[by] ?? [0, 100];
        expect(note, by).toBeGreaterThanOrEqual(low);
        expect(note, by).toBeLessThanOrEqual(high);
      });
    }
  });

  it('never plays the same section twice in a row, and never the same one alike', () => {
    heard.slice(1).forEach(({ section }, i) => expect(section === heard[i]!.section).toBe(false));
    const same = heard.filter(({ section }) => section === (program === 'battle' ? 'siege' : 'theme'));
    expect(same.length).toBeGreaterThan(5);
    expect(new Set(same.map(({ notes }) => JSON.stringify(notes)))).toHaveLength(same.length);
  });
});

describe('the campaign', () => {
  const heard = listen('campaign', 3600, 3);

  it('comes back to the theme, but not all the time, and always with its melody', () => {
    const at = heard.filter(({ section }) => section !== 'still').flatMap(({ section }, i) => (section === 'theme' ? [i] : []));
    at.slice(1).forEach((place, i) => {
      expect(place - at[i]!).toBeGreaterThan(3);
      expect(place - at[i]!).toBeLessThan(8);
    });
    for (const { section, notes } of heard) if (section === 'theme') expect(notes.some(({ layer }) => layer === 'melody')).toBe(true);
  });

  it('visits other keys, and only through the quiet place between them', () => {
    expect(new Set(heard.map(({ key }) => key)).size).toBeGreaterThan(2);
    heard.slice(1).forEach(({ key, section }, i) => {
      if (key !== heard[i]!.key) expect(section).toBe('still');
    });
  });

  it('changes to war without a break', () => {
    const composer = createComposer(5);
    const before = composer.next('campaign');
    const after = composer.next('war');
    expect(follows(before.chords.at(-1)!.chord, after.chords[0]!.chord)).toBe(true);
  });
});
