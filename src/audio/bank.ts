import { variantsOf, type EffectName } from './effects';
import { notesOf, type InstrumentName, type Tone } from './instruments';
import { work, type Job } from './jobs';

/*
 * Keeps what the synthesizer has made. It works in the background, one thing after the other, and whatever is
 * needed the most comes first. All of it together takes a few seconds, and about 75 MB.
 */

export interface Kept {
  readonly buffer: AudioBuffer;
  readonly loop?: Tone['loop'];
}

export interface Bank {
  /** Any version of an effect, but not the same twice in a row. Null while there is none yet. */
  effect(name: EffectName): AudioBuffer | null;
  /** The tone that is closest to a note, and which note that is. */
  tone(name: InstrumentName, note: number): (Kept & { readonly note: number }) | null;
  has(instruments: readonly InstrumentName[]): boolean;
  /** Puts these before everything that still waits. */
  hurry(effects: readonly EffectName[], instruments: readonly InstrumentName[]): void;
}

const keyOf = (job: Job): string => (job.kind === 'effect' ? `effect ${job.name} ${job.variant}` : job.kind === 'tone' ? `tone ${job.name} ${job.note}` : 'hall');

export function createBank(context: BaseAudioContext, hall: (buffer: AudioBuffer) => void): Bank {
  const kept = new Map<string, Kept>();
  const last = new Map<EffectName, number>();
  let queue: Job[] = [{ kind: 'hall', rate: context.sampleRate }];
  let busy: Job | null = null;
  let worker: Worker | null = null;

  const effectJobs = (name: EffectName): Job[] =>
    Array.from({ length: variantsOf(name) }, (_, variant) => ({ kind: 'effect', name, variant, rate: context.sampleRate }));
  const toneJobs = (name: InstrumentName): Job[] => notesOf(name).map((note) => ({ kind: 'tone', name, note }));

  function keep(job: Job, { channels, rate, loop }: Tone): void {
    const buffer = context.createBuffer(channels.length, channels[0]!.length, rate);
    channels.forEach((samples, i) => buffer.copyToChannel(samples, i));
    if (job.kind === 'hall') hall(buffer);
    else kept.set(keyOf(job), { buffer, loop });
  }

  function next(): void {
    if (busy) return;
    busy = queue.shift() ?? null;
    if (!busy) {
      worker?.terminate();
      worker = null;
      return;
    }
    if (worker) worker.postMessage(busy);
    // Without a worker the page has to do it, with pauses in which it can do everything else.
    else setTimeout(() => done(work(busy!)), 30);
  }

  function done(tone: Tone): void {
    keep(busy!, tone);
    busy = null;
    next();
  }

  function start(): void {
    try {
      worker ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<Tone>) => done(data);
      worker.onerror = () => {
        worker = null;
        if (busy) done(work(busy));
      };
    } catch {
      worker = null;
    }
    next();
  }

  return {
    effect(name) {
      const ready = effectJobs(name).flatMap((job, i) => (kept.has(keyOf(job)) ? [i] : []));
      const fresh = ready.length > 1 ? ready.filter((i) => i !== last.get(name)) : ready;
      const which = fresh[Math.floor(Math.random() * fresh.length)];
      if (which === undefined) return null;
      last.set(name, which);
      return kept.get(`effect ${name} ${which}`)!.buffer;
    },
    tone(name, note) {
      let best: (Kept & { note: number }) | null = null;
      for (const each of notesOf(name)) {
        const found = kept.get(`tone ${name} ${each}`);
        if (found && (!best || Math.abs(each - note) < Math.abs(best.note - note))) best = { ...found, note: each };
      }
      return best;
    },
    has: (instruments) => instruments.every((name) => toneJobs(name).every((job) => kept.has(keyOf(job)))),
    hurry(effects, instruments) {
      const wanted = [...effects.flatMap(effectJobs), ...instruments.flatMap(toneJobs)];
      const keys = new Set(wanted.map(keyOf));
      const idle = queue.length === 0 && !busy;
      const now = busy && keyOf(busy);
      queue = [
        ...queue.filter(({ kind }) => kind === 'hall'),
        ...wanted.filter((job) => !kept.has(keyOf(job)) && keyOf(job) !== now),
        ...queue.filter((job) => job.kind !== 'hall' && !keys.has(keyOf(job))),
      ];
      if (queue.length > 0 && (idle || !busy)) start();
    },
  };
}
