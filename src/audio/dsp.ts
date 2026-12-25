/*
 * The tools of the synthesizer: noise, waves, filters and meters on plain arrays of samples. Nothing here needs
 * a browser, so it runs in a worker, on the page, and in the tests.
 */

export type Samples = Float32Array<ArrayBuffer>;

/** Numbers from 0 to 1 that are the same for the same seed (mulberry32, without the state in between). */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** A seed from a name, so that every sound has its own noise, and the same one each time. */
export const seedOf = (name: string): number => [...name].reduce((sum, letter) => (Math.imul(sum, 31) + letter.charCodeAt(0)) >>> 0, 7);

export const decibels = (level: number): number => 20 * Math.log10(Math.max(level, 1e-9));
export const levelOf = (db: number): number => 10 ** (db / 20);
export const pitchOf = (note: number): number => 440 * 2 ** ((note - 69) / 12);

/* ---------- Noise ---------- */

export type NoiseColor = 'white' | 'pink' | 'brown';

/** One sample of noise at a time, about as loud in every color. */
export function noiseOf(color: NoiseColor, random: () => number): () => number {
  const white = (): number => random() * 2 - 1;
  if (color === 'white') return white;
  if (color === 'brown') {
    let last = 0;
    return () => (last = last * 0.985 + white() * 0.17);
  }
  // Paul Kellet's filter, the short version.
  let [a, b, c] = [0, 0, 0];
  return () => {
    const next = white();
    a = 0.99765 * a + next * 0.099046;
    b = 0.963 * b + next * 0.2965164;
    c = 0.57 * c + next * 1.0526913;
    return (a + b + c + next * 0.1848) * 0.28;
  };
}

/* ---------- Waves ---------- */

/** Takes the corner off a jump in a wave, which would otherwise fold back as a harsh whistle (PolyBLEP). */
export function corner(phase: number, step: number): number {
  if (phase < step) {
    const t = phase / step;
    return t + t - t * t - 1;
  }
  if (phase > 1 - step) {
    const t = (phase - 1) / step;
    return t * t + t + t + 1;
  }
  return 0;
}

/* ---------- Filters ---------- */

export type FilterKind = 'low' | 'high' | 'band' | 'peak' | 'shelf';

/** The usual second-order filter, after the formulas of Robert Bristow-Johnson. */
export class Filter {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private s1 = 0;
  private s2 = 0;

  constructor(
    private readonly kind: FilterKind,
    private readonly rate: number,
    at: number,
    private readonly q = Math.SQRT1_2,
    /** For peaks and for the shelf of treble, in decibels. */
    private readonly gain = 0,
  ) {
    this.tune(at);
  }

  tune(at: number): void {
    const w = (2 * Math.PI * Math.min(Math.max(at, 10), this.rate * 0.47)) / this.rate;
    const [cos, alpha] = [Math.cos(w), Math.sin(w) / (2 * this.q)];
    let [b0, b1, b2, a0, a1, a2] = [0, 0, 0, 1 + alpha, -2 * cos, 1 - alpha];
    if (this.kind === 'low') [b0, b1, b2] = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2];
    else if (this.kind === 'high') [b0, b1, b2] = [(1 + cos) / 2, -1 - cos, (1 + cos) / 2];
    else if (this.kind === 'band') [b0, b1, b2] = [alpha, 0, -alpha];
    else if (this.kind === 'shelf') {
      const a = 10 ** (this.gain / 40);
      const slope = 2 * Math.sqrt(a) * alpha;
      [b0, b1, b2] = [a * (a + 1 + (a - 1) * cos + slope), -2 * a * (a - 1 + (a + 1) * cos), a * (a + 1 + (a - 1) * cos - slope)];
      [a0, a2] = [a + 1 - (a - 1) * cos + slope, a + 1 - (a - 1) * cos - slope];
      a1 = 2 * (a - 1 - (a + 1) * cos);
    } else {
      const a = 10 ** (this.gain / 40);
      [b0, b1, b2, a0, a2] = [1 + alpha * a, -2 * cos, 1 - alpha * a, 1 + alpha / a, 1 - alpha / a];
    }
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = a1 / a0;
    this.a2 = a2 / a0;
  }

  run(x: number): number {
    const y = this.b0 * x + this.s1;
    this.s1 = this.b1 * x - this.a1 * y + this.s2;
    this.s2 = this.b2 * x - this.a2 * y;
    return y;
  }
}

/** Runs filters one after the other over whole samples, in place. */
export function filter(samples: Samples, ...filters: readonly Filter[]): Samples {
  for (const each of filters) for (let i = 0; i < samples.length; i++) samples[i] = each.run(samples[i]!);
  return samples;
}

/* ---------- Finishing ---------- */

/** Bends the tops of a wave instead of cutting them: nothing gets louder than 0.8, and what is quiet stays as it is. */
export function soften(value: number): number {
  const size = Math.abs(value);
  return size <= 0.5 ? value : Math.sign(value) * (0.5 + 0.3 * Math.tanh((size - 0.5) / 0.3));
}

/** Silence at both ends, or the speaker would crack. */
export function trim(samples: Samples, rate: number, end = 0.012): Samples {
  const [first, last] = [Math.round(rate * 0.0004), Math.round(rate * end)];
  for (let i = 0; i < first; i++) samples[i]! *= i / first;
  for (let i = 0; i < last; i++) samples[samples.length - 1 - i]! *= i / last;
  return samples;
}

/* ---------- Meters ---------- */

export const peakOf = (samples: ArrayLike<number>): number => {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const size = Math.abs(samples[i]!);
    if (size > peak) peak = size;
  }
  return peak;
};

/** What the ear makes of it: less bass and a little more treble, as in the broadcast standard BS.1770. */
export function weigh(samples: ArrayLike<number>, rate: number): Samples {
  const shelf = new Filter('shelf', rate, 1682, 0.707, 4);
  const cut = new Filter('high', rate, 38, 0.5);
  const heard: Samples = new Float32Array(samples.length);
  for (let i = 0; i < heard.length; i++) heard[i] = cut.run(shelf.run(samples[i]!));
  return heard;
}

/** Loudness of the loudest moment, in decibels. A moment is as short as the ear needs to judge a bang. */
export function loudestMoment(samples: ArrayLike<number>, rate: number, seconds = 0.1): number {
  const heard = weigh(samples, rate);
  const size = Math.round(rate * seconds);
  let [sum, most] = [0, 0];
  for (let i = 0; i < heard.length; i++) {
    sum += heard[i]! ** 2 - (i >= size ? heard[i - size]! ** 2 : 0);
    most = Math.max(most, sum);
  }
  return 10 * Math.log10(most / size + 1e-12);
}
