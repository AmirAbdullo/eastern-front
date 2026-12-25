import { programs, seats, type LayerName, type Program, type ProgramName, type Volume } from '../../data/music';
import type { Bank } from './bank';
import { createComposer, writeSting, type Note } from './composer';
import type { InstrumentName } from './instruments';
import type { Bus, Mixer } from './mixer';

/* Plays what the composer writes. Notes go to the browser a moment before they are due, so a busy page does not make it stumble. */

/** Seconds that are planned ahead. A tense moment is heard after this long at the latest. */
const AHEAD = 1.2;
/** Fanfares are louder than the music they interrupt. */
const STING = 0.95;
/** A change of tension takes about three times this long. */
const CHANGE = 0.45;

/** Where the players sit, from left to right. Strings fill the whole width by themselves. */
const PLACES: Readonly<Partial<Record<InstrumentName, number>>> = {
  cello: 0.18, piano: -0.24, horn: -0.32, swell: 0.3, brass: 0.16, timpani: 0.14, timpaniRoll: 0.14, snare: -0.22, tick: 0.28, bell: -0.1,
};

/** What a program needs before it can begin. */
export function playersOf(name: ProgramName): InstrumentName[] {
  if (name === 'battle') return ['strings', 'staccato', 'timpani', 'bigDrum', 'tick', 'snare', 'tremolo', 'brass', 'horn', 'swell'];
  return ['strings', 'cello', 'piano', 'horn', 'timpani', 'timpaniRoll', 'bigDrum', 'swell', ...(name === 'war' ? ['snare' as const] : [])];
}

function playNote(context: BaseAudioContext, bank: Bank, note: Note, at: number, out: AudioNode): void {
  const tone = bank.tone(note.by, note.note);
  if (!tone) return;
  const source = context.createBufferSource();
  source.buffer = tone.buffer;
  source.playbackRate.value = 2 ** ((note.note - tone.note) / 12);
  const level = context.createGain();
  const end = at + note.length;
  level.gain.setValueAtTime(0, at);
  level.gain.linearRampToValueAtTime(note.loud, at + Math.min(note.rise, note.length));
  level.gain.setValueAtTime(note.loud, Math.max(end, at + note.rise));
  level.gain.setTargetAtTime(0, Math.max(end, at + note.rise), note.fall / 3);
  source.connect(level).connect(out);
  let from = note.skip ?? 0;
  if (tone.loop) {
    source.loop = true;
    [source.loopStart, source.loopEnd] = tone.loop;
    // Every bow stroke starts somewhere else.
    from = tone.loop[0] + Math.random() * (tone.loop[1] - tone.loop[0]) * 0.9;
  }
  source.start(at, from);
  source.stop(end + note.fall * 3);
  source.onended = () => level.disconnect();
}

/** Sends each instrument to its place. */
function placed(context: BaseAudioContext, out: AudioNode): (by: InstrumentName) => AudioNode {
  const places = new Map<number, AudioNode>();
  return (by) => {
    const pan = PLACES[by] ?? 0;
    if (pan === 0) return out;
    let place = places.get(pan);
    if (!place) {
      const panner = context.createStereoPanner();
      panner.pan.value = pan;
      panner.connect(out);
      places.set(pan, (place = panner));
    }
    return place;
  };
}

function volumeAt(volume: Volume | undefined, tension: number): number {
  if (volume === undefined || typeof volume === 'number') return volume ?? 0;
  const next = volume.findIndex(([at]) => at > tension);
  if (next === 0) return volume[0]![1];
  if (next < 0) return volume.at(-1)![1];
  const [[a, from], [b, to]] = [volume[next - 1]!, volume[next]!];
  return from + ((to - from) * (tension - a)) / (b - a);
}

export interface Player {
  /** Plans what comes next. Call it a few times a second. */
  pump(): void;
  /** From the next beat on. */
  set(program: ProgramName, tension: number): void;
  /** Fades out from the next beat on. */
  leave(seconds: number): void;
  /** Whether it has faded out. */
  gone(): boolean;
}

/** Plays a program from a given time on. */
export function createPlayer(mixer: Mixer, bank: Bank, first: ProgramName, tension: number, start: number, seed: number): Player {
  const { context } = mixer;
  const composer = createComposer(seed);
  let program = first;
  let tense = tension;
  let end = Infinity;
  let passageAt = start;
  let waiting: { note: Note; at: number }[] = [];
  let beats: number[] = [];

  const [near, far] = [context.createGain(), context.createGain()];
  near.connect(mixer.music.near);
  far.connect(mixer.music.far);

  const wanted = (layer: LayerName): number => volumeAt((programs[program] as Program).layers[layer], tense);
  // On the map the program can change between peace and war, which have the same groups.
  const layers = Object.fromEntries((Object.keys(programs[first].layers) as LayerName[]).map((name) => {
    const seat = seats[name];
    const input = context.createGain();
    input.gain.value = wanted(name);
    let last: AudioNode = input;
    let treble: BiquadFilterNode | null = null;
    if (seat.treble) {
      treble = context.createBiquadFilter();
      treble.type = 'lowpass';
      treble.Q.value = 0;
      treble.frequency.value = seat.treble[0];
      // Often enough for the ear, and a fraction of the work.
      treble.frequency.automationRate = 'k-rate';
      last = input.connect(treble);
    }
    last.connect(near);
    const send = context.createGain();
    send.gain.value = seat.far;
    last.connect(send).connect(far);
    return [name, { input, treble, to: placed(context, input), level: wanted(name) }];
  })) as unknown as Record<LayerName, { input: GainNode; treble: BiquadFilterNode | null; to: (by: InstrumentName) => AudioNode; level: number }>;

  const nextBeat = (): number => beats.find((at) => at > context.currentTime + 0.03) ?? context.currentTime + 0.03;

  function compose(): void {
    const passage = composer.next(program);
    waiting.push(...passage.notes.map((note) => ({ note, at: passageAt + note.at })));
    beats = [...beats.filter((at) => at > context.currentTime), ...passage.beats.map((at) => at + passageAt)];
    for (const [name, { treble }] of Object.entries(layers)) {
      if (!treble) continue;
      const [closed, open] = seats[name as LayerName].treble!;
      const bright = closed + (open - closed) * (0.45 + 0.55 * Math.random());
      treble.frequency.setTargetAtTime(bright, passageAt, passage.seconds * 0.22);
      treble.frequency.setTargetAtTime(closed, passageAt + passage.seconds * 0.7, passage.seconds * 0.12);
    }
    passageAt += passage.seconds;
  }

  return {
    pump() {
      const now = context.currentTime;
      if (now > end) return;
      while (passageAt < now + AHEAD) compose();
      const due = waiting.filter(({ at }) => at < now + AHEAD);
      waiting = waiting.slice(due.length);
      for (const { note, at } of due) {
        const layer = layers[note.layer];
        // Nobody plays for an empty hall. A note that is much too late is left out.
        if (layer.level === 0 || at < now - 0.1 || at > end) continue;
        playNote(context, bank, note, Math.max(at, now), layer.to(note.by));
      }
    },
    set(next, tension) {
      if (next === program && Math.abs(tension - tense) < 0.02) return;
      [program, tense] = [next, tension];
      const at = nextBeat();
      for (const [name, layer] of Object.entries(layers)) {
        layer.level = wanted(name as LayerName);
        layer.input.gain.cancelScheduledValues(at);
        layer.input.gain.setTargetAtTime(layer.level, at, CHANGE);
      }
    },
    leave(seconds) {
      const at = nextBeat();
      end = at + seconds;
      for (const { gain } of [near, far]) gain.setTargetAtTime(0, at, seconds / 5);
    },
    gone() {
      if (context.currentTime < end + 1) return false;
      near.disconnect();
      far.disconnect();
      return true;
    },
  };
}

/** Plays a fanfare or a dirge, over the music. */
export function playSting(mixer: Mixer, bank: Bank, name: Parameters<typeof writeSting>[0], at: number, bus: Bus): number {
  const { context } = mixer;
  const { notes, seconds } = writeSting(name);
  const [out, send] = [context.createGain(), context.createGain()];
  out.gain.value = STING;
  send.gain.value = 0.4;
  out.connect(bus.near);
  out.connect(send).connect(bus.far);
  const to = placed(context, out);
  for (const note of notes) playNote(context, bank, note, at + note.at, to(note.by));
  mixer.duck(at, seconds);
  return seconds;
}
