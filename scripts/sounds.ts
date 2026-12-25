import { sounds } from '../data/sounds';
import { decibels, Filter, filter, loudestMoment, peakOf, type Samples } from '../src/audio/dsp';
import { makeEffect, variantsOf, type EffectName } from '../src/audio/effects';
import { instrumentNames, makeTone, notesOf } from '../src/audio/instruments';

export interface Take {
  readonly name: string;
  readonly channels: readonly Samples[];
  readonly rate: number;
  readonly report: string;
}

/** What a phone or a small laptop lets through. */
const small = (samples: Samples, rate: number): Samples => filter(samples.slice(), new Filter('high', rate, 220), new Filter('high', rate, 220));

function measure(channels: readonly Samples[], rate: number): string {
  const [first] = channels as [Samples];
  const column = (value: number) => value.toFixed(1).padStart(7);
  return `${(first.length / rate).toFixed(2).padStart(6)} s  peak${column(decibels(peakOf(first)))}  loud${column(loudestMoment(first, rate))}  small speaker${column(loudestMoment(small(first, rate), rate))}`;
}

/** Every version of every sound, and every tone of every instrument. */
export function* takes(rate = 32_000): Generator<Take> {
  for (const name of Object.keys(sounds) as EffectName[]) {
    for (let variant = 0; variant < variantsOf(name); variant++) {
      const channels = [makeEffect(name, variant, rate)];
      yield { name: `${name}-${variant + 1}`, channels, rate, report: measure(channels, rate) };
    }
  }
  for (const name of instrumentNames) {
    for (const note of notesOf(name)) {
      const { channels, rate: own } = makeTone(name, note);
      yield { name: `instrument-${name}-${note}`, channels, rate: own, report: measure(channels, own) };
    }
  }
}
