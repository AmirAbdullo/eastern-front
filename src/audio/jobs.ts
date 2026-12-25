import { filter, Filter, noiseOf, peakOf, seeded, type Samples } from './dsp';
import { makeEffect, type EffectName } from './effects';
import { makeTone, type InstrumentName, type Tone } from './instruments';

/* What the worker makes: effects, tones of instruments, and the hall in which all of it is heard. */

export type Job =
  | { readonly kind: 'effect'; readonly name: EffectName; readonly variant: number; readonly rate: number }
  | { readonly kind: 'tone'; readonly name: InstrumentName; readonly note: number }
  | { readonly kind: 'hall'; readonly rate: number };

/** The reverb is most of the work that the music makes for the computer, and longer is more. */
const HALL_SECONDS = 1.7;

/** What a large stone hall answers to one clap: a few walls, then more and more, darker and darker. */
export function makeHall(rate: number): Samples[] {
  return [11, 23].map((seed) => {
    const random = seeded(seed);
    const noise = noiseOf('white', random);
    const samples: Samples = new Float32Array(Math.round(HALL_SECONDS * rate));
    const start = Math.round(0.018 * rate);
    let dark = 0;
    for (let i = start; i < samples.length; i++) {
      const at = (i - start) / rate;
      const open = 1 - Math.exp((-2 * Math.PI * (700 + 5200 * Math.exp(-at / 0.35))) / rate);
      dark += (noise() - dark) * open;
      const fade = Math.min((HALL_SECONDS - at) / 0.5, 1);
      samples[i] = dark * Math.exp(-at / 0.31) * Math.min(0.25 + at / 0.06, 1) * fade;
    }
    for (let wall = 0; wall < 9; wall++) samples[Math.round((0.012 + random() ** 1.4 * 0.075) * rate)]! += (random() < 0.5 ? -1 : 1) * (0.9 - wall * 0.07) * 0.5;
    filter(samples, new Filter('high', rate, 130), new Filter('low', rate, 5200, 0.6));
    const most = peakOf(samples);
    for (let i = 0; i < samples.length; i++) samples[i]! /= most;
    return samples;
  });
}

export function work(job: Job): Tone {
  switch (job.kind) {
    case 'effect':
      return { channels: [makeEffect(job.name, job.variant, job.rate)], rate: job.rate };
    case 'tone':
      return makeTone(job.name, job.note);
    case 'hall':
      return { channels: makeHall(job.rate), rate: job.rate };
  }
}
