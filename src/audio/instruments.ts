import { corner, Filter, filter, levelOf, loudestMoment, noiseOf, peakOf, pitchOf, seeded, seedOf, soften, trim, type Samples } from './dsp';

/*
 * The orchestra. Each instrument is played once for every few notes, by physics as far as it matters to the ear:
 * bows that never pull quite evenly, bodies of wood that ring, brass that gets brighter when it gets louder.
 * The music then plays these tones at other pitches, which costs a computer next to nothing.
 */

export interface Tone {
  /** One channel, or left and right. */
  readonly channels: readonly Samples[];
  readonly rate: number;
  /** Seconds between which it can go round and round without a seam. */
  readonly loop?: readonly [from: number, to: number];
}

interface Instrument {
  /** The notes it is made for. The others are reached from the nearest. */
  readonly notes: readonly number[];
  /** Loudness of its loudest moment, in decibels, before the music makes it quieter. */
  readonly loud: number;
  make(note: number, random: () => number): Tone;
}

/** Dark sounds have nothing above 12 kHz, so half the samples do. */
const RATE = 24_000;
/** Vibrato and the like are followed this many samples at a time. */
const STEP = 16;

const range = (from: number, to: number, step: number): number[] =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
const cents = (count: number): number => 2 ** (count / 1200);
const silence = (seconds: number): Samples => new Float32Array(Math.round(seconds * RATE));

/* ---------- Strings ---------- */

/** Wanders between -1 and 1, about `speed` times in a second. */
function drift(speed: number, random: () => number): (seconds: number) => number {
  const waves = [1, 0.61, 0.27].map((part) => ({ turn: 2 * Math.PI * speed * part * (0.9 + random() * 0.2), phase: random() * 7 }));
  return (seconds) => waves.reduce((sum, { turn, phase }) => sum + Math.sin(seconds * turn + phase), 0) / 3;
}

interface Bow {
  /** How far apart the players are in pitch, and how deep their vibrato goes, in cents. */
  readonly spread: number;
  readonly vibrato: number;
  /** Seconds until the vibrato begins, as a soloist does it. */
  readonly late?: number;
  /** Strokes in a second, for tremolo. */
  readonly strokes?: number;
}

/** One player: a string pulled by a bow, added to `to`. The wave is a sawtooth, and never quite steady. */
function bow(to: readonly Samples[], note: number, { spread, vibrato, late = 0, strokes = 0 }: Bow, pan: number, random: () => number): void {
  const pitch = pitchOf(note) * cents((random() - 0.5) * 2 * spread);
  const [swing, unsteady, press] = [drift(0.7, random), drift(1.3, random), drift(2.1, random)];
  const speed = 4.7 + random() * 1.1;
  const turn = random() * 7;
  const hair = noiseOf('pink', random);
  const [left, right] = [Math.cos((pan + 1) * Math.PI / 4), Math.sin((pan + 1) * Math.PI / 4)];
  const out = to[0]!;
  const other = to[1];
  let [phase, step, level] = [random(), 0, 1];
  let stroke = random();
  for (let i = 0; i < out.length; i++) {
    if (i % STEP === 0) {
      const at = i / RATE;
      const deep = vibrato * Math.min(Math.max((at - late) / 0.7, late > 0 ? 0 : 1), 1) * (1 + 0.3 * swing(at));
      // A finger lands a little low and slides into place.
      const land = late > 0 ? -22 * Math.exp(-at / 0.045) : 0;
      step = (pitch * cents(deep * Math.sin(2 * Math.PI * speed * at + turn) + 3 * unsteady(at) + land)) / RATE;
      level = 1 + 0.16 * press(at);
      if (strokes > 0) {
        stroke += ((strokes * (1 + 0.12 * swing(at))) * STEP) / RATE;
        level *= 0.25 + 0.75 * Math.abs(Math.sin(Math.PI * stroke));
      }
    }
    phase += step;
    if (phase >= 1) phase -= 1;
    const value = (1 - 2 * phase + corner(phase, step)) * level;
    // The bow is heard most while it lets go of the string.
    const scrape = hair() * (phase < 0.25 ? 0.07 : 0.018) * level;
    out[i]! += (value + scrape) * (other ? left : 1);
    if (other) other[i]! += (value + scrape) * right;
  }
}

/** The body of the instrument: wood and air ring at some pitches and not at others, whatever is played. */
const VIOLIN_BODY = [[285, 1.6, 4], [460, 2, 4], [780, 1.4, -3], [1150, 2, 2], [2600, 1.1, 3]] as const;
const CELLO_BODY = [[102, 4, 5], [178, 5, 4], [225, 4, 3], [390, 3, 3], [640, 2, -3], [1000, 3, 3], [1450, 2, -3], [2150, 1.4, 5]] as const;

function resonate(samples: Samples, body: readonly (readonly [number, number, number])[], top: number): Samples {
  return filter(
    samples,
    ...body.map(([at, q, gain]) => new Filter('peak', RATE, at, q, gain)),
    new Filter('low', RATE, top, 0.6),
    new Filter('low', RATE, top * 1.6, 0.6),
    new Filter('high', RATE, 34),
  );
}

/** Makes the end of the loop flow into its beginning. The players drift apart, so both can sound at once without canceling. */
function seamless(channels: readonly Samples[], from: number, to: number, seam: number): Tone {
  const [a, b, n] = [from, to, seam].map((seconds) => Math.round(seconds * RATE)) as [number, number, number];
  for (const samples of channels) {
    for (let i = 0; i < n; i++) {
      const part = (Math.PI / 2) * (i / n);
      samples[b - n + i] = samples[b - n + i]! * Math.cos(part) + samples[a - n + i]! * Math.sin(part);
    }
  }
  return { channels: channels.map((samples) => samples.slice(0, b + 1)), rate: RATE, loop: [a / RATE, b / RATE] };
}

function section(players: number, how: Bow, body: typeof VIOLIN_BODY | typeof CELLO_BODY, top: number, seconds: number) {
  return (note: number, random: () => number): Tone => {
    const channels = [silence(seconds + 1.05), silence(seconds + 1.05)];
    for (let i = 0; i < players; i++) bow(channels, note, how, ((i + 0.5) / players) * 1.5 - 0.75, random);
    for (const samples of channels) resonate(samples, body, top);
    return seamless(channels, 1, seconds + 1, 0.9);
  };
}

/* ---------- Brass ---------- */

/** A few players at once. `blow` is how hard they blow over time: louder is brighter, which is what makes it brass. */
function brass(note: number, random: () => number, seconds: number, bright: number, blow: (at: number) => number, mute: boolean): Tone {
  const samples = silence(seconds);
  const pitch = pitchOf(note);
  for (let player = 0; player < 3; player++) {
    const [wander, air] = [drift(1.1, random), noiseOf('pink', random)];
    const own = pitch * cents((random() - 0.5) * 6);
    const late = random() * 0.02;
    const pass = [new Filter('low', RATE, 300, 0.75), new Filter('low', RATE, 300, 0.75)];
    let [phase, step, level] = [random(), own / RATE, 0];
    for (let i = 0; i < samples.length; i++) {
      if (i % STEP === 0) {
        const at = i / RATE - late;
        level = at < 0 ? 0 : blow(at) * (1 + 0.05 * wander(at));
        step = (own * cents(4 * wander(at) - 30 * Math.exp(-Math.max(at, 0) / 0.03))) / RATE;
        for (const each of pass) each.tune(pitch * 1.1 + 170 + bright * level ** 1.4);
      }
      phase += step;
      if (phase >= 1) phase -= 1;
      // Lips open for a short part of each turn: a narrow pulse, between a sawtooth and a spike.
      const late2 = (phase + 0.72) % 1;
      const wave = (corner(phase, step) - 2 * phase) - 0.6 * (corner(late2, step) - 2 * late2) - 0.4;
      samples[i]! += pass[1]!.run(pass[0]!.run((wave + air() * 0.05) * level));
    }
  }
  filter(samples, new Filter('peak', RATE, 480, 1.1, 4), new Filter('high', RATE, mute ? 170 : 60));
  if (mute) filter(samples, new Filter('peak', RATE, 1150, 1.3, 6), new Filter('low', RATE, 2600, 0.7));
  return { channels: [trim(samples, RATE, 0.05)], rate: RATE };
}

/* ---------- What is struck ---------- */

/** Partials that ring out, each at its own pace. */
function ring(samples: Samples, partials: readonly (readonly [hertz: number, volume: number, seconds: number])[], random: () => number, at = 0): void {
  const start = Math.round(at * RATE);
  for (const [hertz, volume, seconds] of partials) {
    if (hertz > RATE * 0.45) continue;
    const turn = (2 * Math.PI * hertz) / RATE;
    const fade = Math.exp(-6.9 / (seconds * RATE));
    // A point that turns in a circle and slowly falls to the middle: a sine for four multiplications.
    const phase = random() * 0.6;
    let [x, y] = [Math.cos(phase) * volume, Math.sin(phase) * volume];
    const [along, across] = [Math.cos(turn) * fade, Math.sin(turn) * fade];
    const end = Math.min(samples.length, start + Math.round(seconds * 1.6 * RATE));
    // Nothing starts at once, and low tones take longer.
    const rise = Math.round(Math.min(RATE / hertz / 2, RATE * 0.004));
    for (let i = start; i < end; i++) {
      samples[i]! += y * Math.min((i - start) / rise, 1);
      [x, y] = [x * along - y * across, y * along + x * across];
    }
  }
}

function knock(samples: Samples, volume: number, seconds: number, top: number, random: () => number, at = 0): void {
  const [noise, pass, start] = [noiseOf('white', random), new Filter('low', RATE, top, 0.6), Math.round(at * RATE)];
  const fade = Math.exp(-6.9 / (seconds * RATE));
  for (let i = start, level = volume; i < Math.min(samples.length, start + seconds * RATE); i++) samples[i]! += pass.run(noise()) * (level *= fade);
}

/** Felt on the hammers: the bright partials hardly sound, and one hears the hammer itself. */
function feltPiano(note: number, random: () => number): Tone {
  const samples = silence(6);
  const pitch = pitchOf(note);
  const long = 7.5 * 2 ** ((50 - note) / 22);
  const stiff = 0.00028 * 2 ** ((note - 60) / 14);
  const partials: [number, number, number][] = [];
  for (let k = 1; k <= 14; k++) {
    const hertz = pitch * k * Math.sqrt(1 + stiff * k * k);
    const volume = (Math.exp(-hertz / 780) + 0.02) * Math.abs(Math.sin((Math.PI * k) / 7.3)) / k ** 0.35;
    const seconds = long / (1 + (hertz / 1300) ** 1.2);
    // Two strings to a note, never quite in tune. One of them dies sooner.
    partials.push([hertz * cents(0.7), volume, seconds], [hertz * cents(-0.8), volume * 0.55, seconds * 0.45]);
  }
  ring(samples, partials, random);
  knock(samples, 0.5, 0.05, 420, random);
  return { channels: [trim(filter(samples, new Filter('high', RATE, 45)), RATE, 0.4)], rate: RATE };
}

/** The membrane of a kettledrum: only these partials are in tune. */
const KETTLE = [[1, 1, 2.6], [1.504, 0.62, 1.9], [1.742, 0.22, 0.8], [2, 0.36, 1.4], [2.494, 0.2, 0.9], [2.98, 0.12, 0.6], [3.6, 0.07, 0.35]] as const;
const kettle = (note: number, volume: number) =>
  KETTLE.map(([ratio, level, seconds]) => [pitchOf(note) * ratio, level * volume * (ratio > 1.8 ? volume ** 0.5 : 1), seconds] as const);

function timpani(note: number, random: () => number): Tone {
  const samples = silence(3);
  ring(samples, kettle(note, 1), random);
  knock(samples, 0.9, 0.07, 380, random);
  return { channels: [trim(filter(samples, new Filter('high', RATE, 40)), RATE, 0.3)], rate: RATE };
}

/** Two sticks, softly at first. The last stroke rings out. */
function timpaniRoll(note: number, random: () => number): Tone {
  const [roll, seconds] = [3, 5];
  const samples = silence(seconds);
  for (let at = 0; at < roll; at += 0.072 * (0.93 + random() * 0.14)) {
    const strength = 0.12 + 0.88 * (at / roll) ** 1.8;
    ring(samples, kettle(note, strength * (0.8 + random() * 0.3)).map(([hertz, volume, long]) => [hertz, volume * 0.3, long * 0.5]), random, at);
    knock(samples, 0.22 * strength, 0.05, 300 + 300 * strength, random, at);
  }
  return { channels: [trim(filter(samples, new Filter('high', RATE, 40)), RATE, 0.4)], rate: RATE };
}

/** A side drum at the other end of the square: the wires hiss, the top is gone. `note` only picks the stroke. */
function snare(note: number, random: () => number): Tone {
  const samples = silence(0.42);
  const wires = [new Filter('band', RATE, 1900, 0.45), new Filter('high', RATE, 500), new Filter('low', RATE, 3600, 0.6)];
  const noise = noiseOf('white', random);
  const fade = Math.exp(-6.9 / ((0.2 + note * 0.015) * RATE));
  for (let i = 0, level = 1; i < samples.length; i++, level *= fade) {
    let value = noise() * level * Math.min(i / 40, 1);
    for (const each of wires) value = each.run(value);
    samples[i] = value * 1.6;
  }
  ring(samples, [[186 + note * 3, 0.5, 0.14], [332, 0.28, 0.09], [514, 0.1, 0.05]], random);
  return { channels: [trim(samples, RATE, 0.03)], rate: RATE };
}

/** The wood of a bow on a string: the clock of the battle. */
function tick(note: number, random: () => number): Tone {
  const samples = silence(0.16);
  ring(samples, [[620 + note * 45, 1, 0.05], [1480 + note * 70, 0.5, 0.03], [2380, 0.2, 0.016]], random);
  knock(samples, 0.8, 0.014, 2900, random);
  return { channels: [trim(samples, RATE, 0.02)], rate: RATE };
}

/** The big drum, struck softly. More of a push than a tone. */
function bigDrum(_: number, random: () => number): Tone {
  const samples = silence(2.8);
  ring(samples, [[49, 1, 2.2], [71, 0.5, 1.4], [96, 0.35, 0.9], [131, 0.2, 0.5], [190, 0.12, 0.25]], random);
  knock(samples, 1.1, 0.09, 260, random);
  return { channels: [trim(filter(samples, new Filter('high', RATE, 30)), RATE, 0.4)], rate: RATE };
}

/** A church bell, for the end of things. */
function bell(note: number, random: () => number): Tone {
  const samples = silence(6);
  const parts = [[0.5, 0.7, 6], [0.502, 0.4, 5.5], [1, 1, 4.6], [1.005, 0.5, 4], [1.19, 0.7, 3.8], [1.5, 0.35, 3], [2, 0.6, 2.7], [2.51, 0.2, 1.6], [3, 0.22, 1.4], [4.02, 0.12, 0.9]] as const;
  ring(samples, parts.map(([ratio, volume, seconds]) => [pitchOf(note) * ratio, volume, seconds] as const), random);
  knock(samples, 0.35, 0.05, 1300, random);
  return { channels: [trim(samples, RATE, 0.6)], rate: RATE };
}

/* ---------- The orchestra ---------- */

const orchestra = {
  /** Violins, violas, cellos and basses together. It holds a tone for as long as it is needed. */
  strings: {
    notes: range(28, 84, 4), loud: -16,
    make: (note, random) => (note < 44
      ? section(4, { spread: 4, vibrato: 4 }, CELLO_BODY, 1900, 4.6)(note, random)
      : section(6, { spread: 9, vibrato: 9 }, VIOLIN_BODY, 3000, 4.6)(note, random)),
  },
  /** The same players with short, fast strokes back and forth. */
  tremolo: { notes: range(56, 80, 6), loud: -16, make: section(6, { spread: 11, vibrato: 4, strokes: 12.5 }, VIOLIN_BODY, 3400, 3.4) },
  /** Cellos and basses that only just touch the string: the pulse of the battle. */
  staccato: {
    notes: range(30, 58, 4), loud: -15,
    make(note, random) {
      const channels = [silence(0.62), silence(0.62)];
      for (let i = 0; i < 6; i++) bow(channels, note, { spread: 8, vibrato: 0 }, ((i + 0.5) / 6) * 1.2 - 0.6, random);
      for (const samples of channels) {
        const pass = new Filter('low', RATE, 2600, 0.8);
        resonate(samples, CELLO_BODY, 2600);
        for (let i = 0; i < samples.length; i++) {
          const at = i / RATE;
          if (i % STEP === 0) pass.tune(330 + 2300 * Math.exp(-at / 0.07));
          samples[i] = pass.run(samples[i]!) * Math.min(at / 0.011, 1) * Math.exp(-Math.max(at - 0.05, 0) / 0.085);
        }
        trim(samples, RATE, 0.05);
      }
      return { channels, rate: RATE };
    },
  },
  /** One cello, close by, with a voice of its own. */
  cello: {
    notes: range(43, 76, 3), loud: -15,
    make(note, random) {
      const samples = silence(5.6);
      bow([samples], note, { spread: 1, vibrato: 13, late: 0.32 }, 0, random);
      for (let i = 0; i < samples.length; i++) {
        const at = i / RATE;
        // Leans into the tone and eases off again
        samples[i]! *= (1 - Math.exp(-at / 0.05)) * (0.72 + 0.28 * Math.sin(Math.min(at / 2.4, 1) * Math.PI) ** 1.2) * Math.min((5.6 - at) / 0.8, 1);
      }
      return { channels: [trim(resonate(samples, CELLO_BODY, 2700), RATE, 0.05)], rate: RATE };
    },
  },
  /** Horns, soft and round, a long way behind the strings. */
  horn: {
    notes: range(41, 78, 4), loud: -16,
    make: (note, random) => brass(note, random, 5.4, 640, (at) => (1 - Math.exp(-at / 0.09)) * (0.8 + 0.2 * Math.sin(Math.min(at / 2.6, 1) * Math.PI)) * Math.min(Math.max((5.4 - at) / 0.9, 0), 1), false),
  },
  /** Muted brass that grows out of nothing and goes back there. */
  swell: {
    notes: range(41, 70, 4), loud: -16,
    make: (note, random) => brass(note, random, 5, 1500, (at) => (at < 2.9 ? (at / 2.9) ** 2 : Math.max(1 - (at - 2.9) / 2, 0) ** 1.5), true),
  },
  /** Trumpets and trombones at full strength. */
  brass: {
    notes: range(38, 78, 4), loud: -13,
    make: (note, random) => brass(note, random, 4.4, 2500, (at) => (1 - Math.exp(-at / 0.028)) * (0.7 + 0.3 * Math.exp(-at / 0.22)) * Math.min(Math.max((4.4 - at) / 0.8, 0), 1), false),
  },
  piano: { notes: range(38, 86, 4), loud: -17, make: feltPiano },
  timpani: { notes: range(36, 51, 5), loud: -14, make: timpani },
  timpaniRoll: { notes: range(36, 51, 5), loud: -14, make: timpaniRoll },
  bigDrum: { notes: [36], loud: -14, make: bigDrum },
  bell: { notes: [50, 57], loud: -16, make: bell },
  /** For these the note is only which stroke it is. */
  snare: { notes: [0, 1, 2, 3], loud: -18, make: snare },
  tick: { notes: [0, 1, 2, 3], loud: -22, make: tick },
} as const satisfies Readonly<Record<string, Instrument>>;

export type InstrumentName = keyof typeof orchestra;

export const instrumentNames = Object.keys(orchestra) as InstrumentName[];
export const notesOf = (name: InstrumentName): readonly number[] => orchestra[name].notes;
/** The made note that is closest to a wanted one. */
export const nearestNote = (name: InstrumentName, note: number): number =>
  notesOf(name).reduce((best, each) => (Math.abs(each - note) < Math.abs(best - note) ? each : best));

/** One tone of an instrument, as loud as all its others. */
export function makeTone(name: InstrumentName, note: number): Tone {
  const instrument: Instrument = orchestra[name];
  const tone = instrument.make(note, seeded(seedOf(`${name} ${note}`)));
  const loud = Math.max(...tone.channels.map((samples) => loudestMoment(samples, tone.rate, 0.3)));
  const most = Math.max(...tone.channels.map(peakOf));
  // Struck things have a peak that is much louder than the rest.
  const more = Math.min(levelOf(instrument.loud - loud), 0.95 / most);
  for (const samples of tone.channels) for (let i = 0; i < samples.length; i++) samples[i] = soften(samples[i]! * more);
  return tone;
}
