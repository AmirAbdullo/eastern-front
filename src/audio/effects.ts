import { sounds, type Curve, type FilterDef, type Layer, type Sound } from '../../data/sounds';
import { corner, Filter, levelOf, loudestMoment, noiseOf, seeded, seedOf, soften, trim, type Samples } from './dsp';

/*
 * Turns the recipes of data/sounds.ts into samples. Every layer is made on its own and added to the others; at the
 * end the whole sound is brought to the loudness its recipe asks for.
 */

export type EffectName = keyof typeof sounds;

/** Slow changes are followed this many samples at a time. */
const STEP = 32;

/** How a curve runs over a layer of a given length. Between points it moves by ratio, as pitches do. */
function follow(curve: Curve, length: number): (seconds: number) => number {
  if (typeof curve === 'number') return () => curve;
  const [first, second] = curve;
  if (typeof first === 'number') {
    const ratio = first / (second as number);
    return (seconds) => (second as number) * ratio ** Math.exp((-5 * seconds) / length);
  }
  const points = curve as readonly (readonly [number, number])[];
  return (seconds) => {
    const next = points.findIndex(([at]) => at > seconds);
    if (next === 0) return points[0]![1];
    if (next < 0) return points.at(-1)![1];
    const [[a, from], [b, to]] = [points[next - 1]!, points[next]!];
    return from * (to / from) ** ((seconds - a) / (b - a));
  };
}

/** The same curve a little higher or lower. */
function shifted(curve: Curve, by: number): Curve {
  if (typeof curve === 'number') return curve * by;
  if (typeof curve[0] === 'number') return [curve[0] * by, (curve[1] as number) * by];
  return (curve as readonly (readonly [number, number])[]).map(([at, value]) => [at, value * by] as const);
}

function sourceOf(layer: Layer, rate: number, random: () => number, bend: number): (i: number) => number {
  switch (layer.from) {
    case 'noise':
      return noiseOf(layer.color ?? 'white', random);
    case 'tone': {
      const pitch = follow(shifted(layer.pitch, bend), layer.length);
      let [phase, step] = [0, 0];
      return (i) => {
        if (i % STEP === 0) step = pitch(i / rate) / rate;
        phase += step;
        phase -= Math.floor(phase);
        if (layer.wave === 'sine') return Math.sin(2 * Math.PI * phase);
        const saw = 1 - 2 * phase + corner(phase, step);
        if (layer.wave === 'saw') return saw;
        const half = (phase + 0.5) % 1;
        return saw - (1 - 2 * half + corner(half, step));
      };
    }
    case 'body': {
      // Points that turn in circles and fall to the middle: sines that fade, for four multiplications each.
      const parts = layer.partials.map(([hertz, volume, seconds]) => {
        const turn = (2 * Math.PI * hertz * bend * (1 + (random() - 0.5) * 0.012)) / rate;
        const [phase, fade] = [random() * Math.PI, Math.exp(-6.9 / (seconds * rate))];
        return { x: Math.cos(phase) * volume, y: Math.sin(phase) * volume, along: Math.cos(turn) * fade, across: Math.sin(turn) * fade };
      });
      return () => {
        let sum = 0;
        for (const part of parts) {
          sum += part.y;
          const { x, y } = part;
          part.x = x * part.along - y * part.across;
          part.y = y * part.along + x * part.across;
        }
        return sum * 0.5;
      };
    }
    case 'grains': {
      const often = follow(layer.rate, layer.length);
      const fade = Math.exp(-6.9 / (layer.grain * rate));
      let level = 0;
      return (i) => {
        if (random() < often(i / rate) / rate) level = Math.max(level, 0.25 + 0.75 * random() ** 2);
        level *= fade;
        return (random() * 2 - 1) * level * 1.6;
      };
    }
  }
}

/** One layer over the whole length of its sound. */
function makeLayer(layer: Layer, samples: number, rate: number, random: () => number): Samples {
  const to: Samples = new Float32Array(samples);
  const { at = 0, length, rise = 0.0015, hold = 0, filters = [], drive = 0, flutter, again } = layer;
  const [size, up, stay] = [length, rise, hold].map((seconds) => Math.round(seconds * rate)) as [number, number, number];
  const fall = Math.exp(-6.9 / Math.max(size - up - stay, 1));
  for (let turn = 0; turn < (again?.count ?? 1); turn++) {
    const late = again ? again.every * (turn + (turn > 0 ? (random() - 0.5) * (again.loose ?? 0) : 0)) : 0;
    const start = Math.round((at + late) * rate);
    // No two shots are alike.
    const bend = 1 + (random() - 0.5) * (again && turn > 0 ? 0.14 : 0.06);
    const next = sourceOf(layer, rate, random, bend);
    const passes = (filters as readonly FilterDef[]).map((def) => ({
      filter: new Filter(def.kind, rate, 100, def.q, def.gain), at: follow(shifted(def.at, bend), length), moves: typeof def.at !== 'number',
    }));
    for (const pass of passes) pass.filter.tune(pass.at(0));
    const tremble = flutter && noiseOf('white', random);
    let [shake, goal, level] = [1, 1, 1];
    const strength = (again?.fade ?? 1) ** turn * (turn > 0 ? 0.85 + random() * 0.3 : 1);
    for (let i = 0; i < size && start + i < to.length; i++) {
      if (i % STEP === 0) for (const pass of passes) if (pass.moves) pass.filter.tune(pass.at(i / rate));
      let value = next(i);
      for (const pass of passes) value = pass.filter.run(value);
      if (i < up) level = i / up;
      else if (i < up + stay) level = 1;
      else level *= fall;
      if (tremble) {
        // Random, but smooth, so it rolls and does not wobble
        if (i % Math.round(rate / flutter[0]) === 0) goal = 1 - flutter[1] * Math.abs(tremble());
        shake += (goal - shake) * ((flutter[0] * 5) / rate);
      }
      // The last bit goes to nothing, so that a layer never ends in a step.
      const end = Math.min((size - i) / (0.1 * size), 1);
      if (drive > 0) value = Math.tanh(value * drive * level) / Math.tanh(drive);
      else value *= level;
      to[start + i]! += value * strength * shake * end;
    }
  }
  return to;
}

/** Seconds from the first sample to the last. */
export function secondsOf(sound: Sound): number {
  return Math.max(...sound.layers.map(({ at = 0, length, again }) =>
    at + length + (again ? again.every * (again.count - 1 + (again.loose ?? 0) / 2) : 0))) + 0.01;
}

export const variantsOf = (name: EffectName): number => (sounds[name] as Sound).variants ?? 1;

/** One version of a sound. */
export function makeEffect(name: EffectName, variant: number, rate: number): Samples {
  const sound: Sound = sounds[name];
  const random = seeded(seedOf(`${name} ${variant}`));
  const samples: Samples = new Float32Array(Math.ceil(secondsOf(sound) * rate));
  for (const layer of sound.layers) {
    const made = makeLayer(layer, samples.length, rate, random);
    // Filters take away more from some layers than from others. This way `volume` is what the ear gets.
    const strength = layer.volume * levelOf(-12 - loudestMoment(made, rate, 0.04));
    for (let i = 0; i < samples.length; i++) samples[i]! += made[i]! * strength;
  }
  // A slow push of the air would only move the speaker, not the ear.
  const still = new Filter('high', rate, 24);
  for (let i = 0; i < samples.length; i++) samples[i] = still.run(samples[i]!);
  // Bent tops make it quieter, so it takes a few rounds.
  for (let round = 0; round < 2; round++) {
    const more = levelOf(sound.loud - loudestMoment(samples, rate));
    for (let i = 0; i < samples.length; i++) samples[i] = soften(samples[i]! * more);
  }
  return trim(samples, rate);
}
