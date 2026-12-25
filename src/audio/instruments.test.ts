import { describe, expect, it } from 'vitest';
import { loudestMoment, peakOf, pitchOf } from './dsp';
import { instrumentNames, makeTone, nearestNote, notesOf } from './instruments';
import { makeHall } from './jobs';

/** How well a stretch of sound repeats after a time, from -1 to 1. */
function repeats(samples: Float32Array, rate: number, pitch: number): number {
  const [from, size] = [Math.round(rate * 0.25), Math.round(rate * 0.25)];
  const step = rate / pitch;
  let [sum, a, b] = [0, 0, 0];
  for (let i = from; i < Math.min(from + size, samples.length - step - 2); i++) {
    const at = i + step;
    const later = samples[Math.floor(at)]! + (samples[Math.ceil(at)]! - samples[Math.floor(at)]!) * (at % 1);
    sum += samples[i]! * later;
    a += samples[i]! ** 2;
    b += later ** 2;
  }
  return sum / Math.sqrt(a * b);
}

const pitched = ['strings', 'cello', 'horn', 'swell', 'brass', 'piano', 'staccato', 'tremolo', 'timpani'] as const;

describe.each(instrumentNames)('%s', (name) => {
  const notes = notesOf(name);
  const some = [notes[0]!, notes[notes.length >> 1]!, notes.at(-1)!];
  const tones = some.map((note) => ({ note, tone: makeTone(name, note) }));

  it('is neither too loud nor cracks at the ends', () => {
    for (const { tone: { channels, loop } } of tones) {
      for (const samples of channels) {
        expect(peakOf(samples)).toBeLessThan(0.81);
        expect(peakOf(samples)).toBeGreaterThan(0.1);
        expect(Math.abs(samples.reduce((sum, value) => sum + value, 0) / samples.length)).toBeLessThan(0.002);
        // What goes in a circle has no end.
        if (!loop) expect([samples[0], samples.at(-1)].every((value) => Math.abs(value!) < 0.002)).toBe(true);
      }
    }
  });

  it('goes round without a seam', () => {
    for (const { tone: { channels, rate, loop } } of tones) {
      if (!loop) continue;
      const [from, to] = loop.map((seconds) => Math.round(seconds * rate)) as [number, number];
      for (const samples of channels) {
        // The step from the end back to the start is no bigger than the steps around it.
        const usual = Math.max(...Array.from({ length: 400 }, (_, i) => Math.abs(samples[from + i + 1]! - samples[from + i]!)));
        expect(Math.abs(samples[from]! - samples[to - 1]!)).toBeLessThanOrEqual(usual * 1.5);
      }
    }
  });
});

it.each(pitched)('%s is in tune', (name) => {
  const notes = notesOf(name);
  for (const note of [notes[1]!, notes[notes.length >> 1]!]) {
    const { channels, rate } = makeTone(name, note);
    const right = repeats(channels[0]!, rate, pitchOf(note));
    expect(right, `${name} ${note}`).toBeGreaterThan(0.6);
    // Better than a quarter tone off to either side
    if (note > 45) for (const off of [-0.5, 0.5]) expect(right).toBeGreaterThan(repeats(channels[0]!, rate, pitchOf(note + off)));
  }
});

it('has a tone near enough for every note of the music', () => {
  for (const [name, low, high] of [['strings', 26, 86], ['cello', 41, 78], ['piano', 53, 88], ['brass', 38, 80], ['horn', 38, 79]] as const) {
    for (let note = low; note <= high; note++) expect(Math.abs(nearestNote(name, note) - note), `${name} ${note}`).toBeLessThanOrEqual(5);
  }
});

it('the hall answers and dies away, differently on the left and on the right', () => {
  const [left, right] = makeHall(32_000) as [Float32Array, Float32Array];
  expect(left).not.toEqual(right);
  const loud = (from: number, to: number) => loudestMoment(left.slice(from * 32_000, to * 32_000), 32_000);
  expect(loud(0, 0.3)).toBeGreaterThan(loud(1, 1.3) + 12);
  expect(Math.abs(left.at(-1)!)).toBeLessThan(0.001);
});
